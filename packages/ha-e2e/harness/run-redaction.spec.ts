import { expect, test } from "@playwright/test";
import {
  cleanupScratch,
  createFixtureRepo,
  FAKE_TOKEN,
  installFakeExecutable,
  type RunnerResult,
  runRunner,
} from "./support";

// Harness tests for the runner's output filtering (AC-22). A fake `pnpm` prints a scripted output
// (containing the fake token) and exits with a scripted code. No HA, no real Playwright.

test.afterAll(cleanupScratch);

interface FakeChild {
  /** Chunks written to stdout, each followed by a short pause so they arrive separately. */
  stdout?: string[];
  stderr?: string[];
  exitCode?: number;
}

function runWithFakeChild(script: FakeChild): RunnerResult {
  const bin = installFakeExecutable("pnpm", [
    `const script = ${JSON.stringify(script)};`,
    "const pause = () => new Promise((resolve) => setTimeout(resolve, 30));",
    "for (const chunk of script.stdout ?? []) { process.stdout.write(chunk); await pause(); }",
    "for (const chunk of script.stderr ?? []) { process.stderr.write(chunk); await pause(); }",
    "process.exitCode = script.exitCode ?? 0;",
  ]);
  return runRunner({ repo: createFixtureRepo(), bin });
}

test.describe("AC-22: runner filters the child's console output", () => {
  test("AC-22: token printed on stdout is masked", () => {
    const { stdout } = runWithFakeChild({ stdout: [`token=${FAKE_TOKEN}\n`] });

    expect(stdout).toContain("token=***");
  });

  test("AC-22: token printed on stdout never reaches the runner's output", () => {
    const { output } = runWithFakeChild({ stdout: [`token=${FAKE_TOKEN}\n`] });

    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-22: token printed on stderr is masked", () => {
    const { stderr } = runWithFakeChild({ stderr: [`Error: bad ${FAKE_TOKEN}\n`] });

    expect(stderr).toContain("Error: bad ***");
  });

  test("AC-22: token printed on stderr never reaches the runner's output", () => {
    const { output } = runWithFakeChild({ stderr: [`Error: bad ${FAKE_TOKEN}\n`] });

    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-22: token split across two child writes is masked", () => {
    const half = Math.floor(FAKE_TOKEN.length / 2);

    const { stdout, output } = runWithFakeChild({
      stdout: [`value ${FAKE_TOKEN.slice(0, half)}`, `${FAKE_TOKEN.slice(half)} end\n`],
    });

    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    expect(stdout).toContain("value *** end");
  });

  test("AC-22: token in the last line without newline is masked", () => {
    const { stdout, output } = runWithFakeChild({ stdout: [`final ${FAKE_TOKEN}`] });

    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    expect(stdout).toContain("final ***");
  });

  test("AC-22: output without the token is passed through unchanged", () => {
    const { stdout, stderr } = runWithFakeChild({
      stdout: ["Running 3 tests using 1 worker\n", "  3 passed (1.2s)\n"],
      stderr: ["a warning line\n"],
    });

    expect(stdout).toContain("Running 3 tests using 1 worker\n  3 passed (1.2s)\n");
    expect(stderr).toContain("a warning line\n");
  });
});

test.describe("AC-22: runner fails the run when something was masked", () => {
  test("AC-22: exits non-zero although the child exited with 0", () => {
    const { status } = runWithFakeChild({ stdout: [`leak ${FAKE_TOKEN}\n`], exitCode: 0 });

    expect(status).not.toBe(0);
    expect(status).not.toBeNull();
  });

  test("AC-22: the message states that output was masked, without the token", () => {
    const { output } = runWithFakeChild({ stdout: [`leak ${FAKE_TOKEN}\n`] });

    expect(output).toMatch(/maskiert/i);
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-22: a leak on stderr alone also fails the run", () => {
    const { status, output } = runWithFakeChild({ stderr: [`leak ${FAKE_TOKEN}\n`], exitCode: 0 });

    expect(status).not.toBe(0);
    expect(output).toMatch(/maskiert/i);
  });

  test("AC-22: a clean run with exit code 0 stays green", () => {
    const { status, output } = runWithFakeChild({ stdout: ["  1 passed (0.5s)\n"], exitCode: 0 });

    expect(status).toBe(0);
    expect(output).not.toMatch(/maskiert/i);
  });

  test("AC-22: a clean run passes the child's non-zero exit code through", () => {
    expect(runWithFakeChild({ stdout: ["  1 failed\n"], exitCode: 1 }).status).toBe(1);
  });
});
