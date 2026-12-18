import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

// Tests for the release preflight scripts/release-preflight.mjs (ADR 0004, increment 7):
// AC-38 (valid tag gives the asset path), AC-39 (tag pattern and version), AC-40 (placeholders
// block the release), AC-41 (no card or more than one card).
// Interface under test: the tag comes from the environment variable TAG, the result is written
// as the line "asset=cards/<name>/dist/<filename>" to the file named by GITHUB_OUTPUT. Like
// check-hacs, the script derives its root from its own location, so each test copies the script
// and the rule module into a temporary git repo and runs it there.

const HERE = dirname(fileURLToPath(import.meta.url));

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

const temps = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

/**
 * Builds a fixture repo. There is deliberately no dist folder: the preflight runs before the build.
 *  cards: { name, version }[], hacs: object | string | null, license: string | null,
 *  cardsGitignore: string | null
 */
function makeRepo({
  hacs = GOOD_HACS,
  license = MIT("Max Muster"),
  cards = [{ name: "wetter", version: "1.2.3" }],
  cardsGitignore = null,
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "release-preflight-test-"));
  temps.push(root);
  const write = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };

  spawnSync("git", ["init", "-q"], { cwd: root, env: gitEnv() });
  mkdirSync(join(root, "scripts"));
  for (const file of ["release-preflight.mjs", "hacs-rules.mjs"]) {
    if (existsSync(join(HERE, file))) cpSync(join(HERE, file), join(root, "scripts", file));
  }
  if (hacs !== null) {
    write("hacs.json", typeof hacs === "string" ? hacs : `${JSON.stringify(hacs, null, 2)}\n`);
  }
  if (license !== null) write("LICENSE", license);
  write(".gitignore", "dist/\n");
  mkdirSync(join(root, "cards"), { recursive: true });
  if (cardsGitignore !== null) write("cards/.gitignore", cardsGitignore);
  for (const card of cards) {
    write(
      `cards/${card.name}/package.json`,
      card.packageJson ?? `{"name":"${card.name}","version":"${card.version ?? "1.0.0"}"}\n`,
    );
  }
  return root;
}

/** Shields git from the developer's machine (global config, XDG ignore file, parent repos). */
function gitEnv(extra = {}) {
  return {
    ...process.env,
    ...extra,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    XDG_CONFIG_HOME: join(tmpdir(), "release-preflight-test-no-xdg"),
    GIT_CEILING_DIRECTORIES: tmpdir(),
  };
}

function newOutputFile() {
  const dir = mkdtempSync(join(tmpdir(), "release-preflight-out-"));
  temps.push(dir);
  return join(dir, "github-output");
}

/** Runs the preflight with TAG and a GITHUB_OUTPUT file; returns status, output and the file. */
function run(root, tag) {
  const outputFile = newOutputFile();
  const env = gitEnv({ GITHUB_OUTPUT: outputFile });
  delete env.TAG;
  if (tag !== undefined) env.TAG = tag;
  const result = spawnSync(process.execPath, [join(root, "scripts", "release-preflight.mjs")], {
    cwd: root,
    encoding: "utf8",
    timeout: 30_000,
    env,
  });
  return {
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
    githubOutput: existsSync(outputFile) ? readFileSync(outputFile, "utf8") : "",
  };
}

/** Same run, but the pipes are read only after a delay (slow consumer). */
function runWithSlowReader(root, tag) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, "scripts", "release-preflight.mjs")], {
      cwd: root,
      env: gitEnv({ GITHUB_OUTPUT: newOutputFile(), TAG: tag }),
      stdio: ["ignore", "pipe", "pipe"],
    });
    const chunks = [];
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("release-preflight hung"));
    }, 20_000);
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ status: code, output: Buffer.concat(chunks).toString("utf8") });
    });
    setTimeout(() => {
      for (const stream of [child.stdout, child.stderr]) stream.on("data", (c) => chunks.push(c));
    }, 500);
  });
}

/** True when one single output line matches all patterns. */
function hasLine(output, ...patterns) {
  return output.split("\n").some((line) => patterns.every((pattern) => pattern.test(line)));
}

function assertBlocked(result, ...patterns) {
  assert.equal(result.status, 1, result.output);
  assert.ok(hasLine(result.output, ...patterns), `no matching line in:\n${result.output}`);
  assert.doesNotMatch(result.githubOutput, /asset=/, "a blocked release must not name an asset");
}

