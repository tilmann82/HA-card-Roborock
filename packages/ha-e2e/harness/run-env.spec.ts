import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  cleanupScratch,
  createFixtureRepo,
  FAKE_TOKEN,
  FAKE_URL,
  installFakeExecutable,
  noopPnpm,
  PACKAGE_DIR,
  RUNNER,
  runRunner,
  scratchDir,
} from "./support";

// Harness tests for the runner's startup and environment (ADR 0003, "Datenfluss", steps 1 to 3).
// The runner is started with the card folder as cwd inside a temporary git repo; `.env.local` is
// read from the repo root found via `git rev-parse --show-toplevel`. A fake `pnpm` stands in for
// Playwright. No HA instance, no real Playwright.

test.afterAll(cleanupScratch);

test.describe("AC-9: runner aborts before the first test when a variable is missing", () => {
  test("AC-9: runner script exists", () => {
    expect(existsSync(RUNNER)).toBe(true);
  });

  test("AC-9: an empty token exits non-zero and names HA_E2E_TOKEN but not HA_E2E_URL", () => {
    const { status, output } = runRunner({
      repo: createFixtureRepo(),
      bin: noopPnpm(),
      env: { HA_E2E_TOKEN: "" },
    });

    expect(output).toContain("HA_E2E_TOKEN");
    expect(output).not.toContain("HA_E2E_URL");
    expect(status).not.toBe(0);
  });

  test("AC-9: an empty url exits non-zero and names HA_E2E_URL but not HA_E2E_TOKEN", () => {
    const { status, output } = runRunner({
      repo: createFixtureRepo(),
      bin: noopPnpm(),
      env: { HA_E2E_URL: "" },
    });

    expect(output).toContain("HA_E2E_URL");
    expect(output).not.toContain("HA_E2E_TOKEN");
    expect(status).not.toBe(0);
  });

  test("AC-9: both empty names both variables", () => {
    const { output } = runRunner({
      repo: createFixtureRepo(),
      bin: noopPnpm(),
      env: { HA_E2E_URL: "", HA_E2E_TOKEN: "" },
    });

    expect(output).toContain("HA_E2E_URL");
    expect(output).toContain("HA_E2E_TOKEN");
  });

  test("AC-9: the message points to .env.local", () => {
    const { output } = runRunner({
      repo: createFixtureRepo(),
      bin: noopPnpm(),
      env: { HA_E2E_TOKEN: "" },
    });

    expect(output).toContain(".env.local");
  });

  test("AC-9: the message never contains the other variable's value", () => {
    const { output } = runRunner({
      repo: createFixtureRepo(),
      bin: noopPnpm(),
      env: { HA_E2E_TOKEN: "" },
    });

    expect(output).toContain("HA_E2E_TOKEN");
    expect(output).not.toContain(FAKE_URL);
  });

  test("AC-9: a whitespace-only token counts as missing", () => {
    const { status, output } = runRunner({
      repo: createFixtureRepo(),
      bin: noopPnpm(),
      env: { HA_E2E_TOKEN: "  \t  " },
    });

    expect(output).toContain("HA_E2E_TOKEN");
    expect(status).not.toBe(0);
  });

  test("AC-9: without .env.local and without variables both are named, without a stack trace", () => {
    const { output, status } = runRunner({
      repo: createFixtureRepo(),
      bin: noopPnpm(),
      env: { HA_E2E_URL: "", HA_E2E_TOKEN: "" },
    });

    expect(output).toContain("HA_E2E_URL");
    expect(output).not.toMatch(/\n\s+at |Error:/);
    expect(status).not.toBe(0);
  });

  test("AC-9: Playwright is not started when a variable is missing", () => {
    const record = join(scratchDir("ha-e2e-record-"), "started");
    const bin = installFakeExecutable("pnpm", [
      'import { writeFileSync } from "node:fs";',
      `writeFileSync(${JSON.stringify(record)}, "started");`,
    ]);

    runRunner({ repo: createFixtureRepo(), bin, env: { HA_E2E_TOKEN: "" } });

    expect(existsSync(record)).toBe(false);
  });
});

