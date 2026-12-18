#!/usr/bin/env node
// Erzeugt ein neues Projekt aus einer Vorlage.
//   node scripts/new.mjs card <kebab-name>   → cards/<name>   (aus templates/ha-card)
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { listCards, PLACEHOLDER_PATTERN } = await import(
  pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), "hacs-rules.mjs")).href
);
// Eigene globale Kopie: PLACEHOLDER_PATTERN bleibt zustandslos für hasPlaceholder.
const PLACEHOLDER_REPLACE_PATTERN = new RegExp(PLACEHOLDER_PATTERN.source, "g");

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const template = "templates/ha-card";
const target = "cards";

const [kind, name] = process.argv.slice(2);
if (kind !== "card" || !name) {
  console.error("Diese Vorlage erzeugt nur Karten: pnpm new:card <name>");
  process.exit(1);
}
if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) {
  console.error(`Ungültiger Name "${name}". Erlaubt: kebab-case, z. B. "wetter-karte".`);
  process.exit(1);
}

const pascal = name
  .split("-")
  .map((p) => p[0].toUpperCase() + p.slice(1))
  .join("");
const title = name
  .split("-")
  .map((p) => p[0].toUpperCase() + p.slice(1))
  .join(" ");

// "-card" steht bereits im Template-Namen; "wetter-card" soll nicht "wetter-card-card" werden.
const baseName = name.replace(/-card$/, "");
const basePascal = pascal.replace(/Card$/, "");
const baseTitle = title.replace(/ Card$/, "");

const dest = join(root, target, baseName);
// HACS liefert pro Repo genau eine Karte aus; lokal ignorierte Karten (z. B. cards/demo) zählen nicht.
if ((await listCards(root)).some((card) => !card.ignored)) {
  console.error(
    "Dieses Repo hat bereits eine Karte: HACS erlaubt genau eine Karte pro Repo. Lege für eine weitere Karte ein eigenes Repo an.",
  );
  process.exit(1);
}
if (existsSync(dest)) {
  console.error(`${target}/${baseName} existiert bereits.`);
  process.exit(1);
}

const replacements = [
  [/__NAME__/g, baseName],
  [/__CLASS__/g, basePascal],
  [/__TITLE__/g, baseTitle],
];

/** Ersetzt den Platzhalter im Abschnitt "Installation über HACS"; ohne Abschnitt oder Platzhalter unverändert. */
function withCardType(readme, cardType) {
  const start = readme.search(/^##\s+Installation über HACS\s*$/m);
  if (start === -1) return readme;
  const next = readme.slice(start + 1).search(/^##\s/m);
  const end = next === -1 ? readme.length : start + 1 + next;
  const section = readme.slice(start, end).replace(PLACEHOLDER_REPLACE_PATTERN, () => cardType);
  return readme.slice(0, start) + section + readme.slice(end);
}

/** Schreibt hacs.json und README; bei einem Fehler bleibt nichts davon verändert. */
function writeHacsFiles() {
  const hacsPath = join(root, "hacs.json");
  const readmePath = join(root, "README.md");
  if (!existsSync(hacsPath)) {
    console.error("hacs.json fehlt: HACS-Anpassung von hacs.json und README übersprungen.");
    return;
  }
  const hacs = JSON.parse(readFileSync(hacsPath, "utf8"));
  const viteConfig = readFileSync(join(dest, "vite.config.ts"), "utf8");
  const fileName = viteConfig.match(/fileName:\s*\(\)\s*=>\s*"([^"]+)"/)?.[1];
  if (!fileName) throw new Error("fileName in vite.config.ts nicht gefunden");
  hacs.name = baseTitle;
  hacs.filename = fileName;
  const readme = existsSync(readmePath) ? readFileSync(readmePath, "utf8") : null;
  const hacsBefore = readFileSync(hacsPath, "utf8");

  writeFileSync(hacsPath, `${JSON.stringify(hacs, null, 2)}\n`);
  if (readme === null) return;
  try {
    writeFileSync(readmePath, withCardType(readme, `custom:${baseName}-card`));
  } catch (error) {
    writeFileSync(hacsPath, hacsBefore);
    throw error;
  }
}

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      walk(path);
      continue;
    }
    let content = readFileSync(path, "utf8");
    for (const [pattern, value] of replacements) content = content.replace(pattern, value);
    writeFileSync(path, content);
    const renamed = entry.replace(/__NAME__/g, baseName);
    if (renamed !== entry) renameSync(path, join(dir, renamed));
  }
}
// dest existierte vorher nicht (siehe oben); nur dann darf der Generator es bei einem Fehler entfernen.
try {
  cpSync(join(root, template), dest, { recursive: true });
  walk(dest);
} catch (error) {
  rmSync(dest, { recursive: true, force: true });
  console.error(`Die Vorlage konnte nicht kopiert werden: ${error.message}`);
  process.exitCode = 1;
  process.exit();
}

// Nur eine nicht ignorierte Karte ist die HACS-Karte; eine lokale (cards/demo) lässt hacs.json und README in Ruhe.
const created = (await listCards(root)).find((card) => card.name === baseName);
if (!created?.ignored) {
  try {
    writeHacsFiles();
  } catch (error) {
    rmSync(dest, { recursive: true, force: true });
    console.error(`hacs.json bzw. README konnten nicht geschrieben werden: ${error.message}`);
    process.exitCode = 1;
    process.exit();
  }
}

// Importreihenfolge hängt vom Namen ab – generierten Code direkt lint-konform machen.
spawnSync("pnpm", ["exec", "biome", "check", "--write", dest], { cwd: root, stdio: "ignore" });

console.log(`✔ ${target}/${baseName} angelegt.
Nächste Schritte:
  1. pnpm install
  2. Spec unter docs/specs/${baseName}.md anlegen (/discover) – Template: docs/specs/_template.md
  3. pnpm --filter ./${target}/${baseName} test`);
