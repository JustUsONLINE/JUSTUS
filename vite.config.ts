import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/@firebase/")) {
            const name = id.split("/node_modules/@firebase/")[1]?.split("/")[0];
            if (["app", "auth", "firestore", "functions", "storage", "app-check"].includes(name || "")) return `firebase-${name}`;
            return "firebase-core";
          }
          if (id.includes("/node_modules/firebase/")) return "firebase-api";
          if (id.includes("/node_modules/react-router")) return "router";
          if (id.includes("/node_modules/lucide-react/")) return "icons";
        },
      },
    },
  },
});
