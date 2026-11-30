import { type ComponentProps, useState } from "react";
import type { Category } from "@finances/shared";
import { DynamicIcon } from "lucide-react/dynamic";
import MessageCircleQuestion from "~icons/material-symbols/help-outline-rounded";
import { useBrandLogo } from "#/features/brands/brand-queries.ts";
import { getCategoryName } from "#/features/transactions/utils/transaction-utils.ts";
import { paletteFromHex, toneStyle } from "#/utils/color.ts";
import { cn } from "#/lib/cn.ts";

interface TransactionAvatarProps {
    category: Category | undefined;
    counterparty: string;
    compact: boolean;
}

/**
 * The counterparty's brand logo with a small category badge; the category's
 * icon in its tonal color without a logo (or when it fails to load), a
 * question mark without a category.
 */
export function TransactionAvatar({
    category,
    counterparty,
    compact,
}: TransactionAvatarProps) {
    const logo = useBrandLogo(counterparty);
    const [failedSrc, setFailedSrc] = useState<string | null>(null);

    if (logo == null || logo.src === failedSrc) {
        return (
            <CategoryIcon
                category={category}
                className={compact ? "size-7" : "size-10"}
                iconClassName={compact ? "size-4" : "size-6"}
            />
        );
    }

    return (
        <div
            className={cn("relative shrink-0", compact ? "size-7" : "size-10")}
        >
            <img
                src={logo.src}
                alt={logo.name}
                className={"size-full rounded-full bg-surface-container-high"}
                onError={() => setFailedSrc(logo.src)}
            />
            <CategoryIcon
                category={category}
                className={cn(
                    `absolute -right-1 -bottom-1 ring-2 ring-surface`,
                    compact ? "size-3.5" : "size-5",
                )}
                iconClassName={compact ? "size-2.5" : "size-3"}
                label={
                    category != null
                        ? getCategoryName(category.name)
                        : undefined
                }
            />
        </div>
    );
}

function CategoryIcon({
    category,
    className,
    iconClassName,
    label,
}: {
    category: Category | undefined;
    className: string;
    iconClassName: string;

    /**
     * Names the icon when it's a badge; the row's text names the category
     * otherwise.
     */
    label?: string;
}) {
    return (
        <div
            className={cn(
                `flex shrink-0 items-center justify-center rounded-full
                bg-(--tone) text-(--on-tone) tone`,
                className,
            )}
            style={toneStyle(paletteFromHex(category?.color ?? "#2f2"))}
            {...(label != null && { role: "img", "aria-label": label })}
        >
            {category != null ? (
                <DynamicIcon
                    name={
                        category.iconName as ComponentProps<
                            typeof DynamicIcon
                        >["name"]
                    }
                    className={iconClassName}
                />
            ) : (
                <MessageCircleQuestion className={iconClassName} />
            )}
        </div>
    );
}
