// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";

// Where the browser bundle ends up: Cloudflare build (Lovable) -> dist/client; Node server build (VPS) -> .output/public
const clientOut = process.env.NITRO_PRESET === "node-server" ? ".output/public" : "dist/client";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    plugins: [
      VitePWA({
        // registration happens only in src/lib/pwa-register.ts (guards preview/dev/iframe)
        injectRegister: null,
        registerType: "autoUpdate",
        manifest: false, // public/manifest.webmanifest
        filename: "sw.js",
        outDir: clientOut, // the static (browser) output served at "/"
        devOptions: { enabled: false },
        workbox: {
          // app shell only — personal data lives in per-account IndexedDB, never in these caches
          globDirectory: clientOut,
          globPatterns: ["**/*.{js,mjs,css,woff2,ttf,png,svg,ico,webmanifest}"],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          navigateFallback: null,
          cleanupOutdatedCaches: true,
          additionalManifestEntries: [{ url: "/offline", revision: String(Date.now()) }],
          runtimeCaching: [
            {
              urlPattern: ({ request, url }) => request.mode === "navigate" && !url.pathname.startsWith("/~oauth") && !url.pathname.startsWith("/api/"),
              handler: "NetworkFirst",
              options: {
                cacheName: "rusedx-pages",
                networkTimeoutSeconds: 4,
                expiration: { maxEntries: 30 },
                plugins: [{ handlerDidError: async () => (await caches.match("/offline", { ignoreSearch: true })) ?? Response.error() }],
              },
            },
            {
              urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com",
              handler: "CacheFirst",
              options: { cacheName: "rusedx-webfonts", expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 } },
            },
          ],
        },
      }),
    ],
  },
});
