import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { PACKAGE_DIR } from "./support";

// Harness tests for the README of the layer (AC-40, AC-33, AC-34). They check that the required
// topics are present, not the exact wording. Only this package is read (AC-48).

const README = join(PACKAGE_DIR, "README.md");

function readme(): string {
  return existsSync(README) ? readFileSync(README, "utf8") : "";
}

test.describe("AC-40: README of the layer", () => {
  test("AC-40: README.md exists in the package", () => {
    expect(existsSync(README)).toBe(true);
  });

  test("AC-40: it names the command for a run", () => {
    expect(readme()).toContain("pnpm test:ha");
  });

  test("AC-40: it explains the setup with onboarding and the user e2e", () => {
    expect(readme()).toMatch(/Onboarding[\s\S]*`e2e`|`e2e`[\s\S]*Onboarding/);
  });

  test("AC-40: it names .env.local and .env.example for the credentials", () => {
    const text = readme();
    expect(text).toContain(".env.local");
    expect(text).toContain(".env.example");
  });

  test("AC-40: it states the rule to use only a test instance", () => {
    expect(readme()).toMatch(/nur[^\n]*Testinstanz/i);
  });

  test("AC-40: it states the rule of a clean working tree", () => {
    expect(readme()).toContain("Arbeitsbaum");
  });

  test("AC-40: it warns not to operate the instance during a run", () => {
    expect(readme()).toMatch(/nicht[^\n]*bedien/i);
  });

  test("AC-40: it explains how to protect the token", () => {
    expect(readme()).toMatch(/Token[^\n]*(nie|nicht|kein)/i);
  });

  test("AC-40: it describes the configuration field focusable", () => {
    expect(readme()).toContain("focusable");
  });

  test("AC-40: it refers to the inventory for moving a card into its own repo", () => {
    expect(readme()).toContain("docs/ha-bestandsliste.md");
  });

  test("AC-40: it lists copy steps for moving a card", () => {
    expect(readme()).toMatch(/kopier/i);
  });

  test("AC-40: it mentions that HA_E2E_URL has no sub path (origin only)", () => {
    expect(readme()).toMatch(
      /HA_E2E_URL[^\n]*(Unterpfad|Origin)|(Unterpfad|Origin)[^\n]*HA_E2E_URL/,
    );
  });

  test("AC-40: it explains that HA selectors depend on the UI language", () => {
    const text = readme();
    expect(text).toContain("Deutsch");
    expect(text).toContain("Englisch");
  });

  test("AC-40: it requires type module in the package.json of the card", () => {
    expect(readme()).toContain('"type": "module"');
  });

  test("AC-40: it states that cards without ES modules (CommonJS) are not supported", () => {
    expect(readme()).toContain("CommonJS");
  });
});

