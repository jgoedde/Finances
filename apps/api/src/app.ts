import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Auth } from "./auth/auth.ts";
import type { DB } from "./db/database.ts";
import {
    categoryRoutes,
    fixedCostCategoryRoutes,
} from "./features/categories/routes.ts";
import type { BrandProvider } from "#/features/brands/brand-provider.ts";
import { createBrandCache } from "#/features/brands/brand-cache.ts";
import { adminBrandLogoRoutes, brandRoutes } from "#/features/brands/routes.ts";
import { defaultCategoryRoutes } from "./features/default-categories/routes.ts";
import { dataTransferRoutes } from "./features/data-transfer/routes.ts";
import { fixedCostRoutes } from "./features/fixed-costs/routes.ts";
import { insightRoutes } from "./features/insights/routes.ts";
import { adminLinkRoutes, linkRoutes } from "./features/links/routes.ts";
import { transactionRoutes } from "./features/transactions/routes.ts";
import { apiError } from "./http/api-error.ts";
import { type RunInBackground, runDetached } from "#/http/background.ts";
import { type AppEnv, requireAdmin, requireUser } from "./http/session.ts";

/**
 * The API under `/api`. The routers the web client calls are mounted in
 * chained expressions so {@link AppType} keeps their routes: a `.route(...)`
 * or `.get(...)` outside a chain is invisible to the client. Brand logos
 * need a `provider`, the `logoDir` that caches its answers and the
 * `publishableKey` the browser loads candidate logos with. Work that
 * outlives a request goes to `runInBackground` (tests pass one they can
 * await).
 */
export function createApp(
    db: DB,
    auth: Auth,
    brands: {
        provider: BrandProvider;
        logoDir: string;
        publishableKey: string;
    } | null = null,
    runInBackground: RunInBackground = runDetached,
) {
    const brandLogos = brands && {
        cache: createBrandCache(brands),
        publishableKey: brands.publishableKey,
        runningBackfills: new Set<string>(),
    };
    const app = new Hono<AppEnv>().basePath("/api");

    // Replaces Hono's default handler, which writes to `console.error`; the
    // request logger logs the error (`c.error`) with the request line.
    // Hono's own errors (e.g. malformed JSON, 400) keep their status.
    app.onError((error, c) =>
        error instanceof HTTPException
            ? apiError(c, "invalid_request", error.status)
            : c.text("Internal Server Error", 500),
    );

    // Endpoints take their dependencies from the context.
    app.use(async (c, next) => {
        c.set("db", db);
        c.set("auth", auth);
        c.set("brands", brandLogos);
        c.set("runInBackground", runInBackground);
        await next();
    });

    // Not part of `AppType`: the web uses the better-auth client.
    app.get("/health", (c) => c.json({ ok: true }));
    app.on(["GET", "POST"], "/auth/*", (c) => auth.handler(c.req.raw));

    // `requireAdmin` runs after `requireUser` from `userRoutes`.
    const adminRoutes = new Hono<AppEnv>()
        .use(requireAdmin)
        .route("/", adminLinkRoutes)
        .route("/default-categories", defaultCategoryRoutes)
        .route("/brand-logos", adminBrandLogoRoutes);
    // Mounted at the root after the public routes, so `requireUser` guards
    // everything below them (an unknown path without a session answers 401
    // rather than 404).
    const userRoutes = new Hono<AppEnv>()
        .use(requireUser)
        .route("/transactions", transactionRoutes)
        .route("/categories", categoryRoutes)
        .route("/fixed-cost-categories", fixedCostCategoryRoutes)
        .route("/fixed-costs", fixedCostRoutes)
        .route("/insights", insightRoutes)
        .route("/data", dataTransferRoutes)
        .route("/brands", brandRoutes)
        .route("/admin", adminRoutes);

    return app.route("/links", linkRoutes).route("/", userRoutes);
}

/**
 * The type of the API's router, for the web's typed client (`hc<AppType>`).
 */
export type AppType = ReturnType<typeof createApp>;
