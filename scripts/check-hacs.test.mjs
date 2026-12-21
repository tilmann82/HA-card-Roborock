import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

// Tests for the HACS structure check scripts/check-hacs.mjs (ADR 0004, increment 6):
// AC-35 (a) to (g), AC-36 (green after new:card), AC-37 (license notice), AC-43 (no card),
// plus the case "only an ignored card" (local cards/demo counts as no card).
// Rule (h) (the release workflow uploads exactly the build file) was added in increment 7; every
// fixture now carries a correct release.yml unless a test overrides it.
// Like the generator, the script derives its root from its own location. Each test copies the
// script and the rule module into a temporary git repo and runs it there; the real repo is
// never touched.

const HERE = dirname(fileURLToPath(import.meta.url));
const REAL_ROOT = join(HERE, "..");
const SKIP_MESSAGE = "keine Karte, HACS-Prüfung übersprungen";
const MARKER = "<PLATZHALTER: Rechteinhaber>";

const MIT = (holder) => `MIT License

Copyright (c) 2026 ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
`;

const GOOD_HACS = {
  name: "Wetter Karte",
  filename: "wetter-card.js",
  hide_default_branch: true,
  homeassistant: "2026.12.0",
};

const releaseWorkflow = (releaseStep) => `name: Release
on:
  push:
    tags: ["**"]
permissions: {}
jobs:
  release:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - id: preflight
        run: node scripts/release-preflight.mjs
      - run: pnpm check
${releaseStep}`;

const GOOD_RELEASE =
  releaseWorkflow(`      - uses: softprops/action-gh-release@88b783939ccdbabad21b9a37510aed7fad5f2e60 # v3.0.5
        with:
          files: \${{ steps.preflight.outputs.asset }}
          fail_on_unmatched_files: true
          generate_release_notes: true
`);

const temps = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

/**
 * Builds a fixture repo. Options:
 *  hacs: object | string | null (null = no file), license: string | null,
 *  cards: { name, dist: string[] }[], gitignore: string | null, cardsGitignore: string | null,
 *  forceAdd: string[] (paths added with git add -f), scripts: false = do not copy the script,
 *  release: string | null (content of .github/workflows/release.yml, null = no file).
 */
function makeRepo({
  hacs = GOOD_HACS,
  license = MIT("Max Muster"),
  cards = [{ name: "wetter", dist: ["wetter-card.js"] }],
  gitignore = "dist/\n",
  cardsGitignore = null,
  forceAdd = [],
  withGit = true,
  release = GOOD_RELEASE,
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "check-hacs-test-"));
  temps.push(root);
  const write = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const git = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8", env: gitEnv() });

  if (withGit) git("init", "-q");
  mkdirSync(join(root, "scripts"));
  for (const file of ["check-hacs.mjs", "hacs-rules.mjs"]) {
    cpSync(join(HERE, file), join(root, "scripts", file));
  }
  if (hacs !== null) {
    write("hacs.json", typeof hacs === "string" ? hacs : `${JSON.stringify(hacs, null, 2)}\n`);
  }
  if (license !== null) write("LICENSE", license);
  if (release !== null) write(".github/workflows/release.yml", release);
  if (gitignore !== null) write(".gitignore", gitignore);
  mkdirSync(join(root, "cards"), { recursive: true });
  if (cardsGitignore !== null) write("cards/.gitignore", cardsGitignore);
  for (const card of cards) {
    write(`cards/${card.name}/package.json`, `{"name":"${card.name}","version":"1.0.0"}\n`);
    for (const file of card.dist ?? []) write(`cards/${card.name}/dist/${file}`, "export {};\n");
  }
  if (withGit) {
    git("add", "-A");
    for (const path of forceAdd) git("add", "-f", path);
  }
  return root;
}

/**
 * Environment that shields git from the developer's machine: no global or system config, no XDG
 * ignore file, and a ceiling so that a fixture without .git never finds a parent repository.
 * `extra` simulates the developer's environment (e.g. HOME) and is applied BEFORE the shield.
 */
