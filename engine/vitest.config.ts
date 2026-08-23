import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
  resolve: {
    alias: {
      // `server-only` throws on import outside a React Server Component.
      // Tests exercise these modules directly, so stub it out.
      "server-only": path.resolve(__dirname, "tests/stubs/serverOnly.ts"),
    },
  },
});
