import { BrandLogosSwitchCard } from "#/features/brands/brand-logos-switch-card.tsx";
import {
    useInstanceBrandLogos,
    useSetInstanceBrandLogos,
} from "#/features/brands/brand-queries.ts";
import { m } from "#/paraglide/messages.js";

/**
 * Admin-only: the instance's brand logo switch; rendered only while the
 * operator has set the logo.dev keys.
 */
export function InstanceBrandLogosCard() {
    const instance = useInstanceBrandLogos();
    const setInstanceBrandLogos = useSetInstanceBrandLogos();

    if (!instance?.available) {
        return null;
    }

    return (
        <BrandLogosSwitchCard
            id={"instance-brand-logos"}
            title={m.admin_brand_logos_title()}
            description={m.admin_brand_logos_description()}
            checked={instance.enabled}
            onCheckedChange={(enabled) => setInstanceBrandLogos.mutate(enabled)}
            className={"md:max-w-md"}
        />
    );
}
