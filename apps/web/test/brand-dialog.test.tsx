import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { BrandCandidate } from "@finances/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "#/api/query-client.ts";
import {
    BrandDialog,
    type BrandChoice,
    chooseBrand,
} from "#/features/brands/brand-dialog.tsx";

function candidate(name: string, domain: string): BrandCandidate {
    return { name, domain, logoUrl: `https://img.logo.dev/${domain}` };
}

const rewe = candidate("REWE", "rewe.de");
const reweGroup = candidate("REWE Group", "rewe-group.com");
const reweDigital = candidate("REWE digital", "rewe-digital.com");
const penny = candidate("Penny", "penny.de");
const toom = candidate("toom", "toom.de");

/**
 * Answers every request with `body`; returns the fetch mock.
 */
function fakeServer(body: unknown = {}) {
    const fetch = vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify(body), { status: 200 })),
    );
    vi.stubGlobal("fetch", fetch);
    return fetch;
}

/**
 * The body of the only request sent, which must be a PUT of the match.
 */
function sentMatch(fetch: ReturnType<typeof fakeServer>) {
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/brands/matches");
    expect(init.method).toBe("PUT");
    return JSON.parse(init.body as string) as unknown;
}

/**
 * Mounts the dialog host and opens it; returns the pending choice.
 */
function openDialog(candidates: BrandCandidate[]): Promise<BrandChoice> {
    render(
        <QueryClientProvider client={createQueryClient(() => undefined)}>
            <BrandDialog />
        </QueryClientProvider>,
    );
    let choice!: Promise<BrandChoice>;
    act(() => {
        choice = chooseBrand({ counterparty: "Rewe Markt", candidates });
    });
    return choice;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("BrandDialog", () => {
    it("records the brand whose logo is tapped", async () => {
        const fetch = fakeServer();
        const choice = openDialog([rewe, reweGroup]);

        fireEvent.click(screen.getByRole("button", { name: /REWE Group/ }));

        await expect(choice).resolves.toEqual({
            kind: "brand",
            brand: reweGroup,
        });
        await waitFor(() =>
            expect(sentMatch(fetch)).toEqual({
                counterparty: "Rewe Markt",
                domain: "rewe-group.com",
            }),
        );
    });

    it("records no brand when “no logo” is tapped", async () => {
        const fetch = fakeServer();
        const choice = openDialog([rewe]);

        fireEvent.click(screen.getByRole("button", { name: "Kein Logo" }));

        await expect(choice).resolves.toEqual({ kind: "none" });
        await waitFor(() =>
            expect(sentMatch(fetch)).toEqual({
                counterparty: "Rewe Markt",
                domain: null,
            }),
        );
    });

    it("records nothing when the user decides later", async () => {
        const fetch = fakeServer();
        const choice = openDialog([rewe]);

        fireEvent.click(screen.getByRole("button", { name: "Später" }));

        await expect(choice).resolves.toEqual({ kind: "later" });
        expect(fetch).not.toHaveBeenCalled();
    });

    it("records nothing when dismissed with Esc", async () => {
        const fetch = fakeServer();
        const choice = openDialog([rewe]);

        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

        await expect(choice).resolves.toEqual({ kind: "later" });
        expect(fetch).not.toHaveBeenCalled();
    });

    it("records nothing when dismissed with a click outside", async () => {
        const fetch = fakeServer();
        const choice = openDialog([rewe]);

        // Radix listens for outside presses only after a tick.
        await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
        const overlay = document.querySelector('[data-slot="dialog-overlay"]')!;
        fireEvent.pointerDown(overlay);
        fireEvent.click(overlay);

        await expect(choice).resolves.toEqual({ kind: "later" });
        expect(fetch).not.toHaveBeenCalled();
    });

    it("offers no more matches with up to three candidates", () => {
        fakeServer();
        void openDialog([rewe, reweGroup, reweDigital]);

        expect(
            screen.queryByRole("button", { name: /Weitere Treffer/ }),
        ).not.toBeInTheDocument();
    });

    it("reveals the candidates beyond three behind “more matches”", async () => {
        const fetch = fakeServer();
        const choice = openDialog([rewe, reweGroup, reweDigital, penny, toom]);

        expect(
            screen.queryByRole("button", { name: /Penny/ }),
        ).not.toBeInTheDocument();
        fireEvent.click(
            screen.getByRole("button", { name: "Weitere Treffer (2)" }),
        );
        fireEvent.click(screen.getByRole("button", { name: /toom/ }));

        await expect(choice).resolves.toEqual({ kind: "brand", brand: toom });
        await waitFor(() =>
            expect(sentMatch(fetch)).toEqual({
                counterparty: "Rewe Markt",
                domain: "toom.de",
            }),
        );
    });
});
