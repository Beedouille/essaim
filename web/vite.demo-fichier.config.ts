/*
 * Démo en UN SEUL fichier HTML (à ouvrir sans serveur, ex. pour tourner des tutos).
 *   npm run demo:fichier -w @essaim/web
 * Tout est intégré (scripts, styles, polices) ; il faut seulement Internet pour la carte.
 */
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  define: { "import.meta.env.VITE_PUBLIC_ORIGIN": JSON.stringify("https://essaim-app.fr") },
  build: {
    target: "es2022",
    outDir: "dist-demo-fichier",
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    modulePreload: false,
    chunkSizeWarningLimit: 50_000,
    rollupOptions: { input: "demo/index.html", output: { inlineDynamicImports: true } },
  },
});
