import { AREAS } from "./core/layout";
import { isEnglish } from "./language";
import {
  type Area,
  type AreaVisibility,
  type ColumnRatio,
  type LayoutName,
  ROLES,
  type RoborockCardConfig,
  type Role,
} from "./types";

const KNOWN_OPTIONS = [
  "type",
  "entity",
  "name",
  "job_helper",
  "cleaning_mode_helper",
  "entities",
  "areas",
  "layout",
  "column_ratio",
  "map_height_follows_width",
  "map_max_height",
  "show_job_mode",
];

const isArea = (key: string): key is Area => (AREAS as readonly string[]).includes(key);

/** Rahmenschlüssel von Home Assistant: werden akzeptiert und ignoriert (HA wertet sie selbst aus). */
const HA_FRAME_OPTIONS = ["grid_options", "layout_options", "view_layout", "visibility"];

const isRole = (key: string): key is Role => (ROLES as readonly string[]).includes(key);

/** Leere Editor-Felder (undefined, "" oder nur Leerraum) gelten als nicht gesetzt. */
const isCleared = (value: unknown): boolean =>
  value === undefined || (typeof value === "string" && value.trim() === "");

function requireDomain(option: string, value: unknown, domain: string): string {
  if (typeof value !== "string") {
    throw new Error(`'${option}' muss Text sein (Entität vom Typ ${domain})`);
  }
  if (!value.startsWith(`${domain}.`)) {
    throw new Error(`'${option}' muss eine Entität vom Typ ${domain} sein, gefunden: ${value}`);
  }
  return value;
}

/** Roles whose override must belong to a fixed entity domain. */
const ROLE_DOMAIN_CHECK: Partial<Record<Role, string>> = {
  mop_intensity: "select",
  mop_mode: "select",
  dock_mop_drying: "switch",
  dock_mop_washing: "switch",
  dock_dust_emptying: "switch",
  dock_child_lock: "switch",
};

const EXAMPLE_IDS: Partial<Record<Role, string>> = {
  last_clean_end: "sensor.robert_letztes_reinigungsende",
};

function validateEntities(value: unknown): Partial<Record<Role, string>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("'entities' muss ein Objekt mit Rollen und Entitäts-IDs sein");
  }
  const result: Partial<Record<Role, string>> = {};
  for (const [key, override] of Object.entries(value)) {
    if (!isRole(key)) {
      throw new Error(`Unbekannte Rolle in 'entities': ${key}`);
    }
    if (isCleared(override)) continue;
    if (typeof override !== "string" || !override.includes(".")) {
      throw new Error(
        `'entities.${key}' muss eine Entitäts-ID sein, z. B. ${EXAMPLE_IDS[key] ?? "sensor.beispiel"}`,
      );
    }
    const domain = ROLE_DOMAIN_CHECK[key];
    result[key] = domain ? requireDomain(`entities.${key}`, override, domain) : override;
  }
  return result;
}

const LAYOUTS: readonly LayoutName[] = ["standard", "stacked", "map_left", "map_right"];
const COLUMN_RATIOS: readonly ColumnRatio[] = ["1-1", "3-2", "2-1", "auto"];
const MAP_MAX_HEIGHT_RANGE = { min: 120, max: 4000 };

function validateAreas(value: unknown): AreaVisibility {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("'areas' muss ein Objekt mit den Bereichen map, job, controls, dock sein");
  }
  const areas: AreaVisibility = { map: true, job: true, controls: true, dock: true };
  for (const [key, shown] of Object.entries(value)) {
    if (!isArea(key)) {
      throw new Error(`Unbekannter Bereich in 'areas': ${key}. Gültig: ${AREAS.join(", ")}`);
    }
    if (shown === undefined) continue;
    if (typeof shown !== "boolean") throw new Error(`'areas.${key}' muss true oder false sein`);
    areas[key] = shown;
  }
  if (!AREAS.some((area) => areas[area])) {
    throw new Error("Mindestens ein Bereich muss sichtbar sein");
  }
  return areas;
}

