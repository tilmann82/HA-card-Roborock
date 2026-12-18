import { type SpawnSyncReturns, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCardConfig, type ResolvedConfig } from "../src/config.mjs";

// Shared helpers of the harness tests (ADR 0003, project `harness`). They only refer to this
// package and to temporary fixture repos, never to files of the shared repo root
// (AC-48: no binding to root files). All values are obviously fake; no test talks to a Home Assistant instance.

export const PACKAGE_DIR = fileURLToPath(new URL("../", import.meta.url));
export const RUNNER = join(PACKAGE_DIR, "bin", "run.mjs");

export const FAKE_URL = "http://ha-e2e-test.invalid:8123";
export const FAKE_TOKEN = "test-token-not-real";

/** Message of the error a promise rejects with, or "" when it resolves. */
export async function rejectionMessage(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}

/** Message of the error a synchronous call throws, or "" when it returns. */
export function thrownMessage(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}

/**
 * A complete, valid `ha-e2e.config.json` (ADR 0003, "Felder von ha-e2e.config.json") for a fake
 * card called `fake`. Every value is made up; none belongs to a real card.
 */
export function validConfig(): Record<string, unknown> {
  return {
    name: "fake",
    build: { script: "deploy:dev", file: "dist/fake-card.js" },
    entities: {
      main: "sensor.fake_main",
      driver: { id: "input_number.fake_driver", initial: 10, changed: 30, expectedDisplay: "30" },
      foreign: "input_boolean.fake_foreign",
    },
    focusable: false,
    dashboard: { cards: [{ type: "custom:fake-card", entity: "sensor.fake_main" }] },
    picker: { search: "Fake", name: "Fake Card" },
  };
}

/** A second, completely different fake card `wetter`; no value overlaps with `validConfig()`. */
export function otherCardConfig(): Record<string, unknown> {
  return {
    name: "wetter",
    build: { script: "deploy:dev" },
    entities: {
      main: "sensor.wetter_aussen",
      driver: { id: "input_number.wetter_regler", initial: 5, changed: 8, expectedDisplay: "8" },
      foreign: "input_boolean.wetter_fremd",
    },
    focusable: true,
    dashboard: { cards: [{ type: "custom:wetter-card", entity: "sensor.wetter_aussen" }] },
    picker: { search: "Wetter", name: "Wetter Card" },
  };
}

/** Writes `config` into a temporary card folder and resolves it through the real loader. */
export function resolveConfig(config: object = validConfig()): ResolvedConfig {
  const dir = scratchDir("ha-e2e-resolved-");
  writeFileSync(join(dir, "ha-e2e.config.json"), JSON.stringify(config));
  return loadCardConfig(dir);
}

/** Directory of the real `git` executable; fake runs use a reduced PATH and append it. */
export const GIT_DIR = dirname(
  spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim(),
);

const scratchDirs: string[] = [];

/** Removes every directory created by the helpers below. Call it from `test.afterAll`. */
export function cleanupScratch(): void {
  for (const dir of scratchDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function scratchDir(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  scratchDirs.push(dir);
  return dir;
}

/** Process environment without Playwright and HA variables, so the host cannot leak in. */
export function baseEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined &&
        !entry[0].startsWith("PW_") &&
        !entry[0].startsWith("PLAYWRIGHT_") &&
        !entry[0].startsWith("HA_E2E_") &&
        entry[0] !== "DEBUG_FILE",
    ),
  );
}

/**
 * Creates a card folder like a real card: `package.json` with `"type": "module"` (as
 * templates/ha-card) and the pnpm-style symlink `node_modules/@factory/ha-e2e` to this package.
 * Without `"type": "module"` Playwright would load the layer sources as CommonJS.
 */
export function createLinkedCardDir(prefix: string): string {
  const card = scratchDir(prefix);
  writeFileSync(join(card, "package.json"), '{ "name": "fake-card", "type": "module" }\n');
  const linkDir = join(card, "node_modules", "@factory");
  mkdirSync(linkDir, { recursive: true });
  symlinkSync(PACKAGE_DIR.replace(/\/$/, ""), join(linkDir, "ha-e2e"), "dir");
  return card;
}

