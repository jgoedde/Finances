import { BrandLogosSwitchCard } from "#/features/brands/brand-logos-switch-card.tsx";
import {
    useBrandLogosStatus,
    useSetUserBrandLogos,
} from "#/features/brands/brand-queries.ts";
import { m } from "#/paraglide/messages.js";

/**
 * The user's brand logo switch; rendered only while an admin has brand logos
 * on for the instance.
 */
export function BrandLogosCard() {
    const status = useBrandLogosStatus();
    const setUserBrandLogos = useSetUserBrandLogos();

    if (!status?.instanceEnabled) {
        return null;
    }

    return (
        <BrandLogosSwitchCard
            id={"brand-logos"}
            title={m.settings_brand_logos()}
            description={m.settings_brand_logos_description()}
            checked={status.userEnabled}
            onCheckedChange={(enabled) => setUserBrandLogos.mutate(enabled)}
        />
    );
}
