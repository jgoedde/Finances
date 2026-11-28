import { m } from "#/paraglide/messages.js";

/**
 * The credit logo.dev asks for wherever its logos appear (ADR 0010).
 */
export function BrandAttribution() {
    return (
        <a
            href={"https://logo.dev"}
            target={"_blank"}
            rel={"noreferrer"}
            className={`focus-ring self-start rounded-xs text-label-small
                text-on-surface-variant underline`}
        >
            {m.brand_attribution()}
        </a>
    );
}
