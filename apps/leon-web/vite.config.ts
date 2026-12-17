import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// idea REST proxy — feature-first: the dev server proxies /leon-api/* to the
// live space (connect.example.com/links/<id>/api/v1) with the Bearer key from the
// REPO-ROOT .env. The env lookup is pinned to the repo root via import.meta.url
// (not process.cwd) so verify.ts — which spawns vite with cwd=apps/leon-web —
// still finds the creds; without them the app falls back to the committed
// public/leon-live.json snapshot and verify stays deterministic offline.
export default defineConfig(({ mode }) => {
  const root = new URL("../..", import.meta.url).pathname;
  const env = loadEnv(mode, root, "");
  const target = env.LEON_API_URL;
  return {
    plugins: [react()],
    server: {
      // Pinned so the Tauri shell's devUrl (http://localhost:5173) always
      // matches the dev server — `bun run desktop-dev` relies on it for HMR.
      port: 5173,
      strictPort: true,
      fs: { allow: ["../.."] },
      proxy: target
        ? {
            "/leon-api": {
              target,
              changeOrigin: true,
              rewrite: (p: string) => p.replace(/^\/leon-api/, ""),
              headers: env.LEON_API_KEY ? { Authorization: `Bearer ${env.LEON_API_KEY}` } : {},
            },
          }
        : undefined,
    },
  };
});