import { counterpartyKey } from "@finances/shared";
import type { DB } from "#/db/database.ts";
import { type Brands, brandsIfOn } from "#/features/brands/brand-logos.ts";
import { listMatches, resolveBrand } from "#/features/brands/brand-matches.ts";
import type { RunInBackground } from "#/http/background.ts";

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
async function backfillMatches(db: DB, brands: Brands, userId: string) {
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
            if (!(await brandsIfOn({ db, brands, userId }))) {
                return;
            }
            await resolveBrand(db, brands.cache, userId, counterparty);
        }
    }
    await Promise.all(Array.from({ length: WORKERS }, work));
}

/**
 * Starts the backfill of `userId`'s counterparties in the background unless
 * one is running already; `brands.runningBackfills` holds the user until it
 * ends (also when it fails).
 */
export function startBackfill(
    db: DB,
    brands: Brands,
    userId: string,
    runInBackground: RunInBackground,
) {
    if (brands.runningBackfills.has(userId)) {
        return;
    }
    brands.runningBackfills.add(userId);
    runInBackground("Brand backfill", () =>
        backfillMatches(db, brands, userId).finally(() =>
            brands.runningBackfills.delete(userId),
        ),
    );
}
