import type { ListedBrandMatch } from "@finances/shared";
import { api } from "#/api/api-client.ts";
import { LOGO_CACHE_NAME } from "#/features/brands/logo-cache-name.ts";

/**
 * Where the API serves a matched brand's logo.
 */
export function logoPath(domain: string) {
    return api.brands.logos[":domain"].$path({ param: { domain } });
}

/**
 * Fetches the matched logos the service worker hasn't cached yet, one after
 * the other, so they show offline too. Only logos the server has stored:
 * warming must spend no logo.dev credits, so the others are downloaded when
 * first shown. Without a service worker there is no cache to fill.
 */
export async function warmLogoCache(matches: ListedBrandMatch[]) {
    if (typeof caches === "undefined" || !navigator.serviceWorker?.controller) {
        return;
    }
    const cache = await caches.open(LOGO_CACHE_NAME);
    for (const { brand, logoStored } of matches) {
        if (brand == null || !logoStored) {
            continue;
        }
        const path = logoPath(brand.domain);
        if (await cache.match(path)) {
            continue;
        }
        // A plain `fetch` rather than `api`: only a request the service
        // worker sees fills its cache, and the body isn't read. The service
        // worker stores successful responses; others are retried the next
        // time the matches load.
        await fetch(path, { credentials: "same-origin" }).catch(
            () => undefined,
        );
    }
}
