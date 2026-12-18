import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 개발 중에는 Vite(프론트, :5173)가 /ws, /api 요청을 wrangler dev(Worker + Durable Object, :8787)로 넘겨요.
export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 800, rollupOptions: { input: { main: "index.html", test: "test/index.html" } } },
  server: {
    port: 5173,
    proxy: {
      "/ws": { target: "http://127.0.0.1:8787", ws: true },
      "/test/ws": { target: "http://127.0.0.1:8787", ws: true },
      "/api": { target: "http://127.0.0.1:8787" },
    },
  },
});
