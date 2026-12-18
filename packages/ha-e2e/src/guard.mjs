import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

// Schutz des HA-E2E-Layers (ADR 0003, Inkrement 1): Argumentfilter gegen Umgehung der
// Token-Schutzmaßnahmen und Nachkontrolle nach dem Lauf. Alles reine Funktionen bzw. reines
// Dateisystem-Lesen; Ergebnisse enthalten nur Pfade oder Zeilen, nie Dateiinhalte.

const ALLOWED_PROJECTS = new Set(["--project=harness", "--project=ha"]);
const VALUE_FLAGS = new Set(["--grep", "-g"]);

/**
 * Erlaubt nur Dateifilter, `--grep`/`-g` und `--project=harness|ha`.
 * @param {string[]} args
 * @returns {{ ok: true, args: string[] } | { ok: false, message: string }}
 */
export function filterArgs(args) {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (!arg.startsWith("-") || ALLOWED_PROJECTS.has(arg) || arg.startsWith("--grep=")) continue;
    if (VALUE_FLAGS.has(arg) && i + 1 < args.length) {
      i++; // Der Wert gehört zum Flag und wird nicht als eigenes Argument geprüft.
      continue;
    }
    const name = arg.split("=")[0];
    return {
      ok: false,
      message: `Argument nicht erlaubt: ${name}. Erlaubt sind Dateifilter, --grep/-g und --project=harness|ha.`,
    };
  }
  return { ok: true, args };
}

/**
 * Durchläuft `dir` rekursiv (ohne node_modules, ohne Symlinks) und liefert alle Pfade,
 * für die `visit` einen Treffer meldet. Treffer-Ordner werden nicht betreten.
 * @param {string} dir
 * @param {(path: string, name: string, isDirectory: boolean) => Promise<boolean> | boolean} visit
 * @returns {Promise<string[]>}
 */
async function walk(dir, visit) {
  /** @type {import("node:fs").Dirent[]} */
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  /** @type {string[]} */
  const found = [];
  for (const entry of entries) {
    if (entry.name === "node_modules") continue;
    const path = join(dir, entry.name);
    const isDirectory = entry.isDirectory();
    if (await visit(path, entry.name, isDirectory)) {
      found.push(path);
    } else if (isDirectory) {
      found.push(...(await walk(path, visit)));
    }
  }
  return found;
}

/**
 * Pfade von `trace.zip`, `*.webm` und `playwright-report`-Ordnern unterhalb von `packageDir`.
 * @param {string} packageDir
 * @returns {Promise<string[]>}
 */
export function findForbiddenArtifacts(packageDir) {
  return walk(packageDir, (_path, name, isDirectory) =>
    isDirectory ? name === "playwright-report" : name === "trace.zip" || name.endsWith(".webm"),
  );
}

/**
 * Pfade der Dateien unterhalb von `dirs`, die `token` enthalten. Fehlende Ordner werden ignoriert.
 * @param {string[]} dirs
 * @param {string} token
 * @returns {Promise<string[]>}
 */
export async function findTokenInFiles(dirs, token) {
  if (token === "") return [];
  const needle = Buffer.from(token);
  /** @type {string[]} */
  const found = [];
  for (const dir of dirs) {
    found.push(
      ...(await walk(dir, async (path, _name, isDirectory) => {
        if (isDirectory) return false;
        try {
          return (await readFile(path)).includes(needle);
        } catch {
          return false;
        }
      })),
    );
  }
  return found;
}

/**
 * Zeilen aus `after` (Ausgabe von `git status --porcelain`), die in `before` fehlen.
 * @param {string} before
 * @param {string} after
 * @returns {string[]}
 */
export function newStatusEntries(before, after) {
  const known = new Set(before.split("\n"));
  return after.split("\n").filter((line) => line !== "" && !known.has(line));
}
