import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [
    tanstackStart({ spa: { enabled: true } }),
    react(),
    tailwind(),
    nitro(),
  ],
});
