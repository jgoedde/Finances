import { type BrandLookup, brandLookupSchema } from "@finances/shared";
import { factory } from "#/http/factory.ts";
import { validate } from "#/http/validate.ts";
import { apiError } from "#/http/api-error.ts";
import { isBrandLogosOn } from "#/features/brands/brand-logos.ts";
import {
    certainCandidate,
    findMatch,
    saveMatch,
    withLogoUrls,
} from "#/features/brands/brand-matches.ts";

/**
 * Finds the brand of a counterparty (from the cache or the provider). A
 * certain candidate is recorded as the user's match and no candidates as
 * "no brand"; anything else is uncertain and records nothing. A match the
 * user already has is kept and returned, so the candidates can be offered
 * to change it. Refused while brand logos are off for the user.
 */
export const lookUpBrand = factory.createHandlers(
    validate("json", brandLookupSchema),
    async (c) => {
        const { db, brands, userId } = c.var;
        if (!brands || !(await isBrandLogosOn(db, true, userId))) {
            return apiError(c, "brand_logos_disabled", 409);
        }
        const { counterparty } = c.req.valid("json");

        const result = await brands.search(counterparty);
        if (result.status === "not_now") {
            return c.json<BrandLookup>({ status: "not_now" });
        }
        const candidates = withLogoUrls(
            result.candidates,
            brands.publishableKey,
        );

        let match = await findMatch(db, userId, counterparty);
        if (!match) {
            const certain = certainCandidate(counterparty, result.candidates);
            if (!certain && result.candidates.length > 0) {
                return c.json<BrandLookup>({ status: "uncertain", candidates });
            }
            match = await saveMatch(db, userId, counterparty, certain);
        }
        return c.json<BrandLookup>({
            status: match.brand ? "matched" : "no_brand",
            match,
            candidates,
        });
    },
);
