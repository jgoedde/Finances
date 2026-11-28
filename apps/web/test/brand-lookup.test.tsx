import { renderHook } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { BrandLookup } from "@finances/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "#/api/query-client.ts";
import { useLookUpBrand } from "#/features/brands/brand-queries.ts";

const candidates = [
    {
        name: "REWE",
        domain: "rewe.de",
        logoUrl: "https://img.logo.dev/rewe.de",
    },
];

function fakeServer(lookup: BrandLookup) {
    const fetch = vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify(lookup))),
    );
    vi.stubGlobal("fetch", fetch);
    return fetch;
}

/**
 * Runs a lookup for "Rewe" with cached matches; returns its result and
 * whether the matches went stale.
 */
async function lookUp() {
    const queryClient = createQueryClient(() => undefined);
    queryClient.setQueryData(["brand-matches"], []);
    const { result } = renderHook(() => useLookUpBrand(), {
        wrapper: ({ children }) => (
            <QueryClientProvider client={queryClient}>
                {children}
            </QueryClientProvider>
        ),
    });
    const lookup = await result.current.mutateAsync("Rewe");
    return {
        lookup,
        matchesStale: queryClient.getQueryState(["brand-matches"])
            ?.isInvalidated,
    };
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("useLookUpBrand", () => {
    it("asks the server for the counterparty's brand", async () => {
        const fetch = fakeServer({ status: "uncertain", candidates });

        const { lookup, matchesStale } = await lookUp();

        expect(lookup).toEqual({ status: "uncertain", candidates });
        expect(matchesStale).toBe(false);
        const [url, init] = fetch.mock.calls[0] as unknown as [
            string,
            RequestInit,
        ];
        expect(url).toBe("/api/brands/lookup");
        expect(JSON.parse(init.body as string)).toEqual({
            counterparty: "Rewe",
        });
    });

    it("refreshes the matches when the lookup recorded one", async () => {
        const match = {
            counterpartyKey: "rewe",
            brand: { name: "REWE", domain: "rewe.de" },
        };
        fakeServer({ status: "matched", match, candidates });

        const { matchesStale } = await lookUp();

        expect(matchesStale).toBe(true);
    });
});