/** Text of the section whose heading line starts with `heading`, up to the next `## ` heading. */
function section(heading: string): string {
  const text = readme();
  const start = text.indexOf(heading);
  if (start === -1) return "";
  const rest = text.slice(start + heading.length);
  const next = rest.search(/^## /m);
  return next === -1 ? rest : rest.slice(0, next);
}

/** Lines of the README that mention `needle`. */
function linesWith(needle: string): string[] {
  return readme()
    .split("\n")
    .filter((line) => line.includes(needle));
}

const CONFIG_FIELDS = [
  "build.script",
  "build.file",
  "entities.main",
  "entities.driver",
  "entities.foreign",
  "dashboard.cards",
  "picker.search",
  "picker.name",
  "focusable",
];
const DRIVER_FIELDS = ["id", "initial", "changed", "expectedDisplay"];

test.describe("AC-40: the README documents every configuration field", () => {
  for (const field of CONFIG_FIELDS) {
    test(`AC-40: it names the field ${field}`, () => {
      expect(readme()).toContain(`\`${field}\``);
    });
  }

  for (const field of DRIVER_FIELDS) {
    test(`AC-40: it names the driver field ${field}`, () => {
      expect(section("## Konfiguration der Karte")).toContain(`\`${field}\``);
    });
  }

  test("AC-40: it states that build.file is optional and has a default", () => {
    const line = linesWith("`build.file`").join("\n");
    expect(line).toMatch(/optional/i);
    expect(line).toMatch(/Vorgabe|Standard/i);
  });

  test("AC-40: the field list matches config.d.mts (every top-level key is named)", () => {
    const declaration = readFileSync(join(PACKAGE_DIR, "src", "config.d.mts"), "utf8");
    const resolved = declaration.slice(declaration.indexOf("interface ResolvedConfig"));
    const body = resolved.slice(0, resolved.indexOf("\n}"));
    const userKeys = ["build", "entities", "focusable", "dashboard", "picker"];
    for (const key of userKeys) expect(body).toMatch(new RegExp(`\\n\\s+${key}:`));
    for (const key of userKeys) expect(section("## Konfiguration der Karte")).toContain(key);
  });
});

test.describe("AC-35 and AC-40: results, token risk, setup and copy steps", () => {
  test("AC-35: the README names the screenshot folder ha-e2e-results/screenshots/", () => {
    expect(readme()).toContain("ha-e2e-results/screenshots/");
  });

  test("AC-40: the setup names the admin user e2e", () => {
    expect(readme()).toContain("Admin-Nutzer `e2e`");
  });

  test("AC-22: the token section names the residual risk DEBUG_FILE", () => {
    const rules = section("## Regeln");
    expect(rules).toContain("DEBUG_FILE");
    expect(rules).toMatch(/Restrisiko/i);
  });

  test("AC-22: the token section names Playwright variables with a free output path", () => {
    const rules = section("## Regeln");
    expect(rules).toMatch(/PLAYWRIGHT_\w+/);
    expect(rules).toMatch(/Ausgabepfad/i);
  });

  test("AC-34: .title and .value are their own bullet, valid for every card", () => {
    const line = linesWith("`.title`").find((candidate) => candidate.startsWith("- "));
    expect(line).toBeDefined();
    expect(line).toContain("`.value`");
    expect(line).toMatch(/jede/i);
  });

  test("AC-34: .title and .value are not listed under the focusable condition", () => {
    const text = readme();
    const focusableCondition = text.indexOf("Bei `true`");
    const titleLine = text.indexOf("`.title`");
    expect(focusableCondition === -1 || titleLine < focusableCondition).toBe(true);
  });

  test("AC-33: the README names the contrast limit 3:1 of the focus ring", () => {
    expect(readme()).toMatch(/3\s?:\s?1/);
  });

  test("AC-40: the copy steps name ha-e2e.yml", () => {
    expect(section("## Karte in ein eigenes Repo verschieben")).toContain("ha-e2e.yml");
  });

  test("AC-40: the copy steps name the scripts ha:up and ha:down", () => {
    const copy = section("## Karte in ein eigenes Repo verschieben");
    expect(copy).toContain("ha:up");
    expect(copy).toContain("ha:down");
  });

  test("AC-40: the copy steps name the workspace: dependency", () => {
    expect(section("## Karte in ein eigenes Repo verschieben")).toContain("workspace:");
  });
});

test.describe("AC-22 and AC-40: gitignore rules and preflight checks in the README", () => {
  test("AC-22: the copy steps take over the three .env rules into the .gitignore of the new repo", () => {
    const copy = section("## Karte in ein eigenes Repo verschieben");
    expect(copy).toContain(".gitignore");
    expect(copy).toContain("`.env`");
    expect(copy).toContain("`.env.*`");
    expect(copy).toContain("`!.env.example`");
  });

  test("AC-40: the preflight sentence names the module check next to configuration and variables", () => {
    const start = section("## Lauf starten");
    expect(start).toMatch(/Konfiguration/);
    expect(start).toMatch(/Variablen/);
    expect(start).toMatch(/Modul/);
    expect(start).toContain('"type": "module"');
  });
});

test.describe("AC-33 and AC-34: how to enable the focus check", () => {
  test("AC-33: the README names the focus ring colour --primary-text-color", () => {
    expect(readme()).toContain("--primary-text-color");
  });

  test("AC-33: the README requires an inset of at least 3 px", () => {
    expect(readme()).toMatch(/3\s?px/);
  });

  test("AC-34: the README names the classes .title and .value", () => {
    const text = readme();
    expect(text).toContain("`.title`");
    expect(text).toContain("`.value`");
  });
});
