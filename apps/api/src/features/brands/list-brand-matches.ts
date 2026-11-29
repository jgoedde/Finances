import { factory } from "#/http/factory.ts";
import { listMatchesWithLogos } from "#/features/brands/brand-matches.ts";

/**
 * The signed-in user's matches, also while brand logos are off (they are
 * kept, and the client shows no logos then), with whether each logo is
 * stored, so the client warms its cache with those only (no credits).
 */
export const listBrandMatches = factory.createHandlers(async (c) =>
    c.json(await listMatchesWithLogos(c.var.db, c.var.brands, c.var.userId)),
);
