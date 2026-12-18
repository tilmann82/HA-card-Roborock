import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { desiredState } from "../src/desired-state";
import { type FakeHaResponse, type RecordedRequest, withFakeHa } from "./ha-server-fakes";
import { DRIVER, FOREIGN, TEST_ENTITY } from "./provision-fakes";
import {
  cleanupScratch,
  createFixtureRepo,
  FAKE_TOKEN,
  PACKAGE_DIR,
  resolveConfig,
  runPlaywright,
  validConfig,
} from "./support";

// Harness tests for src/fixtures.ts, exported through src/index.ts (ADR 0003, increment 6):
// AC-4 (cards use the central layer), AC-18 (a changed demo entity is restored after the test,
// passed or failed), AC-25/AC-26 (views of the test dashboard are reachable through `openView`).
// No browser and no real HA: the `restore` fixture is run in a child Playwright process against a
// local fake server; `haPage` needs a browser and is therefore only covered at the final
// acceptance in a real HA (increment 9), here only by its declaration.
//
// Contract the tests pin down:
//   fixtures.ts exports `test`, `expect`, `haFixtures` (object passed to `test.extend`, keys `ha`,
//     `cardConfig`, `haPage`, `openView`, `restore`) and `viewUrl(config, view)`.
//   viewUrl(config, "karten" | "breite") -> "/<dashboard url path>/<view path>", e.g.
//     "/e2e-fake/karten" (ADR: dashboard `e2e-<name>`, views `karten` and `breite`).
//   Fixture `restore`: snapshot (GET of the foreign entity) before the test, restore (POST
//     turn_on/turn_off, set_value, state of the test entity) after it, also when the test fails.
//     Client and configuration come from HA_E2E_URL/HA_E2E_TOKEN and HA_E2E_CARD_DIR.
//   index.ts exports everything a card needs: `test`, `expect`, `haFixtures`, `viewUrl`.

test.afterAll(cleanupScratch);

type FixturesModule = typeof import("../src/fixtures");
type IndexModule = typeof import("../src/index");

let fixtures: FixturesModule;
let index: IndexModule;
test.beforeAll(async () => {
  fixtures = await import("../src/fixtures");
  index = await import("../src/index");
});

test.describe("AC-4: cards get test, expect and the fixtures from the central layer only", () => {
  for (const name of ["ha", "cardConfig", "haPage", "openView", "restore"]) {
    test(`AC-4: haFixtures declares the fixture ${name}`, () => {
      expect(Object.keys(fixtures.haFixtures)).toContain(name);
    });
  }

  test("AC-4: the index exports the extended test of the fixtures", () => {
    expect(index.test).toBe(fixtures.test);
  });

  test("AC-4: the index exports expect", () => {
    expect(index.expect).toBe(fixtures.expect);
  });

  test("AC-4: the index exports the fixture definitions", () => {
    expect((index as Partial<FixturesModule>).haFixtures).toBe(fixtures.haFixtures);
  });

  test("AC-4: the index exports viewUrl", () => {
    expect(typeof (index as Partial<FixturesModule>).viewUrl).toBe("function");
  });
});

test.describe("AC-25/AC-26: openView leads to the views of the test dashboard of the card", () => {
  test("AC-25: the view karten lies below the dashboard url path of the card", () => {
    expect(fixtures.viewUrl(resolveConfig(), "karten")).toBe("/e2e-fake/karten");
  });

  test("AC-26: the view breite lies below the dashboard url path of the card", () => {
    expect(fixtures.viewUrl(resolveConfig(), "breite")).toBe("/e2e-fake/breite");
  });

  test("AC-5: the url follows the card name, not a fixed one", () => {
    const other = resolveConfig({ ...validConfig(), name: "wetter", build: {} });

    expect(fixtures.viewUrl(other, "karten")).toBe("/e2e-wetter/karten");
  });
});

// --- Edit mode (AC-27): viewUrl(config, view, { edit: true }) appends "?edit=1" ---

type ViewUrlWithOptions = (
  config: ReturnType<typeof resolveConfig>,
  view: "karten" | "breite",
  options?: { edit?: boolean },
) => string;

test.describe("AC-27: the view can be opened in edit mode", () => {
  test("AC-27: with edit the url of the view carries the query edit=1", () => {
    const viewUrl = fixtures.viewUrl as unknown as ViewUrlWithOptions;

    expect(viewUrl(resolveConfig(), "karten", { edit: true })).toBe("/e2e-fake/karten?edit=1");
  });

  test("AC-27: without edit the url stays free of a query", () => {
    const viewUrl = fixtures.viewUrl as unknown as ViewUrlWithOptions;

    expect(viewUrl(resolveConfig(), "karten", { edit: false })).toBe("/e2e-fake/karten");
  });
});

