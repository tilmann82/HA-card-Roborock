import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "@playwright/test";
import { loadCardConfig } from "../src/config.mjs";
import { createDeploy, DEFAULT_DEPLOY_TIMEOUT_MS } from "../src/deploy";
import { createHaClient } from "../src/ha-client";
import { runSetup } from "../src/setup";

// Project `ha-setup` (ADR 0003): runner check, preflight, entity check and provisioning for the
// card in HA_E2E_CARD_DIR. All logic lives in src/setup.ts.
test("set up the Home Assistant instance for the card", async () => {
  const cardDir = process.env.HA_E2E_CARD_DIR;
  if (!cardDir) throw new Error("HA_E2E_CARD_DIR fehlt: Tests über `pnpm test:ha` starten.");
  const config = loadCardConfig(cardDir);

  await runSetup({
    env: process.env,
    config,
    createClient: createHaClient,
    deploy: createDeploy({
      cwd: cardDir,
      script: config.build.script,
      timeoutMs: DEFAULT_DEPLOY_TIMEOUT_MS,
    }),
    readBuild: () => readFile(join(cardDir, config.build.file), "utf8"),
  });
});
