import { describe, expect, it } from "vitest";
import { createLogoDevProvider } from "#/features/brands/logo-dev.ts";

type Answer = Response | (() => Response);

/**
 * A `fetch` that answers each request with the next of `answers` and
 * records the requests.
 */
function fakeFetch(...answers: Answer[]) {
    const requests: Request[] = [];
    const fetch = (
        input: Parameters<typeof globalThis.fetch>[0],
        init?: RequestInit,
    ) => {
        requests.push(new Request(input, init));
        const answer = answers.shift();
        if (!answer) {
            return Promise.reject(new TypeError("fetch failed"));
        }
        return Promise.resolve(
            typeof answer === "function" ? answer() : answer,
        );
    };
    return { fetch, requests };
}

function provider(fetch: typeof globalThis.fetch) {
    const delays: number[] = [];
    const sleep = (ms: number) => {
        delays.push(ms);
        return Promise.resolve();
    };
    return {
        delays,
        logoDev: createLogoDevProvider({ secretKey: "sk_test", fetch, sleep }),
    };
}

const SEARCH_BODY = {
    data: [
        {
            object: "search_result",
            name: "Sweetgreen",
            domain: "sweetgreen.com",
            logo_url: "https://img.logo.dev/sweetgreen.com?token=pk",
        },
    ],
    metadata: { request_id: "request_1" },
};

describe("search", () => {
    it("asks logo.dev's search with the secret key", async () => {
        const { fetch, requests } = fakeFetch(Response.json(SEARCH_BODY));
        const { logoDev } = provider(fetch);

        expect(await logoDev.search("sweetgreen")).toEqual({
            status: "ok",
            candidates: [{ name: "Sweetgreen", domain: "sweetgreen.com" }],
        });
        const url = new URL(requests[0]!.url);
        expect(url.origin + url.pathname).toBe(
            "https://api.logo.dev/v2/search",
        );
        expect(url.searchParams.get("q")).toBe("sweetgreen");
        expect(requests[0]!.headers.get("authorization")).toBe(
            "Bearer sk_test",
        );
    });

    it("retries a rate-limited request after a backoff", async () => {
        const { fetch, requests } = fakeFetch(
            Response.json({ error: { code: "rate_limited" } }, { status: 429 }),
            Response.json(SEARCH_BODY),
        );
        const { logoDev, delays } = provider(fetch);

        expect((await logoDev.search("sweetgreen")).status).toBe("ok");
        expect(requests).toHaveLength(2);
        expect(delays).toHaveLength(1);
    });

    it("waits for the rate limit's reset when it is used up", async () => {
        const { fetch } = fakeFetch(
            Response.json(
                { error: { code: "rate_limited" } },
                {
                    status: 429,
                    headers: {
                        "RateLimit-Remaining": "0",
                        "RateLimit-Reset": "7",
                    },
                },
            ),
            Response.json(SEARCH_BODY),
        );
        const { logoDev, delays } = provider(fetch);

        await logoDev.search("sweetgreen");

        expect(delays).toEqual([7000]);
    });

    it("answers 'not now' without retrying when the credits are used up", async () => {
        const { fetch, requests } = fakeFetch(
            Response.json(
                { error: { code: "insufficient_credits" } },
                { status: 402 },
            ),
        );
        const { logoDev } = provider(fetch);

        expect(await logoDev.search("sweetgreen")).toEqual({
            status: "not_now",
        });
        expect(requests).toHaveLength(1);
    });

    it("answers 'not now' when logo.dev stays unreachable", async () => {
        const { fetch, requests } = fakeFetch();
        const { logoDev } = provider(fetch);

        expect(await logoDev.search("sweetgreen")).toEqual({
            status: "not_now",
        });
        expect(requests).toHaveLength(3);
    });
});

describe("downloadLogo", () => {
    it("downloads the 256 px image from the signed URL", async () => {
        const { fetch, requests } = fakeFetch(
            Response.json({
                data: {
                    object: "image",
                    status: "ready",
                    url: "https://img.logo.dev/assets/SEALED",
                },
            }),
            new Response(new Uint8Array([1, 2, 3]), {
                headers: { "content-type": "image/webp" },
            }),
        );
        const { logoDev } = provider(fetch);

        expect(await logoDev.downloadLogo("stripe.com")).toEqual({
            status: "ok",
            logo: {
                bytes: new Uint8Array([1, 2, 3]),
                contentType: "image/webp",
            },
        });
        const lookup = new URL(requests[0]!.url);
        expect(lookup.origin + lookup.pathname).toBe(
            "https://api.logo.dev/v2/brands/logo",
        );
        expect(lookup.searchParams.get("domain")).toBe("stripe.com");
        const download = new URL(requests[1]!.url);
        expect(download.origin + download.pathname).toBe(
            "https://img.logo.dev/assets/SEALED",
        );
        expect(download.searchParams.get("size")).toBe("256");
        expect(download.searchParams.get("format")).toBe("webp");
    });

    it("answers 'not found' for a brand without a logo", async () => {
        const { fetch } = fakeFetch(
            Response.json(
                { data: { object: "image", status: "not_found" } },
                { status: 404 },
            ),
        );

        expect(await provider(fetch).logoDev.downloadLogo("x.com")).toEqual({
            status: "not_found",
        });
    });

    it("answers 'not now' while the brand is being indexed", async () => {
        const { fetch } = fakeFetch(
            Response.json(
                { data: { object: "image", status: "not_indexed" } },
                { status: 202 },
            ),
        );

        expect(await provider(fetch).logoDev.downloadLogo("x.com")).toEqual({
            status: "not_now",
        });
    });

    it("answers 'not now' when the download isn't an image", async () => {
        const { fetch } = fakeFetch(
            Response.json({
                data: { status: "ready", url: "https://img.logo.dev/assets/S" },
            }),
            new Response("expired", {
                status: 200,
                headers: { "content-type": "text/plain" },
            }),
        );

        expect(await provider(fetch).logoDev.downloadLogo("x.com")).toEqual({
            status: "not_now",
        });
    });
});