// --- haPage: the tokens belong to the real origin, also if HA_E2E_URL has a path ---
// Contract: `new URL(HA_E2E_URL).origin` is the origin for the init script argument, `hassUrl` and
// `clientId` of the tokens (no trailing slash handling by regex).

type InitScriptCall = { script: unknown; arg: { origin: string; tokens: string } };

async function seededArg(haUrl: string): Promise<InitScriptCall["arg"]> {
  const calls: InitScriptCall[] = [];
  const page = {
    addInitScript: async (script: unknown, arg: InitScriptCall["arg"]) => {
      calls.push({ script, arg });
    },
  };
  const names = ["HA_E2E_RUNNER", "HA_E2E_URL", "HA_E2E_TOKEN"] as const;
  const previous = names.map((name) => process.env[name]);
  const values = ["1", haUrl, FAKE_TOKEN];
  names.forEach((name, i) => {
    process.env[name] = values[i];
  });
  try {
    const haPage = fixtures.haFixtures.haPage as unknown as (
      args: { page: unknown },
      use: (page: unknown) => Promise<void>,
    ) => Promise<void>;
    await haPage({ page }, async () => {});
  } finally {
    names.forEach((name, i) => {
      if (previous[i] === undefined) delete process.env[name];
      else process.env[name] = previous[i];
    });
  }
  const first = calls[0];
  if (!first) throw new Error("addInitScript was not called by the haPage fixture");
  return first.arg;
}

test.describe("AC-22/AC-25: tokens are set for the real origin of HA_E2E_URL", () => {
  test("AC-25: a URL with a path leads to the origin without the path", async () => {
    const arg = await seededArg("http://ha.local:8123/foo/");

    expect(arg.origin).toBe("http://ha.local:8123");
  });

  test("AC-25: hassUrl and clientId of the tokens use the origin without the path", async () => {
    const arg = await seededArg("http://ha.local:8123/foo/");

    const tokens = JSON.parse(arg.tokens);
    expect([tokens.hassUrl, tokens.clientId]).toEqual([
      "http://ha.local:8123",
      "http://ha.local:8123/",
    ]);
  });

  test("AC-25: a plain URL with trailing slash still leads to its origin", async () => {
    const arg = await seededArg("http://ha.local:8123/");

    expect(arg.origin).toBe("http://ha.local:8123");
  });
});

// --- Init script of `haPage`: tokens only into the HA origin ---
// Contract: fixtures.ts exports the pure, self-contained function
//   seedHassTokens({ origin, tokens }: { origin: string; tokens: string }): void
// which `haPage` passes to `page.addInitScript` (so it may only use browser globals). It writes
// `window.localStorage["hassTokens"] = tokens` only if `window.location.origin === origin`.

type SeedHassTokens = (arg: { origin: string; tokens: string }) => void;

function seedIn(locationOrigin: string): Map<string, string> {
  const stored = new Map<string, string>();
  const scope = globalThis as unknown as { window?: unknown };
  const previous = scope.window;
  scope.window = {
    location: { origin: locationOrigin },
    localStorage: { setItem: (key: string, value: string) => stored.set(key, value) },
  };
  try {
    const seed = (fixtures as Partial<{ seedHassTokens: SeedHassTokens }>).seedHassTokens;
    if (!seed) throw new Error("fixtures.ts does not export seedHassTokens");
    seed({ origin: "http://ha.local:8123", tokens: '{"access_token":"x"}' });
  } finally {
    scope.window = previous;
  }
  return stored;
}

test.describe("AC-22 (token protection): tokens are written only into the HA origin", () => {
  test("AC-22: on the HA origin the tokens are written to localStorage", () => {
    expect(seedIn("http://ha.local:8123").get("hassTokens")).toBe('{"access_token":"x"}');
  });

  test("AC-22: on a foreign origin (e.g. an embedded frame) nothing is written", () => {
    expect(seedIn("https://evil.example").size).toBe(0);
  });

  test("AC-22: on a different port of the same host nothing is written", () => {
    expect(seedIn("http://ha.local:9999").size).toBe(0);
  });
});

// --- Fixture `restore` in a child Playwright process (AC-18) ---

const SPEC_IMPORT = 'import { expect, test } from "@factory/ha-e2e";\n';
const TURN_OFF = "/api/services/input_boolean/turn_off";
const TURN_ON = "/api/services/input_boolean/turn_on";

