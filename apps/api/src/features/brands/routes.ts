import { Hono } from "hono";
import type { AppEnv } from "#/http/session.ts";
import { getBrandLogosStatus } from "#/features/brands/get-brand-logos-status.ts";
import { getInstanceBrandLogos } from "#/features/brands/get-instance-brand-logos.ts";
import { setInstanceBrandLogos } from "#/features/brands/set-instance-brand-logos.ts";
import { setUserBrandLogos } from "#/features/brands/set-user-brand-logos.ts";

/**
 * Signed-in: the user's brand logos.
 */
export const brandRoutes = new Hono<AppEnv>()
    .get("/status", ...getBrandLogosStatus)
    .put("/settings", ...setUserBrandLogos);

/**
 * Admin-only: the instance switch for brand logos.
 */
export const adminBrandLogoRoutes = new Hono<AppEnv>()
    .get("/", ...getInstanceBrandLogos)
    .put("/", ...setInstanceBrandLogos);
