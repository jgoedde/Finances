import { z } from "zod";
import { factory } from "#/http/factory.ts";
import { validate } from "#/http/validate.ts";
import { apiError } from "#/http/api-error.ts";
import { isBrandLogosOn } from "#/features/brands/brand-logos.ts";
import { hasMatchedBrand } from "#/features/brands/brand-matches.ts";

/**
 * A logo never changes under its URL (one domain, one stored file).
 */
const LOGO_CACHE_CONTROL = "private, max-age=31536000, immutable";

/**
 * A brand without a logo may get one later.
 */
const NOT_FOUND_CACHE_CONTROL = "private, max-age=86400";

/**
 * The logo of a brand the user matched, from `LOGO_DIR` or downloaded from
 * the provider when the file is missing (e.g. after a restore). Brands the
 * user didn't match answer `404`, stored or not, so the endpoint is no open
 * logo proxy and doesn't reveal which logos are stored. "Not now" from the
 * provider is a `503` that nothing caches. Refused while brand logos are
 * off for the user.
 */
export const getBrandLogo = factory.createHandlers(
    validate("param", z.object({ domain: z.string() })),
    async (c) => {
        const { db, brands, userId } = c.var;
        c.header("Cache-Control", "no-store");
        if (!brands || !(await isBrandLogosOn(db, true, userId))) {
            return apiError(c, "brand_logos_disabled", 409);
        }
        const { domain } = c.req.valid("param");
        if (!(await hasMatchedBrand(db, userId, domain))) {
            return apiError(c, "not_found", 404);
        }

        const result = await brands.logo(domain);
        switch (result.status) {
            case "ok":
                return c.body(result.logo.bytes, 200, {
                    "Content-Type": result.logo.contentType,
                    "Cache-Control": LOGO_CACHE_CONTROL,
                });
            case "not_found":
                c.header("Cache-Control", NOT_FOUND_CACHE_CONTROL);
                return apiError(c, "not_found", 404);
            case "not_now":
                return apiError(c, "brand_lookup_unavailable", 503);
            default:
                throw new Error(
                    `unreachable error - type ${String(result satisfies never)}`,
                );
        }
    },
);
