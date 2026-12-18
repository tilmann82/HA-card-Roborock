#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadCardConfig } from "../src/config.mjs";
import { createRedactor, pipeThroughRedactor } from "../src/redact.mjs";

// Einstieg des HA-E2E-Layers (ADR 0003). Läuft im Kartenordner (cwd), lädt .env.local aus dem
// Repo-Root, prüft die Variablen und startet erst dann Playwright im Paketordner des Layers.
// Die eigenen Meldungen nennen nie Werte, nur Variablennamen. stdout/stderr des Kindprozesses
// laufen durch redact.mjs; wurde das Token dabei maskiert, schlägt der Lauf fehl. SIGINT, SIGTERM
// und SIGHUP werden ans Kind weitergereicht, die restliche Ausgabe wird weiter maskiert, danach
// räumt ein einmaliger Lauf des Projekts `ha-teardown` auf.
//
// Das Kind läuft in einer eigenen Prozessgruppe (detached) und ohne stdin. Grund: Strg+C schickt
// SIGINT an die ganze Vordergrundgruppe, das Kind bekäme es sonst doppelt, und Playwright bricht
// beim zweiten SIGINT hart ab. So kommt jedes Signal genau einmal an, und zwar vom Wrapper an die
// Gruppe des Kindes. Wird der Wrapper selbst mit SIGKILL beendet, kann das Kind verwaist laufen.

const PACKAGE_DIR = fileURLToPath(new URL("../", import.meta.url));
const CARD_DIR = process.cwd();
const REQUIRED = ["HA_E2E_URL", "HA_E2E_TOKEN"];
/** @type {NodeJS.Signals[]} */
const FORWARDED_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];

/**
 * @param {unknown} error
 * @returns {string}
 */
function describeError(error) {
  const code = error instanceof Error && "code" in error ? String(error.code) : "unbekannt";
  const message = error instanceof Error ? error.message : String(error);
  return `${code}: ${message}`;
}

/**
 * Sendet das Signal an die Prozessgruppe des Kindes, sonst nur ans Kind.
 * @param {import("node:child_process").ChildProcess | null} child
 * @param {NodeJS.Signals} signal
 */
function signalChild(child, signal) {
  if (!child) return;
  try {
    if (child.pid === undefined) throw new Error("kein pid");
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

/**
 * @param {string} cardDir
 * @returns {string | undefined} Meldung, wenn die package.json der Karte fehlt, kein gültiges JSON
 * ist oder nicht `"type": "module"` setzt; sonst undefined.
 */
function modulePackageProblem(cardDir) {
  let text;
  try {
    text = readFileSync(`${cardDir}/package.json`, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return "Die package.json der Karte fehlt im Kartenordner.";
    }
    return `Die package.json der Karte ist nicht lesbar (${describeError(error)}).`;
  }
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    return "Die package.json der Karte ist kein gültiges JSON.";
  }
  if (manifest?.type === "module") return undefined;
  return 'Die package.json der Karte braucht "type": "module". Karten ohne ES-Module (CommonJS) werden nicht unterstützt.';
}

/** @returns {string} Repo-Root über git, sonst der Kartenordner. */
function findRepoRoot() {
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd: CARD_DIR,
    encoding: "utf8",
  });
  return result.status === 0 ? result.stdout.trim() : CARD_DIR;
}

/**
 * @param {string} repoRoot
 * @returns {string | null} Ausgabe von `git status --porcelain`; null, wenn git nicht lesbar ist.
 * Der Lauf gilt dann als fehlgeschlagen, weil Änderungen nicht prüfbar sind.
 */
