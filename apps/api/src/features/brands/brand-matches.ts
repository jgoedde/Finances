import {
    type BrandCandidate,
    type BrandMatch,
    type ListedBrandMatch,
    counterpartyKey,
} from "@finances/shared";
import type { DB } from "#/db/database.ts";
import type { BrandMatchesTable } from "#/db/schema.ts";
import type { BrandCandidate as ProviderCandidate } from "#/features/brands/brand-provider.ts";
import type { BrandCache } from "#/features/brands/brand-cache.ts";

/**
 * Candidate logos are shown at up to 112 px; `retina` doubles that.
 */
const CANDIDATE_LOGO_SIZE = 112;

/**
 * The candidate that certainly is the counterparty's brand: the only one
 * whose normalized name equals the counterparty's. `null` when none or
 * several do.
 */
function certainCandidate(
    counterparty: string,
    candidates: ProviderCandidate[],
): ProviderCandidate | null {
    const key = counterpartyKey(counterparty);
    const exact = candidates.filter((it) => counterpartyKey(it.name) === key);
    return exact.length === 1 ? exact[0]! : null;
}

/**
 * The candidates with logo URLs on logo.dev's CDN, which the browser loads
 * with the publishable key.
 */
export function withLogoUrls(
    candidates: ProviderCandidate[],
    publishableKey: string,
): BrandCandidate[] {
    return candidates.map(({ name, domain }) => {
        const url = new URL(`https://img.logo.dev/${domain}`);
        url.searchParams.set("token", publishableKey);
        url.searchParams.set("size", String(CANDIDATE_LOGO_SIZE));
        url.searchParams.set("retina", "true");
        url.searchParams.set("format", "webp");
        url.searchParams.set("fallback", "404");
        return { name, domain, logoUrl: url.href };
    });
}

function toBrandMatch(
    row: Pick<
        BrandMatchesTable,
        "counterparty_key" | "brand_domain" | "brand_name"
    >,
): BrandMatch {
    return {
        counterpartyKey: row.counterparty_key,
        brand:
            row.brand_domain !== null && row.brand_name !== null
                ? { name: row.brand_name, domain: row.brand_domain }
                : null,
    };
}

const MATCH_COLUMNS = [
    "counterparty_key",
    "brand_domain",
    "brand_name",
] as const;

export async function listMatches(db: DB, userId: string) {
    const rows = await db
        .selectFrom("brand_matches")
        .select(MATCH_COLUMNS)
        .where("user_id", "=", userId)
        .orderBy("counterparty_key")
        .execute();
    return rows.map(toBrandMatch);
}

/**
 * The user's matches with whether each logo is stored (`brands` is `null`
 * without a provider: then none is). Downloads nothing.
 */
export async function listMatchesWithLogos(
    db: DB,
    brands: BrandCache | null,
    userId: string,
): Promise<ListedBrandMatch[]> {
    const matches = await listMatches(db, userId);
    return Promise.all(
        matches.map(async (match) => ({
            ...match,
            logoStored:
                brands !== null &&
                match.brand !== null &&
                (await brands.hasLogo(match.brand.domain)),
        })),
    );
}

/**
 * The user's match for a counterparty, or `null` if they have none yet.
 */
async function findMatch(
    db: DB,
    userId: string,
    counterparty: string,
): Promise<BrandMatch | null> {
    const row = await db
        .selectFrom("brand_matches")
        .select(MATCH_COLUMNS)
        .where("user_id", "=", userId)
        .where("counterparty_key", "=", counterpartyKey(counterparty))
        .executeTakeFirst();
    return row ? toBrandMatch(row) : null;
}

/**
 * Whether the user matched any counterparty to the brand with `domain`.
 */
export async function hasMatchedBrand(
    db: DB,
    userId: string,
    domain: string,
): Promise<boolean> {
    const row = await db
        .selectFrom("brand_matches")
        .select("counterparty_key")
        .where("user_id", "=", userId)
        .where("brand_domain", "=", domain)
        .executeTakeFirst();
    return row !== undefined;
}

/**
 * Records (or replaces) the user's match for a counterparty; `brand: null`
 * is "no brand".
 */
export async function saveMatch(
    db: DB,
    userId: string,
    counterparty: string,
    brand: ProviderCandidate | null,
): Promise<BrandMatch> {
    const columns = {
        brand_domain: brand?.domain ?? null,
        brand_name: brand?.name ?? null,
    };
    const row = await db
        .insertInto("brand_matches")
        .values({
            user_id: userId,
            counterparty_key: counterpartyKey(counterparty),
            ...columns,
        })
        .onConflict((oc) =>
            oc.columns(["user_id", "counterparty_key"]).doUpdateSet(columns),
        )
        .returning(MATCH_COLUMNS)
        .executeTakeFirstOrThrow();
    return toBrandMatch(row);
}

/**
 * Records the user's match for a counterparty unless they already have one
 * (say, chosen meanwhile), and returns the match they have afterwards.
 */
async function recordFirstMatch(
    db: DB,
    userId: string,
    counterparty: string,
    brand: ProviderCandidate | null,
): Promise<BrandMatch> {
    await db
        .insertInto("brand_matches")
        .values({
            user_id: userId,
            counterparty_key: counterpartyKey(counterparty),
            brand_domain: brand?.domain ?? null,
            brand_name: brand?.name ?? null,
        })
        .onConflict((oc) =>
            oc.columns(["user_id", "counterparty_key"]).doNothing(),
        )
        .execute();
    return (await findMatch(db, userId, counterparty))!;
}

/**
 * `matched` covers "no brand" too (`match.brand` is `null`).
 */
type BrandResolution =
    | { status: "not_now" }
    | { status: "uncertain"; candidates: ProviderCandidate[] }
    | {
          status: "matched";
          match: BrandMatch;
          candidates: ProviderCandidate[];
      };

/**
 * Finds the brand of a counterparty (from the cache or the provider). A
 * certain candidate is recorded as the user's match and no candidates as
 * "no brand"; anything else is uncertain and records nothing. A match the
 * user already has is kept and returned.
 */
export async function resolveBrand(
    db: DB,
    brands: BrandCache,
    userId: string,
    counterparty: string,
): Promise<BrandResolution> {
    const result = await brands.search(counterparty);
    if (result.status === "not_now") {
        return result;
    }
    const { candidates } = result;
    let match = await findMatch(db, userId, counterparty);
    if (!match) {
        const certain = certainCandidate(counterparty, candidates);
        if (!certain && candidates.length > 0) {
            return { status: "uncertain", candidates };
        }
        match = await recordFirstMatch(db, userId, counterparty, certain);
    }
    return { status: "matched", match, candidates };
}
