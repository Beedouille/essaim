import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => ({
  server: {
    host: true,
    proxy: { "/ws": { target: "ws://localhost:8787", ws: true }, "/ciel": { target: "http://localhost:8787" }, "/trafic": { target: "http://localhost:8787" }, "/poi": { target: "http://localhost:8787" } },
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 2500,
    // Deux pages : l'appli, et la page de téléchargement (/telecharger/).
    rollupOptions: { input: { main: "index.html", telecharger: "telecharger/index.html", demo: "demo/index.html", privacy: "privacy/index.html" } },
  },
  plugins: [
    VitePWA({
      // Dans l'appli native, pas de service worker : les fichiers sont déjà dans l'appli.
      disable: mode === "native",
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: ["favicon.svg", "icon-192.png", "icon-512.png"],
      manifest: {
        name: "ESSAIM",
        short_name: "ESSAIM",
        description: "Carte collaborative et coordination de groupe. Personne ne reste derrière.",
        lang: "fr",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#060509",
        theme_color: "#060509",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,wasm}"],
        importScripts: ["/sw-notif.js"],
        // Une nouvelle version prend le relais tout de suite, sans attendre la fermeture des onglets.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 6_000_000,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/ws/, /^\/health/, /^\/ciel/, /^\/trafic/, /^\/poi/, /^\/telecharger/, /^\/demo/, /^\/privacy/, /^\/confidentialite/],
        runtimeCaching: [
          {
            // Tuiles et polices de carte OpenFreeMap : gardées pour les coupures de réseau.
            urlPattern: ({ url }) => url.hostname === "tiles.openfreemap.org",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "ofm", expiration: { maxEntries: 3000, maxAgeSeconds: 14 * 24 * 3600 } },
          },
        ],
      },
    }),
  ],
}));
