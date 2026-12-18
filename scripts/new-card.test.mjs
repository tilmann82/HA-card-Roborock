import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { listCards } from "./hacs-rules.mjs";

// Tests for the generation of a card by `scripts/new.mjs card <name>` (ADR 0003, increment 6):
// AC-1 (script test:ha, filled configuration, spec skeleton, no placeholder left) and AC-4 (no
// copy of the layer mechanism, the card uses the central layer).
// The generator derives its root from its own location, so the test copies the script and the
// template into a temporary "repo" and runs it there. Nothing is written into the real cards/.
// AC-2 (a fresh card passes its typecheck) is tested explicitly below, because `pnpm check` does
// not see generated cards.

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, "..");
const CARD = "wetter";

let tempRoot;
let cardDir;
let generatorOutput;

// node_modules is skipped: the AC-2 hook symlinks the layer and third-party packages into it,
// which are not files of the card itself.
function listFiles(dir) {
  return readdirSync(dir)
    .filter((entry) => entry !== "node_modules")
    .flatMap((entry) => {
      const path = join(dir, entry);
      return statSync(path).isDirectory() ? listFiles(path) : [path];
    });
}

const LAYER_COPY_PATTERN =
  /(^|\/)(run|guard|preflight|redact|ha-client|fixtures|restore|cleanup|provision)\b[^/]*$/;

const relFiles = () => listFiles(cardDir).map((file) => relative(cardDir, file));
const read = (name) => readFileSync(join(cardDir, name), "utf8");

before(() => {
  tempRoot = mkdtempSync(join(tmpdir(), "new-card-test-"));
  mkdirSync(join(tempRoot, "scripts"), { recursive: true });
  cpSync(join(REPO_ROOT, "scripts", "new.mjs"), join(tempRoot, "scripts", "new.mjs"));
  cpSync(join(REPO_ROOT, "scripts", "hacs-rules.mjs"), join(tempRoot, "scripts", "hacs-rules.mjs"));
  cpSync(join(REPO_ROOT, "templates", "ha-card"), join(tempRoot, "templates", "ha-card"), {
    recursive: true,
  });
  const run = spawnSync(process.execPath, [join(tempRoot, "scripts", "new.mjs"), "card", CARD], {
    cwd: tempRoot,
    encoding: "utf8",
    timeout: 60_000,
  });
  generatorOutput = `${run.stdout}${run.stderr}`;
  cardDir = join(tempRoot, "cards", CARD);
});

after(() => {
  rmSync(tempRoot, { recursive: true, force: true });
});

