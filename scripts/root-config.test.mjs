import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { listCards } from "./hacs-rules.mjs";

// Root configuration of the HA template (template split, ADR 0004, increment 2):
// AC-2 (no web app area in package.json), AC-4 (no boundary test), AC-14 (workspace patterns,
// packages/), AC-15 (name and version), AC-37 (license field) and the web-free root files.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const pkg = JSON.parse(read("package.json"));
// AC-3 search, terms assembled at runtime so this file does not match the search itself.
const WEB = "web";
const APP = "app";
const WEB_TERMS = new RegExp(
  [
    `${APP}s/`,
    `${WEB}-${APP}(?!-factory-template)`,
    `new:${APP}`,
    `${WEB}${APP}`,
    `\\b${"re"}${"act"}\\b`,
    `\\b${"tail"}${"wind"}\\b`,
  ].join("|"),
  "i",
);
const NEW_APP_SCRIPT = `new:${APP}`;
const APPS_DIR = `${APP}s`;
const WEB_APP_TEMPLATE_DIR = `templates/${WEB}-${APP}`;
const NEW_APP_COMMAND = `.claude/commands/new-${APP}.md`;

describe("AC-15: name and version of the root package.json", () => {
  test("AC-15: name equals the repo name", () => {
    assert.equal(pkg.name, "ha-card-factory-template");
  });

  test("AC-15: version is 1.0.0", () => {
    assert.equal(pkg.version, "1.0.0");
  });

  test("AC-37: license is MIT", () => {
    assert.equal(pkg.license, "MIT");
  });
});

describe("AC-2: the root package.json has no web app part", () => {
  test("AC-2: the script for creating a web app does not exist", () => {
    assert.equal(Object.hasOwn(pkg.scripts, NEW_APP_SCRIPT), false);
  });

  test("AC-2: no script value mentions apps or a web app", () => {
    const offenders = Object.entries(pkg.scripts).filter(([, value]) => WEB_TERMS.test(value));

    assert.deepEqual(offenders, []);
  });

  test("AC-2: the script new:card calls the generator with the kind card", () => {
    assert.equal(pkg.scripts["new:card"], "node scripts/new.mjs card");
  });

  test("AC-2: the scripts of the HA workflow are present", () => {
    for (const name of ["dev", "build", "test", "typecheck", "lint", "check", "ha:up", "ha:down"]) {
      assert.ok(Object.hasOwn(pkg.scripts, name), `missing script ${name}`);
    }
  });

  test("AC-2: neither the apps folder nor the web app template nor its command exists", () => {
    for (const path of [APPS_DIR, WEB_APP_TEMPLATE_DIR, NEW_APP_COMMAND]) {
      assert.equal(existsSync(join(ROOT, path)), false, `${path} must not exist`);
    }
  });
});

describe("AC-9: no root script for the old E2E layer name", () => {
  const OLD_E2E = `test:${"e2e"}`;

  test("AC-9: the root package.json has no script test:e2e", () => {
    assert.equal(Object.hasOwn(pkg.scripts, OLD_E2E), false);
  });

  for (const file of ["CLAUDE.md", "README.md"]) {
    test(`AC-9: ${file} does not name test:e2e`, () => {
      assert.equal(read(file).includes(OLD_E2E), false);
    });
  }
});

describe("devcontainer: browser for the HA layer", () => {
  const devcontainer = () => read(".devcontainer/devcontainer.json");

  test("AC-2: postCreateCommand installs Playwright Chromium for packages/ha-e2e", () => {
    const { postCreateCommand } = JSON.parse(devcontainer());

    assert.ok(
      postCreateCommand.includes(
        "pnpm --filter ./packages/ha-e2e exec playwright install --with-deps chromium",
      ),
    );
  });

  test("AC-3: the devcontainer has no web app filter", () => {
    assert.doesNotMatch(devcontainer(), new RegExp(`\\./${APP}s/\\*`));
  });
});

describe("AC-4: the boundary test is gone", () => {
  test("AC-4: scripts/ holds no boundary test", () => {
    const found = readdirSync(join(ROOT, "scripts")).filter((file) => /boundar/i.test(file));

    assert.deepEqual(found, []);
  });

  test("AC-4: no script of the root package.json calls a boundary test", () => {
    const offenders = Object.entries(pkg.scripts).filter(([, value]) => /boundar/i.test(value));

    assert.deepEqual(offenders, []);
  });
});

