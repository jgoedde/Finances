import { createHash } from "node:crypto";
import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { counterpartyKey } from "@finances/shared";
import { nanoid } from "nanoid";
import { z } from "zod";
import type {
    BrandProvider,
    Logo,
    LogoResult,
    SearchResult,
} from "#/features/brands/brand-provider.ts";

/**
 * A search without results is asked again after this long; one with results
 * is kept for good.
 */
const EMPTY_SEARCH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Lowercase host names only, so a domain is safe as a file name.
 */
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

const searchFile = z.object({
    name: z.string(),
    searchedAt: z.number(),
    candidates: z.array(z.object({ name: z.string(), domain: z.string() })),
});
type SearchEntry = z.infer<typeof searchFile>;

const logoMetaFile = z.object({ contentType: z.string() });

/**
 * Brand searches and logos in front of a {@link BrandProvider}: in memory,
 * backed by files in `logoDir`, so a restart costs no provider request.
 * Search results are keyed by the normalized name (`counterpartyKey`), logos
 * by domain. "Not now" and "not found" answers are never kept.
 */
export type BrandCache = ReturnType<typeof createBrandCache>;

/**
 * One per app instance; see {@link BrandCache}.
 */
export function createBrandCache({
    provider,
    logoDir,
}: {
    provider: BrandProvider;
    logoDir: string;
}) {
    const searchDir = join(logoDir, "search");
    const logosDir = join(logoDir, "logos");
    const searches = new Map<string, SearchEntry>();
    const logos = new Map<string, Logo>();

    function isFresh(entry: SearchEntry) {
        return (
            entry.candidates.length > 0 ||
            Date.now() - entry.searchedAt < EMPTY_SEARCH_TTL_MS
        );
    }

    function searchPath(key: string) {
        const hash = createHash("sha256").update(key).digest("hex");
        return join(searchDir, `${hash}.json`);
    }

    async function readSearch(key: string) {
        const parsed = searchFile.safeParse(await readJson(searchPath(key)));
        return parsed.success && parsed.data.name === key ? parsed.data : null;
    }

    async function readLogo(domain: string): Promise<Logo | null> {
        const meta = logoMetaFile.safeParse(
            await readJson(join(logosDir, `${domain}.json`)),
        );
        if (!meta.success) {
            return null;
        }
        const bytes = await readOptional(join(logosDir, `${domain}.img`));
        return bytes && { bytes, contentType: meta.data.contentType };
    }

    return {
        /**
         * Brand candidates for a counterparty name, best first.
         */
        async search(name: string): Promise<SearchResult> {
            const key = counterpartyKey(name);
            let entry = searches.get(key) ?? (await readSearch(key));
            if (!entry || !isFresh(entry)) {
                const result = await provider.search(key);
                if (result.status !== "ok") {
                    return result;
                }
                entry = {
                    name: key,
                    searchedAt: Date.now(),
                    candidates: result.candidates,
                };
                await writeAtomically(searchPath(key), JSON.stringify(entry));
            }
            searches.set(key, entry);
            return { status: "ok", candidates: entry.candidates };
        },

        /**
         * Whether the brand's logo is stored, so serving it costs no provider
         * request. Never downloads.
         */
        async hasLogo(domain: string): Promise<boolean> {
            if (!DOMAIN.test(domain)) {
                return false;
            }
            return (
                logos.has(domain) ||
                // The metadata is written last and marks the logo complete.
                (await exists(join(logosDir, `${domain}.json`)))
            );
        },

        /**
         * The brand's logo, downloaded from the provider the first time.
         */
        async logo(domain: string): Promise<LogoResult> {
            if (!DOMAIN.test(domain)) {
                return { status: "not_found" };
            }
            let logo = logos.get(domain) ?? (await readLogo(domain));
            if (!logo) {
                const result = await provider.downloadLogo(domain);
                if (result.status !== "ok") {
                    return result;
                }
                logo = result.logo;
                // The image first: the metadata marks the logo as complete.
                await writeAtomically(
                    join(logosDir, `${domain}.img`),
                    logo.bytes,
                );
                await writeAtomically(
                    join(logosDir, `${domain}.json`),
                    JSON.stringify({ contentType: logo.contentType }),
                );
            }
            logos.set(domain, logo);
            return { status: "ok", logo };
        },
    };
}

async function exists(path: string) {
    try {
        await access(path);
        return true;
    } catch {
        return false;
    }
}

async function readOptional(path: string) {
    try {
        return new Uint8Array(await readFile(path));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            return null;
        }
        throw error;
    }
}

async function readJson(path: string): Promise<unknown> {
    const bytes = await readOptional(path);
    if (!bytes) {
        return null;
    }
    try {
        return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
        return null;
    }
}

/**
 * A crash mid-write leaves a stray temp file, never a truncated one.
 */
async function writeAtomically(path: string, data: string | Uint8Array) {
    const dir = join(path, "..");
    await mkdir(dir, { recursive: true });
    const temp = `${path}.${nanoid(6)}.tmp`;
    await writeFile(temp, data);
    await rename(temp, path);
}
