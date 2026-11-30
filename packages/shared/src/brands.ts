import { z } from "zod";

/**
 * Whether brand logos are on for the signed-in user. Logos show (and
 * lookups run) only when all three are true.
 */
export interface BrandLogosStatus {
    /**
     * The operator set the logo.dev keys.
     */
    available: boolean;

    /**
     * An admin enabled brand logos for the instance (always `false` while
     * the keys are missing).
     */
    instanceEnabled: boolean;

    /**
     * The user opted in (kept while the instance is off).
     */
    userEnabled: boolean;

    /**
     * The backfill started by the user's opt-in is still looking up their
     * counterparties, so more matches are on the way.
     */
    backfillRunning: boolean;
}

/**
 * The admin's view of the instance switch.
 */
export interface InstanceBrandLogos {
    /**
     * The operator set the logo.dev keys; the switch is pointless otherwise.
     */
    available: boolean;
    enabled: boolean;
}

/**
 * Body of the instance and user switches.
 */
export const brandLogosSwitchSchema = z.object({ enabled: z.boolean() });

/**
 * A counterparty's brand as the user matched it, or `brand: null` for "no
 * brand". Keyed by `counterpartyKey`, so it applies to every transaction
 * with that counterparty.
 */
export interface BrandMatch {
    counterpartyKey: string;
    brand: { name: string; domain: string } | null;
}

/**
 * A match as listed, with whether the server has its brand's logo stored
 * (serving a stored logo costs no logo.dev credit). Always `false` for "no
 * brand".
 */
export interface ListedBrandMatch extends BrandMatch {
    logoStored: boolean;
}

/**
 * A brand a lookup found, with a logo URL the browser loads straight from
 * logo.dev's CDN (the server never fetches it).
 */
export interface BrandCandidate {
    name: string;
    domain: string;
    logoUrl: string;
}

/**
 * The answer to a lookup, with the candidates best first. `matched` and
 * `no_brand` carry the user's match (recorded by this lookup or earlier);
 * `uncertain` asks the user to choose and records nothing; `not_now` means
 * logo.dev can't answer right now, so the client asks again next time.
 */
export type BrandLookup =
    | {
          status: "matched" | "no_brand";
          match: BrandMatch;
          candidates: BrandCandidate[];
      }
    | { status: "uncertain"; candidates: BrandCandidate[] }
    | { status: "not_now" };

const counterpartySchema = z.string().trim().min(1).max(200);

/**
 * Body of a lookup.
 */
export const brandLookupSchema = z.object({ counterparty: counterpartySchema });

/**
 * Body of setting a counterparty's match: a domain from its candidates, or
 * `null` for "no brand".
 */
export const brandMatchSchema = z.object({
    counterparty: counterpartySchema,
    domain: z.string().min(1).nullable(),
});
