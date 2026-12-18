import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

// Structure tests for .github/workflows/release.yml (ADR 0004, increment 7): AC-38 (trigger,
// check before publishing, release is neither draft nor pre-release, one asset), AC-39 (tag check
// before installation) and AC-42 (minimal permissions, pinned actions, no stored credentials).
// The repo has no YAML library, so the file is checked as text: top-level keys start in column 0,
// jobs at two spaces, steps with "- " at six spaces. The workflow itself never runs here.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");
const RELEASE = join(WORKFLOWS, "release.yml");

const read = () => readFileSync(RELEASE, "utf8");
const lines = () => read().split("\n");

/** Splits the text below "jobs:" into jobs (two-space keys) with their lines. */
function jobs() {
  const all = lines();
  const start = all.findIndex((line) => /^jobs:\s*$/.test(line));
  assert.ok(start >= 0, "release.yml has no jobs: section");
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

const allSteps = () => Object.values(jobs()).flatMap(steps);
const stepText = (step) => step.join("\n");
const usesOf = (step) => /uses:\s*(\S+)/.exec(stepText(step))?.[1];

describe("AC-1, AC-38: the file replaces release-card.yml", () => {
  test("AC-1: .github/workflows/release.yml exists", () => {
    assert.ok(existsSync(RELEASE), "release.yml is missing");
  });

  test("AC-1: .github/workflows/release-card.yml is gone", () => {
    assert.equal(existsSync(join(WORKFLOWS, "release-card.yml")), false);
  });
});

describe("AC-38, AC-39: trigger", () => {
  test("AC-39: every pushed tag starts the workflow (tags: [**])", () => {
    assert.match(read(), /^on:\s*\n\s+push:\s*\n\s+tags:\s*\[\s*["']\*\*["']\s*\]/m);
  });

  test("AC-38: only tag pushes start the workflow (no branches or pull requests)", () => {
    assert.doesNotMatch(read(), /^\s+branches:|pull_request/m);
  });
});

describe("AC-38, AC-39: order of the steps", () => {
  const index = (matcher) => allSteps().findIndex((step) => matcher.test(stepText(step)));

  test("AC-39: the preflight step has the id preflight and runs release-preflight", () => {
    const step = allSteps()[index(/release-preflight/)];

    assert.ok(step, "no step runs release-preflight");
    assert.match(stepText(step), /^\s+(- )?id:\s*preflight\s*$/m);
  });

  test("AC-39: the preflight runs before the installation", () => {
    const preflight = index(/release-preflight/);
    const install = index(/pnpm install/);

    assert.ok(preflight >= 0 && install >= 0, "preflight or installation step missing");
    assert.ok(preflight < install, "the preflight must run before pnpm install");
  });

  test("AC-39: the preflight runs before pnpm check and before the release step", () => {
    const preflight = index(/release-preflight/);

    assert.ok(preflight < index(/pnpm check/));
    assert.ok(preflight < index(/softprops\/action-gh-release/));
  });

  test("AC-38: pnpm check runs before the release is published", () => {
    const check = index(/pnpm check/);
    const release = index(/softprops\/action-gh-release/);

    assert.ok(check >= 0 && release >= 0, "check or release step missing");
    assert.ok(check < release, "pnpm check must run before the release step");
  });

  test("AC-39: the tag reaches the preflight by environment variable, not by text insertion", () => {
    const step = allSteps().find((s) => /release-preflight/.test(stepText(s)));

    assert.match(stepText(step), /env:\s*\n\s+TAG:\s*\$\{\{\s*github\.ref_name\s*\}\}/);
    const run = stepText(step)
      .split("\n")
      .filter((l) => /run:|^\s+node /.test(l));
    assert.doesNotMatch(run.join("\n"), /\$\{\{/);
  });

  test("AC-39: no run command contains an expression (no injection through ref names)", () => {
    const runLines = lines().filter((line) => /^\s+(- )?run:/.test(line));

    assert.ok(runLines.length > 0);
    assert.deepEqual(
      runLines.filter((line) => line.includes("${{")),
      [],
    );
  });
});

describe("AC-42: minimal permissions", () => {
  test("AC-42: the workflow starts with permissions: {} on top level", () => {
    assert.match(read(), /^permissions:\s*\{\}\s*$/m);
  });

  test("AC-42: contents: write appears exactly once", () => {
    assert.equal(lines().filter((line) => /^\s*contents:\s*write\b/.test(line)).length, 1);
  });

  test("AC-42: contents: write sits in the job that publishes the release", () => {
    const writers = Object.entries(jobs()).filter(([, body]) =>
      body.some((line) => /^\s*contents:\s*write\b/.test(line)),
    );

    assert.equal(writers.length, 1);
    assert.match(writers[0][1].join("\n"), /softprops\/action-gh-release/);
  });

  test("AC-42: no other permission is granted", () => {
    const granted = lines().filter((line) =>
      /^\s+(actions|checks|deployments|id-token|issues|packages|pages|pull-requests|statuses|security-events|attestations):\s*(write|read)/.test(
        line,
      ),
    );

    assert.deepEqual(granted, []);
  });
});

describe("AC-42: pinned actions and stored credentials", () => {
  test("AC-42: the workflow uses at least checkout, pnpm, node and the release action", () => {
    const names = allSteps()
      .map(usesOf)
      .filter(Boolean)
      .map((use) => use.split("@")[0]);

    for (const expected of [
      "actions/checkout",
      "pnpm/action-setup",
      "actions/setup-node",
      "softprops/action-gh-release",
    ]) {
      assert.ok(names.includes(expected), `${expected} is not used`);
    }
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

    assert.ok(uses.length >= 4, "too few uses entries found");
    assert.deepEqual(
      uses.filter((use) => !/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(use)),
      [],
    );
  });

  test("AC-42: every checkout sets persist-credentials: false", () => {
    const checkouts = allSteps().filter((step) =>
      /uses:\s*actions\/checkout@/.test(stepText(step)),
    );

    assert.ok(checkouts.length >= 1, "no checkout step");
    for (const step of checkouts) {
      assert.match(stepText(step), /^\s+persist-credentials:\s*false\s*$/m);
    }
  });

  test("AC-42: no Docker image or local action is used", () => {
    assert.doesNotMatch(read(), /uses:\s*(docker:|\.\/)/);
  });
});

describe("AC-38: the release", () => {
  const releaseStep = () =>
    allSteps().find((step) => /uses:\s*softprops\/action-gh-release@/.test(stepText(step)));

  test("AC-38: the release is not a draft and not a pre-release", () => {
    const text = stepText(releaseStep());

    assert.match(text, /^\s+draft:\s*false\s*$/m);
    assert.match(text, /^\s+prerelease:\s*false\s*$/m);
  });

  test("AC-38: the release carries exactly one asset: the output of the preflight", () => {
    const filesLines = stepText(releaseStep())
      .split("\n")
      .filter((line) => /^\s+files:/.test(line));

    assert.equal(filesLines.length, 1);
    assert.match(filesLines[0], /files:\s*\$\{\{\s*steps\.preflight\.outputs\.asset\s*\}\}\s*$/);
  });

  test("AC-38: a missing asset fails the release", () => {
    assert.match(stepText(releaseStep()), /^\s+fail_on_unmatched_files:\s*true\s*$/m);
  });

  test("AC-38: the release notes are generated", () => {
    assert.match(stepText(releaseStep()), /^\s+generate_release_notes:\s*true\s*$/m);
  });
});

describe("AC-42: no secret output", () => {
  test("AC-42: the workflow references no secrets at all", () => {
    assert.doesNotMatch(read(), /secrets\./);
  });

  test("AC-42: no debug output or environment dump is enabled", () => {
    assert.doesNotMatch(
      read(),
      /ACTIONS_STEP_DEBUG|ACTIONS_RUNNER_DEBUG|^\s*(- )?run:\s*(env|printenv)\b/m,
    );
  });
});
