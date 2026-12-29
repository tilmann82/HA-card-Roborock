import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

// Structure tests for .github/workflows/hacs.yml (ADR 0004, increment 9): AC-44 (triggers, gate,
// skip instead of red, hacs/action with category plugin, ignore brands) and AC-42 (no permissions,
// pinned action, no stored credentials, no injection). The repo has no YAML library, so the file
// is checked as text: top-level keys start in column 0, jobs at two spaces, job keys at four,
// steps with "- " at six spaces. The workflow itself never runs here.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HACS = join(ROOT, ".github", "workflows", "hacs.yml");

const read = () => readFileSync(HACS, "utf8");
const lines = () => read().split("\n");

/** Splits the text below "jobs:" into jobs (two-space keys) with their lines. */
function jobs() {
  const all = lines();
  const start = all.findIndex((line) => /^jobs:\s*$/.test(line));
  assert.ok(start >= 0, "hacs.yml has no jobs: section");
  const result = {};
  let current = null;
  for (const line of all.slice(start + 1)) {
    const key = /^ {2}([\w-]+):\s*$/.exec(line);
    if (key) {
      current = key[1];
      result[current] = [];
    } else if (current) {
      result[current].push(line);
    }
  }
  return result;
}

/** Splits job lines into steps (a step starts with "- " at six spaces). */
function steps(jobLines) {
  const result = [];
  for (const line of jobLines) {
    if (/^ {6}- /.test(line)) result.push([line]);
    else if (result.length > 0) result[result.length - 1].push(line);
  }
  return result;
}

