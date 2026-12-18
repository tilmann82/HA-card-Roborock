import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

// Gemeinsame HACS-Regeln für die Strukturprüfung (check-hacs) und den Generator (ADR 0004).

export const PLACEHOLDER_PATTERN = /<PLATZHALTER[^>]*>/;

export const ALLOWED_KEYS = ["name", "filename", "hide_default_branch", "homeassistant"];

export function hasPlaceholder(text) {
  return PLACEHOLDER_PATTERN.test(text);
}

function isIgnored(root, path) {
  return spawnSync("git", ["check-ignore", "-q", path], { cwd: root }).status === 0;
}

/** Jedes Verzeichnis direkt unter cards/ ist eine Karte; ignorierte werden markiert. */
export function listCards(root) {
  let entries;
  try {
    entries = readdirSync(join(root, "cards"), { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ name: entry.name, ignored: isIgnored(root, `cards/${entry.name}`) }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