function validateChoice<T extends string>(option: string, value: unknown, valid: readonly T[]): T {
  const found = valid.find((candidate) => candidate === value);
  if (found === undefined) {
    throw new Error(
      `Ungültiger Wert für '${option}': ${String(value)}. Gültig: ${valid.join(", ")}`,
    );
  }
  return found;
}

function validateMapMaxHeight(value: unknown): number {
  const { min, max } = MAP_MAX_HEIGHT_RANGE;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(
      `'map_max_height' muss eine ganze Zahl von ${min} bis ${max} sein, gefunden: ${String(value)}`,
    );
  }
  return value;
}

/** Off when missing or cleared; a non-boolean value is reported in the language of hass, the page or German. */
function validateShowJobMode(value: unknown, language: string | undefined): boolean {
  if (isCleared(value)) return false;
  if (typeof value === "boolean") return value;
  const shown = JSON.stringify(value);
  throw new Error(
    isEnglish(language ?? document.documentElement.lang)
      ? `Invalid value for 'show_job_mode': ${shown}. Valid: true, false`
      : `Ungültiger Wert für 'show_job_mode': ${shown}. Gültig: true, false`,
  );
}

/**
 * Prüft die YAML-/UI-Konfiguration und liefert verständliche Fehlermeldungen.
 * `language` ist `hass.language`; Meldungen zu `show_job_mode` gibt es auch auf Englisch.
 */
export function validateConfig(config: unknown, language?: string): RoborockCardConfig {
  if (typeof config !== "object" || config === null) {
    throw new Error("Ungültige Konfiguration");
  }
  const options = config as Record<string, unknown>;
  for (const key of Object.keys(options)) {
    if (!KNOWN_OPTIONS.includes(key) && !HA_FRAME_OPTIONS.includes(key)) {
      throw new Error(`Unbekannte Option: ${key}`);
    }
  }
  if (options.entity === undefined || options.entity === "") {
    throw new Error(
      "Option 'entity' fehlt: bitte eine Staubsauger-Entität angeben, z. B. vacuum.robert",
    );
  }
  if (options.type !== undefined && typeof options.type !== "string") {
    throw new Error("'type' muss Text sein");
  }
  if (
    options.map_height_follows_width !== undefined &&
    typeof options.map_height_follows_width !== "boolean"
  ) {
    throw new Error("'map_height_follows_width' muss true oder false sein");
  }
  const result: RoborockCardConfig = {
    type: options.type ?? "custom:roborock-card",
    entity: requireDomain("entity", options.entity, "vacuum"),
    areas: validateAreas(options.areas ?? {}),
    layout: isCleared(options.layout)
      ? "standard"
      : validateChoice("layout", options.layout, LAYOUTS),
    column_ratio: isCleared(options.column_ratio)
      ? "1-1"
      : validateChoice("column_ratio", options.column_ratio, COLUMN_RATIOS),
    map_height_follows_width: options.map_height_follows_width ?? false,
    show_job_mode: validateShowJobMode(options.show_job_mode, language),
  };
  if (!isCleared(options.map_max_height)) {
    result.map_max_height = validateMapMaxHeight(options.map_max_height);
  }
  if (!isCleared(options.name)) {
    if (typeof options.name !== "string") throw new Error("'name' muss Text sein");
    result.name = options.name;
  }
  if (!isCleared(options.job_helper)) {
    result.job_helper = requireDomain("job_helper", options.job_helper, "input_text");
  }
  if (!isCleared(options.cleaning_mode_helper)) {
    result.cleaning_mode_helper = requireDomain(
      "cleaning_mode_helper",
      options.cleaning_mode_helper,
      "input_select",
    );
  }
  if (options.entities !== undefined) {
    result.entities = validateEntities(options.entities);
  }
  return result;
}
