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
