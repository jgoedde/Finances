import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { BrandLogosStatus } from "@finances/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "#/api/query-client.ts";
import { BrandLogosCard } from "#/features/brands/brand-logos-card.tsx";
import { InstanceBrandLogosCard } from "#/features/brands/instance-brand-logos-card.tsx";

const status: BrandLogosStatus = {
    available: true,
    instanceEnabled: true,
    userEnabled: false,
    backfillRunning: false,
};

/**
 * Answers GETs with `get`, and other requests with what `write` returns
 * (pending until the test resolves it, when `write` returns a promise).
 */
function fakeServer(
    get: unknown,
    write: () => Promise<Response> = () =>
        Promise.resolve(new Response(JSON.stringify(get))),
) {
    const fetch = vi.fn((_url: string, init?: RequestInit) =>
        init?.method && init.method !== "GET"
            ? write()
            : Promise.resolve(new Response(JSON.stringify(get))),
    );
    vi.stubGlobal("fetch", fetch);
    return fetch;
}

function renderWithClient(ui: React.ReactNode) {
    render(
        <QueryClientProvider client={createQueryClient(() => undefined)}>
            {ui}
        </QueryClientProvider>,
    );
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("BrandLogosCard", () => {
    it("offers the switch when the instance has brand logos on", async () => {
        fakeServer(status);
        renderWithClient(<BrandLogosCard />);

        expect(
            await screen.findByRole("switch", { name: "Markenlogos" }),
        ).not.toBeChecked();
        expect(
            screen.getByRole("link", { name: "Logos provided by Logo.dev" }),
        ).toHaveAttribute("href", "https://logo.dev");
    });

    it("stays hidden while the instance has brand logos off", async () => {
        const fetch = fakeServer({ ...status, instanceEnabled: false });
        renderWithClient(<BrandLogosCard />);

        await waitFor(() => expect(fetch).toHaveBeenCalled());
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    });

    it("shows the opt-in before the server confirms it", async () => {
        const fetch = fakeServer(status, () => new Promise(() => undefined));
        renderWithClient(<BrandLogosCard />);

        fireEvent.click(
            await screen.findByRole("switch", { name: "Markenlogos" }),
        );

        await waitFor(() => expect(screen.getByRole("switch")).toBeChecked());
        expect(fetch).toHaveBeenCalledWith(
            "/api/brands/settings",
            expect.objectContaining({
                method: "PUT",
                body: JSON.stringify({ enabled: true }),
            }),
        );
    });

    it("refreshes the matches the opt-in backfills", async () => {
        fakeServer(status);
        const queryClient = createQueryClient(() => undefined);
        queryClient.setQueryData(["brand-matches"], []);
        render(
            <QueryClientProvider client={queryClient}>
                <BrandLogosCard />
            </QueryClientProvider>,
        );

        fireEvent.click(
            await screen.findByRole("switch", { name: "Markenlogos" }),
        );

        await waitFor(() =>
            expect(
                queryClient.getQueryState(["brand-matches"])?.isInvalidated,
            ).toBe(true),
        );
    });

    it("switches back when the server refuses the opt-in", async () => {
        let refuse: (response: Response) => void = () => undefined;
        fakeServer(
            status,
            () =>
                new Promise((resolve) => {
                    refuse = resolve;
                }),
        );
        renderWithClient(<BrandLogosCard />);

        fireEvent.click(
            await screen.findByRole("switch", { name: "Markenlogos" }),
        );
        await waitFor(() => expect(screen.getByRole("switch")).toBeChecked());
        refuse(
            new Response(JSON.stringify({ error: "brand_logos_disabled" }), {
                status: 409,
            }),
        );

        await waitFor(() =>
            expect(screen.getByRole("switch")).not.toBeChecked(),
        );
    });
});

describe("InstanceBrandLogosCard", () => {
    it("offers the instance switch when the keys are set", async () => {
        fakeServer({ available: true, enabled: true });
        renderWithClient(<InstanceBrandLogosCard />);

        expect(
            await screen.findByRole("switch", { name: "Markenlogos" }),
        ).toBeChecked();
    });

    it("stays hidden without the keys", async () => {
        const fetch = fakeServer({ available: false, enabled: true });
        renderWithClient(<InstanceBrandLogosCard />);

        await waitFor(() => expect(fetch).toHaveBeenCalled());
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    });

    it("shows the new instance state before the server confirms it", async () => {
        const fetch = fakeServer(
            { available: true, enabled: true },
            () => new Promise(() => undefined),
        );
        renderWithClient(<InstanceBrandLogosCard />);

        fireEvent.click(
            await screen.findByRole("switch", { name: "Markenlogos" }),
        );

        await waitFor(() =>
            expect(screen.getByRole("switch")).not.toBeChecked(),
        );
        expect(fetch).toHaveBeenCalledWith(
            "/api/admin/brand-logos",
            expect.objectContaining({
                method: "PUT",
                body: JSON.stringify({ enabled: false }),
            }),
        );
    });
});
