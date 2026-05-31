import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1900,
    rollupOptions: {
      output: {
        manualChunks: {
          geoman: ["@geoman-io/maplibre-geoman-free"],
          turf: ["@turf/turf"],
        },
      },
    },
  },
});
