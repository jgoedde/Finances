import { brandLogosSwitchSchema } from "@finances/shared";
import { factory } from "#/http/factory.ts";
import { validate } from "#/http/validate.ts";
import { apiError } from "#/http/api-error.ts";
import { brandLogosStatus } from "#/features/brands/brand-logos.ts";
import { backfillMatches } from "#/features/brands/brand-backfill.ts";

/**
 * Opts the signed-in user in or out of brand logos. Opting in needs the
 * feature to be on for the instance; opting out always works. Opting in
 * starts the backfill of the user's existing counterparties in the
 * background, so the response doesn't wait for it.
 */
export const setUserBrandLogos = factory.createHandlers(
    validate("json", brandLogosSwitchSchema),
    async (c) => {
        const { db, brands, userId, runInBackground } = c.var;
        const { enabled } = c.req.valid("json");
        const before = await brandLogosStatus(db, brands !== null, userId);
        if (enabled && !before.instanceEnabled) {
            return apiError(c, "brand_logos_disabled", 409);
        }
        const brandLogos = enabled ? 1 : 0;
        await db
            .insertInto("user_settings")
            .values({ user_id: userId, brand_logos: brandLogos })
            .onConflict((oc) =>
                oc.column("user_id").doUpdateSet({ brand_logos: brandLogos }),
            )
            .execute();
        if (brands && enabled && !before.userEnabled) {
            runInBackground("Brand backfill", () =>
                backfillMatches(db, brands, userId),
            );
        }
        return c.json({ ...before, userEnabled: enabled });
    },
);
