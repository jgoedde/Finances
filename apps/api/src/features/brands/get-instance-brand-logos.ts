import { factory } from "#/http/factory.ts";
import { isInstanceSwitchOn } from "#/features/brands/brand-logos.ts";

/**
 * Admin-only: the instance switch for brand logos.
 */
export const getInstanceBrandLogos = factory.createHandlers(async (c) =>
    c.json({
        available: c.var.brandLogosAvailable,
        enabled: await isInstanceSwitchOn(c.var.db),
    }),
);
