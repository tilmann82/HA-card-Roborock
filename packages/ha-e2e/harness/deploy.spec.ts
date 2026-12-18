import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  cleanupScratch,
  FAKE_TOKEN,
  installFakeExecutable,
  rejectionMessage,
  scratchDir,
} from "./support";

// Harness tests for src/deploy.ts (ADR 0003, setup step "deploy:dev"; AC-15, AC-16).
//
// Contract the tests pin down:
//   createDeploy({ cwd, script?, command?, args?, env? }) -> () => Promise<void>
//     Runs `<command> <args>` in `cwd` (the card folder). Defaults: command "pnpm", args
//     ["run", script] with script "deploy:dev", env process.env. `args` replaces the default
//     arguments; the options exist so the tests run a small Node script instead of a build.
//   A failing run rejects with a message that contains the exit code (or the signal name) and
//   the end of the output (stdout and stderr, at most the last 4000 characters). The value of
//   env.HA_E2E_TOKEN is replaced by "***", it never appears in the message.

type DeployModule = typeof import("../src/deploy");

test.afterAll(cleanupScratch);

let deployModule: DeployModule;
test.beforeAll(async () => {
  deployModule = await import("../src/deploy");
});

const ENV = { ...process.env, HA_E2E_TOKEN: FAKE_TOKEN };
// Expression for the child script that reads the token from ITS environment (bracket access, so
// this spec never contains a direct read of the HA variables; see scaffold.spec.ts, AC-8).
const CHILD_TOKEN = 'process.env["HA_E2E_TOKEN"]';

function nodeDeploy(script: string): () => Promise<void> {
  return deployModule.createDeploy({
    cwd: scratchDir("ha-e2e-deploy-"),
    command: process.execPath,
    args: ["-e", script],
    env: ENV,
  });
}

test.describe("AC-16: the failing build step explains itself", () => {
  test("AC-15: a successful run resolves", async () => {
    const run = nodeDeploy("process.exit(0)");

    await expect(run()).resolves.toBeUndefined();
  });

  test("AC-16: the message contains the exit code", async () => {
    const run = nodeDeploy("process.exit(3)");

    const message = await rejectionMessage(run());

    expect(message).toContain("3");
  });

  test("AC-16: when the process is ended by a signal the message names the signal", async () => {
    // The signal name is assembled at runtime so the command line in the message cannot contain it.
    const run = nodeDeploy(
      "process.kill(process.pid, 'SIG' + 'TERM'); setTimeout(() => {}, 10000)",
    );

    const message = await rejectionMessage(run());

    expect(message).toContain("SIGTERM");
    expect(message).not.toContain("?");
  });

  test("AC-16: the message contains the stderr output of the build", async () => {
    const run = nodeDeploy("console.error('vite: build exploded'); process.exit(1)");

    const message = await rejectionMessage(run());

    expect(message).toContain("vite: build exploded");
  });

  test("AC-16: the message contains the stdout output of the build", async () => {
    const run = nodeDeploy("console.log('vite: transforming'); process.exit(1)");

    const message = await rejectionMessage(run());

    expect(message).toContain("vite: transforming");
  });

  test("AC-16: of a long output the message keeps the end, not the whole text", async () => {
    const run = nodeDeploy(
      "for (let i = 0; i < 5000; i++) console.log('line ' + i); process.exitCode = 1",
    );

    const message = await rejectionMessage(run());

    expect(message).toContain("line 4999");
    expect(message.length).toBeLessThan(6000);
  });

  test("AC-22: the token in the output of the build is masked", async () => {
    // The child no longer sees the token in its environment; it echoes it from another source.
    const run = nodeDeploy(
      `console.error('leak:' + ${JSON.stringify(FAKE_TOKEN)} + ':end'); process.exit(1)`,
    );

    const message = await rejectionMessage(run());

    expect(message).toContain("leak:***:end");
  });

  test("AC-22: the message never contains the token", async () => {
    const run = nodeDeploy(
      `console.error(${JSON.stringify(FAKE_TOKEN)}); console.log(${JSON.stringify(FAKE_TOKEN)}); process.exit(1)`,
    );

    const message = await rejectionMessage(run());

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-16: a command that does not exist rejects", async () => {
    const run = deployModule.createDeploy({
      cwd: scratchDir("ha-e2e-deploy-"),
      command: "ha-e2e-no-such-command",
      args: [],
    });

    const message = await rejectionMessage(run());

    expect(message).not.toBe("");
  });
});

