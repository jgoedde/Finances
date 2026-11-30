import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import {
    createMemoryHistory,
    createRouter,
    RouterProvider,
} from "@tanstack/react-router";
import type {
    BrandLookup,
    BrandLogosStatus,
    Category,
    FixedCostSuggestion,
    Transaction,
} from "@finances/shared";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "#/api/query-client.ts";
import { sessionQuery } from "#/auth/auth-client.ts";
import { registerTransactionMutations } from "#/features/transactions/transaction-mutations.ts";
import { routeTree } from "#/routeTree.gen.ts";

const groceries: Category = {
    id: "groceries",
    name: "Lebensmittel",
    color: "#81c784",
    iconName: "shopping-cart",
    kind: "expense",
    fallback: false,
};

const status: BrandLogosStatus = {
    available: true,
    instanceEnabled: true,
    userEnabled: true,
    backfillRunning: false,
};

const uncertain: BrandLookup = {
    status: "uncertain",
    candidates: [
        {
            name: "REWE",
            domain: "rewe.de",
            logoUrl: "https://img.logo.dev/rewe.de",
        },
    ],
};

const suggestion: FixedCostSuggestion = {
    counterparty: "Rewe",
    amount: 12,
    interval: "monthly",
    startDate: "2026-12-28",
};

const groceryRun: Transaction = {
    id: "run",
    kind: "expense",
    amount: 12,
    currency: "EUR",
    counterparty: "Rewe",
    description: null,
    date: new Date(2026, 10, 20, 18).getTime(),
    categoryId: "groceries",
    exceptional: false,
    location: null,
    mainExpenseId: null,
};

/**
 * Renders the app at `url`. Requests to the paths in `api` get that JSON
 * (PUTs of transactions echo nothing); the others never answer. Returns the
 * paths requested so far.
 */
function renderApp(url: string, api: Record<string, unknown>) {
    const requested: string[] = [];
    vi.stubGlobal(
        "fetch",
        vi.fn((input: string) => {
            const path = new URL(input, "http://localhost").pathname;
            requested.push(path);
            if (path.startsWith("/api/transactions/")) {
                return Promise.resolve(new Response(null, { status: 204 }));
            }
            return path in api
                ? Promise.resolve(new Response(JSON.stringify(api[path])))
                : new Promise(() => undefined);
        }),
    );
    const queryClient = createQueryClient(() => undefined);
    registerTransactionMutations(queryClient, {
        onUnauthorized: () => undefined,
    });
    queryClient.setQueryData(sessionQuery.queryKey, () => ({
        id: "u1",
        username: "julian",
        role: null,
    }));
    queryClient.setQueryData(["categories"], [groceries]);
    queryClient.setQueryData(["transactions", "detail", "run"], groceryRun);
    const router = createRouter({
        routeTree,
        context: { queryClient },
        history: createMemoryHistory({ initialEntries: [url] }),
    });
    render(
        <QueryClientProvider client={queryClient}>
            <RouterProvider router={router} />
        </QueryClientProvider>,
    );
    return requested;
}

const api = {
    "/api/brands/status": status,
    "/api/brands/matches": [],
    "/api/brands/lookup": uncertain,
    "/api/insights/fixed-cost-suggestion": suggestion,
    "/api/transactions": [groceryRun],
};

async function saveNewGroceryRun() {
    fireEvent.click(
        await screen.findByRole(
            "button",
            { name: /Lebensmittel/ },
            { timeout: 10_000 },
        ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
}

beforeAll(() => {
    Element.prototype.scrollTo = () => undefined;
    window.scrollTo = () => undefined;
    globalThis.ResizeObserver ??= class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
});

afterEach(() => {
    vi.unstubAllGlobals();
    onlineManager.setOnline(true);
});

// The whole app renders, and a route's first load is slow.
describe("asking for a brand", { timeout: 15_000 }, () => {
    it("asks after saving a new transaction, before offering a fixed cost", async () => {
        const requested = renderApp("/new?vendor=Rewe&amount=12", api);

        await saveNewGroceryRun();

        expect(
            await screen.findByRole("dialog", { name: /Rewe/ }),
        ).toBeInTheDocument();
        expect(requested).not.toContain("/api/insights/fixed-cost-suggestion");

        fireEvent.click(screen.getByRole("button", { name: "Später" }));

        expect(
            await screen.findByText("Wiederkehrende Zahlung erkannt"),
        ).toBeInTheDocument();
    });

    it("doesn't ask offline", async () => {
        const requested = renderApp("/new?vendor=Rewe&amount=12", api);
        await screen.findByRole(
            "button",
            { name: /Lebensmittel/ },
            {
                timeout: 10_000,
            },
        );
        onlineManager.setOnline(false);

        await saveNewGroceryRun();

        expect(
            await screen.findByText(/Ausgabe bei Rewe gespeichert/),
        ).toBeInTheDocument();
        expect(requested).not.toContain("/api/brands/lookup");
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        // Lets the queued save through before the fake server goes away.
        onlineManager.setOnline(true);
        await waitFor(() =>
            expect(
                requested.some((path) => path.startsWith("/api/transactions/")),
            ).toBe(true),
        );
    });

    it("opens the dialog from a list row's avatar without opening the form", async () => {
        const requested = renderApp("/transactions?month=2026-11", api);

        // The fake API answers every month with the run.
        const [avatar] = await screen.findAllByRole(
            "button",
            { name: /Logo für „Rewe“/ },
            { timeout: 10_000 },
        );
        fireEvent.click(avatar!);

        expect(
            await screen.findByRole("dialog", { name: /Rewe/ }),
        ).toBeInTheDocument();
        expect(requested).toContain("/api/brands/lookup");
        expect(
            screen.queryByRole("button", { name: "Speichern" }),
        ).not.toBeInTheDocument();
    });

    it("leaves a list row's avatar to the row offline", async () => {
        renderApp("/transactions?month=2026-11", api);
        await screen.findAllByRole(
            "button",
            { name: /Logo für „Rewe“/ },
            { timeout: 10_000 },
        );

        onlineManager.setOnline(false);

        await waitFor(() =>
            expect(
                screen.queryByRole("button", { name: /Logo für „Rewe“/ }),
            ).not.toBeInTheDocument(),
        );
    });
});
