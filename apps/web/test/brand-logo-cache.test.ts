import type { ListedBrandMatch } from "@finances/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "#/api/query-client.ts";
import { brandMatchesQuery } from "#/features/brands/brand-queries.ts";

const matches: ListedBrandMatch[] = [
    {
        counterpartyKey: "aldi",
        brand: { name: "Aldi", domain: "aldi.com" },
        logoStored: false,
    },
    { counterpartyKey: "anna", brand: null, logoStored: false },
    {
        counterpartyKey: "rewe",
        brand: { name: "REWE", domain: "rewe.de" },
        logoStored: true,
    },
    {
        counterpartyKey: "lidl",
        brand: { name: "Lidl", domain: "lidl.de" },
        logoStored: true,
    },
];

/**
 * A service worker controls the page and its logo cache holds `cached`.
 */
function serviceWorker(cached: string[]) {
    vi.stubGlobal("caches", {
        open: () =>
            Promise.resolve({
                match: (path: string) =>
                    Promise.resolve(
                        cached.includes(path) ? new Response() : undefined,
                    ),
            }),
    });
    vi.stubGlobal("navigator", {
        ...navigator,
        serviceWorker: { controller: {} },
    });
}

function fakeServer() {
    const fetch = vi.fn((url: string) =>
        Promise.resolve(
            new Response(
                url === "/api/brands/matches" ? JSON.stringify(matches) : "",
            ),
        ),
    );
    vi.stubGlobal("fetch", fetch);
    return fetch;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("logo cache warming", () => {
    it("fetches only the logos the server has stored and the cache lacks", async () => {
        serviceWorker(["/api/brands/logos/rewe.de"]);
        const fetch = fakeServer();

        await createQueryClient(() => undefined).fetchQuery(brandMatchesQuery);

        await vi.waitFor(() =>
            expect(fetch).toHaveBeenCalledWith(
                "/api/brands/logos/lidl.de",
                expect.anything(),
            ),
        );
        expect(fetch.mock.calls.map(([url]) => url)).toEqual([
            "/api/brands/matches",
            "/api/brands/logos/lidl.de",
        ]);
    });
});
