import { z } from "zod";
import type {
    BrandProvider,
    LogoResult,
    NotNow,
    SearchResult,
} from "#/features/brands/brand-provider.ts";
import { createLimiter } from "#/features/brands/limiter.ts";
import { logger } from "#/log.ts";

const API = "https://api.logo.dev/v2";
const LOGO_SIZE = 256;
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Rate-limited, 5xx or unreachable requests are tried this often in all.
 */
const MAX_ATTEMPTS = 3;
const BACKOFF_MS = 1000;

/**
 * A used-up rate limit that resets later than this is "not now" instead of
 * a retry, so no user request waits for it.
 */
const MAX_RESET_WAIT_MS = 10_000;

const NOT_NOW: NotNow = { status: "not_now" };

const searchResponse = z.object({
    data: z.array(z.object({ name: z.string(), domain: z.string() })),
});

const logoResponse = z.object({ data: z.object({ url: z.url() }) });

/**
 * The brand provider backed by logo.dev's API (secret key, server-side
 * only). Logos come from `/v2/brands/logo`'s signed download URL, never from
 * the CDN, which logo.dev's fair use forbids servers to fetch. All requests
 * share one limiter: 5 at once and 100 a minute, logo.dev's limits for the
 * brand API.
 */
export function createLogoDevProvider({
    secretKey,
    fetch = globalThis.fetch,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: {
    secretKey: string;
    fetch?: typeof globalThis.fetch;
    sleep?: (ms: number) => Promise<void>;
}): BrandProvider {
    const limit = createLimiter({ maxConcurrent: 5, maxPerMinute: 100 });

    /**
     * The response, or `null` once retries are used up (logged).
     */
    async function request(url: URL, headers: Record<string, string> = {}) {
        for (let attempt = 1; ; attempt++) {
            let response: Response | null = null;
            try {
                response = await limit(() =>
                    fetch(url, {
                        headers,
                        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
                    }),
                );
            } catch (error) {
                logger.warn(
                    { err: error, path: url.pathname, attempt },
                    "logo.dev unreachable",
                );
            }
            const retryable =
                !response || response.status === 429 || response.status >= 500;
            if (response && !retryable) {
                return response;
            }
            const delay = retryDelay(response, attempt);
            if (attempt >= MAX_ATTEMPTS || delay === null) {
                logger.warn(
                    { path: url.pathname, status: response?.status },
                    "logo.dev not available now",
                );
                return null;
            }
            await sleep(delay);
        }
    }

    function retryDelay(response: Response | null, attempt: number) {
        const reset = Number(response?.headers.get("RateLimit-Reset"));
        if (
            response?.status === 429 &&
            response.headers.get("RateLimit-Remaining") === "0" &&
            reset > 0
        ) {
            const ms = reset * 1000;
            return ms <= MAX_RESET_WAIT_MS ? ms : null;
        }
        // Exponential backoff with jitter, so parallel retries spread out.
        return BACKOFF_MS * 2 ** (attempt - 1) * (1 + Math.random() / 2);
    }

    function api(path: string, params: Record<string, string>) {
        const url = new URL(`${API}${path}`);
        for (const [name, value] of Object.entries(params)) {
            url.searchParams.set(name, value);
        }
        return request(url, { authorization: `Bearer ${secretKey}` });
    }

    /**
     * Anything but a success: 402 (credits used up), 202 (indexing), a bad
     * key and the like are all "not now" for the user.
     */
    function unexpected(response: Response, path: string): NotNow {
        const level =
            response.status === 401 || response.status === 403
                ? "error"
                : "warn";
        logger[level](
            { path, status: response.status },
            "logo.dev answered unexpectedly",
        );
        return NOT_NOW;
    }

    return {
        async search(name): Promise<SearchResult> {
            const response = await api("/search", {
                q: name,
                method: "match",
                limit: "10",
            });
            if (!response) {
                return NOT_NOW;
            }
            if (response.status !== 200) {
                return unexpected(response, "/search");
            }
            const body = searchResponse.safeParse(await response.json());
            if (!body.success) {
                logger.warn({ err: body.error }, "Unexpected logo.dev search");
                return NOT_NOW;
            }
            return {
                status: "ok",
                candidates: body.data.data.map(({ name, domain }) => ({
                    name,
                    domain,
                })),
            };
        },

        async downloadLogo(domain): Promise<LogoResult> {
            const response = await api("/brands/logo", { domain });
            if (!response) {
                return NOT_NOW;
            }
            if (response.status === 404) {
                return { status: "not_found" };
            }
            if (response.status !== 200) {
                return unexpected(response, "/brands/logo");
            }
            const body = logoResponse.safeParse(await response.json());
            if (!body.success) {
                logger.warn({ err: body.error }, "Unexpected logo.dev logo");
                return NOT_NOW;
            }
            // logo.dev documents `size` and `format` on the signed download
            // URL ("Add size, format … to format the download").
            const url = new URL(body.data.data.url);
            url.searchParams.set("size", String(LOGO_SIZE));
            url.searchParams.set("format", "webp");
            const file = await request(url);
            const contentType = file?.headers.get("content-type") ?? "";
            if (!file?.ok || !contentType.startsWith("image/")) {
                logger.warn(
                    { domain, status: file?.status, contentType },
                    "logo.dev logo download failed",
                );
                return NOT_NOW;
            }
            return {
                status: "ok",
                logo: {
                    bytes: new Uint8Array(await file.arrayBuffer()),
                    contentType,
                },
            };
        },
    };
}
