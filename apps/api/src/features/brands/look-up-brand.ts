import { type BrandLookup, brandLookupSchema } from "@finances/shared";
import { factory } from "#/http/factory.ts";
import { validate } from "#/http/validate.ts";
import { apiError } from "#/http/api-error.ts";
import { isBrandLogosOn } from "#/features/brands/brand-logos.ts";
import { resolveBrand, withLogoUrls } from "#/features/brands/brand-matches.ts";

/**
 * Resolves the brand of a counterparty (see `resolveBrand`). A match the
 * user already has comes with the candidates, so they can be offered to
 * change it. Refused while brand logos are off for the user.
 */
export const lookUpBrand = factory.createHandlers(
    validate("json", brandLookupSchema),
    async (c) => {
        const { db, brands, userId } = c.var;
        if (!brands || !(await isBrandLogosOn(db, true, userId))) {
            return apiError(c, "brand_logos_disabled", 409);
        }
        const { counterparty } = c.req.valid("json");

        const result = await resolveBrand(db, brands, userId, counterparty);
        switch (result.status) {
            case "not_now":
                return c.json<BrandLookup>({ status: "not_now" });
            case "uncertain":
                return c.json<BrandLookup>({
                    status: "uncertain",
                    candidates: withLogoUrls(
                        result.candidates,
                        brands.publishableKey,
                    ),
                });
            case "matched":
                return c.json<BrandLookup>({
                    status: result.match.brand ? "matched" : "no_brand",
                    match: result.match,
                    candidates: withLogoUrls(
                        result.candidates,
                        brands.publishableKey,
                    ),
                });
            default:
                throw new Error(
                    `unreachable error - type ${String(result satisfies never)}`,
                );
        }
    },
);
