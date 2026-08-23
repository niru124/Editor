import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@vedit/schema": r("../../packages/schema/src/index.ts"),
      "@vedit/engine": r("../../packages/engine/src/index.ts"),
      "@vedit/plugins-core": r("../../packages/plugins-core/src/index.ts"),
    },
  },
  server: {
    port: 5173,
  },
});
