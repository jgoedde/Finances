import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrandCache } from "#/features/brands/brand-cache.ts";
import { fakeBrandProvider } from "./fake-brand-provider.ts";

const REWE = [{ name: "REWE", domain: "rewe.de" }];
const REWE_LOGO = {
    bytes: new Uint8Array([1, 2, 3]),
    contentType: "image/webp",
};
const DAY_MS = 24 * 60 * 60 * 1000;

let logoDir: string;

beforeEach(async () => {
    logoDir = await mkdtemp(join(tmpdir(), "logos-"));
});
afterEach(async () => {
    vi.useRealTimers();
    await rm(logoDir, { recursive: true, force: true });
});

describe("search", () => {
    it("asks the provider once per normalized name", async () => {
        const provider = fakeBrandProvider({ brands: { rewe: REWE } });
        const cache = createBrandCache({ provider, logoDir });

        expect(await cache.search("rewe")).toEqual({
            status: "ok",
            candidates: REWE,
        });
        expect(await cache.search("  REWE ")).toEqual({
            status: "ok",
            candidates: REWE,
        });
        expect(provider.calls.search).toEqual(["rewe"]);
    });

    it("answers from disk after a restart", async () => {
        const provider = fakeBrandProvider({ brands: { "rewe/markt": REWE } });
        await createBrandCache({ provider, logoDir }).search("Rewe/Markt");

        const restarted = createBrandCache({ provider, logoDir });

        expect(await restarted.search("rewe/markt")).toEqual({
            status: "ok",
            candidates: REWE,
        });
        expect(provider.calls.search).toEqual(["rewe/markt"]);
    });

    it("asks again for a name without results after 30 days", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        const provider = fakeBrandProvider();
        const cache = createBrandCache({ provider, logoDir });
        await cache.search("Max Mustermann");

        vi.setSystemTime(Date.now() + 30 * DAY_MS - 1);
        await cache.search("Max Mustermann");
        await createBrandCache({ provider, logoDir }).search("Max Mustermann");
        expect(provider.calls.search).toHaveLength(1);

        // Both the restarted cache (from disk) and the running one (from
        // memory) see the expired entry.
        vi.setSystemTime(Date.now() + 1);
        await createBrandCache({ provider, logoDir }).search("Max Mustermann");
        await cache.search("Max Mustermann");
        expect(provider.calls.search).toHaveLength(3);
    });

    it("keeps results with candidates after 30 days", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        const provider = fakeBrandProvider({ brands: { rewe: REWE } });
        const cache = createBrandCache({ provider, logoDir });
        await cache.search("rewe");

        vi.setSystemTime(Date.now() + 365 * DAY_MS);
        await cache.search("rewe");
        await createBrandCache({ provider, logoDir }).search("rewe");

        expect(provider.calls.search).toHaveLength(1);
    });

    it("doesn't keep a 'not now'", async () => {
        const provider = fakeBrandProvider({ brands: { rewe: REWE } });
        const cache = createBrandCache({ provider, logoDir });
        provider.notNow = true;

        expect(await cache.search("rewe")).toEqual({ status: "not_now" });
        provider.notNow = false;
        expect(await cache.search("rewe")).toEqual({
            status: "ok",
            candidates: REWE,
        });
    });
});

describe("logo", () => {
    it("downloads a logo once and keeps it on disk", async () => {
        const provider = fakeBrandProvider({ logos: { "rewe.de": REWE_LOGO } });
        const cache = createBrandCache({ provider, logoDir });

        expect(await cache.logo("rewe.de")).toEqual({
            status: "ok",
            logo: REWE_LOGO,
        });
        expect(await cache.logo("rewe.de")).toEqual({
            status: "ok",
            logo: REWE_LOGO,
        });
        expect(
            await createBrandCache({ provider, logoDir }).logo("rewe.de"),
        ).toEqual({ status: "ok", logo: REWE_LOGO });
        expect(provider.calls.downloadLogo).toEqual(["rewe.de"]);
    });

    it("passes on 'not found' and 'not now' without keeping them", async () => {
        const provider = fakeBrandProvider();
        const cache = createBrandCache({ provider, logoDir });

        expect(await cache.logo("nologo.de")).toEqual({ status: "not_found" });
        provider.notNow = true;
        expect(await cache.logo("nologo.de")).toEqual({ status: "not_now" });
        expect(provider.calls.downloadLogo).toHaveLength(2);
    });

    it("refuses a domain that isn't a plain host name", async () => {
        const provider = fakeBrandProvider();
        const cache = createBrandCache({ provider, logoDir });

        expect(await cache.logo("../secret")).toEqual({ status: "not_found" });
        expect(provider.calls.downloadLogo).toEqual([]);
    });
});