describe("AC-38: a valid tag gives the asset", () => {
  test("AC-38: tag v1.2.3 with card version 1.2.3 exits with 0", () => {
    const result = run(makeRepo(), "v1.2.3");

    assert.equal(result.status, 0, result.output);
  });

  test("AC-38: the output file names the build file of the card under its dist folder", () => {
    const result = run(makeRepo(), "v1.2.3");

    assert.match(result.githubOutput, /^asset=cards\/wetter\/dist\/wetter-card\.js$/m);
  });

  test("AC-38: the asset path follows filename from hacs.json, not the card name", () => {
    const hacs = { ...GOOD_HACS, filename: "other-name-card.js" };

    const result = run(makeRepo({ hacs }), "v1.2.3");

    assert.match(result.githubOutput, /^asset=cards\/wetter\/dist\/other-name-card\.js$/m);
  });

  test("AC-38: multi-digit versions are accepted", () => {
    const cards = [{ name: "wetter", version: "10.20.30" }];

    assert.equal(run(makeRepo({ cards }), "v10.20.30").status, 0);
  });

  test("AC-38: exactly one asset line is written", () => {
    const result = run(makeRepo(), "v1.2.3");

    assert.equal(result.githubOutput.match(/^asset=/gm)?.length, 1);
  });
});

describe("AC-39: tag pattern and version", () => {
  const otherVersionCards = [{ name: "wetter", version: "9.8.7" }];

  for (const tag of ["1.2.3", "v1.2", "v1.2.3-beta", "v1.2.3.4", "card-wetter-v1.2.3", "v1.x.3"]) {
    test(`AC-39: the tag "${tag}" does not match v<Major>.<Minor>.<Patch> and names itself`, () => {
      const result = run(makeRepo(), tag);

      assertBlocked(result, /Tag/, new RegExp(tag.replaceAll(".", "\\.")));
    });

    test(`AC-39: the message for the tag "${tag}" also names the expected tag`, () => {
      const result = run(makeRepo({ cards: otherVersionCards }), tag);

      assertBlocked(result, /Tag/, new RegExp(tag.replaceAll(".", "\\.")), /v9\.8\.7/);
    });
  }

  test("AC-39: an empty tag is rejected with a message about the tag", () => {
    assertBlocked(run(makeRepo(), ""), /Tag/);
  });

  test("AC-39: an empty tag message names the expected tag", () => {
    assertBlocked(run(makeRepo({ cards: otherVersionCards }), ""), /Tag/, /v9\.8\.7/);
  });

  test("AC-39: a missing TAG variable is rejected with a message about the tag", () => {
    assertBlocked(run(makeRepo(), undefined), /Tag/);
  });

  test("AC-39: a missing TAG variable message names the expected tag", () => {
    assertBlocked(run(makeRepo({ cards: otherVersionCards }), undefined), /Tag/, /v9\.8\.7/);
  });

  test("AC-39: a tag with a different version names tag and expected version", () => {
    const result = run(makeRepo(), "v1.2.4");

    assertBlocked(result, /v1\.2\.4/, /1\.2\.3/);
  });

  test("AC-39: a tag with a different version names the expected tag v<version>", () => {
    const result = run(makeRepo({ cards: otherVersionCards }), "v1.2.4");

    assertBlocked(result, /Tag/, /v1\.2\.4/, /v9\.8\.7/);
  });

  test("AC-39: shell syntax in the tag is only text and gives a plain rejection", () => {
    const root = makeRepo();
    const result = run(root, "v1.2.3$(touch pwned)");

    assertBlocked(result, /Tag/);
    assert.equal(existsSync(join(root, "pwned")), false);
  });

  test("AC-39: the message is German and no JavaScript error shows up", () => {
    const { output } = run(makeRepo(), "v1.2.4");

    assert.match(output, /Version|Tag/);
    assert.doesNotMatch(output, /TypeError|at .*\.mjs|node:internal/);
  });
});

describe("AC-39: the version of the card must be a usable string", () => {
  const broken = {
    "is missing": `{"name":"wetter"}\n`,
    "is a number": `{"name":"wetter","version":1.2}\n`,
    "is an empty string": `{"name":"wetter","version":""}\n`,
    "is null": `{"name":"wetter","version":null}\n`,
  };

  for (const [label, packageJson] of Object.entries(broken)) {
    test(`AC-39: a version that ${label} blocks with a message about the version`, () => {
      const cards = [{ name: "wetter", packageJson }];

      assertBlocked(run(makeRepo({ cards }), "v1.2.3"), /Version/, /Karte|package\.json/);
    });
  }

  test("AC-39: a card package.json that is no valid JSON blocks without a JavaScript error", () => {
    const cards = [{ name: "wetter", packageJson: "{ not json" }];
    const result = run(makeRepo({ cards }), "v1.2.3");

    assertBlocked(result, /package\.json/, /JSON/);
    assert.doesNotMatch(result.output, /SyntaxError|node:internal/);
  });
});