describe("AC-1: a generated card is wired to the HA E2E layer", () => {
  test("AC-1: the generator creates the card folder", () => {
    assert.ok(existsSync(cardDir), generatorOutput);
  });

  test("AC-1: package.json has the script test:ha that runs the layer runner", () => {
    const scripts = JSON.parse(read("package.json")).scripts;

    assert.equal(scripts["test:ha"], "ha-e2e");
  });

  test("AC-1: ha-e2e.config.json exists and is filled with the card name", () => {
    const config = JSON.parse(read("ha-e2e.config.json"));

    assert.equal(config.name, CARD);
  });

  test("AC-1: the configuration passes the layer's own validation", async () => {
    const { loadCardConfig } = await import(
      join(REPO_ROOT, "packages", "ha-e2e", "src", "config.mjs")
    );

    const resolved = loadCardConfig(cardDir);

    assert.equal(resolved.element, "wetter-card");
  });

  test("AC-1: the configured dashboard card uses the type of the generated card", async () => {
    const { loadCardConfig } = await import(
      join(REPO_ROOT, "packages", "ha-e2e", "src", "config.mjs")
    );

    const resolved = loadCardConfig(cardDir);

    assert.ok(
      resolved.dashboard.cards.some((card) => card.type === "custom:wetter-card"),
      JSON.stringify(resolved.dashboard.cards),
    );
  });

  test("AC-1: the picker name is the title derived from the card name", async () => {
    const { loadCardConfig } = await import(
      join(REPO_ROOT, "packages", "ha-e2e", "src", "config.mjs")
    );

    const resolved = loadCardConfig(cardDir);

    assert.equal(resolved.picker.name, "Wetter");
  });

  test("AC-1: the configuration states that the card has no focusable element", () => {
    assert.equal(JSON.parse(read("ha-e2e.config.json")).focusable, false);
  });

  test("AC-1: the spec skeleton exists in e2e-ha/", () => {
    assert.ok(
      relFiles().some((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file)),
      relFiles().join(),
    );
  });

  for (const ac of [
    "AC-25",
    "AC-26",
    "AC-27",
    "AC-28",
    "AC-29",
    "AC-30",
    "AC-31",
    "AC-32",
    "AC-33",
    "AC-34",
    "AC-35",
    "AC-43",
  ]) {
    test(`AC-1: the skeleton has a test for ${ac}`, () => {
      const skeleton = relFiles()
        .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
        .map(read)
        .join("\n");

      assert.match(skeleton, new RegExp(`test\\(\\s*["'\`]${ac}\\b`));
    });
  }

  test("AC-30: the render count test of the foreign entity is active, not skipped", () => {
    const skeleton = relFiles()
      .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
      .map(read)
      .join("\n");

    // The one allowed skip (focus check, AC-43) is pinned down in its own test below.
    assert.doesNotMatch(skeleton, /\.(fixme|fail|only)\b/);
    assert.match(skeleton, /test\(\s*["'`]AC-30\b/);
  });

  test("AC-43: only the focus check may skip, and only with the reason from the layer", () => {
    const skeleton = relFiles()
      .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
      .map(read)
      .join("\n");

    const skips = skeleton.match(/\.(skip|fixme)\(.*?;/gs) ?? [];

    assert.equal(skips.length, 1, skips.join("\n"));
    assert.match(skips[0], /^\.skip\(\s*reason !== undefined,\s*reason\s*\)/);
    assert.match(skeleton, /focusSkipReason\(/);
  });

  test("AC-33: the focus check is not skipped by a hard-coded condition", () => {
    const skeleton = relFiles()
      .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
      .map(read)
      .join("\n");

    assert.doesNotMatch(skeleton, /test\.skip\(\s*(true|false)\b/);
  });

  for (const [ac, helper] of [
    ["AC-31", "analyzeContrast"],
    ["AC-32", "readCardBackground"],
    ["AC-33", "focusCardByKeyboard"],
    ["AC-34", "measureCardLayout"],
    ["AC-35", "shootDashboard"],
  ]) {
    test(`${ac}: the skeleton uses the layer helper ${helper}, no own copy`, () => {
      const skeleton = relFiles()
        .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
        .map(read)
        .join("\n");

      assert.match(skeleton, new RegExp(`\\b${helper}\\(`));
    });
  }

  test("AC-31: the skeleton needs no axe import of its own (the layer owns the dependency)", () => {
    const skeleton = relFiles()
      .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
      .map(read)
      .join("\n");

    assert.doesNotMatch(skeleton, /axe-core/);
  });

  test("AC-32: the skeleton checks both color schemes (light and dark) for contrast", () => {
    const skeleton = relFiles()
      .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
      .map(read)
      .join("\n");

    assert.match(skeleton, /colorScheme:\s*"light"/);
    assert.match(skeleton, /colorScheme:\s*"dark"/);
  });

  test("AC-35: the skeleton does not compare screenshots automatically", () => {
    const skeleton = relFiles()
      .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
      .map(read)
      .join("\n");

    assert.doesNotMatch(skeleton, /toHaveScreenshot|toMatchSnapshot/);
  });

  test("AC-29: the render count is done from outside via the layer, not in the card", () => {
    const skeleton = relFiles()
      .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
      .map(read)
      .join("\n");
    const cardSources = relFiles()
      .filter((file) => /^src\/.*\.ts$/.test(file) && !/\.test\.ts$/.test(file))
      .map(read)
      .join("\n");

    assert.match(skeleton, /installRenderCounter/);
    assert.doesNotMatch(cardSources, /__haE2eRenderCount|installRenderCounter/);
  });

  test("AC-1: no placeholder is left in any file or file name of the card", () => {
    const leftovers = [];
    for (const file of relFiles()) {
      if (/__(NAME|CLASS|TITLE)__/.test(file)) leftovers.push(file);
      if (/__(NAME|CLASS|TITLE)__/.test(read(file))) leftovers.push(file);
    }

    assert.deepEqual(leftovers, []);
  });
});

describe("AC-2: a freshly generated card passes its typecheck", () => {
  // templates/ is not part of the workspace and cards/demo has no e2e-ha, so `pnpm check` never
  // type-checks a generated card. Here the card is generated into the temp repo, the real layer is
  // linked in as @factory/ha-e2e and the card's own `tsc --noEmit` has to succeed.
  // The dependencies come from what the repo installs outside cards/ (cards/demo is local and
  // not available in CI): root node_modules, pnpm's hoisted store, or the layer package.
  const DEPENDENCIES = ["lit", "vite", "vitest", "happy-dom", "typescript"];
  const SOURCES = [
    join(REPO_ROOT, "node_modules"),
    join(REPO_ROOT, "node_modules", ".pnpm", "node_modules"),
    join(REPO_ROOT, "packages", "ha-e2e", "node_modules"),
  ];
  let tsc;
  let missing = [];

  before(() => {
    const resolved = new Map();
    for (const name of DEPENDENCIES) {
      const source = SOURCES.find((dir) => existsSync(join(dir, name, "package.json")));
      if (source) resolved.set(name, join(source, name));
    }
    missing = DEPENDENCIES.filter((name) => !resolved.has(name));
    if (missing.length > 0) return;

    const modules = join(cardDir, "node_modules");
    mkdirSync(join(modules, "@factory"), { recursive: true });
    for (const [name, target] of resolved) {
      symlinkSync(realpathSync(target), join(modules, name), "dir");
    }
    symlinkSync(join(REPO_ROOT, "packages", "ha-e2e"), join(modules, "@factory", "ha-e2e"), "dir");
    cpSync(join(REPO_ROOT, "tsconfig.base.json"), join(tempRoot, "tsconfig.base.json"));
    tsc = spawnSync(
      process.execPath,
      [join(modules, "typescript", "bin", "tsc"), "--noEmit", "-p", cardDir],
      { cwd: cardDir, encoding: "utf8", timeout: 120_000 },
    );
  });

  test("AC-2: tsc --noEmit of the generated card succeeds", (t) => {
    if (missing.length > 0) {
      t.skip(`not resolvable outside cards/: ${missing.join(", ")} (run pnpm install)`);
      return;
    }
    assert.equal(tsc.status, 0, `${tsc.stdout}${tsc.stderr}`);
  });
});

describe("AC-4: a generated card uses the central layer and holds no copy of it", () => {
  test("AC-4: package.json depends on @factory/ha-e2e as workspace package", () => {
    const manifest = JSON.parse(read("package.json"));

    assert.equal(manifest.devDependencies["@factory/ha-e2e"], "workspace:*");
  });

  test("AC-4: the card contains no runner, guard, preflight, HA client or fixture file", () => {
    const copies = relFiles().filter((file) => LAYER_COPY_PATTERN.test(file));

    assert.deepEqual(copies, []);
  });

  test("AC-4: a copied layer file outside node_modules is detected, one inside is ignored", () => {
    const probe = mkdtempSync(join(tempRoot, "probe-"));
    mkdirSync(join(probe, "e2e-ha"), { recursive: true });
    mkdirSync(join(probe, "node_modules", "lit"), { recursive: true });
    writeFileSync(join(probe, "e2e-ha", "fixtures.ts"), "");
    writeFileSync(join(probe, "node_modules", "lit", "guard.js"), "");

    const found = listFiles(probe)
      .map((file) => relative(probe, file))
      .filter((file) => LAYER_COPY_PATTERN.test(file));

    assert.deepEqual(found, ["e2e-ha/fixtures.ts"]);
  });

  test("AC-4: the spec skeleton imports test and expect from @factory/ha-e2e", () => {
    const skeleton = relFiles()
      .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
      .map(read)
      .join("\n");

    assert.match(skeleton, /from\s+["']@factory\/ha-e2e["']/);
  });

  test("AC-4: the spec skeleton does not import from @playwright/test directly", () => {
    const skeleton = relFiles()
      .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
      .map(read)
      .join("\n");

    assert.doesNotMatch(skeleton, /@playwright\/test/);
  });

  test("AC-4: the spec skeleton does not reach into the layer by relative path", () => {
    const skeleton = relFiles()
      .filter((file) => /^e2e-ha\/[^/]+\.spec\.ts$/.test(file))
      .map(read)
      .join("\n");

    assert.doesNotMatch(skeleton, /from\s+["'](\.\.\/)+packages\//);
  });

  test("AC-4: tsconfig.json includes e2e-ha so the skeleton is type-checked", () => {
    const tsconfig = JSON.parse(read("tsconfig.json"));

    assert.ok(tsconfig.include.includes("e2e-ha"), JSON.stringify(tsconfig.include));
  });
});

// Template split (AC-2): the generator of the HA template only knows the kind `card`.
describe("AC-2 (template split): the generator rejects the kind app", () => {
  let result;
  let filesBefore;

  before(() => {
    filesBefore = listFiles(tempRoot).sort();
    result = spawnSync(
      process.execPath,
      [join(tempRoot, "scripts", "new.mjs"), "app", "demo-app"],
      { cwd: tempRoot, encoding: "utf8", timeout: 60_000 },
    );
  });

  test("AC-2: the call with kind app fails with a non-zero exit code", () => {
    assert.notEqual(result.status, 0);
  });

  test("AC-2: the message says in German that this template only creates cards", () => {
    assert.match(result.stderr, /Diese Vorlage erzeugt nur Karten: pnpm new:card <name>/);
  });

  test("AC-2: the message does not point to the web app generator", () => {
    assert.doesNotMatch(result.stderr, new RegExp(`new:${"app"}`));
  });

  test("AC-2: the call with kind app creates no files", () => {
    assert.deepEqual(listFiles(tempRoot).sort(), filesBefore);
  });

  test("AC-2: the call with kind app creates no apps folder", () => {
    assert.equal(existsSync(join(tempRoot, `${"app"}s`)), false);
  });
});

// ---------------------------------------------------------------------------------------------
// Template split, increment 8 (ADR 0004): one card per repo (AC-32), hacs.json (AC-33), card type
// in the README (AC-45), ignored local card (AC-26, AC-36).
// Each fixture is a small git repo with an isolated git configuration; the generator, the rule
// module and the template are copied into it. The real repo is never touched.
// ---------------------------------------------------------------------------------------------

const TEMPLATE_HACS = `${JSON.stringify(
  {
    name: "<PLATZHALTER: Anzeigename, setzt pnpm new:card>",
    filename: "<PLATZHALTER: Dateiname, setzt pnpm new:card>",
    hide_default_branch: true,
    homeassistant: "2026.12.0",
  },
  null,
  2,
)}\n`;

const TEMPLATE_README = `# Meine Karte

## Installation über HACS

1. Benutzerdefiniertes Repository hinzufügen, Kategorie "Dashboard".
2. Karte installieren.
3. Kartentyp: \`<PLATZHALTER: Kartentyp, setzt pnpm new:card>\`

Mindestversion von Home Assistant: 2026.12.0.

## Weiteres

Text nach dem Abschnitt.
`;

const CARDS_GITIGNORE = "demo/\n*/ha-e2e-results/\n";

const fixtureRoots = [];
after(() => {
  for (const dir of fixtureRoots) rmSync(dir, { recursive: true, force: true });
});

function fixtureGitEnv() {
  return {
    ...process.env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    XDG_CONFIG_HOME: join(tmpdir(), "new-card-test-no-xdg"),
    GIT_CEILING_DIRECTORIES: tmpdir(),
    GIT_AUTHOR_NAME: "Test",
    GIT_AUTHOR_EMAIL: "test@example.invalid",
    GIT_COMMITTER_NAME: "Test",
    GIT_COMMITTER_EMAIL: "test@example.invalid",
  };
}

/**
 * Builds a committed fixture repo in the state of the template.
 *  cards: names of existing (tracked) cards, ignoredCards: names of existing cards that
 *  cards/.gitignore ignores (not committed), rules: replacement source for hacs-rules.mjs.
 */
function makeCardRepo({
  cards = [],
  ignoredCards = [],
  readme = TEMPLATE_README,
  rules = null,
  commit = true,
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "new-card-split-"));
  fixtureRoots.push(root);
  const write = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const git = (...args) =>
    spawnSync("git", args, { cwd: root, encoding: "utf8", env: fixtureGitEnv() });

  git("init", "-q");
  mkdirSync(join(root, "scripts"));
  cpSync(join(REPO_ROOT, "scripts", "new.mjs"), join(root, "scripts", "new.mjs"));
  if (rules === null) {
    cpSync(join(REPO_ROOT, "scripts", "hacs-rules.mjs"), join(root, "scripts", "hacs-rules.mjs"));
  } else {
    write("scripts/hacs-rules.mjs", rules);
  }
  cpSync(join(REPO_ROOT, "scripts", "check-hacs.mjs"), join(root, "scripts", "check-hacs.mjs"));
  cpSync(join(REPO_ROOT, "templates", "ha-card"), join(root, "templates", "ha-card"), {
    recursive: true,
  });
  cpSync(join(REPO_ROOT, "LICENSE"), join(root, "LICENSE"));
  write("hacs.json", TEMPLATE_HACS);
  write("README.md", readme);
  write("cards/.gitignore", CARDS_GITIGNORE);
  for (const name of cards) write(`cards/${name}/package.json`, `{"name": "${name}"}\n`);
  if (commit) {
    git("add", "-A");
    git("commit", "-q", "-m", "init");
  }
  for (const name of ignoredCards) write(`cards/${name}/package.json`, `{"name": "${name}"}\n`);
  return root;
}

function generate(root, name, kind = "card") {
  const result = spawnSync(process.execPath, [join(root, "scripts", "new.mjs"), kind, name], {
    cwd: root,
    encoding: "utf8",
    env: fixtureGitEnv(),
    timeout: 120_000,
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    output: `${result.stdout}${result.stderr}`,
  };
}

/** Maps every path (directories with a trailing slash) to its content; .git is skipped. */
function snapshot(root, dir = root, out = new Map()) {
  for (const entry of readdirSync(dir).sort()) {
    if (entry === ".git" || entry === "node_modules") continue;
    const path = join(dir, entry);
    const rel = relative(root, path);
    if (statSync(path).isDirectory()) {
      out.set(`${rel}/`, "");
      snapshot(root, path, out);
    } else {
      out.set(rel, readFileSync(path, "utf8"));
    }
  }
  return out;
}

const readIn = (root, path) => readFileSync(join(root, path), "utf8");
const porcelain = (root) =>
  spawnSync("git", ["status", "--porcelain"], {
    cwd: root,
    encoding: "utf8",
    env: fixtureGitEnv(),
  }).stdout;

/** The file name the build produces: fileName: () => "<x>" in the template's vite.config.ts. */
function templateFileName(baseName) {
  const source = readFileSync(
    join(REPO_ROOT, "templates", "ha-card", "vite.config.ts"),
    "utf8",
  ).replace(/__NAME__/g, baseName);
  const match = source.match(/fileName:\s*\(\)\s*=>\s*"([^"]+)"/);
  assert.ok(match, "fileName not found in templates/ha-card/vite.config.ts");
  return match[1];
}

describe("AC-33: hacs.json after the first card", () => {
  let root;
  let result;

  before(() => {
    root = makeCardRepo();
    result = generate(root, "wetter");
  });

  test("AC-33: the generator succeeds in a repo without a card", () => {
    assert.equal(result.status, 0, result.output);
  });

  test("AC-33: name is the display name of the card", () => {
    assert.equal(JSON.parse(readIn(root, "hacs.json")).name, "Wetter");
  });

  test("AC-33: filename is the card name plus -card.js", () => {
    assert.equal(JSON.parse(readIn(root, "hacs.json")).filename, "wetter-card.js");
  });

  test("AC-33: hide_default_branch stays true", () => {
    assert.equal(JSON.parse(readIn(root, "hacs.json")).hide_default_branch, true);
  });

  test("AC-33: homeassistant stays 2026.12.0", () => {
    assert.equal(JSON.parse(readIn(root, "hacs.json")).homeassistant, "2026.12.0");
  });

  test("AC-33: hacs.json has exactly the four allowed keys, in the template order", () => {
    assert.deepEqual(Object.keys(JSON.parse(readIn(root, "hacs.json"))), [
      "name",
      "filename",
      "hide_default_branch",
      "homeassistant",
    ]);
  });

  test("AC-33: hacs.json is written in the formatted style (2 spaces, final newline)", () => {
    const parsed = JSON.parse(readIn(root, "hacs.json"));

    assert.equal(readIn(root, "hacs.json"), `${JSON.stringify(parsed, null, 2)}\n`);
  });

  test("AC-33: no placeholder is left in hacs.json", () => {
    assert.doesNotMatch(readIn(root, "hacs.json"), /<PLATZHALTER[^>]*>/);
  });

  test("AC-33: filename equals the fileName of the template build after replacing the name", () => {
    assert.equal(JSON.parse(readIn(root, "hacs.json")).filename, templateFileName("wetter"));
  });

  test("AC-33: filename equals the fileName in the generated card's vite.config.ts", () => {
    const config = readIn(root, "cards/wetter/vite.config.ts");

    assert.ok(config.includes(`"${JSON.parse(readIn(root, "hacs.json")).filename}"`), config);
  });
});

describe("AC-33: the card name is normalised like in the card itself", () => {
  test("AC-33: a name ending in -card does not produce -card-card in filename", () => {
    const root = makeCardRepo();

    const result = generate(root, "wetter-card");

    assert.equal(result.status, 0, result.output);
    assert.equal(JSON.parse(readIn(root, "hacs.json")).filename, "wetter-card.js");
  });

  test("AC-33: a name ending in -card gives the display name without Card", () => {
    const root = makeCardRepo();

    generate(root, "wetter-card");

    assert.equal(JSON.parse(readIn(root, "hacs.json")).name, "Wetter");
  });

  test("AC-33: a name with several parts gives a title-cased display name", () => {
    const root = makeCardRepo();

    generate(root, "stromverbrauch-karte");

    const hacs = JSON.parse(readIn(root, "hacs.json"));
    assert.deepEqual(
      [hacs.name, hacs.filename],
      ["Stromverbrauch Karte", "stromverbrauch-karte-card.js"],
    );
  });
});

describe("AC-45: the card type in the README", () => {
  let root;

  before(() => {
    root = makeCardRepo();
    generate(root, "wetter");
  });

  test("AC-45: the README names the card type custom:<name>-card", () => {
    assert.match(readIn(root, "README.md"), /custom:wetter-card/);
  });

  test("AC-45: no placeholder is left in the README", () => {
    assert.doesNotMatch(readIn(root, "README.md"), /<PLATZHALTER[^>]*>/);
  });

  test("AC-45: only the placeholder is replaced, the rest of the README is unchanged", () => {
    assert.equal(
      readIn(root, "README.md"),
      TEMPLATE_README.replace(/<PLATZHALTER[^>]*>/, "custom:wetter-card"),
    );
  });

  test("AC-45: a name ending in -card gives the type custom:<name>-card without doubling", () => {
    const other = makeCardRepo();

    generate(other, "wetter-card");

    assert.match(readIn(other, "README.md"), /custom:wetter-card(?!-card)/);
  });
});

describe("AC-32: only one card per repo", () => {
  let root;
  let before_;
  let result;

  before(() => {
    root = makeCardRepo({ cards: ["alt"] });
    before_ = snapshot(root);
    result = generate(root, "neu");
  });

  test("AC-32: the generator fails with a non-zero exit code", () => {
    assert.notEqual(result.status, 0, result.output);
  });

  test("AC-32: the message says in German that only one card per repo is allowed because of HACS", () => {
    assert.match(result.output, /genau eine Karte pro Repo/);
    assert.match(result.output, /HACS/);
  });

  test("AC-32: no card folder for the new name is created", () => {
    assert.equal(existsSync(join(root, "cards", "neu")), false);
  });

  test("AC-32: hacs.json is unchanged", () => {
    assert.equal(readIn(root, "hacs.json"), TEMPLATE_HACS);
  });

  test("AC-32: the README is unchanged", () => {
    assert.equal(readIn(root, "README.md"), TEMPLATE_README);
  });

  test("AC-32: nothing in the repo changed at all", () => {
    assert.deepEqual(snapshot(root), before_);
  });

  test("AC-32: git status shows no change", () => {
    assert.equal(porcelain(root), "");
  });

  test("AC-32: an existing card plus a local ignored demo card still blocks a new card", () => {
    const other = makeCardRepo({ cards: ["alt"], ignoredCards: ["demo"] });
    const snap = snapshot(other);

    const refused = generate(other, "neu");

    assert.notEqual(refused.status, 0, refused.output);
    assert.deepEqual(snapshot(other), snap);
  });

  test("AC-32: a card that is itself ignored but sits next to a real card blocks, too", () => {
    const other = makeCardRepo({ cards: ["alt"], ignoredCards: ["demo"] });

    const refused = generate(other, "demo");

    assert.notEqual(refused.status, 0, refused.output);
    assert.equal(readIn(other, "hacs.json"), TEMPLATE_HACS);
  });

  test("AC-32: asking for the name of the existing card changes nothing either", () => {
    const other = makeCardRepo({ cards: ["alt"] });
    const snap = snapshot(other);

    const refused = generate(other, "alt");

    assert.notEqual(refused.status, 0, refused.output);
    assert.deepEqual(snapshot(other), snap);
  });
});

describe("AC-32: the rule module decides what counts as a card", () => {
  test("AC-32: the generator uses the card list of scripts/hacs-rules.mjs", () => {
    const stub = `export const PLACEHOLDER_PATTERN = /<PLATZHALTER[^>]*>/;
export const ALLOWED_KEYS = ["name", "filename", "hide_default_branch", "homeassistant"];
export const hasPlaceholder = (text) => PLACEHOLDER_PATTERN.test(text);
export function listCards() {
  return [{ name: "vorhanden", ignored: false }];
}
`;
    const root = makeCardRepo({ rules: stub });

    const result = generate(root, "neu");

    assert.notEqual(result.status, 0, result.output);
    assert.equal(existsSync(join(root, "cards", "neu")), false);
  });

  test("AC-45: the generator replaces the placeholder defined by scripts/hacs-rules.mjs", () => {
    const stub = `export const PLACEHOLDER_PATTERN = /\\[\\[KARTENTYP\\]\\]/;
export const ALLOWED_KEYS = ["name", "filename", "hide_default_branch", "homeassistant"];
export const hasPlaceholder = (text) => PLACEHOLDER_PATTERN.test(text);
export async function listCards() {
  return [];
}
`;
    const root = makeCardRepo({
      rules: stub,
      readme: "## Installation über HACS\n\nTyp: [[KARTENTYP]]\n",
    });

    generate(root, "wetter");

    assert.match(readIn(root, "README.md"), /Typ: custom:wetter-card/);
  });
});

describe("AC-26 / AC-36: a locally generated, ignored card does not touch tracked files", () => {
  let root;
  let result;

  before(() => {
    root = makeCardRepo();
    result = generate(root, "demo");
  });

  test("AC-26: new:card demo succeeds", () => {
    assert.equal(result.status, 0, result.output);
  });

  test("AC-26: cards/demo is created", () => {
    assert.ok(existsSync(join(root, "cards", "demo", "package.json")), result.output);
  });

  test("AC-26: hacs.json is unchanged", () => {
    assert.equal(readIn(root, "hacs.json"), TEMPLATE_HACS);
  });

  test("AC-26: the README is unchanged", () => {
    assert.equal(readIn(root, "README.md"), TEMPLATE_README);
  });

  test("AC-26: git status shows no change to tracked files and no new untracked file", () => {
    assert.equal(porcelain(root), "");
  });

  test("AC-36: check-hacs reports that there is no card and exits 0", () => {
    const check = spawnSync(process.execPath, [join(root, "scripts", "check-hacs.mjs")], {
      cwd: root,
      encoding: "utf8",
      env: fixtureGitEnv(),
    });

    assert.equal(check.status, 0, `${check.stdout}${check.stderr}`);
    assert.match(`${check.stdout}${check.stderr}`, /keine Karte, HACS-Prüfung übersprungen/);
  });

  test("AC-32: after the ignored demo card a real card can still be created", () => {
    const next = generate(root, "wetter");

    assert.equal(next.status, 0, next.output);
  });

  test("AC-33: the real card after the demo card fills hacs.json", () => {
    assert.equal(JSON.parse(readIn(root, "hacs.json")).filename, "wetter-card.js");
  });

  test("AC-26: the demo card is still there after the real card was created", () => {
    assert.ok(existsSync(join(root, "cards", "demo", "package.json")));
  });
});

describe("AC-33: an aborted run does not leave a half-written state", () => {
  test("AC-33: when hacs.json cannot be written, no card folder and no README change remain", () => {
    const root = makeCardRepo({ commit: false });
    rmSync(join(root, "hacs.json"));
    mkdirSync(join(root, "hacs.json"));
    const snap = snapshot(root);

    const result = generate(root, "wetter");

    assert.notEqual(result.status, 0, result.output);
    assert.deepEqual(snapshot(root), snap);
  });
});

describe("AC-33: a missing hacs.json is reported, not skipped silently", () => {
  let root;
  let result;

  before(() => {
    root = makeCardRepo();
    rmSync(join(root, "hacs.json"));
    result = generate(root, "wetter");
  });

  test("AC-33: a one-line German warning about hacs.json goes to stderr", () => {
    const lines = result.stderr.trim().split("\n");

    assert.equal(lines.length, 1, result.stderr);
    assert.match(lines[0], /hacs\.json/);
    assert.match(lines[0], /fehlt|übersprungen/);
  });

  test("AC-33: the run still succeeds with exit code 0", () => {
    assert.equal(result.status, 0, result.output);
  });

  test("AC-33: the card is still created and reported on stdout", () => {
    assert.ok(existsSync(join(root, "cards", "wetter", "package.json")));
    assert.match(result.stdout, /angelegt/);
  });

  test("AC-33: the README stays unchanged without hacs.json", () => {
    assert.equal(readIn(root, "README.md"), TEMPLATE_README);
  });

  test("AC-33: with hacs.json present nothing is written to stderr", () => {
    const other = makeCardRepo();

    const run = generate(other, "wetter");

    assert.equal(run.stderr.trim(), "", run.stderr);
  });
});

describe("AC-33: a failing template copy rolls the card back", () => {
  const unreadable = (root) => join(root, "templates", "ha-card", "package.json");
  const skip = process.getuid?.() === 0 ? "chmod does not block root" : false;

  test("AC-33: an unreadable template file leaves no card folder and no changed file", {
    skip,
  }, () => {
    const root = makeCardRepo({ commit: false });
    const snap = snapshot(root);
    chmodSync(unreadable(root), 0o000);
    let result;
    try {
      result = generate(root, "wetter");
    } finally {
      chmodSync(unreadable(root), 0o644);
    }

    assert.notEqual(result.status, 0, result.output);
    assert.equal(existsSync(join(root, "cards", "wetter")), false);
    assert.deepEqual(snapshot(root), snap);
  });

  test("AC-33: the failure is reported in German without a stack trace", { skip }, () => {
    const root = makeCardRepo({ commit: false });
    chmodSync(unreadable(root), 0o000);
    let result;
    try {
      result = generate(root, "wetter");
    } finally {
      chmodSync(unreadable(root), 0o644);
    }

    assert.match(result.stderr, /Vorlage|kopier/i);
    assert.doesNotMatch(result.stderr, /\n\s+at /);
  });

  test("AC-33: an existing card folder is never deleted", () => {
    const root = makeCardRepo({ ignoredCards: ["wetter"] });
    writeFileSync(join(root, "cards", "wetter", "notes.txt"), "keep me\n");
    const snap = snapshot(root);

    const result = generate(root, "wetter");

    assert.notEqual(result.status, 0, result.output);
    assert.deepEqual(snapshot(root), snap);
  });
});

describe("AC-45: the real README and hacs.json of the repo after a generator run", () => {
  let root;
  let hacsSection;

  before(() => {
    // Real files only in the template state. A derived repo (AC-24) already holds a filled README
    // and hacs.json, so the test falls back to the fixed template copies and stays independent.
    // In the template state the real README/hacs.json are checked; with a card present the real
    // files would hold the filled-in state, hence the fixed fixtures. The coupling to the real
    // files is covered in the template state.
    const templateState = !listCards(REPO_ROOT).some((card) => !card.ignored);
    root = makeCardRepo({
      readme: templateState ? readFileSync(join(REPO_ROOT, "README.md"), "utf8") : TEMPLATE_README,
    });
    writeFileSync(
      join(root, "hacs.json"),
      templateState ? readFileSync(join(REPO_ROOT, "hacs.json"), "utf8") : TEMPLATE_HACS,
    );
    generate(root, "wetter");
    const readme = readIn(root, "README.md");
    const start = readme.search(/^##\s+Installation über HACS\s*$/m);
    const rest = readme.slice(start + 1).search(/^##\s/m);
    hacsSection =
      start === -1 ? "" : readme.slice(start, rest === -1 ? undefined : start + 1 + rest);
  });

  test("AC-45: the HACS section names the card type custom:wetter-card exactly once", () => {
    assert.equal(hacsSection.match(/custom:wetter-card/g)?.length, 1, hacsSection);
  });

  test("AC-45: the README contains no doubled custom: prefix", () => {
    assert.doesNotMatch(readIn(root, "README.md"), /custom:custom:/);
  });

  test("AC-45: no placeholder is left in the HACS section", () => {
    assert.notEqual(hacsSection, "", "section is missing");
    assert.doesNotMatch(hacsSection, /<PLATZHALTER/);
  });
});

describe("AC-45: several placeholders in the HACS section", () => {
  const OTHER_PLACEHOLDER = "<PLATZHALTER: Hinweis in einem anderen Abschnitt>";
  const README_MANY = TEMPLATE_README.replace(
    "Mindestversion von Home Assistant: 2026.12.0.",
    "Typ nochmals: `<PLATZHALTER: Kartentyp, zweites Vorkommen>`.",
  ).replace("Text nach dem Abschnitt.", `Text nach dem Abschnitt. ${OTHER_PLACEHOLDER}`);
  let root;

  before(() => {
    root = makeCardRepo({ readme: README_MANY });
    generate(root, "wetter");
  });

  test("AC-45: every placeholder in the HACS section becomes the card type", () => {
    const section = readIn(root, "README.md").split("## Weiteres")[0];

    assert.equal(section.match(/custom:wetter-card/g)?.length, 2, section);
    assert.doesNotMatch(section, /<PLATZHALTER/);
  });

  test("AC-45: a placeholder outside the HACS section stays untouched", () => {
    assert.ok(readIn(root, "README.md").includes(OTHER_PLACEHOLDER));
  });

  test("AC-45: the rest of the README is unchanged", () => {
    assert.equal(
      readIn(root, "README.md"),
      README_MANY.replace(/<PLATZHALTER: Kartentyp[^>]*>/g, "custom:wetter-card"),
    );
  });
});
