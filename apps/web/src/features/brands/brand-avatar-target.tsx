import { useChangeBrand } from "#/features/brands/brand-ask.ts";
import { useBrandLogosOn } from "#/features/brands/brand-queries.ts";
import { useIsOnline } from "#/features/sync/connectivity.ts";
import { cn } from "#/lib/cn.ts";
import { m } from "#/paraglide/messages.js";

interface BrandAvatarTargetProps {
    counterparty: string;
    compact: boolean;
}

/**
 * An invisible button over a list row's avatar that opens the brand dialog
 * to change the counterparty's brand. A sibling of the row's button (buttons
 * can't nest), so its parent must be `relative`. Only while brand logos are
 * on and online; otherwise a tap on the avatar opens the transaction.
 */
export function BrandAvatarTarget({
    counterparty,
    compact,
}: BrandAvatarTargetProps) {
    const enabled = useBrandLogosOn();
    const isOnline = useIsOnline();
    const changeBrand = useChangeBrand();

    if (!enabled || !isOnline) {
        return null;
    }

    return (
        <button
            type={"button"}
            aria-label={m.brand_change({ counterparty })}
            // Centered on the avatar (`px-2` into the row, 40 or 28px wide).
            className={cn(
                `absolute top-1/2 -translate-y-1/2 cursor-pointer rounded-full
                state-layer focus-ring`,
                compact ? "left-0.5 size-10" : "left-1 size-12",
            )}
            onClick={() => changeBrand(counterparty)}
        />
    );
}