/** The lines of the "on:" block (up to the next top-level key). */
function triggerBlock() {
  const all = lines();
  const start = all.findIndex((line) => /^on:\s*$/.test(line));
  assert.ok(start >= 0, "hacs.yml has no on: block");
  const rest = all.slice(start + 1);
  const end = rest.findIndex((line) => /^\S/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n");
}

const gateText = () => (jobs().gate ?? []).join("\n");
const hacsText = () => (jobs().hacs ?? []).join("\n");

describe("AC-44: the file", () => {
  test("AC-44: .github/workflows/hacs.yml exists", () => {
    assert.ok(existsSync(HACS), "hacs.yml is missing");
  });

  test("AC-44: the workflow has the jobs gate and hacs", () => {
    assert.deepEqual(Object.keys(jobs()).sort(), ["gate", "hacs"]);
  });
});

describe("AC-44: triggers", () => {
  for (const trigger of ["push", "pull_request", "schedule", "workflow_dispatch"]) {
    test(`AC-44: the workflow runs on ${trigger}`, () => {
      assert.match(triggerBlock(), new RegExp(`^ {2}${trigger}:`, "m"));
    });
  }

  test("AC-44: the schedule has a cron expression with five fields", () => {
    assert.match(triggerBlock(), /^\s+- cron:\s*["']([^\s"']+ ){4}[^\s"']+["']\s*$/m);
  });
});

describe("AC-44: the gate decides without checkout and without rights", () => {
  test("AC-44: the gate has no checkout and no other action", () => {
    assert.doesNotMatch(gateText(), /uses:/);
  });

  test("AC-44: the gate asks the API whether the repo is private", () => {
    assert.match(gateText(), /gh api[^\n]*repos\/[^\n]*\n?[\s\S]*private/);
  });

  test("AC-44: the gate asks the API for a card below cards/", () => {
    assert.match(gateText(), /gh api[^\n]*contents\/cards/);
  });

  test("AC-44: the gate asks the API for the latest published release", () => {
    assert.match(gateText(), /gh api[^\n]*releases\/latest/);
  });

  test("AC-44: the gate reports its decision as a job output", () => {
    assert.match(gateText(), /^ {4}outputs:\s*$/m);
    assert.match(gateText(), /GITHUB_OUTPUT/);
  });

  test("AC-44: the gate names every reason as a notice and in the step summary", () => {
    assert.match(gateText(), /::notice::/);
    assert.match(gateText(), /GITHUB_STEP_SUMMARY/);
  });

  test("AC-44: more than one card turns the workflow red instead of skipping", () => {
    assert.match(gateText(), /\bexit 1\b/);
  });

  test("AC-42: the repository and the token reach the gate through env, not run lines", () => {
    assert.match(gateText(), /^\s+GH_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}\s*$/m);
    assert.match(gateText(), /^\s+\w+:\s*\$\{\{\s*github\.repository\s*\}\}\s*$/m);
  });
});

describe("AC-44: schedule and concurrency", () => {
  test("AC-44: the cron job does not start at minute 0 (avoids the load peak)", () => {
    const minute = /^\s+- cron:\s*["']?(\S+)\s/m.exec(triggerBlock())?.[1];

    assert.ok(minute, "no cron minute found");
    assert.notEqual(minute, "0");
  });

  test("AC-44: a top-level concurrency group contains github.ref", () => {
    assert.match(
      read(),
      /^concurrency:[ \t]*\n(?:[ \t]*\n|[ \t]+[^ \t\n][^\n]*\n)*?[ \t]+group:[^\n]*github\.ref/m,
    );
  });

  test("AC-44: running duplicates are cancelled (cancel-in-progress: true)", () => {
    assert.match(
      read(),
      /^concurrency:[ \t]*\n(?:[ \t]*\n|[ \t]+[^ \t\n][^\n]*\n)*?[ \t]+cancel-in-progress:[ \t]*true[ \t]*$/m,
    );
  });
});

describe("AC-44: the gate survives a missing cards/ folder (404)", () => {
  const cardsLine = () => lines().find((line) => /gh api[^\n]*contents\/cards/.test(line)) ?? "";

  test("AC-44: the error output of the cards request is discarded", () => {
    assert.match(cardsLine(), /2>\/dev\/null/);
  });

  test("AC-44: a failing cards request falls back to 0", () => {
    assert.match(gateText(), /if ! cards=\$\(gh api[^\n]*contents\/cards[^\n]*\)/);
    assert.match(gateText(), /then\s+cards=0\s*;?\s*(\n\s*)?fi/);
  });

  test("AC-44: a non-numeric cards value falls back to 0", () => {
    assert.match(gateText(), /\[\[\s*"\$cards"\s*=~\s*\^\[0-9\]\+\$\s*\]\]\s*\|\|\s*cards=0/);
  });
});

describe("AC-44: the gate script, run with a stub gh", () => {
  let dir;
  const script = () => {
    const all = (jobs().gate ?? []).map((line) => line);
    const start = all.findIndex((line) => /^\s+run:\s*\|\s*$/.test(line));
    assert.ok(start >= 0, "the gate has no run block");
    const indent = all[start + 1].search(/\S/);
    const body = [];
    for (const line of all.slice(start + 1)) {
      if (line.trim() !== "" && line.search(/\S/) < indent) break;
      body.push(line.slice(indent));
    }
    return body.join("\n");
  };

  /** Runs the gate script; `cardsReply` is what the stub gh prints for contents/cards. */
  function runGate({ cardsStdout, cardsExit, releaseExit = 0 }) {
    dir = mkdtempSync(join(tmpdir(), "hacs-gate-"));
    const bin = join(dir, "bin");
    mkdirSync(bin);
    const stub = [
      "#!/bin/sh",
      'case "$2" in',
      '  *contents/cards*) printf "%s\\n" "$CARDS_STDOUT"; exit "$CARDS_EXIT" ;;',
      '  *releases/latest*) echo v1.0.0; exit "$RELEASE_EXIT" ;;',
      "  *) echo false ;;",
      "esac",
      "",
    ].join("\n");
    writeFileSync(join(bin, "gh"), stub);
    chmodSync(join(bin, "gh"), 0o755);
    writeFileSync(join(dir, "gate.sh"), script());
    const output = join(dir, "output");
    const summary = join(dir, "summary");
    writeFileSync(output, "");
    writeFileSync(summary, "");
    const result = spawnSync("bash", [join(dir, "gate.sh")], {
      cwd: dir,
      encoding: "utf8",
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        GITHUB_OUTPUT: output,
        GITHUB_STEP_SUMMARY: summary,
        REPO: "owner/repo",
        GH_TOKEN: "test-token-not-real",
        CARDS_STDOUT: cardsStdout,
        CARDS_EXIT: String(cardsExit),
        RELEASE_EXIT: String(releaseExit),
      },
      timeout: 30_000,
    });
    return { status: result.status, output: readFileSync(output, "utf8"), stderr: result.stderr };
  }

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  test("AC-44: a 404 for cards/ skips the validation instead of crashing", () => {
    const run = runGate({ cardsStdout: "gh: Not Found (HTTP 404)", cardsExit: 1 });

    assert.equal(run.status, 0, run.stderr);
    assert.match(run.output, /^validate=false$/m);
  });

  test("AC-44: a 404 does not trigger an integer-expression error", () => {
    const run = runGate({ cardsStdout: "gh: Not Found (HTTP 404)", cardsExit: 1 });

    assert.doesNotMatch(run.stderr, /integer expression expected/);
  });

  test("AC-44: non-numeric output with exit 0 skips the validation", () => {
    const run = runGate({ cardsStdout: "unexpected text", cardsExit: 0 });

    assert.equal(run.status, 0, run.stderr);
    assert.match(run.output, /^validate=false$/m);
  });

  test("AC-44: one card and a release lead to validate=true", () => {
    const run = runGate({ cardsStdout: "1", cardsExit: 0 });

    assert.equal(run.status, 0, run.stderr);
    assert.match(run.output, /^validate=true$/m);
  });

  test("AC-44: one card without a release skips the validation", () => {
    const run = runGate({ cardsStdout: "1", cardsExit: 0, releaseExit: 1 });

    assert.equal(run.status, 0, run.stderr);
    assert.match(run.output, /^validate=false$/m);
  });

  test("AC-44: two cards turn the gate red", () => {
    const run = runGate({ cardsStdout: "2", cardsExit: 0 });

    assert.equal(run.status, 1, run.stderr);
  });
});

describe("AC-44: the validation job", () => {
  const condition = () => /^\s+if:\s*(.+)$/m.exec(hacsText())?.[1] ?? "";

  test("AC-44: the job waits for the gate", () => {
    assert.match(hacsText(), /^\s+needs:\s*(gate|\[\s*gate\s*\])\s*$/m);
  });

  test("AC-44: the job runs only when the gate says so (skipped, not red, otherwise)", () => {
    assert.match(condition(), /needs\.gate\.outputs\.\w+\s*==\s*['"]true['"]/);
  });

  test("AC-44: the output named in the condition is defined and written by the gate", () => {
    const name = /needs\.gate\.outputs\.(\w+)/.exec(condition())?.[1];

    assert.ok(name, "the condition names no gate output");
    assert.match(
      gateText(),
      new RegExp(`^ {6}${name}:\\s*\\$\\{\\{\\s*steps\\.\\w+\\.outputs\\.${name}\\s*\\}\\}`, "m"),
    );
    assert.match(gateText(), new RegExp(`${name}=`));
  });

  test("AC-44: the job validates with hacs/action, category plugin", () => {
    assert.match(hacsText(), /uses:\s*hacs\/action@/);
    assert.match(hacsText(), /^\s+category:\s*plugin\s*$/m);
  });

  test("AC-44: only brands is ignored", () => {
    assert.match(hacsText(), /^\s+ignore:\s*brands\s*$/m);
  });

  test("AC-44: the job does not comment on pull requests (no write right needed)", () => {
    assert.match(hacsText(), /^\s+comment:\s*false\s*$/m);
  });

  test("AC-44: a failed validation is not swallowed", () => {
    assert.doesNotMatch(read(), /continue-on-error|\|\|\s*true/);
  });

  test("AC-44: hacs/action is used exactly once, in the hacs job only", () => {
    assert.equal(lines().filter((line) => /uses:\s*hacs\/action@/.test(line)).length, 1);
    assert.doesNotMatch(gateText(), /hacs\/action/);
  });
});

describe("AC-42: no rights, pinned action, no stored credentials", () => {
  test("AC-42: the workflow starts with permissions: {} on top level", () => {
    assert.match(read(), /^permissions:\s*\{\}\s*$/m);
  });

  test("AC-42: no permission is granted anywhere", () => {
    assert.deepEqual(
      lines().filter((line) => /^\s+[\w-]+:\s*(read|write)\s*$/.test(line)),
      [],
    );
    assert.doesNotMatch(read(), /permissions:\s*(read-all|write-all)/);
  });

  test("AC-42: every action is pinned to a 40-character commit SHA", () => {
    const uses = lines()
      .filter((line) => /^\s+(- )?uses:/.test(line))
      .map((line) =>
        line
          .replace(/#.*$/, "")
          .replace(/^\s+(- )?uses:\s*/, "")
          .trim(),
      );

    assert.ok(uses.length >= 1, "no uses entry found");
    assert.deepEqual(
      uses.filter((use) => !/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(use)),
      [],
    );
  });

  test("AC-42: the pin carries the version as a comment", () => {
    const pinned = lines().filter((line) => /uses:\s*hacs\/action@/.test(line));

    assert.equal(pinned.length, 1);
    assert.match(pinned[0], /@[0-9a-f]{40}\s+#\s*v?\d+(\.\d+)*\s*$/);
  });

  test("AC-42: the version comment names the real tag 22.5.0 without a leading v", () => {
    const pinned = lines().filter((line) => /uses:\s*hacs\/action@/.test(line));

    assert.match(pinned[0] ?? "", /@d556e736723344f83838d08488c983a15381059a\s+#\s*22\.5\.0\s*$/);
  });

  test("AC-42: every checkout, if any, sets persist-credentials: false", () => {
    const all = Object.values(jobs()).flatMap(steps);
    for (const step of all.filter((s) => /uses:\s*actions\/checkout@/.test(s.join("\n")))) {
      assert.match(step.join("\n"), /^\s+persist-credentials:\s*false\s*$/m);
    }
  });

  test("AC-42: no Docker image or local action is used", () => {
    assert.doesNotMatch(read(), /uses:\s*(docker:|\.\/)/);
  });

  test("AC-42: no run command contains an expression (no injection)", () => {
    const runLines = lines().filter((line) => /^\s+(- )?run:/.test(line));

    assert.ok(runLines.length > 0, "the gate has no run step");
    assert.deepEqual(
      runLines.filter((line) => line.includes("${{")),
      [],
    );
  });

  test("AC-42: no multi-line run block contains an expression", () => {
    const all = lines();
    const offenders = [];
    all.forEach((line, i) => {
      const block = /^(\s+)(- )?run:\s*[|>][-+]?\s*$/.exec(line);
      if (!block) return;
      const indent = block[1].length + (block[2] ? 2 : 0);
      for (const next of all.slice(i + 1)) {
        if (next.trim() !== "" && next.search(/\S/) <= indent) break;
        if (next.includes("${{")) offenders.push(next.trim());
      }
    });

    assert.deepEqual(offenders, []);
  });

  test("AC-42: the workflow references no secrets", () => {
    assert.doesNotMatch(read(), /secrets\./);
  });

  test("AC-42: no debug output or environment dump is enabled", () => {
    assert.doesNotMatch(
      read(),
      /ACTIONS_STEP_DEBUG|ACTIONS_RUNNER_DEBUG|^\s*(- )?run:\s*(env|printenv)\b/m,
    );
  });
});

describe("ADR 0004 risk 6: Dependabot keeps the pinned action current", () => {
  test("AC-42: dependabot.yml has the ecosystem github-actions", () => {
    const text = readFileSync(join(ROOT, ".github", "dependabot.yml"), "utf8");

    assert.match(text, /^\s*- package-ecosystem:\s*["']?github-actions["']?\s*$/m);
  });
});
