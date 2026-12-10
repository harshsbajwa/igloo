import { defineConfig } from "vite"

import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  server: { port: 5173 },
  optimizeDeps: { include: ["three/webgpu"], exclude: ["@effect/ui-three"] },
  plugins: [cloudflare()]
})
