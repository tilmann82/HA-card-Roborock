import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";

// Tests for the shared HACS rule module scripts/hacs-rules.mjs (ADR 0004, increment 6):
// the placeholder pattern, the allowed hacs.json keys (AC-33, AC-35 d) and the card list that
// treats a git-ignored card folder as a card (AC-32, AC-35 e, AC-43).
// The module is expected to export: PLACEHOLDER_PATTERN, hasPlaceholder(text), ALLOWED_KEYS,
// listCards(root) -> [{ name, ignored }] sorted by name.

const rules = await import("./hacs-rules.mjs");

describe("AC-35 b: placeholder detection", () => {
  test("AC-35 b: a marker with text is a placeholder", () => {
    assert.equal(rules.hasPlaceholder("<PLATZHALTER: Anzeigename, setzt pnpm new:card>"), true);
  });

  test("AC-35 b: a marker without text is a placeholder", () => {
    assert.equal(rules.hasPlaceholder("<PLATZHALTER>"), true);
  });

  test("AC-35 b: a marker inside a longer text is found", () => {
    assert.equal(rules.hasPlaceholder("Copyright (c) <PLATZHALTER: Jahr> Max"), true);
  });

  test("AC-35 b: a normal display name is no placeholder", () => {
    assert.equal(rules.hasPlaceholder("Wetter Karte"), false);
  });

  test("AC-35 b: the word without angle brackets is no placeholder", () => {
    assert.equal(rules.hasPlaceholder("PLATZHALTER"), false);
  });

  test("AC-35 b: repeated calls give the same answer (no sticky regex state)", () => {
    const text = "<PLATZHALTER: x>";

    assert.deepEqual([rules.hasPlaceholder(text), rules.hasPlaceholder(text)], [true, true]);
  });

  test("AC-35 b: the exported pattern matches a marker", () => {
    assert.match("<PLATZHALTER: x>", rules.PLACEHOLDER_PATTERN);
  });
});

describe("AC-33 and AC-35 d: allowed hacs.json keys", () => {
  test("AC-33: exactly the four keys name, filename, hide_default_branch, homeassistant", () => {
    assert.deepEqual(
      [...rules.ALLOWED_KEYS].sort(),
      ["filename", "hide_default_branch", "homeassistant", "name"].sort(),
    );
  });

  test("AC-33: zip_release is not allowed", () => {
    assert.equal(rules.ALLOWED_KEYS.includes("zip_release"), false);
  });

  test("AC-33: content_in_root is not allowed", () => {
    assert.equal(rules.ALLOWED_KEYS.includes("content_in_root"), false);
  });
});

describe("AC-32, AC-43: card list", () => {
  const roots = [];

  after(() => {
    for (const dir of roots) rmSync(dir, { recursive: true, force: true });
  });

  /** A fresh git repo with an empty cards/ folder, one per test. */
  const freshRoot = () => {
    const root = mkdtempSync(join(tmpdir(), "hacs-rules-test-"));
    roots.push(root);
    spawnSync("git", ["init", "-q"], { cwd: root, encoding: "utf8" });
    mkdirSync(join(root, "cards"));
    return root;
  };
  const mkCard = (root, name) => {
    mkdirSync(join(root, "cards", name), { recursive: true });
    writeFileSync(join(root, "cards", name, "package.json"), "{}\n");
  };

  test("AC-43: without any folder the list is empty", () => {
    assert.deepEqual(rules.listCards(freshRoot()), []);
  });

  test("AC-35 e: files directly under cards/ are not cards", () => {
    const root = freshRoot();
    writeFileSync(join(root, "cards", ".gitkeep"), "");
    writeFileSync(join(root, "cards", ".gitignore"), "demo/\n");

    assert.deepEqual(rules.listCards(root), []);
  });

  test("AC-35 e: every folder under cards/ is a card, an ignored one is flagged", () => {
    const root = freshRoot();
    writeFileSync(join(root, "cards", ".gitignore"), "demo/\n");
    mkCard(root, "wetter");
    mkCard(root, "demo");

    assert.deepEqual(rules.listCards(root), [
      { name: "demo", ignored: true },
      { name: "wetter", ignored: false },
    ]);
  });
});
