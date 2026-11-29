import { type BrandLookup, brandLookupSchema } from "@finances/shared";
import { factory } from "#/http/factory.ts";
import { validate } from "#/http/validate.ts";
import { apiError } from "#/http/api-error.ts";
import { brandsIfOn } from "#/features/brands/brand-logos.ts";
import { resolveBrand, withLogoUrls } from "#/features/brands/brand-matches.ts";

/**
 * Resolves the brand of a counterparty (see `resolveBrand`). A match the
 * user already has comes with the candidates, so they can be offered to
 * change it. Refused while brand logos are off for the user.
 */
export const lookUpBrand = factory.createHandlers(
    validate("json", brandLookupSchema),
    async (c) => {
        const { db, userId } = c.var;
        const brands = await brandsIfOn(c.var);
        if (!brands) {
            return apiError(c, "brand_logos_disabled", 409);
        }
        const { counterparty } = c.req.valid("json");

        const result = await resolveBrand(
            db,
            brands.cache,
            userId,
            counterparty,
        );
        if (result.status === "not_now") {
            return c.json({ status: "not_now" } satisfies BrandLookup);
        }
        const candidates = withLogoUrls(
            result.candidates,
            brands.publishableKey,
        );
        switch (result.status) {
            case "uncertain":
                return c.json({
                    status: "uncertain",
                    candidates,
                } satisfies BrandLookup);
            case "matched":
                return c.json({
                    status: result.match.brand ? "matched" : "no_brand",
                    match: result.match,
                    candidates,
                } satisfies BrandLookup);
            default:
                throw new Error(
                    `unreachable error - type ${String(result satisfies never)}`,
                );
        }
    },
);
