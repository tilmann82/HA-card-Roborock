import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  filterArgs,
  findForbiddenArtifacts,
  findTokenInFiles,
  newStatusEntries,
} from "../src/guard.mjs";
import { cleanupScratch, FAKE_TOKEN, scratchDir } from "./support";

// Harness tests for src/guard.mjs (ported from the source repo, ADR 0003): token protection as
// pure functions. Only fake tokens and temp directories, no HA instance.
//
// Contract (public interface of guard.mjs):
//   filterArgs(args: string[]) -> { ok: true; args: string[] } | { ok: false; message: string }
//     Allow list: file filters (arguments not starting with "-"), `--grep <v>` / `--grep=<v>` /
//     `-g <v>`, `--project=harness` and `--project=ha`. Everything else is rejected; the message
//     names the offending argument. ok:true returns the arguments unchanged.
//   findForbiddenArtifacts(dir) -> Promise<string[]>
//     Absolute paths of `trace.zip`, `*.webm` files and `playwright-report` directories below
//     dir. `node_modules` is not searched. No findings -> [].
//   findTokenInFiles(dirs: string[], token) -> Promise<string[]>
//     Absolute paths of files below dirs (recursive, binary-safe) that contain the token.
//     Missing dirs are ignored. Never returns file contents.
//   newStatusEntries(before: string, after: string) -> string[]
//     Lines of `git status --porcelain` output in `after` that are not in `before`.

test.afterAll(cleanupScratch);

function scratch(): string {
  return scratchDir("ha-e2e-guard-");
}

function put(file: string, content: string | Buffer): string {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  return file;
}

test.describe("AC-23: argument filter (protection against bypass)", () => {
  test("AC-23: --no-deps is rejected", () => {
    expect(filterArgs(["--no-deps"]).ok).toBe(false);
  });

  test("AC-23: rejection message names the offending argument", () => {
    const result = filterArgs(["--no-deps"]);

    expect(result.ok === false && result.message).toContain("--no-deps");
  });

  test("AC-23: --no-deps next to an allowed argument is still rejected", () => {
    expect(filterArgs(["--project=harness", "--no-deps"]).ok).toBe(false);
  });

  test("AC-23: --project=harness is allowed", () => {
    expect(filterArgs(["--project=harness"])).toEqual({ ok: true, args: ["--project=harness"] });
  });

  test("AC-23: --project=ha is allowed", () => {
    expect(filterArgs(["--project=ha"])).toEqual({ ok: true, args: ["--project=ha"] });
  });

  test("AC-23: --project=ha-teardown is rejected", () => {
    expect(filterArgs(["--project=ha-teardown"]).ok).toBe(false);
  });

  test("AC-23: --project=ha-setup is rejected", () => {
    expect(filterArgs(["--project=ha-setup"]).ok).toBe(false);
  });

  test("AC-23: a file filter is allowed", () => {
    expect(filterArgs(["restore.spec.ts"])).toEqual({ ok: true, args: ["restore.spec.ts"] });
  });

  test("AC-23: --grep with a value is allowed", () => {
    expect(filterArgs(["--grep", "AC-6"])).toEqual({ ok: true, args: ["--grep", "AC-6"] });
  });

  test("AC-23: -g with a value is allowed", () => {
    expect(filterArgs(["-g", "AC-6"])).toEqual({ ok: true, args: ["-g", "AC-6"] });
  });

  test("AC-23: --grep=value is allowed", () => {
    expect(filterArgs(["--grep=AC-6"])).toEqual({ ok: true, args: ["--grep=AC-6"] });
  });

  test("AC-23: the value of --grep is not mistaken for a forbidden flag", () => {
    expect(filterArgs(["--grep", "-weird"]).ok).toBe(true);
  });

  for (const forbidden of [
    "--trace=on",
    "--video=on",
    "--reporter=html",
    "--ui",
    "--debug",
    "--config=other.config.ts",
    "-c",
    "--headed",
  ]) {
    test(`AC-23: ${forbidden} is rejected`, () => {
      expect(filterArgs([forbidden]).ok).toBe(false);
    });
  }

  test("AC-23: no arguments are allowed", () => {
    expect(filterArgs([])).toEqual({ ok: true, args: [] });
  });
});

