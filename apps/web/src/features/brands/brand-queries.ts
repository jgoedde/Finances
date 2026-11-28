import {
    queryOptions,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { api, unwrap } from "#/api/api-client.ts";
import { apiErrorCode, apiErrorMessage } from "#/api/api-errors.ts";
import { m } from "#/paraglide/messages.js";

// The brand logo switches (ADR 0010: keys, instance, user) are online-only:
// nothing is queued. They show the new state right away and roll back when
// the server refuses.

const brandStatusQuery = queryOptions({
    queryKey: ["brand-status"],
    queryFn: () => unwrap(api.brands.status.$get()),
});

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
        onSettled: () => queryClient.invalidateQueries({ queryKey }),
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