function gitEnv(extra = {}) {
  return {
    ...process.env,
    ...extra,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    XDG_CONFIG_HOME: join(tmpdir(), "check-hacs-test-no-xdg"),
    GIT_CEILING_DIRECTORIES: tmpdir(),
  };
}

function run(root, { env = {} } = {}) {
  const result = spawnSync(process.execPath, [join(root, "scripts", "check-hacs.mjs")], {
    cwd: root,
    encoding: "utf8",
    timeout: 30_000,
    env: gitEnv(env),
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

/** Runs the script with stdout/stderr pipes that are read only after a delay (slow consumer). */
function runWithSlowReader(root) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, "scripts", "check-hacs.mjs")], {
      cwd: root,
      env: gitEnv(),
      stdio: ["ignore", "pipe", "pipe"],
    });
    const chunks = [];
    let status = null;
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("check-hacs hung"));
    }, 20_000);
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      status = code;
      resolve({ status, output: Buffer.concat(chunks).toString("utf8") });
    });
    setTimeout(() => {
      for (const stream of [child.stdout, child.stderr]) stream.on("data", (c) => chunks.push(c));
    }, 500);
  });
}

/** True when one single output line matches all patterns (one line per violation). */
function hasLine(output, ...patterns) {
  return output.split("\n").some((line) => patterns.every((pattern) => pattern.test(line)));
}

function assertFails(result, ...patterns) {
  assert.equal(result.status, 1, result.output);
  assert.ok(hasLine(result.output, ...patterns), `no matching line in:\n${result.output}`);
}

describe("AC-36: a repo with one valid card passes", () => {
  test("AC-36: exit code 0", () => {
    assert.equal(run(makeRepo()).status, 0);
  });

  test("AC-36: the check does not claim that there is no card", () => {
    assert.doesNotMatch(run(makeRepo()).output, /keine Karte/);
  });

  test("AC-37: without a placeholder in LICENSE there is no notice", () => {
    assert.doesNotMatch(run(makeRepo()).output, /Platzhalter/i);
  });
});

describe("AC-35 a: hacs.json missing or invalid", () => {
  test("AC-35 a: a missing hacs.json fails", () => {
    assertFails(run(makeRepo({ hacs: null })), /hacs\.json/, /fehlt/);
  });

  test("AC-35 a: hacs.json that is no valid JSON fails", () => {
    assertFails(run(makeRepo({ hacs: "{ not json" })), /hacs\.json/, /JSON/);
  });
});

describe("AC-35 b: name missing or placeholder", () => {
  test("AC-35 b: a missing name fails", () => {
    const withoutName = { ...GOOD_HACS };
    delete withoutName.name;

    assertFails(run(makeRepo({ hacs: withoutName })), /\bname\b/);
  });

  test("AC-35 b: a placeholder in name fails", () => {
    const hacs = { ...GOOD_HACS, name: "<PLATZHALTER: Anzeigename, setzt pnpm new:card>" };

    assertFails(run(makeRepo({ hacs })), /\bname\b/, /Platzhalter/i);
  });
});

describe("AC-35 c: filename differs from the build", () => {
  test("AC-35 c: a filename different from the built file fails and names both", () => {
    const result = run(makeRepo({ hacs: { ...GOOD_HACS, filename: "other-card.js" } }));

    assertFails(result, /filename/, /other-card\.js/, /wetter-card\.js/);
  });

  test("AC-35 c: a placeholder in filename fails", () => {
    const hacs = { ...GOOD_HACS, filename: "<PLATZHALTER: Dateiname>" };

    assertFails(run(makeRepo({ hacs })), /filename/);
  });

  test("AC-35 c: two js files in dist fail", () => {
    const cards = [{ name: "wetter", dist: ["wetter-card.js", "extra.js"] }];

    assertFails(run(makeRepo({ cards })), /dist/, /\.js/);
  });

  test("AC-35 c: a card without a build tells to run pnpm build first", () => {
    const cards = [{ name: "wetter", dist: [] }];

    assertFails(run(makeRepo({ cards })), /pnpm build/);
  });
});

