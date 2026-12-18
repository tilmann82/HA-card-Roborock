import { test } from "@playwright/test";
import { loadCardConfig } from "../src/config.mjs";
import { createHaClient } from "../src/ha-client";
import { runTeardown } from "../src/teardown";

// Project `ha-teardown` (ADR 0003): removes the test entity and verifies the cleanup.
test("clean up the Home Assistant instance after the card tests", async () => {
  const cardDir = process.env.HA_E2E_CARD_DIR;
  if (!cardDir) throw new Error("HA_E2E_CARD_DIR fehlt: Tests über `pnpm test:ha` starten.");

  await runTeardown({
    env: process.env,
    config: loadCardConfig(cardDir),
    createClient: createHaClient,
  });
});
