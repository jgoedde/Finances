import { brandLogosSwitchSchema } from "@finances/shared";
import { factory } from "#/http/factory.ts";
import { validate } from "#/http/validate.ts";
import { apiError } from "#/http/api-error.ts";

/**
 * Admin-only: switches brand logos on or off for the instance. Switching on
 * needs the logo.dev keys; switching off always works.
 */
export const setInstanceBrandLogos = factory.createHandlers(
    validate("json", brandLogosSwitchSchema),
    async (c) => {
        const { enabled } = c.req.valid("json");
        const available = c.var.brandLogosAvailable;
        if (enabled && !available) {
            return apiError(c, "brand_logos_unavailable", 409);
        }
        await c.var.db
            .updateTable("instance_settings")
            .set({ brand_logos_enabled: enabled ? 1 : 0 })
            .execute();
        return c.json({ available, enabled });
    },
);
