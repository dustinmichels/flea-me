import { fileURLToPath, URL } from "node:url";

import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import vueDevTools from "vite-plugin-vue-devtools";

// `--mode demo`: static build for GitHub Pages, no Worker; src/demo.ts fakes the API.
export default defineConfig(({ mode }) => ({
  base: mode === "demo" ? "/flea-me/" : "/",
  plugins: [vue(), vueDevTools(), tailwindcss(), mode !== "demo" && cloudflare()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
}));
