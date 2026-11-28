import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tanstackRouter from "@tanstack/router-plugin/vite";
import { VitePWA } from "vite-plugin-pwa";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import Icons from "unplugin-icons/vite";
import rootPackage from "../../package.json" with { type: "json" };

// https://vite.dev/config/
export default defineConfig({
    plugins: [
        tanstackRouter({
            target: "react",
            autoCodeSplitting: true,
        }),
        // Compiles messages/*.json into src/paraglide (committed, like the
        // route tree, so type checks and lint work without a build).
        paraglideVitePlugin({
            project: "./project.inlang",
            outdir: "./src/paraglide",
            // See src/i18n.ts.
            strategy: ["custom-device", "baseLocale"],
            outputStructure: "locale-modules",
            emitTsDeclarations: true,
            emitGitIgnore: false,
            emitPrettierIgnore: true,
            emitReadme: false,
        }),
        react(),
        // Material Symbols as React components: `~icons/material-symbols/<name>`.
        // 24px like the MD3 icon grid; classes like `size-5` override it.
        Icons({
            compiler: "jsx",
            jsx: "react",
            iconCustomizer(_collection, _icon, props) {
                props.width = "24";
                props.height = "24";
            },
        }),
        tailwindcss(),
        VitePWA({
            registerType: "prompt",
            manifest: false, // Manifest is shipped separately.
            includeAssets: [
                "favicon-16x16.png",
                "favicon-32x32.png",
                "apple-touch-icon.png",
            ],
            workbox: {
                globPatterns: [
                    "**/*.{js,css,html,ico,png,svg,webp,woff2,json}",
                ],
                // Only the browser's install dialog shows these.
                globIgnores: ["screenshots/**"],
                cleanupOutdatedCaches: true,
                clientsClaim: true,
                navigateFallback: "/index.html",
                // API requests must reach the server, never the SPA shell.
                navigateFallbackDenylist: [/^\/api\//],
                runtimeCaching: [
                    {
                        // Matched brand logos never change (the API sends
                        // them immutable), so they show offline too. Only
                        // 200s: a 404 or a 503 ("not now") must be asked
                        // again. The cache name is `LOGO_CACHE` in
                        // `features/brands/brand-logos.ts`.
                        urlPattern: ({ url }) =>
                            url.pathname.startsWith("/api/brands/logos/"),
                        handler: "CacheFirst",
                        options: {
                            cacheName: "brand-logos",
                            expiration: {
                                maxEntries: 1000,
                                maxAgeSeconds: 365 * 24 * 60 * 60,
                            },
                            cacheableResponse: { statuses: [200] },
                        },
                    },
                ],
            },
        }),
    ],
    define: {
        __APP_VERSION__: JSON.stringify(rootPackage.version),
    },
    server: {
        // `npm run dev:api` serves the API; same origin as in production.
        proxy: { "/api": "http://localhost:3000" },
    },
    build: {
        sourcemap: true,
    },
});
