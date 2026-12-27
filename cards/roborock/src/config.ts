import { ROLES, type RoborockCardConfig, type Role } from "./types";

const KNOWN_OPTIONS = ["type", "entity", "name", "job_helper", "cleaning_mode_helper", "entities"];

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

/** Prüft die YAML-/UI-Konfiguration und liefert verständliche Fehlermeldungen. */
export function validateConfig(config: unknown): RoborockCardConfig {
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
  const result: RoborockCardConfig = {
    type: options.type ?? "custom:roborock-card",
    entity: requireDomain("entity", options.entity, "vacuum"),
  };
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
