import { spawn, spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { expect, test } from "@playwright/test";
import {
  baseEnv,
  cleanupScratch,
  createFixtureRepo,
  FAKE_TOKEN,
  FAKE_URL,
  GIT_DIR,
  installFakeExecutable,
  RUNNER,
} from "./support";

// Harness tests for signal handling and cleanup of bin/run.mjs (AC-36: runner signals and
// cleanup). A fake `pnpm` stands in for Playwright: the main run prints "ready" and waits for a
// signal (or ends on its own), a run with `--project=ha-teardown` is the cleanup run. The signal
// goes to the wrapper pid only, like `kill -INT <pid>`. Fake tokens only.

const SIGNALS = ["SIGINT", "SIGTERM"] as const;
const bins: string[] = [];

function orphans(): string[] {
  return bins.filter((dir) => spawnSync("pgrep", ["-f", dir]).status === 0);
}

test.afterAll(async () => {
  const deadline = Date.now() + 3_000;
  while (orphans().length > 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const leftovers = orphans();
  for (const dir of leftovers) spawnSync("pkill", ["-9", "-f", dir]);
  cleanupScratch();
  expect(leftovers, "orphaned fake child processes after the run").toEqual([]);
});

interface FakeOptions {
  /** "wait": print ready and end after a signal (late lines carry the token). "finish": exit alone. */
  main: "wait" | "finish";
  mainExit?: number;
  teardownExit?: number;
}

interface Outcome {
  status: number | null;
  output: string;
}

function installFakePnpm({ main, mainExit = 0, teardownExit = 0 }: FakeOptions): string {
  const bin = installFakeExecutable("pnpm", [
    "const args = process.argv.slice(2);",
    `const token = ${JSON.stringify(FAKE_TOKEN)};`,
    'if (args.includes("--project=ha-teardown")) {',
    '  process.stdout.write("teardown-run args=" + args.join(" ") + "\\n");',
    '  process.stdout.write("teardown-env runner=" + process.env.HA_E2E_RUNNER + "\\n");',
    '  process.stdout.write("teardown-leak " + token + "\\n");',
    `  process.exit(${teardownExit});`,
    "}",
    ...(main === "wait"
      ? [
          "const startParent = process.ppid;",
          "setInterval(() => { if (process.ppid !== startParent) process.exit(3); }, 100);",
          "const done = (name) => {",
          '  process.stdout.write("late stdout after " + name + " " + token + "\\n");',
          '  process.stderr.write("late stderr after " + name + " " + token + "\\n");',
          '  process.stdout.write("main-done after " + name + "\\n");',
          "  process.exit(0);",
          "};",
          'process.on("SIGINT", () => done("SIGINT"));',
          'process.on("SIGTERM", () => done("SIGTERM"));',
          'process.stdout.write("ready\\n");',
        ]
      : ['process.stdout.write("ready\\n");', `process.exit(${mainExit});`]),
  ]);
  bins.push(bin);
  return bin;
}

function run(options: FakeOptions, signal: NodeJS.Signals | null): Promise<Outcome> {
  const bin = installFakePnpm(options);
  const repo = createFixtureRepo();
  const runner = spawn(process.execPath, [RUNNER], {
    cwd: repo.cardDir,
    env: {
      ...baseEnv(),
      PATH: `${bin}:${dirname(process.execPath)}:${GIT_DIR}`,
      HA_E2E_URL: FAKE_URL,
      HA_E2E_TOKEN: FAKE_TOKEN,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  return new Promise((resolve) => {
    let output = "";
    let signalled = false;
    const onData = (chunk: Buffer) => {
      output += chunk.toString("utf8");
      if (!signalled && signal !== null && output.includes("ready\n")) {
        signalled = true;
        runner.kill(signal);
      }
    };
    runner.stdout.on("data", onData);
    runner.stderr.on("data", onData);
    const watchdog = setTimeout(() => runner.kill("SIGKILL"), 15_000);
    runner.once("close", (status) => {
      clearTimeout(watchdog);
      resolve({ status, output });
    });
  });
}

const teardownRuns = (output: string): number => output.split("teardown-run").length - 1;

for (const signal of SIGNALS) {
  test.describe(`AC-36: runner after ${signal}`, () => {
    test(`AC-36: ${signal} is forwarded and the child's late lines arrive masked`, async () => {
      const { output } = await run({ main: "wait" }, signal);

      expect(output).toContain(`late stdout after ${signal} ***`);
      expect(output).toContain(`late stderr after ${signal} ***`);
    });

    test(`AC-22: output after ${signal} never contains the token`, async () => {
      const { output } = await run({ main: "wait" }, signal);

      expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    });

    test(`AC-36: the exit code after ${signal} is not 0 and the signal is reported`, async () => {
      const { status, output } = await run({ main: "wait" }, signal);

      expect(output).toContain(signal);
      expect(status).not.toBeNull();
      expect(status).not.toBe(0);
    });

    test(`AC-36: the teardown project runs once with --no-deps after ${signal}`, async () => {
      const { output } = await run({ main: "wait" }, signal);

      expect(output).toContain(
        "teardown-run args=exec playwright test -c playwright.ha.config.ts --project=ha-teardown --no-deps",
      );
      expect(teardownRuns(output)).toBe(1);
    });

    test(`AC-36: the teardown run starts after the main run ended and gets the marker`, async () => {
      const { output } = await run({ main: "wait" }, signal);

      expect(output.indexOf("main-done")).toBeGreaterThanOrEqual(0);
      expect(output.indexOf("teardown-run")).toBeGreaterThan(output.indexOf("main-done"));
      expect(output).toContain("teardown-env runner=1");
    });

    test(`AC-22: the output of the teardown run after ${signal} is masked`, async () => {
      const { output } = await run({ main: "wait" }, signal);

      expect(output).toContain("teardown-leak ***");
    });

    test(`AC-36: a failing teardown run after ${signal} is reported`, async () => {
      const { output, status } = await run({ main: "wait", teardownExit: 1 }, signal);

      expect(output).toMatch(/Aufräumen/);
      expect(status).not.toBe(0);
    });
  });
}

test.describe("AC-36: the teardown run only follows an abort", () => {
  test("AC-36: a run that ends on its own does not start the teardown run", async () => {
    const { output } = await run({ main: "finish" }, null);

    expect(teardownRuns(output)).toBe(0);
  });

  test("AC-36: a failing run without a signal passes exit code 1 and starts no teardown run", async () => {
    const { output, status } = await run({ main: "finish", mainExit: 1 }, null);

    expect(teardownRuns(output)).toBe(0);
    expect(status).toBe(1);
  });
});
