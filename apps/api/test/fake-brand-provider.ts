import type {
    BrandCandidate,
    BrandProvider,
    Logo,
} from "#/features/brands/brand-provider.ts";

/**
 * A brand provider that answers from `brands` (keyed by the exact name it is
 * asked for) and `logos` (keyed by domain) and records every call. Set
 * `notNow` to make it answer "not now", like a rate-limited logo.dev.
 */
export function fakeBrandProvider({
    brands = {},
    logos = {},
}: {
    brands?: Record<string, BrandCandidate[]>;
    logos?: Record<string, Logo>;
} = {}) {
    const calls = { search: [] as string[], downloadLogo: [] as string[] };
    const provider: BrandProvider & {
        calls: typeof calls;
        notNow: boolean;
    } = {
        calls,
        notNow: false,
        search(name) {
            calls.search.push(name);
            return Promise.resolve(
                provider.notNow
                    ? { status: "not_now" }
                    : { status: "ok", candidates: brands[name] ?? [] },
            );
        },
        downloadLogo(domain) {
            calls.downloadLogo.push(domain);
            const logo = logos[domain];
            return Promise.resolve(
                provider.notNow
                    ? { status: "not_now" }
                    : logo
                      ? { status: "ok", logo }
                      : { status: "not_found" },
            );
        },
    };
    return provider;
}
