import type { Category } from "@finances/shared";
import { useChangeBrand } from "#/features/brands/brand-ask.ts";
import {
    brandLogosOn,
    useBrandLogosStatus,
} from "#/features/brands/brand-queries.ts";
import { useIsOnline } from "#/features/sync/connectivity.ts";
import { TransactionAvatar } from "#/features/transactions/components/list/transaction-avatar.tsx";
import { m } from "#/paraglide/messages.js";

interface BrandAvatarButtonProps {
    counterparty: string;
    category: Category | undefined;
}

/**
 * The transaction's logo (or category icon) in the detail; tapping it opens
 * the brand dialog to change the counterparty's brand. Only while brand
 * logos are on; disabled offline.
 */
export function BrandAvatarButton({
    counterparty,
    category,
}: BrandAvatarButtonProps) {
    const enabled = brandLogosOn(useBrandLogosStatus());
    const isOnline = useIsOnline();
    const changeBrand = useChangeBrand();

    if (!enabled) {
        return null;
    }

    return (
        <button
            type={"button"}
            aria-label={m.brand_change({ counterparty })}
            disabled={!isOnline}
            className={`flex size-12 cursor-pointer items-center justify-center
                rounded-full state-layer focus-ring disabled:cursor-default
                disabled:opacity-38`}
            onClick={() => changeBrand(counterparty)}
        >
            <TransactionAvatar
                category={category}
                counterparty={counterparty}
                compact={false}
            />
        </button>
    );
}
