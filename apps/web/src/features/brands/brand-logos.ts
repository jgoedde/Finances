import { queryOptions, useQuery } from "@tanstack/react-query";
import { type BrandMatch, counterpartyKey } from "@finances/shared";
import { api, unwrap } from "#/api/api-client.ts";
import { useBrandLogosStatus } from "#/features/brands/brand-queries.ts";

/**
 * The service worker's runtime cache for logos (`vite.config.ts`).
 */
const LOGO_CACHE = "brand-logos";

function logoPath(domain: string) {
    return api.brands.logos[":domain"].$path({ param: { domain } });
}

/**
 * Fetches the matched logos the service worker hasn't cached yet, one after
 * the other, so they show offline too. Without a service worker there is no
 * cache to fill.
 */
async function warmLogoCache(matches: BrandMatch[]) {
    if (typeof caches === "undefined" || !navigator.serviceWorker?.controller) {
        return;
    }
    const cache = await caches.open(LOGO_CACHE);
    for (const { brand } of matches) {
        if (brand == null) {
            continue;
        }
        const path = logoPath(brand.domain);
        if (await cache.match(path)) {
            continue;
        }
        // The service worker stores successful responses; others are retried
        // the next time the matches load.
        await fetch(path, { credentials: "same-origin" }).catch(
            () => undefined,
        );
    }
}

const brandMatchesQuery = queryOptions({
    queryKey: ["brand-matches"],
    queryFn: async () => {
        const matches = await unwrap(api.brands.matches.$get());
        void warmLogoCache(matches);
        return matches;
    },
});

function byCounterpartyKey(matches: BrandMatch[]) {
    return new Map(matches.map((match) => [match.counterpartyKey, match]));
}

/**
 * The logo of the counterparty's matched brand; `null` while loading, without
 * a match, for "no brand" and while brand logos are off for the user.
 */
export function useBrandLogo(
    counterparty: string,
): { name: string; src: string } | null {
    const status = useBrandLogosStatus();
    const enabled =
        status != null &&
        status.available &&
        status.instanceEnabled &&
        status.userEnabled;
    const matches = useQuery({
        ...brandMatchesQuery,
        enabled,
        select: byCounterpartyKey,
    }).data;
    const brand = matches?.get(counterpartyKey(counterparty))?.brand;

    if (!enabled || brand == null) {
        return null;
    }
    return { name: brand.name, src: logoPath(brand.domain) };
}
