import { Card } from "#/components/ui/card.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { BrandAttribution } from "#/features/brands/brand-attribution.tsx";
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
        <Card className={"gap-3 p-4 md:max-w-md"}>
            <div className="flex items-center justify-between gap-4">
                <h2 className="font-brand text-title-large">
                    <label htmlFor={"instance-brand-logos"}>
                        {m.admin_brand_logos_title()}
                    </label>
                </h2>
                <Switch
                    id={"instance-brand-logos"}
                    checked={instance.enabled}
                    onCheckedChange={(enabled) =>
                        setInstanceBrandLogos.mutate(enabled)
                    }
                />
            </div>
            <p className="text-body-medium text-on-surface-variant">
                {m.admin_brand_logos_description()}
            </p>
            <BrandAttribution />
        </Card>
    );
}
