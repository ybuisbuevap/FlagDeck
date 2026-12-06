import { defineConfig } from "vitest/config";

const URL = process.env.DATABASE_URL_TEST || "postgres://postgres:postgres@localhost:5433/flagdeck_test";
process.env.DATABASE_URL = URL;
process.env.JWT_SECRET = "test-secret";

export default defineConfig({
  test: {
    globalSetup: ["./tests/globalSetup.js"],
    fileParallelism: false, // all test files share one database
    testTimeout: 20000,
    hookTimeout: 20000,
    env: { DATABASE_URL: URL, JWT_SECRET: "test-secret" },
  },
});
