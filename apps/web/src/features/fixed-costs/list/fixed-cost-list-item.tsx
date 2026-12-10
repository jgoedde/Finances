import {
    formatCurrency,
    formatLongDate,
    formatPercent,
} from "@finances/shared";
import { Link, useParams } from "@tanstack/react-router";
import { Switch } from "#/components/ui/switch.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import {
    type FixedCost,
    INTERVAL_LABELS,
} from "#/features/fixed-costs/fixed-cost.ts";
import { useUpdateFixedCost } from "#/features/fixed-costs/fixed-cost-queries.ts";
import { useIsOnline } from "#/features/sync/connectivity.ts";
import { OfflineHint } from "#/features/sync/offline-hint.tsx";
import { cn } from "#/lib/cn.ts";
import { m } from "#/paraglide/messages.js";
import { getLocale } from "#/paraglide/runtime.js";
import { isPast } from "date-fns";

interface FixedCostListItemProps {
    fixedCost: FixedCost;

    /**
     * Share of the monthly total; `null` while not running.
     */
    share: number | null;
}

/**
 * One fixed cost: name, interval (and the amount per interval unless
 * monthly), share, the next price change, the monthly amount and the active
 * switch. Opens the detail view; dimmed while not running.
 */
export function FixedCostListItem({
    fixedCost,
    share,
}: FixedCostListItemProps) {
    const updateFixedCost = useUpdateFixedCost();
    // Fixed costs are read-only offline.
    const isOnline = useIsOnline();
    // Open in the detail pane beside the list (detail or edit).
    const isSelected = useParams({ strict: false }).id === fixedCost.id;

    const supportingText = [
        INTERVAL_LABELS[fixedCost.interval](),
        fixedCost.interval !== "monthly" &&
            formatCurrency(fixedCost.amount, getLocale(), fixedCost.currency),
        share !== null && formatPercent(share, getLocale()),
    ]
        .filter(Boolean)
        .join(" · ");

    const didEnd =
        !fixedCost.isRunning &&
        fixedCost.endDate != null &&
        isPast(fixedCost.endDate);

    return (
        <div
            className={cn(
                "flex items-center gap-2 rounded-md pr-3",
                isSelected && "bg-secondary-container",
            )}
        >
            <Link
                to={"/fixed-costs/$id"}
                params={{ id: fixedCost.id }}
                aria-current={isSelected || undefined}
                className={cn(
                    `state-layer flex min-h-14 min-w-0 grow items-center gap-x-4
                    rounded-md px-3 py-2 focus-ring`,
                )}
            >
                <div className={"flex min-w-0 flex-1 flex-col"}>
                    <div className="flex gap-x-2">
                        <span
                            title={fixedCost.name}
                            className={cn(
                                "truncate text-body-large text-on-surface",
                                !fixedCost.isRunning && "opacity-38",
                            )}
                        >
                            {fixedCost.name}
                        </span>
                        {didEnd && (
                            <Badge variant="outline">
                                {m.fixed_cost_ended()}
                            </Badge>
                        )}
                    </div>
                    <span
                        className={cn(
                            "truncate text-body-medium text-on-surface-variant",
                            !fixedCost.isRunning && "opacity-38",
                        )}
                    >
                        {supportingText}
                    </span>
                    {fixedCost.nextPriceChange && (
                        <span
                            className={cn(
                                "truncate text-body-medium text-on-surface-variant",
                                !fixedCost.isRunning && "opacity-38",
                            )}
                        >
                            {m.fixed_cost_next_price_change({
                                amount: formatCurrency(
                                    fixedCost.nextPriceChange.amount,
                                    getLocale(),
                                    fixedCost.currency,
                                ),
                                date: formatLongDate(
                                    fixedCost.nextPriceChange.date,
                                    getLocale(),
                                ),
                            })}
                        </span>
                    )}
                </div>
                <div
                    className={cn(
                        "flex shrink-0 flex-col items-end",
                        !fixedCost.isRunning && "opacity-38",
                    )}
                >
                    <span className={"text-label-large text-on-surface"}>
                        {formatCurrency(
                            fixedCost.monthlyAmount,
                            getLocale(),
                            fixedCost.currency,
                        )}
                    </span>
                    <span
                        className={"text-label-small text-on-surface-variant"}
                    >
                        {m.fixed_cost_per_month()}
                    </span>
                </div>
            </Link>
            {fixedCost.isRunning && (
                <OfflineHint active={!isOnline}>
                    <Switch
                        aria-label={m.fixed_cost_active()}
                        checked={fixedCost.active}
                        disabled={!isOnline}
                        // Optimistic: the hook updates the list and rolls back with a toast.
                        onCheckedChange={() =>
                            updateFixedCost.mutate({
                                id: fixedCost.id,
                                patch: { active: !fixedCost.active },
                            })
                        }
                    />
                </OfflineHint>
            )}
        </div>
    );
}
