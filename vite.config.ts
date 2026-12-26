import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: { "/api": "http://127.0.0.1:3000" },
  },
  build: {
    outDir: "dist/client",
    emptyOutDir: true,
    // The CSP allows fonts only from this origin, so fonts must ship as files.
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
  },
});
