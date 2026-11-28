import type { BrandLogosStatus } from "@finances/shared";
import type { DB } from "#/db/database.ts";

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
 * The double opt-in (ADR 0010) for `userId`: keys, instance and user.
 */
export async function brandLogosStatus(
    db: DB,
    available: boolean,
    userId: string,
): Promise<BrandLogosStatus> {
    const row = await db
        .selectFrom("user_settings")
        .select("brand_logos")
        .where("user_id", "=", userId)
        .executeTakeFirst();
    return {
        available,
        instanceEnabled: available && (await isInstanceSwitchOn(db)),
        userEnabled: row?.brand_logos === 1,
    };
}

/**
 * Whether lookups may send `userId`'s counterparty names to the provider.
 */
export async function isBrandLogosOn(
    db: DB,
    available: boolean,
    userId: string,
): Promise<boolean> {
    const status = await brandLogosStatus(db, available, userId);
    return status.instanceEnabled && status.userEnabled;
}
