import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { TransactionForm } from "#/features/transactions/components/form/transaction-form.tsx";
import type { TransactionFormSubmitData } from "#/features/transactions/components/form/transaction-form-model.ts";
import { z } from "zod";
import { nanoid } from "nanoid";
import { toast } from "sonner";
import { useSaveTransaction } from "#/features/transactions/transaction-mutations.ts";
import { syncLaterHint } from "#/features/sync/connectivity.ts";
import { useCurrentLocation } from "#/features/transactions/device-location.ts";
import { useOfferFixedCostSuggestion } from "#/features/fixed-costs/fixed-cost-suggestion.ts";
import { useAskForBrand } from "#/features/brands/brand-ask.ts";
import { m } from "#/paraglide/messages.js";

const prefilledSchema = z.object({
    vendor: z.string().nonempty().optional().catch(undefined),
    amount: z.number().optional().catch(undefined),
});

export const Route = createFileRoute("/_authed/_shell/_transactions/new")({
    staticData: { detail: true },
    head: () => ({
        meta: [{ title: m.page_title({ page: m.transaction_new() }) }],
    }),
    component: RouteComponent,
    validateSearch: prefilledSchema,
});

const now = new Date();

function RouteComponent() {
    const { vendor, amount } = Route.useSearch();
    const navigate = useNavigate();
    const saveTransaction = useSaveTransaction();
    const deviceLocation = useCurrentLocation();
    const offerFixedCostSuggestion = useOfferFixedCostSuggestion();
    const askForBrand = useAskForBrand();

    const onTransactionFormSubmit = (data: TransactionFormSubmitData) => {
        // Saved locally right away; sent now or once back online. A split
        // shares counterparty, date and kind; a split expense's parts are
        // attached to the remainder, the main expense, while a split income
        // becomes unlinked incomes. The queue runs in order, so the main
        // expense reaches the server before its parts.
        const common = {
            date: data.date.getTime(),
            kind: data.kind,
            currency: "EUR",
            counterparty: data.counterparty,
            exceptional: data.isExceptional,
            // Whatever is known by now; saving never waits for it.
            location: deviceLocation,
            mainExpenseId: null,
        } as const;
        const main = {
            id: nanoid(8),
            ...common,
            categoryId: data.categoryId,
            amount: data.amount,
            description: data.description,
        };
        saveTransaction.mutate(main);
        for (const part of data.parts) {
            saveTransaction.mutate({
                id: nanoid(8),
                ...common,
                ...part,
                mainExpenseId: data.kind === "expense" ? main.id : null,
            });
        }

        void navigate({ to: "/transactions" });
        toast.success(
            `${savedMessage(data, 1 + data.parts.length)}${syncLaterHint()}`,
        );
        // Split parts are other purchases; only the main one can recur. The
        // suggestion waits for the brand dialog, if one opens.
        void askForBrand(main.counterparty).then(() =>
            offerFixedCostSuggestion(main),
        );
    };

    return (
        <TransactionForm
            canSplit
            onSubmit={onTransactionFormSubmit}
            title={m.transaction_new()}
            initialValues={{
                counterparty: vendor ?? "",
                description: "",
                date: now,
                kind: "expense",
                isExceptional: false,
                predict: true,
                amount,
                categoryId: undefined,
            }}
        />
    );
}

function savedMessage(
    { kind, counterparty }: TransactionFormSubmitData,
    count: number,
): string {
    if (count > 1) {
        return kind === "income"
            ? m.transaction_incomes_saved({ count, name: counterparty })
            : m.transaction_expenses_saved({ count, name: counterparty });
    }
    return kind === "income"
        ? m.transaction_income_saved({ name: counterparty })
        : m.transaction_expense_saved({ name: counterparty });
}
