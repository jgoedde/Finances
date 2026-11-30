import { useSyncExternalStore } from "react";

/**
 * `--breakpoint-medium` and `--breakpoint-expanded` in globals.css.
 */
const MEDIUM_WINDOW = "(min-width: 37.5rem)";
const EXPANDED_WINDOW = "(min-width: 52.5rem)";

const windowQueries = new Map<string, MediaQueryList>();

/**
 * The media query, created on first use (not at import, so modules load
 * without a window).
 */
function getWindowQuery(query: string): MediaQueryList {
    let windowQuery = windowQueries.get(query);
    if (windowQuery === undefined) {
        windowQuery = window.matchMedia(query);
        windowQueries.set(query, windowQuery);
    }
    return windowQuery;
}

function useWindowQuery(query: string): boolean {
    return useSyncExternalStore(
        (onChange) => {
            const windowQuery = getWindowQuery(query);
            windowQuery.addEventListener("change", onChange);
            return () => windowQuery.removeEventListener("change", onChange);
        },
        () => getWindowQuery(query).matches,
    );
}

/**
 * Whether the window is in the medium size class or wider (`medium:`), for
 * layouts CSS alone can't switch.
 */
export function useIsMediumWindow() {
    return useWindowQuery(MEDIUM_WINDOW);
}

/**
 * Whether the window is in the expanded size class or wider (`expanded:`),
 * where details open in a pane beside their list.
 */
export function useIsExpandedWindow() {
    return useWindowQuery(EXPANDED_WINDOW);
}
