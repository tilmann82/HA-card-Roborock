import {
  test as base,
  expect,
  type Fixtures,
  type Page,
  type PlaywrightTestArgs,
  type PlaywrightTestOptions,
} from "@playwright/test";
import type { ResolvedConfig } from "./config.mjs";
import type { HaEnv } from "./env";
import type { HaClient } from "./ha-client";

// The runtime modules of the layer are loaded lazily inside the fixtures: a card spec imports this
// file through the pnpm symlink while Playwright lists the tests, and only the fixtures need them.
// Static imports failed there with "does not provide an export named ..." when listing the card
// specs (with and without --no-deps); dynamic import() defers the resolution until a fixture runs.
async function readHaEnv(): Promise<HaEnv> {
  return (await import("./env")).readHaEnv();
}

export type ViewName = "karten" | "breite";

/** Opens a view of the test dashboard of the card and waits until HA has left its launch screen. */
export type OpenView = (view: ViewName, options?: { edit?: boolean }) => Promise<void>;

export interface HaFixtures {
  /** Client for the HA instance from `HA_E2E_URL` and `HA_E2E_TOKEN`. */
  ha: HaClient;
  /** Resolved `ha-e2e.config.json` of the card under test (`HA_E2E_CARD_DIR`). */
  cardConfig: ResolvedConfig;
  /** Page that is logged in to the HA instance. */
  haPage: Page;
  openView: OpenView;
  /** Puts the demo entities back after the test, also when it fails. */
  restore: undefined;
}

/**
 * Init script of `haPage`: writes the HA tokens into localStorage, but only in the HA origin, so
 * that embedded foreign frames never receive them. Runs in the browser and must stay self-contained.
 */
export function seedHassTokens({ origin, tokens }: { origin: string; tokens: string }): void {
  if (window.location.origin === origin) window.localStorage.setItem("hassTokens", tokens);
}

/** Path of a view of the test dashboard of the card, e.g. `/e2e-wetter/karten` (`?edit=1` in edit mode). */
export function viewUrl(
  config: ResolvedConfig,
  view: ViewName,
  options: { edit?: boolean } = {},
): string {
  return `/${config.dashboard.urlPath}/${view}${options.edit ? "?edit=1" : ""}`;
}

function requireCardDir(): string {
  const cardDir = process.env.HA_E2E_CARD_DIR;
  if (!cardDir)
    throw new Error("Umgebungsvariable HA_E2E_CARD_DIR fehlt (Start über `pnpm test:ha`).");
  return cardDir;
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** Fixture definitions as passed to `test.extend`. */
export const haFixtures: Fixtures<HaFixtures, object, PlaywrightTestArgs & PlaywrightTestOptions> =
  {
    // biome-ignore lint/correctness/noEmptyPattern: Playwright requires a destructuring pattern.
    ha: async ({}, use) => {
      const { createHaClient } = await import("./ha-client");
      await use(createHaClient(await readHaEnv()));
    },

    // biome-ignore lint/correctness/noEmptyPattern: Playwright requires a destructuring pattern.
    cardConfig: async ({}, use) => {
      const { loadCardConfig } = await import("./config.mjs");
      await use(loadCardConfig(requireCardDir()));
    },

    haPage: async ({ page }, use) => {
      const { url, token } = await readHaEnv();
      const origin = new URL(url).origin;
      const tokens = {
        access_token: token,
        token_type: "Bearer",
        expires_in: 86_400,
        expires: Date.now() + ONE_DAY_MS,
        refresh_token: "",
        hassUrl: origin,
        clientId: `${origin}/`,
      };
      await page.addInitScript(seedHassTokens, { origin, tokens: JSON.stringify(tokens) });
      await use(page);
    },

    openView: async ({ haPage, cardConfig }, use) => {
      const { url } = await readHaEnv();
      const origin = new URL(url).origin;
      await use(async (view, options) => {
        await haPage.goto(`${origin}${viewUrl(cardConfig, view, options)}`);
        await haPage.locator("#ha-launch-screen").waitFor({ state: "hidden" });
      });
    },

    restore: async ({ ha, cardConfig }, use) => {
      const { withRestore } = await import("./restore");
      const { token } = await readHaEnv();
      await withRestore(ha, cardConfig, () => use(undefined), { token });
    },
  };

export const test = base.extend<HaFixtures>(haFixtures);
export { expect };
