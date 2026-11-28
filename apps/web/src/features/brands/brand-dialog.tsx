import { useState } from "react";
import { createCallable } from "react-call";
import { Collapsible as CollapsiblePrimitive } from "radix-ui";
import type { BrandCandidate } from "@finances/shared";
import ExpandMoreIcon from "~icons/material-symbols/expand-more-rounded";
import HideImageIcon from "~icons/material-symbols/hide-image-outline-rounded";
import { Button } from "#/components/ui/button.tsx";
import {
    DIALOG_EXIT_MS,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "#/components/ui/dialog.tsx";
import { BrandAttribution } from "#/features/brands/brand-attribution.tsx";
import { useSetBrandMatch } from "#/features/brands/brand-queries.ts";
import { cn } from "#/lib/cn.ts";
import { m } from "#/paraglide/messages.js";

/**
 * How many candidates get a big logo; the rest go behind "more matches".
 */
const TOP_CANDIDATES = 3;

interface BrandDialogProps {
    counterparty: string;

    /**
     * The lookup's candidates, best first.
     */
    candidates: BrandCandidate[];
}

/**
 * What the user chose in the brand dialog. `brand` and `none` are recorded
 * as the counterparty's match; `later` (also Esc or a click outside) records
 * nothing.
 */
export type BrandChoice =
    | { kind: "brand"; brand: BrandCandidate }
    | { kind: "none" }
    | { kind: "later" };

/**
 * A candidate's logo, clipped round; its initial when the logo doesn't
 * load.
 */
function CandidateLogo({
    candidate,
    className,
}: {
    candidate: BrandCandidate;
    className?: string;
}) {
    const [failed, setFailed] = useState(false);
    return (
        <span
            className={cn(
                `flex shrink-0 items-center justify-center overflow-hidden
                rounded-full bg-surface-container-highest
                text-on-surface-variant`,
                className,
            )}
        >
            {failed ? (
                <span className={"font-brand text-title-large"}>
                    {candidate.name.charAt(0).toLocaleUpperCase()}
                </span>
            ) : (
                <img
                    src={candidate.logoUrl}
                    alt={""}
                    className={"size-full object-cover"}
                    onError={() => setFailed(true)}
                />
            )}
        </span>
    );
}

/**
 * MD3 basic dialog for choosing a counterparty's brand from a lookup's
 * candidates; one tap records the choice. Mount it once (see
 * `routes/__root.tsx`) and open it with `chooseBrand()`.
 */
export const BrandDialog = createCallable<BrandDialogProps, BrandChoice>(
    ({ call, counterparty, candidates }) => {
        const setBrandMatch = useSetBrandMatch();
        const top = candidates.slice(0, TOP_CANDIDATES);
        const more = candidates.slice(TOP_CANDIDATES);

        function choose(choice: BrandChoice) {
            if (choice.kind !== "later") {
                setBrandMatch.mutate({
                    counterparty,
                    domain:
                        choice.kind === "brand" ? choice.brand.domain : null,
                });
            }
            call.end(choice);
        }

        return (
            <Dialog
                open={!call.ended}
                onOpenChange={(open) => {
                    if (!open) {
                        choose({ kind: "later" });
                    }
                }}
            >
                <DialogContent className={"max-h-[90dvh] overflow-y-auto"}>
                    <DialogHeader className={"text-center"}>
                        <DialogTitle>
                            {m.brand_dialog_title({ counterparty })}
                        </DialogTitle>
                        <DialogDescription>
                            {m.brand_dialog_description({ counterparty })}
                        </DialogDescription>
                    </DialogHeader>
                    <div
                        className={"grid justify-center gap-1"}
                        style={{
                            gridTemplateColumns: `repeat(${top.length + 1}, minmax(0, 8rem))`,
                        }}
                    >
                        {top.map((candidate) => (
                            <button
                                key={candidate.domain}
                                type={"button"}
                                className={`@container flex min-w-0 cursor-pointer
                                flex-col items-center gap-2 rounded-lg p-2
                                state-layer focus-ring`}
                                onClick={() =>
                                    choose({ kind: "brand", brand: candidate })
                                }
                            >
                                <CandidateLogo
                                    candidate={candidate}
                                    className={"aspect-square w-full max-w-28"}
                                />
                                <span
                                    className={`line-clamp-2 text-center
                                    text-label-large text-on-surface`}
                                >
                                    {candidate.name}
                                </span>
                                <span
                                    className={`-mt-2 w-full truncate
                                    text-center text-label-small
                                    text-on-surface-variant`}
                                >
                                    {candidate.domain}
                                </span>
                            </button>
                        ))}
                        <button
                            type={"button"}
                            className={`@container flex min-w-0 cursor-pointer
                            flex-col items-center gap-2 rounded-lg p-2
                            state-layer focus-ring`}
                            onClick={() => choose({ kind: "none" })}
                        >
                            <span
                                className={`flex aspect-square w-full max-w-28
                                items-center justify-center rounded-full
                                border-2 border-dashed border-outline
                                text-on-surface-variant`}
                            >
                                <HideImageIcon className={"size-[40cqw]"} />
                            </span>
                            <span
                                className={`text-center text-label-large
                                text-on-surface`}
                            >
                                {m.brand_no_logo()}
                            </span>
                        </button>
                    </div>
                    {more.length > 0 && (
                        <CollapsiblePrimitive.Root
                            className={
                                "overflow-hidden rounded-md bg-surface-container"
                            }
                        >
                            <CollapsiblePrimitive.Trigger
                                className={`group flex w-full cursor-pointer
                                items-center justify-between px-4 py-3
                                text-label-large text-on-surface state-layer
                                focus-ring`}
                            >
                                {m.brand_more_matches({ count: more.length })}
                                <ExpandMoreIcon
                                    className={`transition-transform
                                    duration-200 ease-standard
                                    group-data-[state=open]:rotate-180`}
                                />
                            </CollapsiblePrimitive.Trigger>
                            <CollapsiblePrimitive.Content>
                                <ul className={"flex flex-col pb-2"}>
                                    {more.map((candidate) => (
                                        <li key={candidate.domain}>
                                            <button
                                                type={"button"}
                                                className={`flex w-full
                                                cursor-pointer items-center
                                                gap-3 px-4 py-2 text-left
                                                state-layer focus-ring`}
                                                onClick={() =>
                                                    choose({
                                                        kind: "brand",
                                                        brand: candidate,
                                                    })
                                                }
                                            >
                                                <CandidateLogo
                                                    candidate={candidate}
                                                    className={"size-8"}
                                                />
                                                <span
                                                    className={`min-w-0 grow
                                                    truncate text-body-large
                                                    text-on-surface`}
                                                >
                                                    {candidate.name}
                                                </span>
                                                <span
                                                    className={`text-body-small
                                                    text-on-surface-variant`}
                                                >
                                                    {candidate.domain}
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </CollapsiblePrimitive.Content>
                        </CollapsiblePrimitive.Root>
                    )}
                    <DialogFooter className={"items-center justify-between"}>
                        <BrandAttribution />
                        <Button
                            variant={"text"}
                            onClick={() => choose({ kind: "later" })}
                        >
                            {m.brand_later()}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        );
    },
    DIALOG_EXIT_MS,
);

/**
 * Opens the brand dialog for a lookup's candidates; resolves to the user's
 * choice as soon as it closes, while a chosen brand (or "no logo") is still
 * being saved.
 */
export function chooseBrand(props: BrandDialogProps): Promise<BrandChoice> {
    return BrandDialog.call(props);
}
