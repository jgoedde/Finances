/**
 * A brand a search found for a name. Brands are keyed by their domain
 * (logo.dev search results carry no brand id).
 */
export interface BrandCandidate {
    name: string;
    domain: string;
}

/**
 * A brand's logo image, 256 px.
 */
export interface Logo {
    bytes: Uint8Array<ArrayBuffer>;
    contentType: string;
}

/**
 * The provider can't answer right now (rate limit, no credits left, a logo
 * still being indexed, a network or server error): try again later, and
 * never fail a user's request because of it.
 */
export type NotNow = { status: "not_now" };

export type SearchResult =
    { status: "ok"; candidates: BrandCandidate[] } | NotNow;

export type LogoResult =
    { status: "ok"; logo: Logo } | { status: "not_found" } | NotNow;

/**
 * Finds brands and downloads their logos (logo.dev in production, a fake in
 * tests).
 */
export interface BrandProvider {
    /**
     * Candidates for a counterparty name, best first.
     */
    search(name: string): Promise<SearchResult>;

    /**
     * `not_found` when the brand has no logo.
     */
    downloadLogo(domain: string): Promise<LogoResult>;
}
