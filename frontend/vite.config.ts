import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => {
  // `process.env` holds shell variables only: Vite does not load .env files
  // into it before the config runs. loadEnv reads them explicitly, so
  // VITE_PROXY_TARGET can live in .env.local like every other setting.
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
        // Same origin in dev as in production, where nginx serves /api.
        "/api": {
          target: env.VITE_PROXY_TARGET || "http://localhost:8000",
          changeOrigin: true,
        },
      },
    },
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: "./src/test/setup.ts",
      // Windows dev machines are slow: the 5 s default makes tests time out.
      env: { VITE_API_URL: "/api" },
      testTimeout: 20000,
      // Fewer parallel workers so they all start in time on a busy machine.
      maxWorkers: 4,
      coverage: {
        provider: "v8",
        reporter: ["text", "lcov", "html"],
        include: ["src/**/*.{ts,tsx}"],
        exclude: [
          "src/components/ui/**",
          "src/main.tsx",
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
