import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { PACKAGE_DIR } from "./support";

// Harness tests for the scaffold of the layer: AC-8 (no HA test in standard commands), AC-24
// (result files are ignored for every card), AC-36 (harness runs without a card and without
// .env.local), AC-48 (no root binding) and AC-49 (own workflow file).
// Everything is located from this package; root package.json and ci.yml are never read (AC-48).

const HARNESS_DIR = dirname(fileURLToPath(import.meta.url));

function git(args: string[]): { status: number | null; stdout: string } {
  const result = spawnSync("git", args, { cwd: PACKAGE_DIR, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout.trim() };
}

const repoRoot = git(["rev-parse", "--show-toplevel"]).stdout;

interface PackageJson {
  name?: string;
  private?: boolean;
  bin?: Record<string, string>;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
}

const layerPackage = JSON.parse(
  readFileSync(join(PACKAGE_DIR, "package.json"), "utf8"),
) as PackageJson;

test.describe("AC-8: the layer's own commands never need a HA instance", () => {
  test("AC-8: the layer's test script runs the harness project only", () => {
    expect(layerPackage.scripts?.test).toContain("--project=harness");
  });

  test("AC-8: the layer's test script does not start the HA run", () => {
    expect(layerPackage.scripts?.test ?? "").not.toMatch(
      /test:ha|bin\/run\.mjs|ha-e2e\s|--project=ha(?!rness)/,
    );
  });

  test("AC-8: the layer has no test:e2e script", () => {
    expect(layerPackage.scripts?.["test:e2e"]).toBeUndefined();
  });

  test("AC-8: the layer exposes the runner as bin ha-e2e", () => {
    expect(layerPackage.bin).toEqual({ "ha-e2e": "bin/run.mjs" });
  });

  test("AC-8: the layer is the private package @factory/ha-e2e", () => {
    expect(layerPackage.name).toBe("@factory/ha-e2e");
    expect(layerPackage.private).toBe(true);
  });

  // Direct reads of the HA variables: dot access, bracket access and destructuring of process.env.
  const DIRECT_HA_READ = new RegExp(
    [
      "process\\.env\\.HA_E2E_(?:URL|TOKEN)\\b",
      "process\\.env\\[\\s*[\"'`]HA_E2E_(?:URL|TOKEN)[\"'`]\\s*\\]",
      "\\{[^{}]*\\bHA_E2E_(?:URL|TOKEN)\\b[^{}]*\\}\\s*=\\s*process\\.env\\b",
    ].join("|"),
  );

  // Files whose scripts run in a CHILD process and read its own environment there. Each entry
  // needs a reason and must still contain such a read (checked below), otherwise remove it.
  const CHILD_SCRIPT_FILES = new Map([
    ["deploy.spec.ts", "child scripts check that the build does not see the token"],
  ]);

  const harnessSources = () =>
    readdirSync(HARNESS_DIR)
      .filter((file) => file.endsWith(".ts"))
      .map((file) => ({ file, text: readFileSync(join(HARNESS_DIR, file), "utf8") }));

  test("AC-8: no harness test reads HA variables from the real environment", () => {
    const readers = harnessSources()
      .filter(({ file }) => !CHILD_SCRIPT_FILES.has(file))
      .filter(({ text }) => DIRECT_HA_READ.test(text))
      .map(({ file }) => file);

    expect(readers).toEqual([]);
  });

  test("AC-8: every allowlisted file still contains a read, so the list is not stale", () => {
    const stale = harnessSources()
      .filter(({ file }) => CHILD_SCRIPT_FILES.has(file))
      .filter(({ text }) => !DIRECT_HA_READ.test(text))
      .map(({ file }) => file);

    expect(stale).toEqual([]);
  });

  // Samples are assembled so that this file itself does not contain a read.
  const read = (name: string) => `const v = process.env.${name};`;
  const bracket = (name: string, quote: string) =>
    `const v = process.env[${quote}${name}${quote}];`;
  const destructure = (name: string) => `const { ${name} } = process.${"env"};`;

  test("AC-8: the detector flags an artificial dot access", () => {
    expect(DIRECT_HA_READ.test(read("HA_E2E_TOKEN"))).toBe(true);
    expect(DIRECT_HA_READ.test(read("HA_E2E_URL"))).toBe(true);
  });

  test("AC-8: the detector flags an artificial bracket access in every quote style", () => {
    for (const quote of ['"', "'", "`"]) {
      expect(DIRECT_HA_READ.test(bracket("HA_E2E_TOKEN", quote)), quote).toBe(true);
      expect(DIRECT_HA_READ.test(bracket("HA_E2E_URL", quote)), quote).toBe(true);
    }
  });

  test("AC-8: the detector flags an artificial destructuring of process.env", () => {
    expect(DIRECT_HA_READ.test(destructure("HA_E2E_TOKEN"))).toBe(true);
    expect(DIRECT_HA_READ.test(destructure("HA_E2E_URL: url, OTHER"))).toBe(true);
  });

  test("AC-8: the detector leaves harmless code alone", () => {
    expect(DIRECT_HA_READ.test(read("HA_E2E_RUNNER"))).toBe(false);
    expect(DIRECT_HA_READ.test(destructure("HA_E2E_RUNNER"))).toBe(false);
    expect(DIRECT_HA_READ.test("const env = { HA_E2E_URL: url, HA_E2E_TOKEN: token };")).toBe(
      false,
    );
    expect(DIRECT_HA_READ.test("const { HA_E2E_URL: url } = ENV;")).toBe(false);
  });
});

test.describe("AC-24: result files of every card are ignored without its own entry", () => {
  const ignored = [
    "cards/some-new-card/ha-e2e-results/artifacts/t/test-failed-1.png",
    "cards/some-new-card/ha-e2e-results/screenshots/dark.png",
    "cards/another-card/ha-e2e-results/results.json",
  ];
  for (const path of ignored) {
    test(`AC-24: ${path} is ignored by git`, () => {
      expect(git(["check-ignore", "-q", join(repoRoot, path)]).status).toBe(0);
    });
  }

  test("AC-24: source files of a card are not ignored", () => {
    expect(
      git(["check-ignore", "-q", join(repoRoot, "cards/some-new-card/src/card.ts")]).status,
    ).toBe(1);
  });

  test("AC-24: the ignore rule lives in cards/.gitignore", () => {
    expect(existsSync(join(repoRoot, "cards", ".gitignore"))).toBe(true);
  });

  test("AC-36: cards/.gitignore lists demo/ so the repo stays clean without cards/demo", () => {
    const file = join(repoRoot, "cards", ".gitignore");
    const lines = existsSync(file)
      ? readFileSync(file, "utf8")
          .split("\n")
          .map((l) => l.trim())
      : [];

    expect(lines).toContain("demo/");
  });
});

test.describe("AC-49: the harness runs in its own workflow file", () => {
  const workflowPath = join(repoRoot, ".github", "workflows", "ha-e2e.yml");
  const workflow = existsSync(workflowPath) ? readFileSync(workflowPath, "utf8") : "";

  test("AC-49: .github/workflows/ha-e2e.yml exists", () => {
    expect(existsSync(workflowPath)).toBe(true);
  });

  test("AC-49: it is filtered to the HA area by paths", () => {
    expect(workflow).toMatch(/paths:[\s\S]*packages\/ha-e2e\/\*\*/);
  });

  test("AC-49: it runs the harness tests of the layer", () => {
    expect(workflow).toMatch(
      /pnpm[^\n]*@factory\/ha-e2e[^\n]*test|pnpm[^\n]*packages\/ha-e2e[^\n]*test/,
    );
  });

  test("AC-49: it needs no token, secret or browser download", () => {
    expect(workflow).not.toMatch(/secrets\.|HA_E2E_TOKEN|playwright install/);
  });
});

test.describe("AC-48: the harness has no binding to root files", () => {
  const sources = readdirSync(HARNESS_DIR)
    .filter((file) => file.endsWith(".ts") && file !== "scaffold.spec.ts")
    .map((file) => ({ file, text: readFileSync(join(HARNESS_DIR, file), "utf8") }));
  const ciName = ["ci", "yml"].join(".");

  test("AC-48: no harness helper or test mentions the CI workflow ci.yml", () => {
    expect(sources.filter(({ text }) => text.includes(ciName)).map(({ file }) => file)).toEqual([]);
  });

  test("AC-48: no harness helper or test climbs to a root package.json", () => {
    const climbing = sources
      .filter(({ text }) =>
        /\.\.\/\.\.\/package\.json|"\.\.",\s*"\.\.",\s*"package\.json"/.test(text),
      )
      .map(({ file }) => file);

    expect(climbing).toEqual([]);
  });
});