function readGitStatus(repoRoot) {
  const result = spawnSync("git", ["status", "--porcelain", "-uall"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  return result.status === 0 ? result.stdout : null;
}

/** @returns {Promise<number>} Exit-Code des Runners. */
async function main() {
  const repoRoot = findRepoRoot();
  try {
    // Werte aus der Shell haben Vorrang vor der Datei.
    process.loadEnvFile(`${repoRoot}/.env.local`);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }

  // Konfiguration zuerst prüfen: vor Playwright und vor jedem Zugriff auf die Instanz (AC-6).
  try {
    loadCardConfig(CARD_DIR);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Ungültige Konfiguration.");
    return 1;
  }

  const moduleProblem = modulePackageProblem(CARD_DIR);
  if (moduleProblem) {
    console.error(moduleProblem);
    return 1;
  }

  const missing = REQUIRED.filter((name) => !process.env[name]?.trim());
  if (missing.length > 0) {
    console.error(
      `Fehlende Variable(n): ${missing.join(", ")}. Bitte in .env.local im Repo-Root setzen.`,
    );
    return 1;
  }

  const { filterArgs, findForbiddenArtifacts, findTokenInFiles, newStatusEntries } = await import(
    "../src/guard.mjs"
  );
  const filtered = filterArgs(process.argv.slice(2));
  if (!filtered.ok) {
    console.error(filtered.message);
    return 1;
  }

  const token = process.env.HA_E2E_TOKEN ?? "";
  const tokenScanDirs = [
    `${CARD_DIR}/ha-e2e-results`,
    `${CARD_DIR}/dist`,
    `${repoRoot}/dev/homeassistant/config/www/cards`,
  ];

  /** @type {string[]} */
  const findings = [];
  /** @type {NodeJS.Signals | null} */
  let forwardedSignal = null;
  /** @type {import("node:child_process").ChildProcess | null} */
  let child = null;

  /** @type {Map<NodeJS.Signals, () => void>} */
  const handlers = new Map();
  for (const signal of FORWARDED_SIGNALS) {
    const handler = () => {
      forwardedSignal ??= signal;
      signalChild(child, signal);
    };
    handlers.set(signal, handler);
    process.on(signal, handler);
  }

  let masked = false;

  /**
   * Startet `pnpm exec playwright test -c playwright.ha.config.ts ...extraArgs` mit maskierter Ausgabe.
   * @param {string[]} extraArgs
   * @returns {Promise<{ error?: Error, status?: number | null, signal?: NodeJS.Signals | null }>}
   */
  async function runPlaywright(extraArgs) {
    // DEBUG_FILE würde Playwright-Debug-Logs samt Request-Headern (Token) auf die Platte schreiben.
    const { DEBUG_FILE: _debugFile, ...childEnv } = process.env;
    const running = spawn(
      "pnpm",
      ["exec", "playwright", "test", "-c", "playwright.ha.config.ts", ...extraArgs],
      {
        cwd: PACKAGE_DIR,
        env: { ...childEnv, HA_E2E_RUNNER: "1", HA_E2E_CARD_DIR: CARD_DIR },
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
      },
    );
    child = running;

    // Ein Maskierer je Stream, damit sich halbe Zeilen von stdout und stderr nicht vermischen.
    const stdoutRedactor = createRedactor(token);
    const stderrRedactor = createRedactor(token);

    /** @param {Promise<void>} pipe */
    const guard = (pipe) =>
      pipe.catch((error) => {
        findings.push(
          `Die Ausgabe von pnpm konnte nicht weitergeleitet werden (${describeError(error)}).`,
        );
        running.kill("SIGTERM");
      });
    const { stdout, stderr } = running;
    if (!stdout || !stderr) throw new Error("Kindprozess ohne stdout/stderr-Pipe gestartet.");
    const piping = Promise.all([
      guard(pipeThroughRedactor(stdout, process.stdout, stdoutRedactor)),
      guard(pipeThroughRedactor(stderr, process.stderr, stderrRedactor)),
    ]);

    const result = await new Promise((resolve) => {
      running.once("error", (error) => resolve({ error }));
      running.once("close", (status, signal) => resolve({ status, signal }));
    });
    await piping;
    masked ||= stdoutRedactor.count > 0 || stderrRedactor.count > 0;
    return result;
  }

  const statusBefore = readGitStatus(repoRoot);
  const outcome = await runPlaywright(filtered.args);

  // Nach einem Abbruch per Signal räumt ein eigener Lauf des Teardown-Projekts auf,
  // genau einmal und ohne Abhängigkeiten.
  const abortedBySignal = outcome.signal ?? forwardedSignal;
  const cleanup = abortedBySignal
    ? await runPlaywright(["--project=ha-teardown", "--no-deps"])
    : null;
  for (const [signal, handler] of handlers) process.off(signal, handler);

  if (cleanup && (cleanup.error || cleanup.signal || cleanup.status !== 0)) {
    findings.push(
      "Aufräumen nach dem Abbruch fehlgeschlagen (falls die Vorbereitung lief): Testentität und Demo-Temperatur auf der Instanz prüfen.",
    );
  }
  if (outcome.error) {
    findings.push(
      `pnpm konnte nicht gestartet werden (${describeError(outcome.error)}). Ist pnpm installiert und im PATH?`,
    );
  }
  if (abortedBySignal) {
    findings.push(
      outcome.signal
        ? `pnpm wurde durch das Signal ${outcome.signal} beendet.`
        : `Der Lauf wurde durch das Signal ${abortedBySignal} abgebrochen.`,
    );
  }
  if (masked) {
    findings.push(
      "Die Ausgabe enthielt das HA-Token und wurde maskiert. Der Lauf gilt deshalb als fehlgeschlagen.",
    );
  }

  // Nachkontrolle (AC-23, AC-24): nur Pfade und Statuszeilen melden, nie Inhalte.
  for (const path of await findForbiddenArtifacts(CARD_DIR)) {
    findings.push(`Verbotenes Artefakt gefunden: ${path}`);
  }
  for (const path of await findTokenInFiles(tokenScanDirs, token)) {
    findings.push(`Das HA-Token steht in der Datei: ${path}`);
  }
  const statusAfter = readGitStatus(repoRoot);
  if (statusBefore === null || statusAfter === null) {
    findings.push("git status nicht lesbar, Änderungen im Repo konnten nicht geprüft werden.");
  } else {
    for (const entry of newStatusEntries(statusBefore, statusAfter)) {
      findings.push(`Neue oder geänderte Datei im Repo während des Laufs: ${entry}`);
    }
  }

  for (const finding of findings) console.error(finding);
  if (findings.length > 0) return 1;
  return outcome.status ?? 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  // Nur Code und Meldung, nie ein Stacktrace (könnte Werte enthalten).
  console.error(`Unerwarteter Fehler im Runner (${describeError(error)}).`);
  process.exitCode = 1;
}
