import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// One configuration for all cards (ADR 0003). The runner passes the card folder through
// HA_E2E_CARD_DIR; without it (plain `pnpm test` of the layer) only the harness project is usable.
const cardDir = process.env.HA_E2E_CARD_DIR;

export default defineConfig({
  testDir: "harness",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  outputDir: join(cardDir ?? ".", "ha-e2e-results", "artifacts"),
  use: { trace: "off", video: "off" },
  projects: [
    { name: "harness", testMatch: "**/*.spec.ts" },
    {
      name: "ha-setup",
      testDir: "setup",
      testMatch: "**/*.setup.ts",
      dependencies: ["harness"],
      // The build (`deploy:dev`) does not fit into the 30 s default limit.
      timeout: 180_000,
      teardown: "ha-teardown",
    },
    {
      name: "ha",
      testDir: join(cardDir ?? "e2e-ha-unset", "e2e-ha"),
      testMatch: "**/*.spec.ts",
      dependencies: ["ha-setup"],
    },
    { name: "ha-teardown", testDir: "setup", testMatch: "**/*.teardown.ts" },
  ],
});
