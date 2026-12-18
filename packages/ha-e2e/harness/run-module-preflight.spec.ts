import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  cleanupScratch,
  createFixtureRepo,
  FAKE_TOKEN,
  installFakeExecutable,
  runRunner,
  scratchDir,
} from "./support";

// Harness tests for the module preflight of bin/run.mjs (AC-40 note: cards without "type": "module"
// are not supported). Without it Playwright would load the layer sources as CommonJS and fail late
// with an unclear error. A fake `pnpm` records whether Playwright would have been started.

test.afterAll(cleanupScratch);

function runWithPackageJson(
  packageJson: string | null,
  config?: string,
): {
  status: number | null;
  output: string;
  started: boolean;
} {
  const repo = createFixtureRepo(config === undefined ? {} : { config });
  const packagePath = join(repo.cardDir, "package.json");
  if (packageJson === null) rmSync(packagePath);
  else writeFileSync(packagePath, packageJson);
  const record = join(scratchDir("ha-e2e-record-"), "started");
  const bin = installFakeExecutable("pnpm", [
    'import { writeFileSync } from "node:fs";',
    `writeFileSync(${JSON.stringify(record)}, "started");`,
  ]);
  const { status, output } = runRunner({ repo, bin });
  return { status, output, started: existsSync(record) };
}

const WITHOUT_MODULE = '{ "name": "fake-card" }\n';
const COMMONJS = '{ "name": "fake-card", "type": "commonjs" }\n';

test.describe("the runner aborts when the card is not an ES module package", () => {
  test("AC-40: a package.json without type module exits non-zero", () => {
    expect(runWithPackageJson(WITHOUT_MODULE).status).not.toBe(0);
  });

  test("AC-40: the message names type module in German", () => {
    const { output } = runWithPackageJson(WITHOUT_MODULE);
    expect(output).toContain('"type": "module"');
    expect(output).toContain("package.json");
  });

  test("AC-40: Playwright is not started", () => {
    expect(runWithPackageJson(WITHOUT_MODULE).started).toBe(false);
  });

  test("AC-40: type commonjs is rejected as well", () => {
    expect(runWithPackageJson(COMMONJS).status).not.toBe(0);
  });

  test("AC-40: a card with type module starts Playwright", () => {
    expect(runWithPackageJson('{ "name": "fake-card", "type": "module" }\n').started).toBe(true);
  });

  test("AC-22: the message does not contain the token", () => {
    expect(runWithPackageJson(WITHOUT_MODULE).output).not.toContain(FAKE_TOKEN);
  });
});

test.describe("the runner reports an unreadable package.json with its own message", () => {
  test("AC-40: a missing package.json exits non-zero without starting Playwright", () => {
    const { status, started } = runWithPackageJson(null);
    expect(status).not.toBe(0);
    expect(started).toBe(false);
  });

  test("AC-40: a missing package.json is reported as missing, not as a missing type module", () => {
    const { output } = runWithPackageJson(null);
    expect(output).toContain("package.json");
    expect(output).toMatch(/fehlt|nicht gefunden|nicht vorhanden/i);
    expect(output).not.toMatch(/braucht/);
  });

  test("AC-40: an invalid package.json exits non-zero without starting Playwright", () => {
    const { status, started } = runWithPackageJson("{ not json");
    expect(status).not.toBe(0);
    expect(started).toBe(false);
  });

  test("AC-40: an invalid package.json is reported as invalid JSON, not as a missing type module", () => {
    const { output } = runWithPackageJson("{ not json");
    expect(output).toContain("package.json");
    expect(output).toMatch(/JSON/);
    expect(output).not.toMatch(/braucht/);
  });
});

test.describe("the order of the checks", () => {
  test("AC-6: a configuration error is reported before the module error", () => {
    const { output } = runWithPackageJson(WITHOUT_MODULE, "{ not json");
    expect(output).toContain("ha-e2e.config.json");
    expect(output).not.toContain('"type": "module"');
  });
});