describe("AC-38: the filename of hacs.json is a plain .js file name", () => {
  const unsafe = {
    "a line break": "wetter-card.js\nasset=evil",
    "a wildcard": "*.js",
    "a parent path": "../wetter-card.js",
    "a subfolder": "sub/wetter-card.js",
    "only dots": "..",
    "a space": "wetter card.js",
    "another extension": "wetter-card.txt",
  };

  for (const [label, filename] of Object.entries(unsafe)) {
    test(`AC-38: a filename with ${label} blocks with a message about hacs.json`, () => {
      const hacs = { ...GOOD_HACS, filename };

      assertBlocked(run(makeRepo({ hacs }), "v1.2.3"), /hacs\.json/, /filename/);
    });
  }

  test("AC-38: a filename with a line break cannot add a second line to the output file", () => {
    const hacs = { ...GOOD_HACS, filename: "wetter-card.js\nasset=evil" };
    const result = run(makeRepo({ hacs }), "v1.2.3");

    assert.equal(result.status, 1, result.output);
    assert.doesNotMatch(result.githubOutput, /evil/);
  });
});

describe("AC-40: placeholders block the release", () => {
  test("AC-40: a placeholder in LICENSE blocks and names LICENSE", () => {
    const result = run(makeRepo({ license: MIT("<PLATZHALTER: Rechteinhaber>") }), "v1.2.3");

    assertBlocked(result, /LICENSE/, /Platzhalter/i);
  });

  test("AC-40: a placeholder in the name of hacs.json blocks and names hacs.json", () => {
    const hacs = { ...GOOD_HACS, name: "<PLATZHALTER: Anzeigename>" };

    assertBlocked(run(makeRepo({ hacs }), "v1.2.3"), /hacs\.json/, /Platzhalter/i);
  });

  test("AC-40: a placeholder in the filename of hacs.json blocks and names hacs.json", () => {
    const hacs = { ...GOOD_HACS, filename: "<PLATZHALTER: Dateiname>" };

    assertBlocked(run(makeRepo({ hacs }), "v1.2.3"), /hacs\.json/, /Platzhalter/i);
  });

  test("AC-40: both placeholders are reported in one run", () => {
    const hacs = { ...GOOD_HACS, name: "<PLATZHALTER: x>" };
    const result = run(makeRepo({ hacs, license: MIT("<PLATZHALTER: y>") }), "v1.2.3");

    assert.equal(result.status, 1, result.output);
    assert.ok(hasLine(result.output, /LICENSE/, /Platzhalter/i), result.output);
    assert.ok(hasLine(result.output, /hacs\.json/, /Platzhalter/i), result.output);
  });

  test("AC-40: a missing LICENSE blocks and names LICENSE", () => {
    assertBlocked(run(makeRepo({ license: null }), "v1.2.3"), /LICENSE/);
  });

  test("AC-40: a missing hacs.json blocks and names hacs.json", () => {
    assertBlocked(run(makeRepo({ hacs: null }), "v1.2.3"), /hacs\.json/);
  });

  test("AC-40: a hacs.json that is no valid JSON blocks without a JavaScript error", () => {
    const result = run(makeRepo({ hacs: "{ not json" }), "v1.2.3");

    assertBlocked(result, /hacs\.json/, /JSON/);
    assert.doesNotMatch(result.output, /SyntaxError|node:internal/);
  });
});

describe("AC-41: no card or more than one card", () => {
  test("AC-41: without a card the release is blocked with a message about the card", () => {
    assertBlocked(run(makeRepo({ cards: [] }), "v1.2.3"), /Karte/);
  });

  test("AC-41: a lone ignored cards/demo counts as no card", () => {
    const cards = [{ name: "demo", version: "1.2.3" }];

    assertBlocked(run(makeRepo({ cards, cardsGitignore: "demo/\n" }), "v1.2.3"), /Karte/);
  });

  test("AC-41: two cards block the release and name both", () => {
    const cards = [
      { name: "alpha", version: "1.2.3" },
      { name: "beta", version: "1.2.3" },
    ];

    assertBlocked(run(makeRepo({ cards }), "v1.2.3"), /alpha/, /beta/);
  });
});

describe("AC-41: complete output before exit", () => {
  test("AC-41: with a very long message read slowly the last card name still arrives", async () => {
    const cards = Array.from({ length: 400 }, (_, i) => ({
      name: `${"c".repeat(200)}${String(i).padStart(3, "0")}`,
      version: "1.2.3",
    }));
    const result = await runWithSlowReader(makeRepo({ cards }), "v1.2.3");

    assert.equal(result.status, 1);
    assert.ok(result.output.length > 80_000, `output only ${result.output.length} characters`);
    assert.ok(result.output.includes(`${"c".repeat(200)}399`), "the end of the message is missing");
  });
});
