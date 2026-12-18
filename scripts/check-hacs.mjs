import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ALLOWED_KEYS, hasPlaceholder, listCards } from "./hacs-rules.mjs";

// HACS-Strukturprüfung (ADR 0004): sammelt alle Verstöße, eine Zeile je Verstoß, Exit 1.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const problems = [];

const git = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
const isIgnored = (path) => git("check-ignore", "-q", path).status === 0;

function readLicense() {
  const path = join(root, "LICENSE");
  if (!existsSync(path)) return null;
  return readFileSync(path, "utf8");
}

function readHacs() {
  const path = join(root, "hacs.json");
  if (!existsSync(path)) {
    problems.push("hacs.json fehlt: Datei im Wurzelverzeichnis anlegen (pnpm new:card <name>).");
    return null;
  }
  let data;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    problems.push("hacs.json ist kein gültiges JSON: Syntax korrigieren.");
    return null;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    problems.push("hacs.json ist kein gültiges JSON-Objekt: Objekt mit den vier Schlüsseln nötig.");
    return null;
  }
  return data;
}

function checkKeys(hacs) {
  for (const key of Object.keys(hacs)) {
    if (!ALLOWED_KEYS.includes(key)) {
      problems.push(
        `hacs.json: Schlüssel "${key}" ist nicht erlaubt (nur ${ALLOWED_KEYS.join(", ")}): entfernen.`,
      );
    }
  }
}

function checkName(hacs) {
  if (typeof hacs.name !== "string" || hacs.name.trim() === "") {
    problems.push("hacs.json: name fehlt: Anzeigenamen eintragen.");
  } else if (hasPlaceholder(hacs.name)) {
    problems.push("hacs.json: name enthält noch einen Platzhalter: pnpm new:card ausführen.");
  }
}

function checkFilename(hacs, card) {
  const { filename } = hacs;
  const placeholder = typeof filename === "string" && hasPlaceholder(filename);
  if (typeof filename !== "string" || filename === "") {
    problems.push("hacs.json: filename fehlt: Name der gebauten Datei eintragen.");
  } else if (placeholder) {
    problems.push("hacs.json: filename enthält noch einen Platzhalter: pnpm new:card ausführen.");
  }

  const distDir = join(root, "cards", card, "dist");
  const files = existsSync(distDir) ? readdirSync(distDir).filter((f) => f.endsWith(".js")) : [];
  if (files.length === 0) {
    problems.push(
      `cards/${card}/dist enthält keine .js-Datei: zuerst pnpm build ausführen, dann erneut prüfen.`,
    );
  } else if (files.length > 1) {
    problems.push(
      `cards/${card}/dist muss genau eine .js-Datei enthalten, gefunden: ${files.join(", ")}.`,
    );
  } else if (typeof filename === "string" && !placeholder && filename !== files[0]) {
    problems.push(
      `hacs.json: filename "${filename}" weicht von der gebauten Datei "${files[0]}" ab: angleichen.`,
    );
  }
}

function checkDist(card) {
  const inRepo = git("rev-parse", "--is-inside-work-tree");
  if (inRepo.error || inRepo.status !== 0) {
    problems.push(
      "Kein Git-Repository gefunden oder git nicht startbar: Prüfung von dist nicht möglich, git installieren bzw. git init ausführen.",
    );
    return;
  }
  const dirs = ["dist", `cards/${card}/dist`];
  for (const dir of dirs) {
    const tracked = git("ls-files", dir).stdout.split("\n").filter(Boolean);
    if (tracked.length > 0) {
      problems.push(
        `${dir} ist eingecheckt (${tracked.join(", ")}): mit git rm --cached entfernen.`,
      );
    }
    if (!isIgnored(`${dir}/.probe`)) {
      problems.push(`${dir} wird nicht von Git ignoriert: Regel "dist/" in .gitignore ergänzen.`);
    }
  }
}

const ASSET_REFERENCE = `\${{ steps.preflight.outputs.asset }}`;

/** Regel (h): release.yml lädt genau die Vorprüfungs-Ausgabe hoch und schlägt sonst fehl. */
function checkReleaseWorkflow() {
  const path = join(root, ".github", "workflows", "release.yml");
  if (!existsSync(path)) {
    problems.push(
      ".github/workflows/release.yml fehlt: Release-Workflow aus dem Template wiederherstellen.",
    );
    return;
  }
  const lines = readFileSync(path, "utf8").split("\n");
  const valuesOf = (key) =>
    lines
      .map((line) => new RegExp(`^\\s+${key}:\\s*(.*?)\\s*$`).exec(line))
      .filter(Boolean)
      .map((match) => match[1]);

  const files = valuesOf("files");
  if (files.length !== 1 || files[0] !== ASSET_REFERENCE) {
    problems.push(
      `.github/workflows/release.yml: genau eine files-Angabe mit ${ASSET_REFERENCE} nötig (gefunden: ${files.length}): angleichen.`,
    );
  }
  const unmatched = valuesOf("fail_on_unmatched_files");
  if (unmatched.length !== 1 || unmatched[0] !== "true") {
    problems.push(
      ".github/workflows/release.yml: fail_on_unmatched_files: true fehlt: im Release-Schritt ergänzen.",
    );
  }
}

const license = readLicense();
if (license !== null && hasPlaceholder(license)) {
  console.log("Hinweis: LICENSE enthält noch einen Platzhalter für den Rechteinhaber.");
}

const cards = listCards(root);
if (cards.every((card) => card.ignored)) {
  console.log("keine Karte, HACS-Prüfung übersprungen");
  process.exit(0);
}

if (cards.length > 1) {
  problems.push(
    `Mehr als eine Karte (${cards.map((c) => c.name).join(", ")}): pro Repo ist nur eine Karte erlaubt.`,
  );
} else {
  const hacs = readHacs();
  if (hacs) {
    checkKeys(hacs);
    checkName(hacs);
    checkFilename(hacs, cards[0].name);
  }
  checkDist(cards[0].name);
  checkReleaseWorkflow();
  if (license === null)
    problems.push("LICENSE fehlt: MIT-Lizenztext im Wurzelverzeichnis anlegen.");
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
}
