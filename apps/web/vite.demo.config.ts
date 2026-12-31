import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "/branchnook/",
  root: path.resolve(__dirname, "demo"),
  publicDir: path.resolve(__dirname, "demo/public"),
  build: {
    outDir: path.resolve(__dirname, "dist-demo"),
    emptyOutDir: true,
  },
  server: {
    fs: {
      allow: [path.resolve(__dirname)],
    },
  },
});