test.describe("AC-23: artifacts that must not exist", () => {
  test("AC-23: a trace.zip is reported", async () => {
    const dir = scratch();
    const trace = put(join(dir, "ha-e2e-results", "artifacts", "t", "trace.zip"), "x");

    expect(await findForbiddenArtifacts(dir)).toEqual([trace]);
  });

  test("AC-23: a .webm video is reported", async () => {
    const dir = scratch();
    const video = put(join(dir, "ha-e2e-results", "artifacts", "t", "video.webm"), "x");

    expect(await findForbiddenArtifacts(dir)).toEqual([video]);
  });

  test("AC-23: a playwright-report directory is reported", async () => {
    const dir = scratch();
    put(join(dir, "playwright-report", "index.html"), "<html></html>");

    expect(await findForbiddenArtifacts(dir)).toEqual([join(dir, "playwright-report")]);
  });

  test("AC-23: screenshots and other files are not reported", async () => {
    const dir = scratch();
    put(join(dir, "ha-e2e-results", "screenshots", "dark.png"), "x");
    put(join(dir, "ha-e2e-results", "artifacts", "t", "test-failed-1.png"), "x");

    expect(await findForbiddenArtifacts(dir)).toEqual([]);
  });

  test("AC-23: node_modules is not searched", async () => {
    const dir = scratch();
    put(join(dir, "node_modules", "pkg", "trace.zip"), "x");

    expect(await findForbiddenArtifacts(dir)).toEqual([]);
  });
});

test.describe("AC-23: token search in files", () => {
  test("AC-23: a file containing the token is reported by path", async () => {
    const dir = scratch();
    const leaky = put(join(dir, "artifacts", "log.txt"), `before ${FAKE_TOKEN} after`);

    expect(await findTokenInFiles([dir], FAKE_TOKEN)).toEqual([leaky]);
  });

  test("AC-23: a binary file containing the token is reported", async () => {
    const dir = scratch();
    const leaky = put(
      join(dir, "shot.bin"),
      Buffer.concat([Buffer.from([0, 255, 1]), Buffer.from(FAKE_TOKEN), Buffer.from([2, 0])]),
    );

    expect(await findTokenInFiles([dir], FAKE_TOKEN)).toEqual([leaky]);
  });

  test("AC-23: files without the token are not reported", async () => {
    const dir = scratch();
    put(join(dir, "clean.txt"), "nothing to see");

    expect(await findTokenInFiles([dir], FAKE_TOKEN)).toEqual([]);
  });

  test("AC-23: all given directories are searched", async () => {
    const first = scratch();
    const second = scratch();
    const a = put(join(first, "a.txt"), FAKE_TOKEN);
    const b = put(join(second, "deep", "b.txt"), FAKE_TOKEN);

    const found = await findTokenInFiles([first, second], FAKE_TOKEN);

    expect([...found].sort()).toEqual([a, b].sort());
  });

  test("AC-23: a missing directory is ignored", async () => {
    const dir = scratch();

    expect(await findTokenInFiles([join(dir, "does-not-exist")], FAKE_TOKEN)).toEqual([]);
  });

  test("AC-23: an empty token matches nothing", async () => {
    const dir = scratch();
    put(join(dir, "a.txt"), "content");

    expect(await findTokenInFiles([dir], "")).toEqual([]);
  });

  test("AC-23: results are paths only, never content", async () => {
    const dir = scratch();
    put(join(dir, "a.txt"), `secret ${FAKE_TOKEN}`);

    const found = await findTokenInFiles([dir], FAKE_TOKEN);

    expect(found.join("\n").includes(FAKE_TOKEN), "result contains the token").toBe(false);
  });
});

test.describe("AC-24: git status comparison", () => {
  test("AC-24: identical status yields no new entries", () => {
    const status = " M README.md\n?? notes.txt\n";

    expect(newStatusEntries(status, status)).toEqual([]);
  });

  test("AC-24: a new untracked file is reported", () => {
    const entries = newStatusEntries(
      " M README.md\n",
      " M README.md\n?? cards/x/ha-e2e-results/x.png\n",
    );

    expect(entries).toEqual(["?? cards/x/ha-e2e-results/x.png"]);
  });

  test("AC-24: a file changed during the run is reported", () => {
    expect(newStatusEntries("", " M cards/x/README.md\n")).toEqual([" M cards/x/README.md"]);
  });

  test("AC-24: entries that disappeared are not reported", () => {
    expect(newStatusEntries("?? old.txt\n", "")).toEqual([]);
  });

  test("AC-24: empty before and after yield nothing", () => {
    expect(newStatusEntries("", "")).toEqual([]);
  });
});
