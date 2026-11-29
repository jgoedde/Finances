import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
    BrandLookup,
    BrandMatch,
    ListedBrandMatch,
} from "@finances/shared";
import type { BrandCandidate } from "#/features/brands/brand-provider.ts";
import { fakeBrandProvider } from "./fake-brand-provider.ts";
import { type Client, createTestApp, json } from "./test-app.ts";

const PUBLISHABLE_KEY = "pk_test";
const DAY_MS = 24 * 60 * 60 * 1000;

const lookup = (client: Client, counterparty: string) =>
    client("/api/brands/lookup", {
        method: "POST",
        body: JSON.stringify({ counterparty }),
    });

const lookUp = (client: Client, counterparty: string) =>
    json<BrandLookup>(lookup(client, counterparty));

const setMatch = (
    client: Client,
    counterparty: string,
    domain: string | null,
) =>
    client("/api/brands/matches", {
        method: "PUT",
        body: JSON.stringify({ counterparty, domain }),
    });

/**
 * The user's matches without `logoStored` (see the logo image tests).
 */
const matches = async (client: Client): Promise<BrandMatch[]> =>
    (await json<ListedBrandMatch[]>(client("/api/brands/matches"))).map(
        ({ counterpartyKey, brand }) => ({ counterpartyKey, brand }),
    );

function logoUrl(domain: string) {
    return `https://img.logo.dev/${domain}?token=${PUBLISHABLE_KEY}&size=112&retina=true&format=webp&fallback=404`;
}

function withLogos(candidates: BrandCandidate[]) {
    return candidates.map((it) => ({ ...it, logoUrl: logoUrl(it.domain) }));
}

const ALDI = [
    { name: "ALDI SÜD", domain: "aldi-sued.de" },
    { name: "Aldi", domain: "aldi.com" },
    { name: "Aldi Nord", domain: "aldi-nord.de" },
];

/**
 * An app where the admin enabled brand logos and alice and bob opted in.
 */
async function setUp(
    brands: Record<string, BrandCandidate[]> = {},
    logoDir?: string,
) {
    const provider = fakeBrandProvider({ brands });
    const app = await createTestApp({ brandProvider: provider, logoDir });
    const admin = (await app.signUp("admin", "admin")).client;
    await admin("/api/admin/brand-logos", {
        method: "PUT",
        body: JSON.stringify({ enabled: true }),
    });
    const alice = (await app.signUp("alice")).client;
    const bob = (await app.signUp("bob")).client;
    for (const client of [alice, bob]) {
        await setUserSwitch(client, true);
    }
    return { app, provider, admin, alice, bob };
}

function setUserSwitch(client: Client, enabled: boolean) {
    return client("/api/brands/settings", {
        method: "PUT",
        body: JSON.stringify({ enabled }),
    });
}

describe("brand lookup", () => {
    it("matches the one candidate whose name equals the counterparty", async () => {
        const { alice } = await setUp({ aldi: ALDI });

        const match = {
            counterpartyKey: "aldi",
            brand: { name: "Aldi", domain: "aldi.com" },
        };
        expect(await lookUp(alice, " ALDI ")).toEqual({
            status: "matched",
            match,
            candidates: withLogos(ALDI),
        });
        expect(await matches(alice)).toEqual([match]);
    });

    it("is uncertain when several candidates' names equal the counterparty", async () => {
        const twoAldis = [
            { name: "Aldi", domain: "aldi-nord.de" },
            { name: "aldi", domain: "aldi-sued.de" },
        ];
        const { alice } = await setUp({ aldi: twoAldis });

        expect(await lookUp(alice, "Aldi")).toEqual({
            status: "uncertain",
            candidates: withLogos(twoAldis),
        });
        expect(await matches(alice)).toEqual([]);
    });

    it("is uncertain when no candidate's name equals the counterparty", async () => {
        const otto = [{ name: "OTTO Shop", domain: "otto.de" }];
        const { alice } = await setUp({ otto });

        expect(await lookUp(alice, "Otto")).toEqual({
            status: "uncertain",
            candidates: withLogos(otto),
        });
        expect(await matches(alice)).toEqual([]);
    });

    it("records no brand when there are no candidates", async () => {
        const { alice } = await setUp();

        const match = { counterpartyKey: "max mustermann", brand: null };
        expect(await lookUp(alice, "Max Mustermann")).toEqual({
            status: "no_brand",
            match,
            candidates: [],
        });
        expect(await matches(alice)).toEqual([match]);
    });

    it("keeps the user's match and still offers the candidates", async () => {
        const { alice } = await setUp({ aldi: ALDI });
        await setMatch(alice, "Aldi", null);

        expect(await lookUp(alice, "aldi")).toEqual({
            status: "no_brand",
            match: { counterpartyKey: "aldi", brand: null },
            candidates: withLogos(ALDI),
        });
    });

    it("answers not now while the provider can't, and records nothing", async () => {
        const { alice, provider } = await setUp({ aldi: ALDI });
        provider.notNow = true;

        const response = await lookup(alice, "Aldi");

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ status: "not_now" });
        expect(await matches(alice)).toEqual([]);

        provider.notNow = false;
        expect(await lookUp(alice, "Aldi")).toMatchObject({
            status: "matched",
        });
    });

    it("rejects an empty counterparty", async () => {
        const { alice } = await setUp();

        expect((await lookup(alice, "  ")).status).toBe(400);
    });
});