describe("AC-14: workspace patterns and packages/", () => {
  const patterns = read("pnpm-workspace.yaml")
    .split("\n")
    .map((line) => line.match(/^\s*-\s*["']?([^"'\s]+)["']?\s*$/)?.[1])
    .filter(Boolean);

  test("AC-14: the workspace has exactly the patterns cards/* and packages/*", () => {
    assert.deepEqual([...patterns].sort(), ["cards/*", "packages/*"]);
  });

  test("AC-14: the workspace has no pattern for the apps folder", () => {
    assert.equal(patterns.includes(`${APPS_DIR}/*`), false);
  });

  test("AC-14: packages/ holds only .gitkeep and ha-e2e", () => {
    const OS_METADATA = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);
    const entries = readdirSync(join(ROOT, "packages")).filter((name) => !OS_METADATA.has(name));

    assert.deepEqual(entries.sort(), [".gitkeep", "ha-e2e"]);
  });
});

describe("AC-3: root files carry no web app terms", () => {
  for (const file of [".gitignore", "biome.json", ".claude/settings.json", "package.json"]) {
    test(`AC-3: ${file} has no web app term`, () => {
      assert.doesNotMatch(read(file), WEB_TERMS);
    });
  }
});

// Increment 6 (ADR 0004): HACS structure check in `check` and CI, hacs.json and LICENSE of the
// template (AC-34, AC-37, AC-35, AC-22). The placeholder pattern is repeated here on purpose, so
// this file does not depend on scripts/hacs-rules.mjs.
const PLACEHOLDER = /<PLATZHALTER[^>]*>/;

// Template state = no card under cards/ that git does not ignore. Derived repos (AC-24) hold one
// card, and the generator has filled hacs.json by then; the placeholder checks apply to the
// template state only, with a card the filled state is checked instead.
const hasCard = () => listCards(ROOT).some((card) => !card.ignored);

describe("AC-35, AC-22: check:hacs is the last step of check", () => {
  const steps = () => pkg.scripts.check.split("&&").map((step) => step.trim());

  test("AC-35: the script check:hacs runs scripts/check-hacs.mjs", () => {
    assert.equal(pkg.scripts["check:hacs"], "node scripts/check-hacs.mjs");
  });

  test("AC-35: check ends with pnpm check:hacs right after pnpm build", () => {
    assert.deepEqual(steps().slice(-2), ["pnpm build", "pnpm check:hacs"]);
  });

  test("AC-35: check keeps lint, typecheck, test and build before it", () => {
    assert.deepEqual(steps(), [
      "pnpm lint",
      "pnpm typecheck",
      "pnpm test",
      "pnpm build",
      "pnpm check:hacs",
    ]);
  });
});

describe("AC-35: ci.yml runs the structure check after the build", () => {
  const runs = () =>
    read(".github/workflows/ci.yml")
      .split("\n")
      .map((line) => line.match(/^\s*(?:-\s+)?run:\s*(.+?)\s*$/)?.[1])
      .filter(Boolean);

  test("AC-35: ci.yml has a step pnpm check:hacs", () => {
    assert.ok(runs().includes("pnpm check:hacs"), runs().join(" | "));
  });

  test("AC-35: the step pnpm check:hacs comes after pnpm build", () => {
    const list = runs();

    assert.ok(list.indexOf("pnpm build") >= 0);
    assert.ok(list.indexOf("pnpm check:hacs") > list.indexOf("pnpm build"));
  });
});

describe("AC-34: hacs.json of the template", () => {
  const hacs = () => JSON.parse(read("hacs.json"));

  test("AC-34: name holds a marked placeholder (template) or a filled name (with a card)", () => {
    if (hasCard()) {
      assert.ok(hacs().name.length > 0);
      assert.doesNotMatch(hacs().name, PLACEHOLDER);
    } else {
      assert.match(hacs().name, PLACEHOLDER);
    }
  });

  test("AC-34: filename holds a marked placeholder (template) or <name>-card.js (with a card)", () => {
    if (hasCard()) {
      assert.match(hacs().filename, /^[a-z0-9][a-z0-9-]*-card\.js$/);
    } else {
      assert.match(hacs().filename, PLACEHOLDER);
    }
  });

  test("AC-33: hide_default_branch is true", () => {
    assert.equal(hacs().hide_default_branch, true);
  });

  test("AC-33: homeassistant is the string 2026.12.0", () => {
    assert.equal(hacs().homeassistant, "2026.12.0");
  });

  test("AC-33: there are exactly the four allowed keys", () => {
    assert.deepEqual(Object.keys(hacs()).sort(), [
      "filename",
      "hide_default_branch",
      "homeassistant",
      "name",
    ]);
  });
});

