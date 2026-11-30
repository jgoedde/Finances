import { describe, expect, it } from "vitest";
import type {
    BrandLogosStatus,
    BrandMatch,
    ListedBrandMatch,
} from "@finances/shared";
import type {
    ProviderBrand,
    BrandProvider,
} from "#/features/brands/brand-provider.ts";
import { fakeBrandProvider } from "./fake-brand-provider.ts";
import {
    type Client,
    createTestApp,
    json,
    transactionBody,
} from "./test-app.ts";

/**
 * The user's matches without `logoStored` (see the logo image tests).
 */
const matches = async (client: Client): Promise<BrandMatch[]> =>
    (await json<ListedBrandMatch[]>(client("/api/brands/matches"))).map(
        ({ counterpartyKey, brand }) => ({ counterpartyKey, brand }),
    );

function setUserSwitch(client: Client, enabled: boolean) {
    return client("/api/brands/settings", {
        method: "PUT",
        body: JSON.stringify({ enabled }),
    });
}

let transactionCount = 0;

async function addTransactions(client: Client, counterparties: string[]) {
    for (const counterparty of counterparties) {
        const response = await client(
            `/api/transactions/t${++transactionCount}`,
            { method: "PUT", body: transactionBody({ counterparty }) },
        );
        expect(response.ok).toBe(true);
    }
}

/**
 * An app where the admin enabled brand logos and alice hasn't opted in yet.
 */
async function setUp(brands: Record<string, ProviderBrand[]> = {}) {
    const provider = fakeBrandProvider({ brands });
    const app = await createTestApp({ brandProvider: provider });
    const admin = (await app.signUp("admin", "admin")).client;
    await admin("/api/admin/brand-logos", {
        method: "PUT",
        body: JSON.stringify({ enabled: true }),
    });
    const alice = (await app.signUp("alice")).client;
    return { app, provider, alice };
}

/**
 * Holds the provider's searches until the returned function is called.
 */
function holdSearches(provider: BrandProvider) {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const search = provider.search.bind(provider);
    provider.search = async (name) => {
        await gate;
        return search(name);
    };
    return release;
}

const ALDI = { name: "Aldi", domain: "aldi.com" };

describe("brand backfill on opt-in", () => {
    it("records certain matches and no brand, leaving uncertain ones unmatched", async () => {
        const { app, provider, alice } = await setUp({
            aldi: [ALDI, { name: "Aldi Nord", domain: "aldi-nord.de" }],
            rewe: [{ name: "REWE Group", domain: "rewe-group.com" }],
            "anna müller": [],
        });
        await addTransactions(alice, ["Aldi", "REWE", "Anna Müller", "aldi "]);

        await setUserSwitch(alice, true);
        await app.backgroundTasks();

        expect(await matches(alice)).toEqual([
            { counterpartyKey: "aldi", brand: ALDI },
            { counterpartyKey: "anna müller", brand: null },
        ]);
        expect(provider.calls.search.toSorted()).toEqual([
            "aldi",
            "anna müller",
            "rewe",
        ]);
        expect(provider.calls.downloadLogo).toEqual([]);
    });

    it("answers the opt-in before the lookups finish", async () => {
        const { app, provider, alice } = await setUp({ aldi: [ALDI] });
        const release = holdSearches(provider);
        await addTransactions(alice, ["Aldi"]);

        const response = await setUserSwitch(alice, true);

        expect(response.status).toBe(200);
        expect(await matches(alice)).toEqual([]);
        release();
        await app.backgroundTasks();
        expect(await matches(alice)).toEqual([
            { counterpartyKey: "aldi", brand: ALDI },
        ]);
    });

    it("keeps the user's existing matches", async () => {
        const { app, provider, alice } = await setUp({
            aldi: [ALDI],
            lidl: [{ name: "Lidl", domain: "lidl.de" }],
        });
        await addTransactions(alice, ["Aldi", "Lidl"]);
        await setUserSwitch(alice, true);
        await app.backgroundTasks();
        await alice("/api/brands/matches", {
            method: "PUT",
            body: JSON.stringify({ counterparty: "Aldi", domain: null }),
        });
        await setUserSwitch(alice, false);
        await addTransactions(alice, ["Edeka"]);
        provider.calls.search.length = 0;

        await setUserSwitch(alice, true);
        await app.backgroundTasks();

        expect(await matches(alice)).toEqual([
            { counterpartyKey: "aldi", brand: null },
            { counterpartyKey: "edeka", brand: null },
            {
                counterpartyKey: "lidl",
                brand: { name: "Lidl", domain: "lidl.de" },
            },
        ]);
        expect(provider.calls.search).toEqual(["edeka"]);
    });

    it("leaves counterparties unmatched while the provider can't answer", async () => {
        const { app, provider, alice } = await setUp({ aldi: [ALDI] });
        provider.notNow = true;
        await addTransactions(alice, ["Aldi"]);

        await setUserSwitch(alice, true);
        await app.backgroundTasks();

        expect(await matches(alice)).toEqual([]);
    });

    it("stops when the user opts out meanwhile", async () => {
        const { app, provider, alice } = await setUp();
        const release = holdSearches(provider);
        const counterparties = Array.from(
            { length: 10 },
            (_, i) => `Shop ${i}`,
        );
        await addTransactions(alice, counterparties);

        await setUserSwitch(alice, true);
        await setUserSwitch(alice, false);
        release();
        await app.backgroundTasks();

        // Only the lookups already started before the opt-out went out.
        expect(provider.calls.search.length).toBeLessThan(10);
    });

    it("reports in the status while it runs", async () => {
        const { app, provider, alice } = await setUp({ aldi: [ALDI] });
        const bob = (await app.signUp("bob")).client;
        const release = holdSearches(provider);
        await addTransactions(alice, ["Aldi"]);
        const backfillRunning = async (client: Client) =>
            (await json<BrandLogosStatus>(client("/api/brands/status")))
                .backfillRunning;

        expect(await backfillRunning(alice)).toBe(false);
        const optIn = await json<BrandLogosStatus>(setUserSwitch(alice, true));

        expect(optIn.backfillRunning).toBe(true);
        expect(await backfillRunning(alice)).toBe(true);
        expect(await backfillRunning(bob)).toBe(false);
        release();
        await app.backgroundTasks();
        expect(await backfillRunning(alice)).toBe(false);
    });

    it("reports no backfill after a failed one", async () => {
        const { app, provider, alice } = await setUp({ aldi: [ALDI] });
        provider.search = () => Promise.reject(new Error("boom"));
        await addTransactions(alice, ["Aldi"]);

        await setUserSwitch(alice, true);
        await app.backgroundTasks().catch(() => undefined);

        const status = await json<BrandLogosStatus>(
            alice("/api/brands/status"),
        );
        expect(status.backfillRunning).toBe(false);
    });

    it("doesn't run for another user's counterparties", async () => {
        const { app, provider, alice } = await setUp({ aldi: [ALDI] });
        const bob = (await app.signUp("bob")).client;
        await addTransactions(bob, ["Aldi"]);

        await setUserSwitch(alice, true);
        await app.backgroundTasks();

        expect(provider.calls.search).toEqual([]);
        expect(await matches(bob)).toEqual([]);
    });
});