test.describe("AC-22: the build runs without the token in its environment", () => {
  test("AC-22: the child process does not see HA_E2E_TOKEN", async () => {
    const run = nodeDeploy(`console.error('tok:' + String(${CHILD_TOKEN})); process.exit(1)`);

    const message = await rejectionMessage(run());

    expect(message).toContain("tok:undefined");
  });

  test("AC-22: other variables of the environment still reach the child", async () => {
    const run = deployModule.createDeploy({
      cwd: scratchDir("ha-e2e-deploy-"),
      command: process.execPath,
      args: ["-e", "console.error('keep:' + process.env.HA_E2E_KEEP_ME); process.exit(1)"],
      env: { ...ENV, HA_E2E_KEEP_ME: "kept" },
    });

    const message = await rejectionMessage(run());

    expect(message).toContain("keep:kept");
  });
});

test.describe("AC-16: a build that hangs is stopped", () => {
  test("AC-16: a run longer than timeoutMs rejects with Zeitüberschreitung", async () => {
    const run = deployModule.createDeploy({
      cwd: scratchDir("ha-e2e-deploy-"),
      command: process.execPath,
      args: ["-e", "setTimeout(() => {}, 20000)"],
      env: ENV,
      timeoutMs: 300,
    });

    const message = await rejectionMessage(run());

    expect(message).toContain("Zeitüberschreitung");
  });

  test("AC-16: the timeout message does not claim an exit code and has no token", async () => {
    const run = deployModule.createDeploy({
      cwd: scratchDir("ha-e2e-deploy-"),
      command: process.execPath,
      args: ["-e", "setTimeout(() => {}, 20000)"],
      env: ENV,
      timeoutMs: 300,
    });

    const message = await rejectionMessage(run());

    expect(message).not.toBe("");
    expect(message).not.toContain("Exit-Code");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-16: a run that finishes within timeoutMs still resolves", async () => {
    const run = deployModule.createDeploy({
      cwd: scratchDir("ha-e2e-deploy-"),
      command: process.execPath,
      args: ["-e", "process.exit(0)"],
      env: ENV,
      timeoutMs: 20_000,
    });

    await expect(run()).resolves.toBeUndefined();
  });
});

test.describe("AC-16: the reason of a failed run is reported correctly", () => {
  test("AC-16: a numeric exit code is reported as Exit-Code", async () => {
    const run = nodeDeploy("process.exit(3)");

    const message = await rejectionMessage(run());

    expect(message).toContain("Exit-Code 3");
  });

  test("AC-16: a spawn error code such as ENOENT is not reported as an exit code", async () => {
    const run = deployModule.createDeploy({
      cwd: scratchDir("ha-e2e-deploy-"),
      command: "ha-e2e-no-such-command",
      args: [],
    });

    const message = await rejectionMessage(run());

    expect(message).toContain("ENOENT");
    expect(message).not.toContain("Exit-Code ENOENT");
  });
});

test.describe("AC-15: the build script comes from the configuration, in the card folder", () => {
  function recordingPnpm(): { command: string; record: string } {
    const dir = scratchDir("ha-e2e-deploy-bin-");
    const record = join(dir, "record.json");
    const bin = installFakeExecutable(
      "pnpm",
      [
        `require("node:fs").writeFileSync(${JSON.stringify(record)},`,
        "  JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() }));",
      ],
      dir,
    );
    return { command: join(bin, "pnpm"), record };
  }

  test("AC-15: runs `run <script>` with the script of the configuration", async () => {
    const { command, record } = recordingPnpm();
    const run = deployModule.createDeploy({
      cwd: scratchDir("ha-e2e-card-"),
      script: "build:dev",
      command,
      env: ENV,
    });

    await run();

    expect(JSON.parse(readFileSync(record, "utf8")).argv).toEqual(["run", "build:dev"]);
  });

  test("AC-15: without a script it runs deploy:dev", async () => {
    const { command, record } = recordingPnpm();
    const run = deployModule.createDeploy({ cwd: scratchDir("ha-e2e-card-"), command, env: ENV });

    await run();

    expect(JSON.parse(readFileSync(record, "utf8")).argv).toEqual(["run", "deploy:dev"]);
  });

  test("AC-15: runs in the card folder", async () => {
    const { command, record } = recordingPnpm();
    const cwd = scratchDir("ha-e2e-card-");
    const run = deployModule.createDeploy({ cwd, command, env: ENV });

    await run();

    expect(JSON.parse(readFileSync(record, "utf8")).cwd).toBe(cwd);
  });
});
