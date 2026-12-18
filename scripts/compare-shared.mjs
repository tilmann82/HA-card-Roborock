// Vergleicht die in scripts/shared-files.txt gelisteten Dateien byteweise mit dem Schwester-Repo.
// Nur lesend. Exit 0: alles gleich, 1: abweichend oder fehlend, 2: Aufruf- oder Listenfehler.
import { existsSync, lstatSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const LIST = "scripts/shared-files.txt";
const USAGE = "Aufruf: node scripts/compare-shared.mjs <Pfad-zum-Schwester-Repo>";

const ownRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function fail(message) {
  process.stderr.write(`${message}\n${USAGE}\n`);
  process.exitCode = 2;
}

function repoName(root) {
  try {
    const { name } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    if (typeof name === "string" && name !== "") return name;
  } catch {
    // Ohne lesbare package.json gilt der Ordnername.
  }
  return basename(root);
}

function readList(root) {
  return readFileSync(join(root, LIST), "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
}

function isUnsafe(entry) {
  return isAbsolute(entry) || entry.split(/[\\/]/).includes("..");
}

// Liefert { content } (null, wenn nicht vorhanden) oder { problem } für alles, was keine lesbare
// reguläre Datei ist. Symlinks werden nie verfolgt.
function readEntry(path) {
  let stats;
  try {
    stats = lstatSync(path);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return { content: null };
    return { problem: "ist nicht lesbar" };
  }
  if (stats.isSymbolicLink()) return { problem: "ist ein Symlink" };
  if (!stats.isFile()) return { problem: "ist keine reguläre Datei" };
  try {
    return { content: readFileSync(path) };
  } catch {
    return { problem: "ist nicht lesbar" };
  }
}

function main() {
  const argument = process.argv[2];
  if (!argument) return fail("Das Schwester-Repo fehlt.");
  const sisterRoot = resolve(argument);
  if (!existsSync(sisterRoot) || !statSync(sisterRoot).isDirectory()) {
    return fail(`Der Pfad ist kein Ordner: ${argument}`);
  }
  for (const [root, label] of [
    [ownRoot, "im eigenen Repo"],
    [sisterRoot, "im Schwester-Repo"],
  ]) {
    if (!existsSync(join(root, LIST))) return fail(`Die Liste ${LIST} fehlt ${label}.`);
  }

  const entries = readList(ownRoot);
  const unsafe = entries.filter(isUnsafe);
  if (unsafe.length > 0) {
    const lines = unsafe.map((entry) => `Ungültiger Listeneintrag (absolut oder mit ..): ${entry}`);
    process.stderr.write(`${lines.join("\n")}\n`);
    process.exitCode = 2;
    return;
  }

  const ownName = repoName(ownRoot);
  const sisterName = repoName(sisterRoot);
  const reads = entries.map((entry) => ({
    entry,
    own: readEntry(join(ownRoot, entry)),
    sister: readEntry(join(sisterRoot, entry)),
  }));
  const problems = reads.flatMap(({ entry, own, sister }) =>
    [
      [own, "im eigenen Repo"],
      [sister, "im Schwester-Repo"],
    ]
      .filter(([read]) => read.problem)
      .map(([read, label]) => `Ungültiger Listeneintrag ${label}: ${entry} ${read.problem}`),
  );
  if (problems.length > 0) {
    process.stderr.write(`${problems.join("\n")}\n`);
    process.exitCode = 2;
    return;
  }

  const lines = [];
  let allEqual = true;
  for (const { entry, own: ownRead, sister: sisterRead } of reads) {
    const own = ownRead.content;
    const sister = sisterRead.content;
    const missing = [];
    if (own === null) missing.push(ownName);
    if (sister === null) missing.push(sisterName);
    if (missing.length > 0) {
      lines.push(`${entry}: fehlt in ${missing.join(" und fehlt in ")}`);
      allEqual = false;
    } else if (own.equals(sister)) {
      lines.push(`${entry}: gleich`);
    } else {
      lines.push(`${entry}: abweichend`);
      allEqual = false;
    }
  }
  process.stdout.write(`${lines.join("\n")}\n`);
  process.exitCode = allEqual ? 0 : 1;
}

main();
