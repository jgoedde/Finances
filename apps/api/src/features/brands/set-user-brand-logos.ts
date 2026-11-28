import { brandLogosSwitchSchema } from "@finances/shared";
import { factory } from "#/http/factory.ts";
import { validate } from "#/http/validate.ts";
import { apiError } from "#/http/api-error.ts";
import { brandLogosStatus } from "#/features/brands/brand-logos.ts";

/**
 * Opts the signed-in user in or out of brand logos. Opting in needs the
 * feature to be on for the instance; opting out always works.
 */
export const setUserBrandLogos = factory.createHandlers(
    validate("json", brandLogosSwitchSchema),
    async (c) => {
        const { db, brandLogosAvailable, userId } = c.var;
        const { enabled } = c.req.valid("json");
        const before = await brandLogosStatus(db, brandLogosAvailable, userId);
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
        return c.json({ ...before, userEnabled: enabled });
    },
);
