import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

// Tests for the static setup files of the HA E2E layer (ADR 0003, increment 9):
// AC-39 (pinned image), AC-41 (.env.example, .env.local ignored), AC-37 (ignore rules live in
// the HA area, not in the root .gitignore). They read files of the repo and call `git check-ignore`;
// no Docker, no Home Assistant instance.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(path) {
  return readFileSync(join(REPO_ROOT, path), "utf8");
}

/** Exit status and output of `git check-ignore -v` for a path of the repo. */
function checkIgnore(path) {
  const result = spawnSync("git", ["check-ignore", "-v", path], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  // With -v, a negated rule (`!pattern`) also exits 0, but then the path is not ignored.
  const negated = /^[^\t]*:\d+:!/.test(result.stdout);
  return { ignored: result.status === 0 && !negated, output: result.stdout };
}

describe("AC-39: the Home Assistant image is pinned", () => {
  const compose = read("dev/homeassistant/docker-compose.yml")
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");

  test("AC-39: the image is set to version 2026.12.2", () => {
    assert.match(compose, /image:\s*ghcr\.io\/home-assistant\/home-assistant:2026\.12\.2\s*$/m);
  });

  test("AC-39: the floating tag stable is not used", () => {
    assert.doesNotMatch(compose, /:stable/);
  });
});

describe("AC-41: .env.example", () => {
  test("AC-41: .env.example exists in the repo root", () => {
    assert.equal(existsSync(join(REPO_ROOT, ".env.example")), true);
  });

  test("AC-41: HA_E2E_URL is an empty placeholder", () => {
    assert.match(read(".env.example"), /^HA_E2E_URL=\s*$/m);
  });

  test("AC-41: HA_E2E_TOKEN is an empty placeholder", () => {
    assert.match(read(".env.example"), /^HA_E2E_TOKEN=\s*$/m);
  });

  test("AC-41: .env.example is not ignored by git", () => {
    assert.equal(checkIgnore(".env.example").ignored, false);
  });

  test("AC-41: .env.local is ignored by git", () => {
    assert.equal(checkIgnore(".env.local").ignored, true);
  });

  test("AC-41: .env.example is listed in the inventory", () => {
    assert.match(read("docs/ha-bestandsliste.md"), /`\.env\.example`/);
  });
});

describe("AC-44 and AC-41: the inventory describes the .env rules", () => {
  // Only docs/ha-bestandsliste.md and .gitignore are read, never an .env* file.
  const inventory = read("docs/ha-bestandsliste.md");
  const rows = inventory.split("\n").filter((line) => line.startsWith("|"));
  const rowOf = (path) => rows.find((line) => line.startsWith(`| \`${path}\``)) ?? "";

  test("AC-44: .env.example is a root entry, not part of the HA area", () => {
    assert.match(rowOf(".env.example"), /\|\s*Wurzeleintrag\s*\|/);
  });

  test("AC-44: the inventory names .env.local", () => {
    assert.match(inventory, /`\.env\.local`/);
  });

  test("AC-44: the .gitignore row names the .env rules of the root .gitignore", () => {
    const row = rowOf(".gitignore");
    assert.match(row, /`\.env`/);
    assert.match(row, /`\.env\.\*`/);
    assert.match(row, /`!\.env\.example`/);
  });

  test("AC-41: the root .gitignore really contains the rules the inventory names", () => {
    const lines = read(".gitignore").split("\n");
    for (const rule of [".env", ".env.*", "!.env.example"]) assert.ok(lines.includes(rule), rule);
  });
});

describe("AC-37: ignore rules sit in the HA area", () => {
  test("AC-37: cards/demo is ignored through cards/.gitignore", () => {
    const { ignored, output } = checkIgnore("cards/demo/package.json");
    assert.equal(ignored, true);
    assert.match(output, /cards\/\.gitignore/);
  });

  test("AC-37: result files of a card are ignored", () => {
    assert.equal(checkIgnore("cards/other/ha-e2e-results/screenshots/a.png").ignored, true);
  });

  test("AC-37: result files of the layer are ignored through its own .gitignore", () => {
    const { ignored, output } = checkIgnore("packages/ha-e2e/ha-e2e-results/artifacts/a.png");
    assert.equal(ignored, true);
    assert.match(output, /packages\/ha-e2e\/\.gitignore/);
  });

  test("AC-37: the root .gitignore does not mention the demo card", () => {
    assert.doesNotMatch(read(".gitignore"), /demo\/|cards\/demo/);
  });

  test("AC-37: the root .gitignore does not mention the result folder", () => {
    assert.doesNotMatch(read(".gitignore"), /ha-e2e-results/);
  });
});
