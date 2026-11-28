import { factory } from "#/http/factory.ts";
import { brandLogosStatus } from "#/features/brands/brand-logos.ts";

/**
 * Which brand logo switches apply to the signed-in user.
 */
export const getBrandLogosStatus = factory.createHandlers(async (c) =>
    c.json(
        await brandLogosStatus(
            c.var.db,
            c.var.brandLogosAvailable,
            c.var.userId,
        ),
    ),
);
