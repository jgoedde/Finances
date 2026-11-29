import { Card } from "#/components/ui/card.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { BrandAttribution } from "#/features/brands/brand-attribution.tsx";
import { cn } from "#/lib/cn.ts";

interface BrandLogosSwitchCardProps {
    /**
     * Ties the title (the switch's label) to the switch.
     */
    id: string;
    title: string;
    description: string;
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    className?: string;
}

/**
 * A brand logo switch with its explanation and logo.dev's attribution.
 */
export function BrandLogosSwitchCard({
    id,
    title,
    description,
    checked,
    onCheckedChange,
    className,
}: BrandLogosSwitchCardProps) {
    return (
        <Card className={cn("gap-3 p-4", className)}>
            <div className="flex items-center justify-between gap-4">
                <h2 className="font-brand text-title-large">
                    <label htmlFor={id}>{title}</label>
                </h2>
                <Switch
                    id={id}
                    checked={checked}
                    onCheckedChange={onCheckedChange}
                />
            </div>
            <p className="text-body-medium text-on-surface-variant">
                {description}
            </p>
            <BrandAttribution />
        </Card>
    );
}
