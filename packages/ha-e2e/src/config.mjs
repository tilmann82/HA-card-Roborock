import { readFileSync } from "node:fs";
import { isAbsolute, join, normalize, sep } from "node:path";

// Liest und prüft `ha-e2e.config.json` einer Karte (ADR 0003, Entscheidung 2A). Reines JSON,
// kein Zugriff auf Home Assistant. Fehlermeldungen nennen Datei und Feld, nie Werte.

const CONFIG_FILE = "ha-e2e.config.json";
const KEBAB_CASE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ROOT_FIELDS = ["name", "build", "entities", "focusable", "dashboard", "picker"];
const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;

/** @typedef {import("./config.d.mts").ResolvedConfig} ResolvedConfig */

/**
 * @param {string} field
 * @param {string} problem
 * @returns {Error}
 */
function invalid(field, problem) {
  return new Error(`${CONFIG_FILE}: Feld "${field}" ${problem}.`);
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Weist Felder ab, die nicht in der Allowlist stehen (Tippfehler); nennt nur den Pfad.
 * @param {Record<string, unknown>} object
 * @param {string[]} allowed
 * @param {string} path Pfad des Objekts, leer für die Wurzel
 */
function rejectUnknownFields(object, allowed, path) {
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) {
      throw invalid(path === "" ? key : `${path}.${key}`, "ist unbekannt");
    }
  }
}

/**
 * @param {Record<string, unknown>} parent
 * @param {string} key
 * @param {string} path
 * @param {string[]} allowed erlaubte Felder des Objekts
 * @returns {Record<string, unknown>}
 */
function requireObject(parent, key, path, allowed) {
  const value = parent[key];
  if (value === undefined) throw invalid(path, "fehlt");
  if (!isRecord(value)) throw invalid(path, "muss ein Objekt sein");
  rejectUnknownFields(value, allowed, path);
  return value;
}

/**
 * @param {Record<string, unknown>} parent
 * @param {string} key
 * @param {string} path
 * @returns {string}
 */
function requireString(parent, key, path) {
  const value = parent[key];
  if (value === undefined) throw invalid(path, "fehlt");
  if (typeof value !== "string" || value.trim() === "") {
    throw invalid(path, "muss ein nichtleerer Text sein");
  }
  return value;
}

/**
 * @param {Record<string, unknown>} parent
 * @param {string} key
 * @param {string} path
 * @returns {string}
 */
function requireEntityId(parent, key, path) {
  const value = requireString(parent, key, path);
  if (!ENTITY_ID.test(value)) {
    throw invalid(path, 'muss eine Entitäts-ID der Form "domain.objekt" sein');
  }
  return value;
}

/**
 * @param {Record<string, unknown>} parent
 * @param {string} key
 * @param {string} path
 * @returns {number}
 */
function requireNumber(parent, key, path) {
  const value = parent[key];
  if (value === undefined) throw invalid(path, "fehlt");
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw invalid(path, "muss eine Zahl sein");
  }
  return value;
}

/**
 * @param {string} cardDir
 * @returns {Record<string, unknown>}
 */
function readConfigFile(cardDir) {
  let text;
  try {
    text = readFileSync(join(cardDir, CONFIG_FILE), "utf8");
  } catch (error) {
    const missing = error instanceof Error && "code" in error && error.code === "ENOENT";
    throw new Error(
      missing
        ? `${CONFIG_FILE} nicht lesbar: Die Datei fehlt im Kartenordner.`
        : `${CONFIG_FILE} nicht lesbar: Die Datei kann nicht gelesen werden.`,
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${CONFIG_FILE} ist kein gültiges JSON.`);
  }
  if (!isRecord(parsed)) throw new Error(`${CONFIG_FILE} muss ein JSON-Objekt enthalten.`);
  return parsed;
}

/**
 * @param {Record<string, unknown>} raw
 * @param {string} name
 * @returns {{ script: string, file: string }}
 */
function resolveBuild(raw, name) {
  const build =
    raw.build === undefined ? {} : requireObject(raw, "build", "build", ["script", "file"]);
  const script =
    build.script === undefined ? "deploy:dev" : requireString(build, "script", "build.script");
  if (build.file === undefined) return { script, file: `dist/${name}-card.js` };

  const file = requireString(build, "file", "build.file");
  const segments = normalize(file).split(sep);
  if (isAbsolute(file) || segments[0] === ".." || !file.endsWith(".js")) {
    throw invalid("build.file", 'muss ein relativer Pfad im Kartenordner sein und auf ".js" enden');
  }
  return { script, file };
}

/**
 * @param {Record<string, unknown>} raw
 * @returns {ResolvedConfig["entities"]}
 */
function resolveEntities(raw) {
  const entities = requireObject(raw, "entities", "entities", ["main", "driver", "foreign"]);
  const driver = requireObject(entities, "driver", "entities.driver", [
    "id",
    "initial",
    "changed",
    "expectedDisplay",
  ]);
  return {
    main: requireEntityId(entities, "main", "entities.main"),
    driver: {
      id: requireEntityId(driver, "id", "entities.driver.id"),
      initial: requireNumber(driver, "initial", "entities.driver.initial"),
      changed: requireNumber(driver, "changed", "entities.driver.changed"),
      expectedDisplay: requireString(driver, "expectedDisplay", "entities.driver.expectedDisplay"),
    },
    foreign: requireEntityId(entities, "foreign", "entities.foreign"),
  };
}

/**
 * Lädt und prüft die Konfiguration einer Karte und ergänzt die abgeleiteten Werte.
 * @param {string} cardDir Kartenordner mit `ha-e2e.config.json`
 * @returns {ResolvedConfig}
 */
export function loadCardConfig(cardDir) {
  const raw = readConfigFile(cardDir);
  rejectUnknownFields(raw, ROOT_FIELDS, "");

  const name = requireString(raw, "name", "name");
  if (!KEBAB_CASE.test(name)) throw invalid("name", "muss in kebab-case geschrieben sein");

  const build = resolveBuild(raw, name);
  const entities = resolveEntities(raw);

  if (typeof raw.focusable !== "boolean") {
    throw invalid("focusable", raw.focusable === undefined ? "fehlt" : "muss true oder false sein");
  }

  const dashboard = requireObject(raw, "dashboard", "dashboard", ["cards"]);
  if (!Array.isArray(dashboard.cards)) {
    throw invalid(
      "dashboard.cards",
      dashboard.cards === undefined ? "fehlt" : "muss eine Liste sein",
    );
  }

  const picker = requireObject(raw, "picker", "picker", ["search", "name"]);

  return {
    name,
    element: `${name}-card`,
    cardType: `custom:${name}-card`,
    resourceUrl: `/local/cards/${name}-card.js`,
    testEntity: `sensor.e2e_${name.replaceAll("-", "_")}`,
    build,
    entities,
    focusable: raw.focusable,
    dashboard: { urlPath: `e2e-${name}`, cards: dashboard.cards },
    picker: {
      search: requireString(picker, "search", "picker.search"),
      name: requireString(picker, "name", "picker.name"),
    },
  };
}
