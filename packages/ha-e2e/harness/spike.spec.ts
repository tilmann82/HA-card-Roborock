import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { baseEnv, cleanupScratch, createLinkedCardDir, PACKAGE_DIR } from "./support";

// Spike for risk 1 of ADR 0003: specs of a card live outside the folder of the Playwright
// configuration and import TS sources of `@factory/ha-e2e` through the pnpm symlink
// `<card>/node_modules/@factory/ha-e2e`. Playwright must transpile those sources and must load
// exactly one instance of `@playwright/test` (no "Requiring @playwright/test second time").
//
// Fixture: a card folder in a temp directory without its own @playwright/test, a symlink to this
// package, and a spec that imports `test` from "@factory/ha-e2e" and uses TS-only syntax.
// The layer configuration reads the card folder from HA_E2E_CARD_DIR (project `ha`).

const TITLE = "spike: spec outside the config folder is listed";

test.afterAll(cleanupScratch);

let listing = { status: null as number | null, output: "" };

test.beforeAll(() => {
  const card = createLinkedCardDir("ha-e2e-spike-card-");
  const spec = join(card, "e2e-ha", "spike.spec.ts");
  mkdirSync(dirname(spec), { recursive: true });
  writeFileSync(
    spec,
    [
      'import { test } from "@factory/ha-e2e";',
      "",
      "interface Marker { readonly name: string }",
      'const marker: Marker = { name: "typed" };',
      "",
      `test(${JSON.stringify(TITLE)}, () => {`,
      "  void marker;",
      "});",
      "",
    ].join("\n"),
  );

  const result = spawnSync(
    join(PACKAGE_DIR, "node_modules", ".bin", "playwright"),
    ["test", "--list", "-c", "playwright.ha.config.ts", "--project=ha"],
    {
      cwd: PACKAGE_DIR,
      env: { ...baseEnv(), HA_E2E_RUNNER: "1", HA_E2E_CARD_DIR: card },
      encoding: "utf8",
      timeout: 60_000,
    },
  );
  listing = { status: result.status, output: `${result.stdout}${result.stderr}` };
});

test.describe("Spike (ADR 0003, risk 1): TS sources of the layer through a pnpm symlink", () => {
  test("spike: the card spec importing the layer through the symlink is listed", () => {
    expect(listing.output).toContain(TITLE);
  });

  test("spike: listing succeeds with exit code 0", () => {
    expect(listing.status).toBe(0);
  });

  test("spike: only one instance of @playwright/test is loaded", () => {
    expect(listing.output).not.toMatch(/second time/i);
  });

  test("spike: the TS sources of the layer are transpiled", () => {
    expect(listing.output).not.toMatch(/SyntaxError|Cannot find module|Unexpected token/);
  });
});
