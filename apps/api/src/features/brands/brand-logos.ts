import type { BrandLogosStatus } from "@finances/shared";
import type { DB } from "#/db/database.ts";
import type { BrandCache } from "#/features/brands/brand-cache.ts";

/**
 * Brand logos for an app instance with the logo.dev keys set: the cache in
 * front of the provider, the publishable key the browser loads candidate
 * logos with, and the users whose backfill is running.
 */
export interface Brands {
    cache: BrandCache;
    publishableKey: string;
    runningBackfills: Set<string>;
}

/**
 * The admin's switch as stored; it only takes effect while the keys are set.
 */
export async function isInstanceSwitchOn(db: DB): Promise<boolean> {
    const row = await db
        .selectFrom("instance_settings")
        .select("brand_logos_enabled")
        .executeTakeFirst();
    return row?.brand_logos_enabled === 1;
}

/**
 * Stores the admin's switch.
 */
export async function saveInstanceSwitch(db: DB, enabled: boolean) {
    await db
        .updateTable("instance_settings")
        .set({ brand_logos_enabled: enabled ? 1 : 0 })
        .execute();
}

/**
 * Stores `userId`'s opt-in.
 */
export async function saveUserSwitch(db: DB, userId: string, enabled: boolean) {
    const brandLogos = enabled ? 1 : 0;
    await db
        .insertInto("user_settings")
        .values({ user_id: userId, brand_logos: brandLogos })
        .onConflict((oc) =>
            oc.column("user_id").doUpdateSet({ brand_logos: brandLogos }),
        )
        .execute();
}

/**
 * The double opt-in (ADR 0010) for `userId`: keys, instance and user.
 */
export async function brandLogosStatus(
    db: DB,
    brands: Brands | null,
    userId: string,
): Promise<BrandLogosStatus> {
    const row = await db
        .selectFrom("user_settings")
        .select("brand_logos")
        .where("user_id", "=", userId)
        .executeTakeFirst();
    const available = brands !== null;
    return {
        available,
        instanceEnabled: available && (await isInstanceSwitchOn(db)),
        userEnabled: row?.brand_logos === 1,
        backfillRunning: brands?.runningBackfills.has(userId) ?? false,
    };
}

/**
 * The instance's `brands` while lookups may send `userId`'s counterparty
 * names to the provider (keys, instance and user switch on); `null`
 * otherwise.
 */
export async function brandsIfOn({
    db,
    brands,
    userId,
}: {
    db: DB;
    brands: Brands | null;
    userId: string;
}): Promise<Brands | null> {
    const status = await brandLogosStatus(db, brands, userId);
    return status.instanceEnabled && status.userEnabled ? brands : null;
}