export interface FixtureRepo {
  /** Real path of the temporary git repository (the "repo root"). */
  root: string;
  /** `<root>/cards/fake-card`: the working directory of the runner (ADR 0003: card folder = cwd). */
  cardDir: string;
}

/**
 * Creates a git repository in a temp folder with one card folder. `cards/.gitignore` mirrors the
 * rule of the real repo, so files below `ha-e2e-results/` do not count as changes.
 */
export function createFixtureRepo(
  options: {
    envLocal?: string;
    /**
     * Content of `ha-e2e.config.json` in the card folder: an object (serialized), a raw string, or
     * `null` for no file. Default: `validConfig()`, so runs that are not about the configuration
     * pass the configuration check of the runner.
     */
    config?: object | string | null;
  } = {},
): FixtureRepo {
  const root = scratchDir("ha-e2e-repo-");
  spawnSync("git", ["init", "-q"], { cwd: root });
  const cardDir = join(root, "cards", "fake-card");
  mkdirSync(cardDir, { recursive: true });
  writeFileSync(join(root, "cards", ".gitignore"), "*/ha-e2e-results/\n");
  writeFileSync(join(cardDir, "package.json"), '{ "name": "fake-card", "type": "module" }\n');
  const config = options.config === undefined ? validConfig() : options.config;
  if (config !== null) {
    const text = typeof config === "string" ? config : `${JSON.stringify(config, null, 2)}\n`;
    writeFileSync(join(cardDir, "ha-e2e.config.json"), text);
  }
  if (options.envLocal !== undefined) writeFileSync(join(root, ".env.local"), options.envLocal);
  return { root, cardDir };
}

/** Writes an executable node script named `name` into a fresh bin directory and returns it. */
export function installFakeExecutable(name: string, lines: string[], bin?: string): string {
  const dir = bin ?? scratchDir("ha-e2e-fake-bin-");
  const file = join(dir, name);
  writeFileSync(file, [`#!${process.execPath}`, ...lines, ""].join("\n"));
  chmodSync(file, 0o755);
  return dir;
}

export interface RunOptions {
  repo: FixtureRepo;
  /** Directory with fake executables (first in PATH). */
  bin: string;
  args?: string[];
  /** Replaces the default HA variables; use "" to blank one. */
  env?: Record<string, string>;
  /** PATH after the fake directory. Default: node's directory and the real git. */
  pathTail?: string[];
}

export function runnerEnv(options: RunOptions): Record<string, string> {
  const tail = options.pathTail ?? [dirname(process.execPath), GIT_DIR];
  return {
    ...baseEnv(),
    PATH: [options.bin, ...tail].join(":"),
    HA_E2E_URL: FAKE_URL,
    HA_E2E_TOKEN: FAKE_TOKEN,
    ...options.env,
  };
}

export interface RunnerResult {
  status: number | null;
  output: string;
  stdout: string;
  stderr: string;
}

export function runRunner(options: RunOptions): RunnerResult {
  const result: SpawnSyncReturns<string> = spawnSync(
    process.execPath,
    [RUNNER, ...(options.args ?? [])],
    { cwd: options.repo.cardDir, env: runnerEnv(options), encoding: "utf8", timeout: 45_000 },
  );
  return {
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

export interface ProjectRun {
  status: number | null;
  output: string;
}

/** The child is killed after 20 s, well below the 30 s test timeout of Playwright. */
const CHILD_TIMEOUT_MS = 20_000;

/**
 * Starts Playwright with the layer configuration as a child process, without HA and Playwright
 * variables of the host. Asynchronous on purpose: a fake HA server in this process needs a free
 * event loop while the child runs (a blocking spawnSync would starve it).
 */
export function runPlaywright(args: string[], env: Record<string, string>): Promise<ProjectRun> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      join(PACKAGE_DIR, "node_modules", ".bin", "playwright"),
      ["test", "-c", "playwright.ha.config.ts", ...args],
      { cwd: PACKAGE_DIR, env: { ...baseEnv(), ...env }, timeout: CHILD_TIMEOUT_MS },
    );
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
    });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, output }));
  });
}

/** A fake `pnpm` that does nothing and exits with 0. */
export function noopPnpm(): string {
  return installFakeExecutable("pnpm", ["process.exitCode = 0;"]);
}
