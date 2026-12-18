import { defineConfig } from "vite";
import tailwind from "@tailwindcss/vite";
const api = "http://127.0.0.1:" + (process.env.TALLI_API_PORT ?? 8093);
export default defineConfig({
  plugins: [tailwind()],
  server: {
    host: "127.0.0.1",
    port: 5187,
    strictPort: true,
    watch: { usePolling: true, interval: 600 },
    proxy: { "/api": api, "/oauth2": api, "/login/oauth2": api },
  },
});
