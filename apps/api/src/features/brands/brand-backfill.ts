import { counterpartyKey } from "@finances/shared";
import type { DB } from "#/db/database.ts";
import type { BrandCache } from "#/features/brands/brand-cache.ts";
import { isBrandLogosOn } from "#/features/brands/brand-logos.ts";
import { listMatches, resolveBrand } from "#/features/brands/brand-matches.ts";

/**
 * Lookups in flight at once; the provider's limiter throttles them further.
 */
const WORKERS = 5;

/**
 * Looks up the user's distinct counterparties that have no match yet
 * (`resolveBrand`), so certain matches and "no brand" are recorded while
 * uncertain ones stay unmatched until the user next saves with them. Logos
 * aren't downloaded (they are fetched when first shown). Stops when brand
 * logos are switched off for the user meanwhile.
 */
export async function backfillMatches(
    db: DB,
    brands: BrandCache,
    userId: string,
) {
    const matched = new Set(
        (await listMatches(db, userId)).map((it) => it.counterpartyKey),
    );
    const rows = await db
        .selectFrom("transactions")
        .select("counterparty")
        .distinct()
        .where("user_id", "=", userId)
        .execute();
    // Deduped in JS: SQLite's `lower()` isn't locale-aware.
    const pending = new Map<string, string>();
    for (const { counterparty } of rows) {
        const key = counterpartyKey(counterparty);
        if (key && !matched.has(key) && !pending.has(key)) {
            pending.set(key, counterparty);
        }
    }

    const queue = [...pending.values()];
    async function work() {
        for (
            let counterparty = queue.shift();
            counterparty !== undefined;
            counterparty = queue.shift()
        ) {
            if (!(await isBrandLogosOn(db, true, userId))) {
                return;
            }
            await resolveBrand(db, brands, userId, counterparty);
        }
    }
    await Promise.all(Array.from({ length: WORKERS }, work));
}
