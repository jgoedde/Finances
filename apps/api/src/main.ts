import { dirname, join } from "node:path";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { createApp } from "./app.ts";
import { createUser } from "./auth/auth.ts";
import { bootstrap } from "./bootstrap.ts";
import { createLogoDevProvider } from "#/features/brands/logo-dev.ts";
import { apiError } from "./http/api-error.ts";
import { requestLogger } from "./http/request-logger.ts";
import { staticRoutes } from "./http/static.ts";
import { logger } from "./log.ts";

process.on("uncaughtException", (error) => {
    logger.fatal({ err: error }, "Uncaught exception");
    process.exit(1);
});
process.on("unhandledRejection", (reason) => {
    logger.fatal({ err: reason }, "Unhandled rejection");
    process.exit(1);
});

const { db, databasePath, auth } = await bootstrap();

// Brand logos are available only with both logo.dev keys (ADR 0010); they
// are cached next to the database unless LOGO_DIR says otherwise.
const logoDevSecretKey = process.env.LOGO_DEV_SECRET_KEY;
const logoDevPublishableKey = process.env.LOGO_DEV_PUBLISHABLE_KEY;
const brands =
    logoDevSecretKey && logoDevPublishableKey
        ? {
              provider: createLogoDevProvider({ secretKey: logoDevSecretKey }),
              publishableKey: logoDevPublishableKey,
              logoDir:
                  process.env.LOGO_DIR || join(dirname(databasePath), "logos"),
          }
        : null;

// First start: create the initial admin from the environment.
const { count } = await db
    .selectFrom("user")
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow();
if (count === 0) {
    const username = process.env.ADMIN_USERNAME;
    const password = process.env.ADMIN_PASSWORD;
    if (username && password) {
        await createUser(auth, {
            username: username.toLowerCase(),
            password,
            role: "admin",
        });
        logger.info({ username }, "Created admin user");
    } else {
        logger.warn(
            "No users exist. Set ADMIN_USERNAME and ADMIN_PASSWORD to create the first admin.",
        );
    }
}

const server = new Hono()
    .use("/api/*", requestLogger(logger))
    .route("/", createApp(db, auth, brands))
    .all("/api/*", (c) => apiError(c, "not_found", 404));

// In production the API also serves the built client (same origin).
const staticDir = process.env.STATIC_DIR;
if (staticDir) {
    server.route("/", staticRoutes(staticDir));
    logger.info({ staticDir }, "Serving the client");
}

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: server.fetch, port }, () => {
    logger.info(`Listening on http://localhost:${port}`);
});
