import { existsSync, readFileSync } from "node:fs";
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

// Harness tests for the argument filter wiring in bin/run.mjs (AC-23). A fake `pnpm` records its
// argv; if it is never started, no record exists. No HA, no real Playwright.

test.afterAll(cleanupScratch);

function runWithArgs(args: string[]): {
  status: number | null;
  output: string;
  starts: string[][];
} {
  const record = join(scratchDir("ha-e2e-args-"), "argv.jsonl");
  const bin = installFakeExecutable("pnpm", [
    'import { appendFileSync } from "node:fs";',
    `appendFileSync(${JSON.stringify(record)}, JSON.stringify(process.argv.slice(2)) + "\\n");`,
  ]);
  const { status, output } = runRunner({ repo: createFixtureRepo(), bin, args });
  const starts = existsSync(record)
    ? readFileSync(record, "utf8")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as string[])
    : [];
  return { status, output, starts };
}

test.describe("AC-23: the runner filters its arguments before starting Playwright", () => {
  test("AC-23: --no-deps makes the runner exit with a non-zero code", () => {
    expect(runWithArgs(["--no-deps"]).status).not.toBe(0);
  });

  test("AC-23: --no-deps prevents Playwright from being started", () => {
    expect(runWithArgs(["--no-deps"]).starts).toEqual([]);
  });

  test("AC-23: the rejection message names the argument and not the token", () => {
    const { output } = runWithArgs(["--no-deps"]);

    expect(output).toContain("--no-deps");
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-23: --trace=on is rejected without starting Playwright", () => {
    const { status, starts } = runWithArgs(["--trace=on"]);

    expect(status).not.toBe(0);
    expect(starts).toEqual([]);
  });

  test("AC-23: --project=harness is passed on to Playwright", () => {
    const { starts } = runWithArgs(["--project=harness"]);

    expect(starts).toHaveLength(1);
    expect(starts[0]).toContain("--project=harness");
  });
});
