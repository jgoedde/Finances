import {
    queryOptions,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import type { BrandLogosStatus } from "@finances/shared";
import { toast } from "sonner";
import { api, unwrap } from "#/api/api-client.ts";
import { apiErrorCode, apiErrorMessage } from "#/api/api-errors.ts";
import { m } from "#/paraglide/messages.js";

// The brand logo switches (ADR 0010: keys, instance, user) are online-only:
// nothing is queued. They show the new state right away and roll back when
// the server refuses.

export const brandStatusQuery = queryOptions({
    queryKey: ["brand-status"],
    queryFn: () => unwrap(api.brands.status.$get()),
});

/**
 * Whether logos show (and lookups run) for the user: all three switches on.
 */
export function brandLogosOn(
    status: BrandLogosStatus | null | undefined,
): boolean {
    return (
        status != null &&
        status.available &&
        status.instanceEnabled &&
        status.userEnabled
    );
}

/**
 * Key of the user's brand matches (`brandMatchesQuery` in `brand-logos.ts`).
 */
export const BRAND_MATCHES_KEY = ["brand-matches"];

/**
 * Opting in backfills the matches in the background, so they are fetched
 * once more after this long.
 */
const BACKFILL_REFETCH_MS = 10_000;

/**
 * Which brand logo switches apply to the signed-in user; `null` while
 * loading.
 */
export function useBrandLogosStatus() {
    return useQuery(brandStatusQuery).data ?? null;
}

/**
 * Opts the signed-in user in or out of brand logos.
 */
export function useSetUserBrandLogos() {
    const queryClient = useQueryClient();
    const { queryKey } = brandStatusQuery;
    return useMutation({
        mutationFn: (enabled: boolean) =>
            unwrap(api.brands.settings.$put({ json: { enabled } })),
        onMutate: async (enabled) => {
            await queryClient.cancelQueries({ queryKey });
            const previous = queryClient.getQueryData(queryKey);
            queryClient.setQueryData(
                queryKey,
                (status) => status && { ...status, userEnabled: enabled },
            );
            return { previous };
        },
        onError: (error, _enabled, context) => {
            queryClient.setQueryData(queryKey, context?.previous);
            toast.error(
                apiErrorMessage(apiErrorCode(error)) ??
                    m.settings_brand_logos_failed(),
            );
        },
        onSuccess: (_result, enabled) => {
            if (enabled) {
                setTimeout(
                    () =>
                        void queryClient.invalidateQueries({
                            queryKey: BRAND_MATCHES_KEY,
                        }),
                    BACKFILL_REFETCH_MS,
                );
            }
        },
        onSettled: () =>
            Promise.all([
                queryClient.invalidateQueries({ queryKey }),
                queryClient.invalidateQueries({ queryKey: BRAND_MATCHES_KEY }),
            ]),
    });
}

const instanceBrandLogosQuery = queryOptions({
    queryKey: ["admin-brand-logos"],
    queryFn: () => unwrap(api.admin["brand-logos"].$get()),
});

/**
 * Admin-only: the instance switch; `null` while loading.
 */
export function useInstanceBrandLogos() {
    return useQuery(instanceBrandLogosQuery).data ?? null;
}

/**
 * Admin-only: switches brand logos on or off for the instance.
 */
export function useSetInstanceBrandLogos() {
    const queryClient = useQueryClient();
    const { queryKey } = instanceBrandLogosQuery;
    return useMutation({
        mutationFn: (enabled: boolean) =>
            unwrap(api.admin["brand-logos"].$put({ json: { enabled } })),
        onMutate: async (enabled) => {
            await queryClient.cancelQueries({ queryKey });
            const previous = queryClient.getQueryData(queryKey);
            queryClient.setQueryData(
                queryKey,
                (instance) => instance && { ...instance, enabled },
            );
            return { previous };
        },
        onError: (error, _enabled, context) => {
            queryClient.setQueryData(queryKey, context?.previous);
            toast.error(
                apiErrorMessage(apiErrorCode(error)) ??
                    m.admin_brand_logos_failed(),
            );
        },
        onSettled: () =>
            Promise.all([
                queryClient.invalidateQueries({ queryKey }),
                queryClient.invalidateQueries({
                    queryKey: brandStatusQuery.queryKey,
                }),
            ]),
    });
}

/**
 * Records the user's brand for a counterparty (a candidate's domain, or
 * `null` for "no brand"). Online-only.
 */
export function useSetBrandMatch() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (json: { counterparty: string; domain: string | null }) =>
            unwrap(api.brands.matches.$put({ json })),
        onError: (error) => {
            toast.error(
                apiErrorMessage(apiErrorCode(error)) ?? m.brand_match_failed(),
            );
        },
        onSettled: () =>
            queryClient.invalidateQueries({ queryKey: BRAND_MATCHES_KEY }),
    });
}

/**
 * Looks up a counterparty's brand. A certain or empty result records the
 * match on the server, so the matches are refetched then; an `uncertain`
 * result is for the brand dialog (`chooseBrand`). Online-only.
 */
export function useLookUpBrand() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (counterparty: string) =>
            unwrap(api.brands.lookup.$post({ json: { counterparty } })),
        onSuccess: async (lookup) => {
            if (lookup.status === "matched" || lookup.status === "no_brand") {
                await queryClient.invalidateQueries({
                    queryKey: BRAND_MATCHES_KEY,
                });
            }
        },
    });
}