describe("AC-35 d: keys not allowed for the category plugin", () => {
  test("AC-35 d: zip_release fails and is named", () => {
    assertFails(run(makeRepo({ hacs: { ...GOOD_HACS, zip_release: true } })), /zip_release/);
  });

  test("AC-35 d: content_in_root fails and is named", () => {
    assertFails(
      run(makeRepo({ hacs: { ...GOOD_HACS, content_in_root: true } })),
      /content_in_root/,
    );
  });

  test("AC-35 d: an unknown key fails and is named", () => {
    assertFails(run(makeRepo({ hacs: { ...GOOD_HACS, colour: "blue" } })), /colour/);
  });
});

describe("AC-35 e: more than one card", () => {
  const two = [
    { name: "alpha", dist: ["alpha-card.js"] },
    { name: "beta", dist: ["beta-card.js"] },
  ];

  test("AC-35 e: two cards fail and both names are mentioned", () => {
    const result = run(makeRepo({ cards: two, hacs: { ...GOOD_HACS, filename: "alpha-card.js" } }));

    assertFails(result, /alpha/, /beta/);
  });

  test("AC-35 e: an ignored cards/demo next to a real card still counts", () => {
    const cards = [{ name: "wetter", dist: ["wetter-card.js"] }, { name: "demo" }];

    assertFails(run(makeRepo({ cards, cardsGitignore: "demo/\n" })), /wetter/, /demo/);
  });
});

describe("AC-35 f: build output is tracked or not ignored", () => {
  test("AC-35 f: a tracked file under cards/<name>/dist fails", () => {
    const root = makeRepo({ forceAdd: ["cards/wetter/dist/wetter-card.js"] });

    assertFails(run(root), /dist/, /wetter-card\.js|eingecheckt/);
  });

  test("AC-35 f: a tracked file under dist/ fails", () => {
    const root = makeRepo();
    mkdirSync(join(root, "dist"));
    writeFileSync(join(root, "dist", "bundle.js"), "export {};\n");
    spawnSync("git", ["add", "-f", "dist/bundle.js"], { cwd: root });

    assertFails(run(root), /dist/, /eingecheckt|bundle\.js/);
  });

  test("AC-35 f: a card dist that is not ignored fails", () => {
    assertFails(run(makeRepo({ gitignore: "/dist/\n" })), /dist/, /ignor/i);
  });

  test("AC-35 f: a missing ignore rule fails", () => {
    assertFails(run(makeRepo({ gitignore: null })), /dist/, /ignor/i);
  });
});

describe("AC-35 g: LICENSE missing", () => {
  test("AC-35 g: a missing LICENSE fails", () => {
    assertFails(run(makeRepo({ license: null })), /LICENSE/, /fehlt/);
  });
});

