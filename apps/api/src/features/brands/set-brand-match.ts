import { brandMatchSchema } from "@finances/shared";
import { factory } from "#/http/factory.ts";
import { validate } from "#/http/validate.ts";
import { apiError } from "#/http/api-error.ts";
import { brandsIfOn } from "#/features/brands/brand-logos.ts";
import { saveMatch } from "#/features/brands/brand-matches.ts";

/**
 * Sets or replaces the user's match for a counterparty: a domain from its
 * lookup's candidates, or `null` for "no brand". Refused while brand logos
 * are off for the user.
 */
export const setBrandMatch = factory.createHandlers(
    validate("json", brandMatchSchema),
    async (c) => {
        const { db, userId } = c.var;
        const brands = await brandsIfOn(c.var);
        if (!brands) {
            return apiError(c, "brand_logos_disabled", 409);
        }
        const { counterparty, domain } = c.req.valid("json");
        if (domain === null) {
            return c.json(await saveMatch(db, userId, counterparty, null));
        }

        // The candidates are cached by the lookup that offered them.
        const result = await brands.cache.search(counterparty);
        if (result.status === "not_now") {
            return apiError(c, "brand_lookup_unavailable", 503);
        }
        const brand = result.candidates.find((it) => it.domain === domain);
        if (!brand) {
            return apiError(c, "unknown_brand", 422);
        }
        return c.json(await saveMatch(db, userId, counterparty, brand));
    },
);
