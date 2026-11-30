import { Hono } from "hono";
import type { AppEnv } from "#/http/session.ts";
import { getBrandLogosStatus } from "#/features/brands/get-brand-logos-status.ts";
import { getInstanceBrandLogos } from "#/features/brands/get-instance-brand-logos.ts";
import { setInstanceBrandLogos } from "#/features/brands/set-instance-brand-logos.ts";
import { setUserBrandLogos } from "#/features/brands/set-user-brand-logos.ts";
import { lookUpBrand } from "#/features/brands/look-up-brand.ts";
import { listBrandMatches } from "#/features/brands/list-brand-matches.ts";
import { setBrandMatch } from "#/features/brands/set-brand-match.ts";
import { getBrandLogo } from "#/features/brands/get-brand-logo.ts";

/**
 * Signed-in: the user's brand logos.
 */
export const brandRoutes = new Hono<AppEnv>()
    .get("/status", ...getBrandLogosStatus)
    .put("/settings", ...setUserBrandLogos)
    .post("/lookup", ...lookUpBrand)
    .get("/matches", ...listBrandMatches)
    .put("/matches", ...setBrandMatch)
    .get("/logos/:domain", ...getBrandLogo);

/**
 * Admin-only: the instance switch for brand logos.
 */
export const adminBrandLogoRoutes = new Hono<AppEnv>()
    .get("/", ...getInstanceBrandLogos)
    .put("/", ...setInstanceBrandLogos);