describe("AC-35 h: the release workflow uploads exactly the build file", () => {
  const withStep = (filesBlock, extra = "          fail_on_unmatched_files: true\n") =>
    releaseWorkflow(`      - uses: softprops/action-gh-release@88b783939ccdbabad21b9a37510aed7fad5f2e60 # v3.0.5
        with:
${filesBlock}${extra}`);

  test("AC-35 h: the asset output of the preflight step passes", () => {
    assert.equal(run(makeRepo({ release: GOOD_RELEASE })).status, 0);
  });

  test("AC-35 h: a missing release.yml fails and names the file", () => {
    assertFails(run(makeRepo({ release: null })), /release\.yml/, /fehlt/);
  });

  test("AC-35 h: a wrong path in files fails and names files", () => {
    const release = withStep("          files: dist/wetter-card.js\n");

    assertFails(run(makeRepo({ release })), /release\.yml/, /files/);
  });

  test("AC-35 h: a glob in files fails", () => {
    const release = withStep("          files: cards/wetter/dist/*.js\n");

    assertFails(run(makeRepo({ release })), /release\.yml/, /files/);
  });

  test("AC-35 h: several files in one block fail", () => {
    const release = withStep(
      "          files: |\n            ${{ steps.preflight.outputs.asset }}\n            README.md\n",
    );

    assertFails(run(makeRepo({ release })), /release\.yml/, /files/);
  });

  test("AC-35 h: two files entries fail", () => {
    const release = `${GOOD_RELEASE}          files: README.md\n`;

    assertFails(run(makeRepo({ release })), /release\.yml/, /files/);
  });

  test("AC-35 h: a release step without files fails", () => {
    const release = withStep("", "          fail_on_unmatched_files: true\n");

    assertFails(run(makeRepo({ release })), /release\.yml/, /files/);
  });

  test("AC-35 h: a release step without fail_on_unmatched_files fails and names it", () => {
    const release = withStep("          files: ${{ steps.preflight.outputs.asset }}\n", "");

    assertFails(run(makeRepo({ release })), /release\.yml/, /fail_on_unmatched_files/);
  });

  test("AC-35 h: fail_on_unmatched_files set to false fails", () => {
    const release = withStep(
      "          files: ${{ steps.preflight.outputs.asset }}\n",
      "          fail_on_unmatched_files: false\n",
    );

    assertFails(run(makeRepo({ release })), /release\.yml/, /fail_on_unmatched_files/);
  });

  test("AC-35 h: a release.yml that is already wrong is reported together with other violations", () => {
    const release = withStep("          files: dist/wetter-card.js\n");
    const result = run(makeRepo({ release, license: null }));

    assert.equal(result.status, 1, result.output);
    assert.ok(hasLine(result.output, /release\.yml/, /files/), result.output);
    assert.ok(hasLine(result.output, /LICENSE/, /fehlt/), result.output);
  });

  test("AC-43: without a card a missing release.yml is not reported", () => {
    const { status, output } = run(makeRepo({ cards: [], hacs: null, release: null }));

    assert.equal(status, 0, output);
    assert.ok(output.includes(SKIP_MESSAGE), output);
  });

  test("AC-43: with only an ignored card a missing release.yml is not reported", () => {
    const cards = [{ name: "demo", dist: ["demo-card.js"] }];
    const { status } = run(
      makeRepo({ cards, cardsGitignore: "demo/\n", hacs: null, release: null }),
    );

    assert.equal(status, 0);
  });
});

describe("AC-35: all violations are collected", () => {
  test("AC-35: three violations give three lines and exit code 1", () => {
    const hacs = { ...GOOD_HACS, name: "<PLATZHALTER: Anzeigename>", zip_release: true };
    const result = run(makeRepo({ hacs, license: null }));

    assert.equal(result.status, 1, result.output);
    assert.ok(hasLine(result.output, /\bname\b/, /Platzhalter/i), result.output);
    assert.ok(hasLine(result.output, /zip_release/), result.output);
    assert.ok(hasLine(result.output, /LICENSE/, /fehlt/), result.output);
  });
});

describe("AC-37: placeholder in LICENSE gives a notice, never a failure", () => {
  test("AC-37: with one valid card the exit code stays 0", () => {
    assert.equal(run(makeRepo({ license: MIT(MARKER) })).status, 0);
  });

  test("AC-37: the notice names LICENSE and the placeholder", () => {
    const { output } = run(makeRepo({ license: MIT(MARKER) }));

    assert.ok(hasLine(output, /LICENSE/, /Platzhalter/i), output);
  });

  test("AC-37: the notice also appears without a card", () => {
    const { status, output } = run(makeRepo({ license: MIT(MARKER), cards: [] }));

    assert.equal(status, 0, output);
    assert.ok(hasLine(output, /LICENSE/, /Platzhalter/i), output);
  });

  test("AC-37: the notice appears next to a real violation, which still fails", () => {
    const result = run(makeRepo({ license: MIT(MARKER), hacs: { ...GOOD_HACS, zip_release: 1 } }));

    assert.equal(result.status, 1, result.output);
    assert.ok(hasLine(result.output, /LICENSE/, /Platzhalter/i), result.output);
  });
});

describe("AC-43: no card", () => {
  test("AC-43: without any card the check says it was skipped and exits 0", () => {
    const { status, output } = run(makeRepo({ cards: [], hacs: null, license: null }));

    assert.equal(status, 0, output);
    assert.ok(output.includes(SKIP_MESSAGE), output);
  });

  test("AC-43: placeholders in hacs.json do not fail without a card", () => {
    const hacs = { ...GOOD_HACS, name: "<PLATZHALTER: x>", filename: "<PLATZHALTER: y>" };

    assert.equal(run(makeRepo({ cards: [], hacs })).status, 0);
  });
});

