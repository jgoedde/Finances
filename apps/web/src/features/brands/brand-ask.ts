import { onlineManager, useQueryClient } from "@tanstack/react-query";
import { counterpartyKey } from "@finances/shared";
import { toast } from "sonner";
import { apiErrorCode, apiErrorMessage } from "#/api/api-errors.ts";
import { chooseBrand } from "#/features/brands/brand-dialog.tsx";
import { brandMatchesQuery } from "#/features/brands/brand-logos.ts";
import {
    brandLogosOn,
    brandStatusQuery,
    useLookUpBrand,
} from "#/features/brands/brand-queries.ts";
import { m } from "#/paraglide/messages.js";

/**
 * After a new transaction is saved: looks up its counterparty's brand unless
 * it is matched already, and asks the user in the brand dialog when the
 * lookup isn't certain. Online only, with brand logos on; resolves once the
 * dialog closed (right away when none opens) and never rejects.
 */
export function useAskForBrand(): (counterparty: string) => Promise<void> {
    const queryClient = useQueryClient();
    const lookUp = useLookUpBrand();

    async function ask(counterparty: string) {
        if (!onlineManager.isOnline()) {
            return;
        }
        const status = await queryClient.query({
            ...brandStatusQuery,
            staleTime: "static",
        });
        if (!brandLogosOn(status)) {
            return;
        }
        const matches = await queryClient.query({
            ...brandMatchesQuery,
            staleTime: "static",
        });
        const key = counterpartyKey(counterparty);
        if (matches.some((match) => match.counterpartyKey === key)) {
            return;
        }
        const lookup = await lookUp.mutateAsync(counterparty);
        if (lookup.status === "uncertain") {
            await chooseBrand({ counterparty, candidates: lookup.candidates });
        }
    }

    // Only a missed question if it fails.
    return (counterparty) => ask(counterparty).catch(() => undefined);
}

/**
 * From the transaction's logo: looks up the counterparty's candidates and
 * opens the brand dialog to change its match. Online only.
 */
export function useChangeBrand(): (counterparty: string) => void {
    const lookUp = useLookUpBrand();

    async function change(counterparty: string) {
        const lookup = await lookUp.mutateAsync(counterparty);
        if (lookup.status === "not_now") {
            toast.error(m.api_error_brand_lookup_unavailable());
            return;
        }
        await chooseBrand({ counterparty, candidates: lookup.candidates });
    }

    return (counterparty) => {
        change(counterparty).catch((error: unknown) => {
            toast.error(
                apiErrorMessage(apiErrorCode(error)) ??
                    m.api_error_brand_lookup_unavailable(),
            );
        });
    };
}
