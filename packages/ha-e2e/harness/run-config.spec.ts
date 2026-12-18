import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  cleanupScratch,
  createFixtureRepo,
  FAKE_TOKEN,
  FAKE_URL,
  installFakeExecutable,
  runRunner,
  scratchDir,
  validConfig,
} from "./support";

// Harness tests for the configuration check in bin/run.mjs (AC-6, ADR 0003, "Datenfluss", step 2).
// The check runs in the runner, before Playwright starts and therefore before any access to the
// instance. A fake `pnpm` stands in for Playwright; it records whether it was started.

test.afterAll(cleanupScratch);

function runWithConfig(config: object | string | null): {
  status: number | null;
  output: string;
  started: boolean;
} {
  const record = join(scratchDir("ha-e2e-record-"), "started");
  const bin = installFakeExecutable("pnpm", [
    'import { writeFileSync } from "node:fs";',
    `writeFileSync(${JSON.stringify(record)}, "started");`,
  ]);
  const { status, output } = runRunner({ repo: createFixtureRepo({ config }), bin });
  return { status, output, started: existsSync(record) };
}

function without(path: string[]): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(validConfig())) as Record<string, unknown>;
  let target = copy;
  for (const key of path.slice(0, -1)) target = target[key] as Record<string, unknown>;
  delete target[path[path.length - 1] as string];
  return copy;
}

test.describe("AC-6: the runner aborts on an invalid configuration before Playwright", () => {
  test("AC-6: a missing required field exits non-zero", () => {
    expect(runWithConfig(without(["entities", "main"])).status).not.toBe(0);
  });

  test("AC-6: the message names the field", () => {
    expect(runWithConfig(without(["entities", "main"])).output).toContain("entities.main");
  });

  test("AC-6: the message names the configuration file", () => {
    expect(runWithConfig(without(["entities", "main"])).output).toContain("ha-e2e.config.json");
  });

  test("AC-6: Playwright is not started", () => {
    expect(runWithConfig(without(["entities", "main"])).started).toBe(false);
  });

  test("AC-6: a field of the wrong type names the field", () => {
    const config = { ...validConfig(), focusable: "yes" };

    const { status, output } = runWithConfig(config);

    expect(output).toContain("focusable");
    expect(status).not.toBe(0);
  });

  test("AC-6: an unknown field names field and file, exits non-zero, starts no Playwright", () => {
    const config = { ...validConfig(), build: { script: "deploy:dev", flie: "dist/x.js" } };

    const { status, output, started } = runWithConfig(config);

    expect(output).toContain("build.flie");
    expect(output).toContain("ha-e2e.config.json");
    expect(output).not.toContain("dist/x.js");
    expect(status).not.toBe(0);
    expect(started).toBe(false);
  });

  test("AC-6: a missing configuration file exits non-zero and names the file", () => {
    const { status, output, started } = runWithConfig(null);

    expect(output).toContain("ha-e2e.config.json");
    expect(status).not.toBe(0);
    expect(started).toBe(false);
  });

  test("AC-6: invalid JSON exits non-zero without a stack trace", () => {
    const { status, output } = runWithConfig("{ not json");

    expect(output).toContain("ha-e2e.config.json");
    expect(output).not.toMatch(/\n\s+at /);
    expect(status).not.toBe(0);
  });

  test("AC-6: the message contains neither the token nor the url", () => {
    const { output } = runWithConfig(without(["entities", "main"]));

    expect(output).toContain("entities.main");
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    expect(output).not.toContain(FAKE_URL);
  });

  test("AC-6: a valid configuration starts Playwright", () => {
    const { status, started } = runWithConfig(validConfig());

    expect(started).toBe(true);
    expect(status).toBe(0);
  });
});