describe("AC-43: only an ignored card counts as no card", () => {
  test("AC-43: a lone ignored cards/demo is skipped with exit 0", () => {
    const cards = [{ name: "demo", dist: ["demo-card.js"] }];
    const { status, output } = run(makeRepo({ cards, cardsGitignore: "demo/\n", hacs: null }));

    assert.equal(status, 0, output);
    assert.ok(output.includes(SKIP_MESSAGE), output);
  });

  test("AC-43: a lone cards/demo that is not ignored counts as a card", () => {
    const cards = [{ name: "demo", dist: ["demo-card.js"] }];
    const result = run(makeRepo({ cards, hacs: null }));

    assertFails(result, /hacs\.json/, /fehlt/);
  });
});

describe("AC-35: robustness without git", () => {
  test("AC-35: a folder without a git repository fails with a clear German message", () => {
    const result = run(makeRepo({ withGit: false }));

    assertFails(result, /Git-Repository/);
  });

  test("AC-35: a folder without a git repository gives no JavaScript error", () => {
    const { output } = run(makeRepo({ withGit: false }));

    assert.doesNotMatch(output, /TypeError|at .*\.mjs|node:internal/);
  });

  test("AC-35: a git binary that cannot be started fails with the same message", () => {
    const result = run(makeRepo(), { env: { PATH: "/nonexistent" } });

    assertFails(result, /Git-Repository|git/i, /nicht/);
    assert.doesNotMatch(result.output, /TypeError|node:internal/);
  });
});

describe("AC-35: complete output before exit", () => {
  test("AC-35: with a very long message read slowly the last words still arrive", async () => {
    const cards = Array.from({ length: 400 }, (_, i) => ({
      name: `${"c".repeat(200)}${String(i).padStart(3, "0")}`,
    }));
    const result = await runWithSlowReader(makeRepo({ cards, hacs: null }));

    assert.equal(result.status, 1);
    assert.ok(result.output.length > 80_000, `output only ${result.output.length} characters`);
    assert.match(result.output, /pro Repo ist nur eine Karte erlaubt\.\s*$/);
  });
});

describe("Isolation from the developer's global git configuration", () => {
  test("AC-35 f: a global ignore file with dist/ does not hide a missing ignore rule", () => {
    const home = mkdtempSync(join(tmpdir(), "check-hacs-test-home-"));
    temps.push(home);
    writeFileSync(join(home, "global-ignore"), "dist/\n");
    writeFileSync(
      join(home, ".gitconfig"),
      `[core]\n\texcludesFile = ${join(home, "global-ignore")}\n`,
    );

    const result = run(makeRepo({ gitignore: null }), {
      env: { HOME: home, GIT_CONFIG_GLOBAL: join(home, ".gitconfig") },
    });

    assertFails(result, /dist/, /ignor/i);
  });
});

describe("AC-22, AC-34, AC-37, AC-43: the template state passes", () => {
  // The real hacs.json and LICENSE of the template, without any card, in a fixture repo.
  const realFile = (name) => readFileSync(join(REAL_ROOT, name), "utf8");

  test("AC-22: hacs.json and LICENSE of the template give exit 0 and the skip message", () => {
    const root = makeRepo({ cards: [], hacs: realFile("hacs.json"), license: realFile("LICENSE") });
    const { status, output } = run(root);

    assert.equal(status, 0, output);
    assert.ok(output.includes(SKIP_MESSAGE), output);
  });

  test("AC-37: a template LICENSE with the rights-holder placeholder produces the notice", () => {
    const root = makeRepo({ cards: [], hacs: realFile("hacs.json"), license: MIT(MARKER) });

    assert.ok(hasLine(run(root).output, /LICENSE/, /Platzhalter/i));
  });

  test("AC-37: a LICENSE with a filled rights holder gives exit 0 and no notice", () => {
    const root = makeRepo({ cards: [], hacs: realFile("hacs.json"), license: MIT("Max Muster") });
    const { status, output } = run(root);

    assert.equal(status, 0, output);
    assert.ok(!hasLine(output, /LICENSE/, /Platzhalter/i), output);
  });
});
