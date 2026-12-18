import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { cleanupScratch, PACKAGE_DIR, scratchDir, thrownMessage, validConfig } from "./support";

// Harness tests for src/config.mjs (ADR 0003, decision 2A).
//
// Contract the tests pin down:
//   loadCardConfig(cardDir: string) -> ResolvedConfig
//     Reads `<cardDir>/ha-e2e.config.json`. Throws an Error whose message names the file
//     `ha-e2e.config.json` and, for an invalid value, the field as a dotted path (e.g.
//     `entities.driver.id`). No HA access, no TypeScript loading.
//   Fields: name (kebab-case), build { script (default "deploy:dev"), file (optional, default
//     "dist/<name>-card.js"; an override must be a relative path inside the card folder ending in
//     ".js", else error naming `build.file`) }, entities
//     { main, driver { id, initial, changed, expectedDisplay }, foreign }, focusable, dashboard
//     { cards }, picker { search, name }.
//   ResolvedConfig contains the input values plus the derived values:
//     element "<name>-card", cardType "custom:<name>-card", dashboard.urlPath "e2e-<name>",
//     resourceUrl "/local/cards/<name>-card.js", testEntity "sensor.e2e_<name with _>".

test.afterAll(cleanupScratch);

type Config = Record<string, unknown>;

type Resolved = import("../src/config.mjs").ResolvedConfig;

let configModule: typeof import("../src/config.mjs");
test.beforeAll(async () => {
  configModule = await import("../src/config.mjs");
});

function cardWith(config: Config | string): string {
  const dir = scratchDir("ha-e2e-config-");
  writeFileSync(
    join(dir, "ha-e2e.config.json"),
    typeof config === "string" ? config : JSON.stringify(config),
  );
  return dir;
}

/** Deep copy of the valid config with the value at `path` replaced (or removed for `undefined`). */
function mutate(path: string, value: unknown): Config {
  const copy = JSON.parse(JSON.stringify(validConfig())) as Config;
  const keys = path.split(".");
  const last = keys.pop() as string;
  let target = copy;
  for (const key of keys) target = target[key] as Config;
  if (value === undefined) delete target[last];
  else target[last] = value;
  return copy;
}

const load = (config: Config | string): Resolved => configModule.loadCardConfig(cardWith(config));

