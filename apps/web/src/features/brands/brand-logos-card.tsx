import { Card } from "#/components/ui/card.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { BrandAttribution } from "#/features/brands/brand-attribution.tsx";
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
        <Card className={"gap-3 p-4"}>
            <div className="flex items-center justify-between gap-4">
                <h2 className="font-brand text-title-large">
                    <label htmlFor={"brand-logos"}>
                        {m.settings_brand_logos()}
                    </label>
                </h2>
                <Switch
                    id={"brand-logos"}
                    checked={status.userEnabled}
                    onCheckedChange={(enabled) =>
                        setUserBrandLogos.mutate(enabled)
                    }
                />
            </div>
            <p className="text-body-medium text-on-surface-variant">
                {m.settings_brand_logos_description()}
            </p>
            <BrandAttribution />
        </Card>
    );
}
