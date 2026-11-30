import type { ReactNode } from "react";
import { useWindowScroll } from "@mantine/hooks";
import CloseIcon from "~icons/material-symbols/close-rounded";
import { BackArrowButton } from "#/components/ui/back-arrow-button.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useIsExpandedWindow } from "#/hooks/use-window-size-class.ts";
import { useThemeColor } from "#/hooks/use-theme-color.ts";
import { cn } from "#/lib/cn.ts";
import * as haptics from "#/lib/haptics.ts";
import { m } from "#/paraglide/messages.js";

interface Props {
    title: ReactNode;

    /**
     * Show the back arrow. Off on top-level destinations.
     */
    back?: boolean;

    /**
     * Closes a detail pane: on expanded windows, where the detail shows beside
     * its list, a close icon calling this replaces the back arrow.
     */
    onClose?: VoidFunction;

    /**
     * Trailing action items (icon buttons or a single text button).
     */
    actions?: ReactNode;
    className?: string;
}

/**
 * MD3 small top app bar (https://m3.material.io/components/top-app-bar/specs)
 * with an optional back navigation icon. Switches from surface to surface-container
 * once content scrolls beneath it, and the browser's theme color with it.
 */
export function TopAppBar({
    title,
    back = true,
    onClose,
    actions,
    className,
}: Props) {
    const isExpandedWindow = useIsExpandedWindow();
    const [scroll] = useWindowScroll();
    const isScrolled = scroll.y > 0;
    // The status bar continues the app bar's container color.
    useThemeColor(isScrolled ? "surface-container" : "surface");

    return (
        <header
            className={cn(
                `sticky top-0 z-10 flex h-16 w-full shrink-0 items-center gap-1
                transition-colors duration-200 ease-standard`,
                isScrolled ? "bg-surface-container" : "bg-surface",
                !back && "pl-4",
                className,
            )}
        >
            {back &&
                (onClose && isExpandedWindow ? (
                    <Button
                        type={"button"}
                        variant={"ghost"}
                        size={"icon"}
                        aria-label={m.action_close()}
                        className={"mx-1 text-on-surface"}
                        onClick={() => {
                            haptics.tick();
                            onClose();
                        }}
                    >
                        <CloseIcon />
                    </Button>
                ) : (
                    <BackArrowButton />
                ))}
            <h1
                className={
                    "min-w-0 grow truncate text-title-large text-on-surface"
                }
            >
                {title}
            </h1>
            {actions && (
                <div className={"mr-1 flex items-center gap-1"}>{actions}</div>
            )}
        </header>
    );
}
