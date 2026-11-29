import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ListedBrandMatch } from "@finances/shared";
import type { ProviderBrand, Logo } from "#/features/brands/brand-provider.ts";
import { fakeBrandProvider } from "./fake-brand-provider.ts";
import { type Client, createTestApp, json } from "./test-app.ts";

const REWE_LOGO: Logo = {
    bytes: new Uint8Array([1, 2, 3]),
    contentType: "image/webp",
};

const BRANDS: Record<string, ProviderBrand[]> = {
    rewe: [{ name: "REWE", domain: "rewe.de" }],
    aldi: [{ name: "Aldi", domain: "aldi.com" }],
    // No logo.
    otto: [{ name: "Otto", domain: "otto.de" }],
};

const LOGOS: Record<string, Logo> = {
    "rewe.de": REWE_LOGO,
    "aldi.com": { bytes: new Uint8Array([4, 5]), contentType: "image/png" },
};

const tempDirs: string[] = [];

afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
        await rm(dir, { recursive: true, force: true });
    }
});

async function newLogoDir() {
    const dir = await mkdtemp(join(tmpdir(), "logos-"));
    tempDirs.push(dir);
    return dir;
}

/**
 * An app where the admin enabled brand logos and alice and bob opted in.
 */
async function setUp(logoDir?: string) {
    const provider = fakeBrandProvider({ brands: BRANDS, logos: LOGOS });
    const app = await createTestApp({
        brandProvider: provider,
        logoDir: logoDir ?? (await newLogoDir()),
    });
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
    return { app, provider, alice, bob };
}

function setUserSwitch(client: Client, enabled: boolean) {
    return client("/api/brands/settings", {
        method: "PUT",
        body: JSON.stringify({ enabled }),
    });
}

/**
 * Records the certain match of `counterparty` for the client's user.
 */
function match(client: Client, counterparty: string) {
    return client("/api/brands/lookup", {
        method: "POST",
        body: JSON.stringify({ counterparty }),
    });
}

const logo = (client: Client, domain: string) =>
    client(`/api/brands/logos/${domain}`);

async function bytes(response: Response) {
    return new Uint8Array(await response.arrayBuffer());
}

describe("brand logo image", () => {
    it("serves the logo of a brand the user matched, cacheable for good", async () => {
        const { alice, provider } = await setUp();
        await match(alice, "Rewe");

        const response = await logo(alice, "rewe.de");

        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe("image/webp");
        expect(response.headers.get("cache-control")).toBe(
            "private, max-age=31536000, immutable",
        );
        expect(await bytes(response)).toEqual(REWE_LOGO.bytes);
        expect(provider.calls.downloadLogo).toEqual(["rewe.de"]);
    });

    it("requires a session", async () => {
        const { app, alice } = await setUp();
        await match(alice, "Rewe");

        const response = await app.request("/api/brands/logos/rewe.de");

        expect(response.status).toBe(401);
    });

    it("serves a stored logo without downloading it again, also after a restart", async () => {
        const logoDir = await newLogoDir();
        const first = await setUp(logoDir);
        await match(first.alice, "Rewe");
        await logo(first.alice, "rewe.de");

        const restarted = await setUp(logoDir);
        await match(restarted.alice, "Rewe");
        const response = await logo(restarted.alice, "rewe.de");

        expect(response.status).toBe(200);
        expect(await bytes(response)).toEqual(REWE_LOGO.bytes);
        expect(restarted.provider.calls.downloadLogo).toEqual([]);
    });

    it("answers 404 for a brand the user didn't match, without downloading it", async () => {
        const { alice, provider } = await setUp();
        await match(alice, "Aldi");

        const response = await logo(alice, "rewe.de");

        expect(response.status).toBe(404);
        expect(provider.calls.downloadLogo).toEqual([]);
    });

    it("answers 404 for a logo another user matched and stored", async () => {
        const { alice, bob } = await setUp();
        await match(alice, "Rewe");
        await logo(alice, "rewe.de");

        const response = await logo(bob, "rewe.de");

        expect(response.status).toBe(404);
    });

    it("answers 404 when the matched brand has no logo", async () => {
        const { alice } = await setUp();
        await match(alice, "Otto");

        const response = await logo(alice, "otto.de");

        expect(response.status).toBe(404);
        expect(response.headers.get("cache-control")).not.toContain(
            "immutable",
        );
    });

    it("answers an uncached 503 while the provider can't download, and serves the logo later", async () => {
        const { alice, provider } = await setUp();
        await match(alice, "Rewe");
        provider.notNow = true;

        const unavailable = await logo(alice, "rewe.de");

        expect(unavailable.status).toBe(503);
        expect(unavailable.headers.get("cache-control")).toBe("no-store");

        provider.notNow = false;
        expect((await logo(alice, "rewe.de")).status).toBe(200);
    });

    it("is refused while brand logos are off for the user", async () => {
        const { alice, provider } = await setUp();
        await match(alice, "Rewe");
        await setUserSwitch(alice, false);

        const response = await logo(alice, "rewe.de");

        expect(response.status).toBe(409);
        expect(provider.calls.downloadLogo).toEqual([]);
    });
});

describe("stored logos in the matches", () => {
    const listed = async (client: Client) =>
        json<ListedBrandMatch[]>(client("/api/brands/matches"));

    it("tells which matched logos are stored, without downloading any", async () => {
        const { alice, provider } = await setUp();
        await match(alice, "Rewe");
        await match(alice, "Aldi");
        await logo(alice, "rewe.de");

        expect(await listed(alice)).toEqual([
            {
                counterpartyKey: "aldi",
                brand: { name: "Aldi", domain: "aldi.com" },
                logoStored: false,
            },
            {
                counterpartyKey: "rewe",
                brand: { name: "REWE", domain: "rewe.de" },
                logoStored: true,
            },
        ]);
        expect(provider.calls.downloadLogo).toEqual(["rewe.de"]);
    });

    it("counts a logo another user's request stored", async () => {
        const { alice, bob } = await setUp();
        await match(alice, "Rewe");
        await match(bob, "Rewe");
        await logo(bob, "rewe.de");

        expect(await listed(alice)).toEqual([
            expect.objectContaining({ logoStored: true }),
        ]);
    });

    it("counts a logo stored on disk before a restart", async () => {
        const logoDir = await newLogoDir();
        const before = await setUp(logoDir);
        await match(before.alice, "Rewe");
        await logo(before.alice, "rewe.de");

        const after = await setUp(logoDir);
        await match(after.alice, "Rewe");

        expect(await listed(after.alice)).toEqual([
            expect.objectContaining({ logoStored: true }),
        ]);
        expect(after.provider.calls.downloadLogo).toEqual([]);
    });

    it("stores no logo for no brand", async () => {
        const { alice } = await setUp();
        await match(alice, "Anna Müller");

        expect(await listed(alice)).toEqual([
            { counterpartyKey: "anna müller", brand: null, logoStored: false },
        ]);
    });
});
