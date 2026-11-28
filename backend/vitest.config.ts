import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    testTimeout: 60000,
    hookTimeout: 90000,
    fileParallelism: false,
    sequence: {
      concurrent: false,
    },
    globalSetup: [],
    setupFiles: ["./test/setup.ts"],
  },
});
