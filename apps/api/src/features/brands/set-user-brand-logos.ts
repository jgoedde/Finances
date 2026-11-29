import { brandLogosSwitchSchema } from "@finances/shared";
import { factory } from "#/http/factory.ts";
import { validate } from "#/http/validate.ts";
import { apiError } from "#/http/api-error.ts";
import {
    brandLogosStatus,
    saveUserSwitch,
} from "#/features/brands/brand-logos.ts";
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
        const before = await brandLogosStatus(db, brands, userId);
        if (enabled && !before.instanceEnabled) {
            return apiError(c, "brand_logos_disabled", 409);
        }
        await saveUserSwitch(db, userId, enabled);
        if (brands && enabled && !before.userEnabled) {
            runInBackground("Brand backfill", () =>
                backfillMatches(db, brands, userId),
            );
        }
        return c.json({ ...before, userEnabled: enabled });
    },
);
