import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    setupFiles: ["tests/setup.ts"],
    // All database tests share one SQLite test file, so run files sequentially.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: "test",
      // Dedicated SQLite database created by tests/global-setup.ts. Never points at dev.db.
      DATABASE_URL: "file:./test.db",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      APP_SECRET: "test-secret-not-for-production",
      BILLING_SANDBOX_ENABLED: "true",
    },
  },
});
