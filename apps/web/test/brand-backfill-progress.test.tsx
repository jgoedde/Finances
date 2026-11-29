import { renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { BrandLogosStatus, ListedBrandMatch } from "@finances/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "#/api/query-client.ts";
import { useBrandLogo } from "#/features/brands/brand-queries.ts";

const rewe: ListedBrandMatch = {
    counterpartyKey: "rewe",
    brand: { name: "REWE", domain: "rewe.de" },
    logoStored: false,
};

/**
 * A server whose backfill runs until the test sets `running` to `false`.
 */
function fakeServer() {
    const server = { running: true, matches: [] as ListedBrandMatch[] };
    const fetch = vi.fn((url: string) => {
        const status: BrandLogosStatus = {
            available: true,
            instanceEnabled: true,
            userEnabled: true,
            backfillRunning: server.running,
        };
        return Promise.resolve(
            new Response(
                JSON.stringify(
                    url === "/api/brands/status" ? status : server.matches,
                ),
            ),
        );
    });
    vi.stubGlobal("fetch", fetch);
    const calls = (path: string) =>
        fetch.mock.calls.filter(([url]) => url === path).length;
    return {
        server,
        statusCalls: () => calls("/api/brands/status"),
        matchesCalls: () => calls("/api/brands/matches"),
    };
}

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("brand backfill progress", () => {
    it("refetches the matches every 15 s while the backfill runs, and once when it ends", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const { server, statusCalls, matchesCalls } = fakeServer();
        const queryClient = createQueryClient(() => undefined);
        const { result } = renderHook(() => useBrandLogo("Rewe"), {
            wrapper: ({ children }) => (
                <QueryClientProvider client={queryClient}>
                    {children}
                </QueryClientProvider>
            ),
        });
        await waitFor(() => expect(matchesCalls()).toBe(1));
        expect(result.current).toBeNull();

        server.matches = [rewe];
        await vi.advanceTimersByTimeAsync(15_000);
        await waitFor(() =>
            expect(result.current).toEqual({
                name: "REWE",
                src: "/api/brands/logos/rewe.de",
            }),
        );

        server.running = false;
        await vi.advanceTimersByTimeAsync(15_000);
        await waitFor(() => expect(matchesCalls()).toBe(3));

        await vi.advanceTimersByTimeAsync(60_000);
        expect(matchesCalls()).toBe(3);
        expect(statusCalls()).toBe(3);
    });
});