describe("AC-37: LICENSE of the template", () => {
  const license = () => read("LICENSE");

  test("AC-37: LICENSE is the MIT license text", () => {
    assert.match(license(), /^MIT License/m);
    assert.match(license(), /Permission is hereby granted, free of charge/);
    assert.match(license(), /THE SOFTWARE IS PROVIDED "AS IS"/);
  });

  test("AC-37: the copyright line holds a marked placeholder (template) or a filled rights holder", () => {
    const line = license().match(/^Copyright \(c\) .+$/m)?.[0];

    assert.ok(line, "copyright line missing");
    if (PLACEHOLDER.test(line)) return;
    assert.match(line, /^Copyright \(c\) \d{4} \S+/);
  });
});

// CVE-2026-111497 (Brotli decoder bundled in Node.js): engines.node only admits fixed versions.
// Minimal semver evaluation, supports only the building blocks "^a.b.c" and ">=a.b.c".
const NODE_RANGE = "^22.23.4 || ^24.22.1 || >=26.12.1";
const parseVersion = (text) => text.split(".").map(Number);
const compareVersions = (a, b) => {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
};
const satisfiesBlock = (version, block) => {
  const [, operator, text] = block.match(/^(\^|>=)(\d+\.\d+\.\d+)$/) ?? [];
  assert.ok(operator, `unsupported range block ${block}`);
  const base = parseVersion(text);
  if (compareVersions(version, base) < 0) return false;
  return operator === ">=" || version[0] === base[0];
};
const satisfies = (versionText, range) =>
  range
    .split("||")
    .map((block) => block.trim())
    .some((block) => satisfiesBlock(parseVersion(versionText), block));

describe("CVE-2026-111497: engines.node admits only fixed Node.js versions", () => {
  test("CVE-2026-111497: engines.node is the range of the fixed versions", () => {
    assert.equal(pkg.engines.node, NODE_RANGE);
  });

  for (const version of [
    "22.23.4",
    "22.24.0",
    "24.22.1",
    "24.30.0",
    "26.12.1",
    "26.13.0",
    "27.0.0",
  ]) {
    test(`CVE-2026-111497: engines.node accepts ${version}`, () => {
      assert.equal(satisfies(version, pkg.engines.node), true);
    });
  }

  for (const version of ["22.12.0", "22.23.3", "23.0.0", "24.22.0", "25.0.0", "26.12.0"]) {
    test(`CVE-2026-111497: engines.node rejects ${version}`, () => {
      assert.equal(satisfies(version, pkg.engines.node), false);
    });
  }
});

describe("dependabot: @types/node major updates are ignored", () => {
  const blocks = read(".github/dependabot.yml")
    .split(/^ {2}- package-ecosystem: /m)
    .slice(1);
  const blockOf = (name) => blocks.find((b) => b.startsWith(`${name}\n`)) ?? "";

  test("npm ecosystem ignores exactly one dependency, @types/node", () => {
    const npm = blockOf("npm");
    assert.match(npm, /^ {4}ignore:\n/m);
    assert.deepEqual(npm.match(/dependency-name:/g), ["dependency-name:"]);
    assert.match(npm, /- dependency-name: ["']@types\/node["']/);
  });

  test("npm ecosystem ignores only the semver-major update type of @types/node", () => {
    const npm = blockOf("npm");
    assert.match(
      npm,
      /dependency-name: ["']@types\/node["']\n\s+update-types: \[["']version-update:semver-major["']\]/,
    );
  });

  test("npm ecosystem keeps its minor-and-patch group", () => {
    assert.match(blockOf("npm"), /minor-and-patch:\n\s+update-types: \[minor, patch\]/);
  });

  test("github-actions ecosystem block stays unchanged", () => {
    assert.equal(
      blockOf("github-actions"),
      [
        "github-actions",
        "    directory: /",
        "    schedule:",
        "      interval: weekly",
        "    groups:",
        "      github-actions:",
        '        patterns: ["*"]',
        "",
      ].join("\n"),
    );
  });
});
