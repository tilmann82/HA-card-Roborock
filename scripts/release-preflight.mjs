import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hasPlaceholder, listCards } from "./hacs-rules.mjs";

// Release-Vorprüfung (ADR 0004): läuft im Release-Workflow vor Installation und Build.
// Der Tag kommt aus der Umgebungsvariablen TAG (nie als Shell-Text), das Ergebnis
// "asset=cards/<name>/dist/<filename>" landet in der Datei GITHUB_OUTPUT.
// Alle Verstöße werden gesammelt gemeldet, danach Exit 1.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const TAG_PATTERN = /^v(\d+)\.(\d+)\.(\d+)$/;
const FILENAME_PATTERN = /^[\w.-]+\.js$/;
const problems = [];

function readJson(file, label) {
  const path = join(root, file);
  if (!existsSync(path)) {
    problems.push(`${label} fehlt: Datei anlegen, bevor ein Release erstellt wird.`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    problems.push(`${label} ist kein gültiges JSON: Syntax korrigieren.`);
    return null;
  }
}

function checkTag(tag, version) {
  if (!TAG_PATTERN.test(tag)) {
    const expected =
      typeof version === "string" && version !== "" ? ` Erwartet wird Tag v${version}.` : "";
    problems.push(
      `Tag "${tag}" passt nicht zum Muster v<Major>.<Minor>.<Patch> (z. B. v1.2.3).${expected} Tag löschen und korrekt neu setzen.`,
    );
  } else if (typeof version === "string" && tag !== `v${version}`) {
    problems.push(
      `Tag ${tag} passt nicht zur Version ${version} in der package.json der Karte: Version angleichen oder Tag v${version} setzen.`,
    );
  }
}

function checkLicense() {
  const path = join(root, "LICENSE");
  if (!existsSync(path)) {
    problems.push("LICENSE fehlt: MIT-Lizenztext im Wurzelverzeichnis anlegen.");
  } else if (hasPlaceholder(readFileSync(path, "utf8"))) {
    problems.push("LICENSE enthält noch einen Platzhalter: Rechteinhaber eintragen.");
  }
}

/** Prüft hacs.json auf Platzhalter und liefert den Dateinamen der Auslieferung (oder null). */
function checkHacs() {
  const hacs = readJson("hacs.json", "hacs.json");
  if (hacs === null) return null;
  let valid = true;
  for (const key of ["name", "filename"]) {
    const value = hacs[key];
    if (typeof value === "string" && hasPlaceholder(value)) {
      problems.push(`hacs.json: ${key} enthält noch einen Platzhalter: pnpm new:card ausführen.`);
      valid = false;
    }
  }
  const { filename } = hacs;
  if (typeof filename !== "string" || !FILENAME_PATTERN.test(filename)) {
    if (valid)
      problems.push(
        "hacs.json: filename fehlt oder ist kein reiner Dateiname auf .js (erlaubt: Buchstaben, Ziffern, _, -, .): korrigieren.",
      );
    return null;
  }
  return valid ? filename : null;
}

const tag = process.env.TAG ?? "";
const cards = listCards(root);
const real = cards.every((card) => card.ignored) ? [] : cards;

let version;
if (real.length === 0) {
  problems.push(
    "Keine Karte unter cards/ gefunden: Für ein Release wird genau eine Karte benötigt.",
  );
} else if (real.length > 1) {
  problems.push(
    `Mehr als eine Karte (${real.map((card) => card.name).join(", ")}): pro Repo ist nur eine Karte erlaubt.`,
  );
} else {
  const cardFile = `cards/${real[0].name}/package.json`;
  const cardJson = readJson(cardFile, cardFile);
  if (cardJson !== null) {
    if (typeof cardJson.version === "string" && cardJson.version !== "") {
      version = cardJson.version;
    } else {
      problems.push(
        `Version fehlt oder ist kein Text in ${cardFile} der Karte: version im Format 1.2.3 eintragen.`,
      );
    }
  }
}

checkTag(tag, version);
checkLicense();
const filename = checkHacs();

if (problems.length === 0 && filename !== null) {
  const outputFile = process.env.GITHUB_OUTPUT;
  if (outputFile) {
    appendFileSync(outputFile, `asset=cards/${real[0].name}/dist/${filename}\n`);
  } else {
    problems.push(
      "Umgebungsvariable GITHUB_OUTPUT fehlt: Skript nur im Release-Workflow ausführen.",
    );
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
}
