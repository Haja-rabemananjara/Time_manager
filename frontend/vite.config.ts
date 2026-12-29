import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(import.meta.dirname), "");

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
    server: {
      proxy: {
        "/api": {
          target: env.VITE_PROXY_TARGET || "http://localhost:8000",
          changeOrigin: true,
        },
      },
    },
    build: {
      rollupOptions: {
        // redirect.html receives the Microsoft sign-in popup (MSAL redirect bridge).
        input: {
          main: path.resolve(import.meta.dirname, "index.html"),
          redirect: path.resolve(import.meta.dirname, "redirect.html"),
        },
        output: {
          manualChunks(id) {
            if (
              id.includes("node_modules/recharts") ||
              id.includes("node_modules/d3-")
            ) {
              return "charts";
            }
            if (id.includes("node_modules/@azure/")) return "microsoft";
          },
        },
      },
    },
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: "./src/test/setup.ts",
      // The CI runs in UTC: so do local runs, unless TZ asks for another zone.
      env: { VITE_API_URL: "/api", TZ: process.env.TZ ?? "UTC" },
      testTimeout: 20000,
      maxWorkers: 4,
      coverage: {
        provider: "v8",
        reporter: ["text", "lcov", "html"],
        include: ["src/**/*.{ts,tsx}"],
        exclude: [
          "src/components/ui/**",
          "src/main.tsx",
          "src/microsoft-redirect.ts",
          "src/test/**",
          "src/**/*.d.ts",
          "src/features/dashboard/types.ts",
          "src/lib/utils.ts",
        ],
        thresholds: { lines: 80, statements: 80, perFile: true },
      },
    },
  };
});
