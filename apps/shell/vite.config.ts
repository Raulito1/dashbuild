import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { federation } from "@module-federation/vite";

export default defineConfig({
  plugins: [
    react(),
    federation({
      name: "dashbuild_shell",
      remotes: {
        dashbuild_studio: {
          type: "module",
          name: "dashbuild_studio",
          entry: "http://localhost:5174/remoteEntry.js",
          entryGlobalName: "dashbuild_studio",
          shareScope: "default",
        },
        dashbuild_pulse: {
          type: "module",
          name: "dashbuild_pulse",
          entry: "http://localhost:5175/remoteEntry.js",
          entryGlobalName: "dashbuild_pulse",
          shareScope: "default",
        },
        dashbuild_ai: {
          type: "module",
          name: "dashbuild_ai",
          entry: "http://localhost:5176/remoteEntry.js",
          entryGlobalName: "dashbuild_ai",
          shareScope: "default",
        },
      },
      shared: {
        react: { singleton: true, requiredVersion: "^19.0.0" },
        "react-dom": { singleton: true, requiredVersion: "^19.0.0" },
        "react-router-dom": { singleton: true },
        "@reduxjs/toolkit": { singleton: true },
        "react-redux": { singleton: true },
        echarts: { singleton: true },
      },
    }),
  ],
  resolve: {
    alias: {
      "@dashbuild/shared": path.resolve(
        __dirname,
        "../../packages/shared/src/index.ts",
      ),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:3001", changeOrigin: true },
    },
  },
  build: {
    target: "chrome89",
  },
});
