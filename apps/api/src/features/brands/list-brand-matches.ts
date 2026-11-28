import { factory } from "#/http/factory.ts";
import { listMatches } from "#/features/brands/brand-matches.ts";

/**
 * The signed-in user's matches, also while brand logos are off (they are
 * kept, and the client shows no logos then).
 */
export const listBrandMatches = factory.createHandlers(async (c) =>
    c.json(await listMatches(c.var.db, c.var.userId)),
);
