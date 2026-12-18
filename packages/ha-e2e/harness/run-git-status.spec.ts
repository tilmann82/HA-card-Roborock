import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  cleanupScratch,
  createFixtureRepo,
  GIT_DIR,
  installFakeExecutable,
  noopPnpm,
  runRunner,
  scratchDir,
} from "./support";

// Harness tests for the runner's git status comparison (AC-24, fail-closed). A fake `git` logs its
// arguments and answers `status` as scripted. `rev-parse` (repo root lookup) is handed to the
// real git, so the runner still finds the fixture repo.

test.afterAll(cleanupScratch);

interface FakeGit {
  /** Exit code per `status` call (index = call number); later calls use the last entry. */
  exitCodes: number[];
  /** Stdout per `status` call, same indexing. */
  outputs?: string[];
}

function runWithFakeGit(git: FakeGit) {
  const bin = noopPnpm();
  const dir = scratchDir("ha-e2e-fake-git-");
  const log = join(dir, "git-calls.log");
  const counter = join(dir, "git-counter");
  installFakeExecutable(
    "git",
    [
      'import { spawnSync } from "node:child_process";',
      'import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";',
      "const args = process.argv.slice(2);",
      `appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + "\\n");`,
      'if (args[0] !== "status") {',
      `  const real = spawnSync(${JSON.stringify(join(GIT_DIR, "git"))}, args, { stdio: "inherit" });`,
      "  process.exit(real.status ?? 1);",
      "}",
      `const spec = ${JSON.stringify(git)};`,
      `const counter = ${JSON.stringify(counter)};`,
      "const n = existsSync(counter) ? Number(readFileSync(counter, 'utf8')) : 0;",
      "writeFileSync(counter, String(n + 1));",
      "const pick = (list, fallback) => list[Math.min(n, list.length - 1)] ?? fallback;",
      "process.stdout.write(pick(spec.outputs ?? [''], ''));",
      "process.exitCode = pick(spec.exitCodes, 0);",
    ],
    bin,
  );
  const result = runRunner({
    repo: createFixtureRepo(),
    bin,
    pathTail: [dirname(process.execPath)],
  });
  const calls = existsSync(log)
    ? readFileSync(log, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as string[])
    : [];
  return { ...result, calls };
}

test.describe("AC-24: unreadable git status fails the run (fail-closed)", () => {
  test("AC-24: exits non-zero when git status fails before and after the run", () => {
    expect(runWithFakeGit({ exitCodes: [128] }).status).toBe(1);
  });

  test("AC-24: the message names git status as unreadable", () => {
    expect(runWithFakeGit({ exitCodes: [128] }).output).toMatch(/git status/i);
  });

  test("AC-24: exits non-zero when git status fails only after the run", () => {
    expect(runWithFakeGit({ exitCodes: [0, 128] }).status).toBe(1);
  });

  test("AC-24: exits non-zero when git status fails only before the run", () => {
    expect(runWithFakeGit({ exitCodes: [128, 0] }).status).toBe(1);
  });

  test("AC-24: a readable, unchanged git status keeps a clean run green", () => {
    expect(runWithFakeGit({ exitCodes: [0], outputs: [" M a.ts\n"] }).status).toBe(0);
  });
});

test.describe("AC-24: git status lists files inside untracked folders", () => {
  test("AC-24: every git status call uses --porcelain with -uall", () => {
    const { calls } = runWithFakeGit({ exitCodes: [0] });

    const statusCalls = calls.filter((args) => args[0] === "status");
    expect(statusCalls.length).toBeGreaterThanOrEqual(2);
    for (const args of statusCalls) {
      expect(args, `arguments: ${args.join(" ")}`).toEqual(
        expect.arrayContaining(["--porcelain", "-uall"]),
      );
    }
  });

  test("AC-24: a new file reported after the run fails the run", () => {
    const { status, output } = runWithFakeGit({
      exitCodes: [0],
      outputs: ["?? newdir/a.txt\n", "?? newdir/a.txt\n?? newdir/b.txt\n"],
    });

    expect(status).toBe(1);
    expect(output).toContain("newdir/b.txt");
  });
});
