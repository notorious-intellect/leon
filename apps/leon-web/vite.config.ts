import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    // The editor imports the fixture vault JSON straight out of
    // packages/leon-core/tests/fixtures (single source of truth), so the dev
    // server must allow serving files from the repo root.
    fs: { allow: ["../.."] },
  },
});