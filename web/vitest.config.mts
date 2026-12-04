import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    // next-auth imports "next/server" without an extension; let Vite resolve it (tests/unit/proxy.test.ts).
    server: { deps: { inline: ["next-auth"] } },
    include: ["tests/unit/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/core/**/*.ts", "src/lib/**/*.ts"],
      reporter: ["text", "html"],
    },
  },
});