describe("brand matches", () => {
    it("lets the user choose a candidate or no brand, replacing the match", async () => {
        const { alice } = await setUp({ aldi: ALDI });
        await lookUp(alice, "Aldi");

        const chosen = await setMatch(alice, "ALDI", "aldi-nord.de");
        const match = {
            counterpartyKey: "aldi",
            brand: { name: "Aldi Nord", domain: "aldi-nord.de" },
        };
        expect(chosen.status).toBe(200);
        expect(await chosen.json()).toEqual(match);
        expect(await matches(alice)).toEqual([match]);

        const none = await setMatch(alice, "Aldi", null);
        expect(await none.json()).toEqual({
            counterpartyKey: "aldi",
            brand: null,
        });
        expect(await matches(alice)).toEqual([
            { counterpartyKey: "aldi", brand: null },
        ]);
    });

    it("refuses a domain that isn't among the counterparty's candidates", async () => {
        const { alice } = await setUp({ aldi: ALDI });

        const response = await setMatch(alice, "Aldi", "lidl.de");

        expect(response.status).toBe(422);
        expect(await response.json()).toEqual({ error: "unknown_brand" });
        expect(await matches(alice)).toEqual([]);
    });

    it("refuses to choose a brand while the provider can't confirm it", async () => {
        const { alice, provider } = await setUp({ aldi: ALDI });
        provider.notNow = true;

        const response = await setMatch(alice, "Aldi", "aldi.com");

        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({
            error: "brand_lookup_unavailable",
        });
    });

    it("keeps each user's matches to themselves", async () => {
        const { alice, bob } = await setUp({ aldi: ALDI, otto: [] });
        await setMatch(alice, "Aldi", "aldi-sued.de");
        await lookUp(alice, "Otto");

        expect(await matches(bob)).toEqual([]);
        expect(await lookUp(bob, "Aldi")).toMatchObject({
            status: "matched",
            match: {
                counterpartyKey: "aldi",
                brand: { name: "Aldi", domain: "aldi.com" },
            },
        });
        expect(await matches(alice)).toEqual([
            {
                counterpartyKey: "aldi",
                brand: { name: "ALDI SÜD", domain: "aldi-sued.de" },
            },
            { counterpartyKey: "otto", brand: null },
        ]);
    });

    it("requires a session", async () => {
        const { app } = await setUp();

        expect((await app.request("/api/brands/matches")).status).toBe(401);
        expect(
            (
                await app.request("/api/brands/lookup", {
                    method: "POST",
                    body: JSON.stringify({ counterparty: "Aldi" }),
                })
            ).status,
        ).toBe(401);
    });
});

describe("brand lookup cache", () => {
    let logoDir: string | undefined;

    afterEach(async () => {
        vi.useRealTimers();
        if (logoDir) {
            await rm(logoDir, { recursive: true, force: true });
        }
    });

    it("asks the provider once per name, also after a restart", async () => {
        logoDir = await mkdtemp(join(tmpdir(), "logos-"));
        const before = await setUp({ aldi: ALDI }, logoDir);
        await lookUp(before.alice, "Aldi");
        await lookUp(before.bob, " aldi");
        expect(before.provider.calls.search).toEqual(["aldi"]);

        const after = await setUp({}, logoDir);
        expect(await lookUp(after.alice, "ALDI")).toMatchObject({
            status: "matched",
            candidates: withLogos(ALDI),
        });
        expect(after.provider.calls.search).toEqual([]);
    });

    it("looks up a name without candidates again after 30 days", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        const { alice, provider } = await setUp();
        await lookUp(alice, "Rewe");

        vi.setSystemTime(Date.now() + 29 * DAY_MS);
        await lookUp(alice, "Rewe");
        expect(provider.calls.search).toEqual(["rewe"]);

        vi.setSystemTime(Date.now() + 2 * DAY_MS);
        await lookUp(alice, "Rewe");
        expect(provider.calls.search).toEqual(["rewe", "rewe"]);
    });
});

describe("brand logos switched off", () => {
    it("refuses lookups and choices but keeps the matches readable", async () => {
        const { admin, alice, bob, provider } = await setUp({ aldi: ALDI });
        await lookUp(alice, "Aldi");
        await setUserSwitch(alice, false);

        for (const response of [
            await lookup(alice, "Lidl"),
            await setMatch(alice, "Aldi", null),
        ]) {
            expect(response.status).toBe(409);
            expect(await response.json()).toEqual({
                error: "brand_logos_disabled",
            });
        }
        const aldi = {
            counterpartyKey: "aldi",
            brand: { name: "Aldi", domain: "aldi.com" },
        };
        expect(await matches(alice)).toEqual([aldi]);

        await admin("/api/admin/brand-logos", {
            method: "PUT",
            body: JSON.stringify({ enabled: false }),
        });
        expect((await lookup(bob, "Lidl")).status).toBe(409);
        expect(provider.calls.search).toEqual(["aldi"]);

        await setUserSwitch(alice, true);
        expect(await matches(alice)).toEqual([aldi]);
    });

    it("refuses lookups without the logo.dev keys", async () => {
        const app = await createTestApp();
        const alice = (await app.signUp("alice")).client;

        expect((await lookup(alice, "Aldi")).status).toBe(409);
        expect(await matches(alice)).toEqual([]);
    });
});