test.describe("AC-9: runner reads .env.local from the repo root", () => {
  test("AC-9: values from .env.local at the repo root satisfy the check", () => {
    const repo = createFixtureRepo({
      envLocal: `HA_E2E_URL=${FAKE_URL}\nHA_E2E_TOKEN=${FAKE_TOKEN}\n`,
    });

    const { status } = runRunner({
      repo,
      bin: noopPnpm(),
      env: {
        HA_E2E_URL: undefined as unknown as string,
        HA_E2E_TOKEN: undefined as unknown as string,
      },
    });

    expect(status).toBe(0);
  });

  test("AC-9: a value set in the shell takes precedence over .env.local", () => {
    const repo = createFixtureRepo({
      envLocal: `HA_E2E_URL=${FAKE_URL}\nHA_E2E_TOKEN=${FAKE_TOKEN}\n`,
    });

    const { status, output } = runRunner({ repo, bin: noopPnpm(), env: { HA_E2E_TOKEN: "" } });

    expect(output).toContain("HA_E2E_TOKEN");
    expect(status).not.toBe(0);
  });
});

test.describe("AC-9: runner when the child process cannot be started", () => {
  test("AC-9: exits non-zero and names pnpm without leaking values", () => {
    const { status, output } = runRunner({
      repo: createFixtureRepo(),
      bin: scratchDir("ha-e2e-empty-path-"),
      pathTail: [],
    });

    expect(output).toContain("pnpm");
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    expect(output).not.toContain(FAKE_URL);
    expect(status).not.toBe(0);
  });
});

interface ChildRecord {
  args: string[];
  cwd: string;
  runner: string | null;
  cardDir: string | null;
  debugFile: string | null;
  token: string | null;
}

function runRecording(debugFile?: string): { record: ChildRecord | null; cardDir: string } {
  const repo = createFixtureRepo();
  const file = join(scratchDir("ha-e2e-record-"), "child.json");
  const bin = installFakeExecutable("pnpm", [
    'import { writeFileSync } from "node:fs";',
    "const env = process.env;",
    `writeFileSync(${JSON.stringify(file)}, JSON.stringify({`,
    "  args: process.argv.slice(2), cwd: process.cwd(),",
    "  runner: env.HA_E2E_RUNNER ?? null, cardDir: env.HA_E2E_CARD_DIR ?? null,",
    "  debugFile: env.DEBUG_FILE ?? null, token: env.HA_E2E_TOKEN ?? null,",
    "}));",
  ]);
  runRunner({
    repo,
    bin,
    env: debugFile ? { DEBUG_FILE: debugFile } : {},
  });
  const record = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as ChildRecord) : null;
  return { record, cardDir: repo.cardDir };
}

test.describe("AC-9: environment and command of the Playwright child", () => {
  test("AC-9: the child is `pnpm exec playwright test` with the layer configuration", () => {
    const { record } = runRecording();

    expect(record?.args.slice(0, 5)).toEqual([
      "exec",
      "playwright",
      "test",
      "-c",
      "playwright.ha.config.ts",
    ]);
  });

  test("AC-9: the child runs in the layer package folder", () => {
    const { record } = runRecording();

    expect(record?.cwd).toBe(PACKAGE_DIR.replace(/\/$/, ""));
  });

  test("AC-9: the child gets the runner marker", () => {
    const { record } = runRecording();

    expect(record?.runner).toBe("1");
  });

  test("AC-9: the child gets the card folder (cwd of the runner) in HA_E2E_CARD_DIR", () => {
    const { record, cardDir } = runRecording();

    expect(record?.cardDir).toBe(cardDir);
  });

  test("AC-9: the child still receives the token", () => {
    const { record } = runRecording();

    expect(record?.token).toBe(FAKE_TOKEN);
  });

  test("AC-23: the child does not see DEBUG_FILE although the caller set it", () => {
    const { record } = runRecording("/tmp/ha-e2e-debug.log");

    expect(record).not.toBeNull();
    expect(record?.debugFile).toBeNull();
  });
});