test.describe("AC-5: values are taken from the card's own configuration", () => {
  test("AC-5: the element name is derived from the name", () => {
    expect(load(mutate("name", "wetter")).element).toBe("wetter-card");
  });

  test("AC-5: the card type is custom:<name>-card", () => {
    expect(load(mutate("name", "wetter")).cardType).toBe("custom:wetter-card");
  });

  test("AC-5: the dashboard url path is e2e-<name>", () => {
    expect(load(mutate("name", "wetter")).dashboard.urlPath).toBe("e2e-wetter");
  });

  test("AC-5: the resource url is /local/cards/<name>-card.js", () => {
    expect(load(mutate("name", "wetter")).resourceUrl).toBe("/local/cards/wetter-card.js");
  });

  test("AC-5: the virtual test entity replaces dashes with underscores", () => {
    expect(load(mutate("name", "living-room")).testEntity).toBe("sensor.e2e_living_room");
  });

  test("AC-5: the build file comes from the configuration", () => {
    expect(load(mutate("build.file", "out/x.js")).build.file).toBe("out/x.js");
  });

  test("AC-5: the build file defaults to dist/<name>-card.js", () => {
    const config = mutate("name", "demo");
    delete (config.build as Config).file;

    expect(load(config).build.file).toBe("dist/demo-card.js");
  });

  test("AC-5: the build script defaults to deploy:dev", () => {
    expect(load(mutate("build.script", undefined)).build.script).toBe("deploy:dev");
  });

  test("AC-5: an explicit build script is kept", () => {
    expect(load(mutate("build.script", "build:ha")).build.script).toBe("build:ha");
  });

  test("AC-5: entities come from the configuration", () => {
    const resolved = load(mutate("entities.main", "sensor.other_main"));

    expect(resolved.entities.main).toBe("sensor.other_main");
  });

  test("AC-5: the search text and the expected name of the picker come from the configuration", () => {
    const resolved = load(mutate("picker", { search: "Wetter", name: "Wetterkarte" }));

    expect(resolved.picker).toEqual({ search: "Wetter", name: "Wetterkarte" });
  });

  test("AC-5: the focusable flag comes from the configuration", () => {
    expect(load(mutate("focusable", true)).focusable).toBe(true);
  });

  test("AC-5: two cards yield no common derived value", () => {
    const first = load(mutate("name", "alpha"));
    const second = load(mutate("name", "beta"));

    const derived = (r: Resolved) => [r.element, r.dashboard.urlPath, r.resourceUrl, r.testEntity];
    const shared = derived(first).filter((value) => derived(second).includes(value));
    expect(shared).toEqual([]);
  });

  // Static guard (already green before the implementation; it keeps the layer free of card values).
  test("AC-5: no value of the room temperature card is hardcoded in the layer sources", () => {
    const forbidden = /room-temperature|raumtemperatur|demo_temperature|demo_light/i;
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else files.push(path);
      }
    };
    for (const dir of ["src", "bin"]) walk(join(PACKAGE_DIR, dir));

    const offenders = files.filter((file) => forbidden.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});

test.describe("AC-6: invalid configuration is reported with field and file", () => {
  const cases: Array<[string, string, unknown]> = [
    ["name missing", "name", undefined],
    ["name not kebab-case", "name", "Wetter Karte"],
    ["name wrong type", "name", 42],
    ["build.file absolute path", "build.file", "/etc/x.js"],
    ["build.file leaving the card folder", "build.file", "../other/x.js"],
    ["build.file not ending in .js", "build.file", "dist/x.ts"],
    ["entities.main missing", "entities.main", undefined],
    ["entities.main not an entity id", "entities.main", "main"],
    ["entities.driver.id missing", "entities.driver.id", undefined],
    ["entities.driver.initial wrong type", "entities.driver.initial", "ten"],
    ["entities.driver.changed wrong type", "entities.driver.changed", "thirty"],
    ["entities.driver.expectedDisplay wrong type", "entities.driver.expectedDisplay", 30],
    ["entities.foreign missing", "entities.foreign", undefined],
    ["focusable wrong type", "focusable", "yes"],
    ["focusable missing", "focusable", undefined],
    ["dashboard.cards wrong type", "dashboard.cards", "none"],
    ["picker.search missing", "picker.search", undefined],
    ["picker.name wrong type", "picker.name", 7],
  ];

  for (const [label, path, value] of cases) {
    test(`AC-6: ${label} names the field ${path}`, () => {
      expect(thrownMessage(() => load(mutate(path, value)))).toContain(path);
    });

    test(`AC-6: ${label} names ha-e2e.config.json`, () => {
      expect(thrownMessage(() => load(mutate(path, value)))).toContain("ha-e2e.config.json");
    });
  }

  // Allowlist: the ADR lists the fields of every object (name, build{script,file},
  // entities{main,driver{id,initial,changed,expectedDisplay},foreign}, focusable,
  // dashboard{cards}, picker{search,name}). Anything else is a typo and is rejected.
  const unknownFields = [
    "extra",
    "build.flie",
    "entities.extra",
    "entities.driver.extra",
    "dashboard.extra",
    "picker.extra",
  ];
  const SECRET_VALUE = "value-that-must-not-leak-42";

  for (const path of unknownFields) {
    test(`AC-6: unknown field ${path} names the field and the file`, () => {
      const message = thrownMessage(() => load(mutate(path, SECRET_VALUE)));

      expect(message).toContain(path);
      expect(message).toContain("ha-e2e.config.json");
    });

    test(`AC-6: unknown field ${path} does not echo its value`, () => {
      const message = thrownMessage(() => load(mutate(path, SECRET_VALUE)));

      expect(message).not.toBe("");
      expect(message).not.toContain(SECRET_VALUE);
    });
  }

  test("AC-6: dashboard cards keep arbitrary Lovelace keys", () => {
    const config = mutate("dashboard.cards", [{ type: "custom:fake-card", any_key: 1 }]);

    expect(thrownMessage(() => load(config))).toBe("");
  });

  test("AC-6: a missing configuration file names ha-e2e.config.json", () => {
    const dir = scratchDir("ha-e2e-config-");

    expect(thrownMessage(() => configModule.loadCardConfig(dir))).toContain("ha-e2e.config.json");
  });

  test("AC-6: invalid JSON names ha-e2e.config.json", () => {
    expect(thrownMessage(() => load("{ not json"))).toContain("ha-e2e.config.json");
  });

  test("AC-6: a configuration that is not an object names ha-e2e.config.json", () => {
    expect(thrownMessage(() => load("[]"))).toContain("ha-e2e.config.json");
  });

  test("AC-6: a missing card folder is reported as an error, not as a crash", () => {
    const missing = join(scratchDir("ha-e2e-config-"), "does-not-exist");

    expect(thrownMessage(() => configModule.loadCardConfig(missing))).toContain(
      "ha-e2e.config.json",
    );
  });

  test("AC-6: a read error other than a missing file is not reported as missing", () => {
    const dir = scratchDir("ha-e2e-config-");
    mkdirSync(join(dir, "ha-e2e.config.json"));

    const message = thrownMessage(() => configModule.loadCardConfig(dir));

    expect(message).toContain("ha-e2e.config.json");
    expect(message).not.toMatch(/fehlt/);
  });

  test("AC-6: a valid configuration does not throw", () => {
    expect(thrownMessage(() => load(validConfig()))).toBe("");
  });
});