/** Fake instance in which the foreign entity is "on", the driver at its initial value 10. */
function staticInstance(request: RecordedRequest): FakeHaResponse {
  if (request.method !== "GET") return { status: 200, json: [] };
  const states: Record<string, { state: string; attributes: Record<string, unknown> }> = {
    [FOREIGN]: { state: "on", attributes: {} },
    [DRIVER]: { state: "10", attributes: {} },
    [TEST_ENTITY]: desiredState(resolveConfig()).testEntity.state,
  };
  const id = request.path.replace("/api/states/", "");
  const found = states[id];
  return found ? { status: 200, json: found } : { status: 404 };
}

function cardWithSpec(specBody: string): string {
  const { cardDir } = createFixtureRepo();
  // The card resolves @factory/ha-e2e through its own node_modules.
  mkdirSync(join(cardDir, "node_modules", "@factory"), { recursive: true });
  symlinkSync(
    PACKAGE_DIR.replace(/\/$/, ""),
    join(cardDir, "node_modules", "@factory", "ha-e2e"),
    "dir",
  );
  const spec = join(cardDir, "e2e-ha", "restore.spec.ts");
  mkdirSync(dirname(spec), { recursive: true });
  writeFileSync(spec, `${SPEC_IMPORT}${specBody}`);
  return cardDir;
}

function runHaProject(cardDir: string, url: string) {
  return runPlaywright(["--project=ha", "--no-deps"], {
    HA_E2E_RUNNER: "1",
    HA_E2E_URL: url,
    HA_E2E_TOKEN: FAKE_TOKEN,
    HA_E2E_CARD_DIR: cardDir,
  });
}

function indexOfCall(requests: RecordedRequest[], method: string, path: string): number {
  return requests.findIndex((request) => request.method === method && request.path === path);
}

test.describe("AC-18: the fixture restore puts a changed demo entity back after the test", () => {
  test("AC-18: after a passing test the foreign entity is switched on again", async () => {
    const cardDir = cardWithSpec(`
test("switches the foreign entity off", async ({ ha, restore }) => {
  void restore;
  await ha.rest("POST", "${TURN_OFF}", { entity_id: "${FOREIGN}" });
});
`);

    await withFakeHa(staticInstance, async (fake) => {
      const { status, output } = await runHaProject(cardDir, fake.url);

      const changed = indexOfCall(fake.requests, "POST", TURN_OFF);
      const restored = indexOfCall(fake.requests, "POST", TURN_ON);
      expect(status, output).toBe(0);
      expect(changed, "test did not change the entity").toBeGreaterThanOrEqual(0);
      expect(restored, "entity was not switched on again").toBeGreaterThan(changed);
    });
  });

  test("AC-18: after a failing test the foreign entity is switched on again", async () => {
    const cardDir = cardWithSpec(`
test("switches the foreign entity off and fails", async ({ ha, restore }) => {
  void restore;
  await ha.rest("POST", "${TURN_OFF}", { entity_id: "${FOREIGN}" });
  throw new Error("assertion failed on purpose");
});
`);

    await withFakeHa(staticInstance, async (fake) => {
      const { status, output } = await runHaProject(cardDir, fake.url);

      const changed = indexOfCall(fake.requests, "POST", TURN_OFF);
      const restored = indexOfCall(fake.requests, "POST", TURN_ON);
      expect(status, output).not.toBe(0);
      expect(restored, "entity was not switched on again").toBeGreaterThan(changed);
    });
  });

  test("AC-18: the state is read before the test changes anything", async () => {
    const cardDir = cardWithSpec(`
test("switches the foreign entity off", async ({ ha, restore }) => {
  void restore;
  await ha.rest("POST", "${TURN_OFF}", { entity_id: "${FOREIGN}" });
});
`);

    await withFakeHa(staticInstance, async (fake) => {
      await runHaProject(cardDir, fake.url);

      const snapshot = indexOfCall(fake.requests, "GET", `/api/states/${FOREIGN}`);
      const changed = indexOfCall(fake.requests, "POST", TURN_OFF);
      expect(snapshot, "state was never read").toBeGreaterThanOrEqual(0);
      expect(snapshot).toBeLessThan(changed);
    });
  });

  test("AC-18: the output of a run with the fixture never contains the token", async () => {
    const cardDir = cardWithSpec(`
test("fails", async ({ restore }) => {
  void restore;
  throw new Error("assertion failed on purpose");
});
`);

    await withFakeHa(staticInstance, async (fake) => {
      const { output } = await runHaProject(cardDir, fake.url);

      expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    });
  });
});
