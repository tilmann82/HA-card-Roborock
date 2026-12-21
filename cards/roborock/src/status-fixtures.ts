import type { Hass, HassEntity } from "./types";

export interface StatusHassOptions {
  vacuum_state?: string;
  /** Sensor state, or null to omit the sensor (role not found). */
  status?: string | null;
  battery?: string | null;
  progress?: string | null;
  error?: string | null;
  language?: string;
  /** Provide hass.formatEntityState with German labels. */
  localized?: boolean;
}

const DE_LABELS: Record<string, string> = {
  cleaning: "Reinigt",
  docked: "Angedockt",
  paused: "Pausiert",
  none: "Kein Fehler",
  main_brush_jammed: "Hauptbürste blockiert",
};

const entry = (entity_id: string, translation_key: string | null) => ({
  entity_id,
  platform: "roborock",
  device_id: "dev_robert",
  translation_key,
});

/**
 * Wraps hass.entities so that every enumeration of the registry is counted. Role resolution
 * enumerates the registry; a cached resolution does not. The wrapper keeps one stable reference.
 */
export function withRegistryScanCounter(hass: Hass): { hass: Hass; scans: () => number } {
  let count = 0;
  const entities = new Proxy(hass.entities ?? {}, {
    ownKeys(target) {
      count += 1;
      return Reflect.ownKeys(target);
    },
  });
  return { hass: { ...hass, entities }, scans: () => count };
}

/** Adds device entities without a role (with their states) to a status-view hass. */
export function addUnassignedDeviceEntities(hass: Hass): void {
  const extra: Array<[string, string, Record<string, unknown>]> = [
    ["binary_sensor.robert_dock_ready", "off", {}],
    ["select.robert_mop_mode", "standard", {}],
    ["sensor.robert_cleaning_area", "10", { device_class: "area" }],
  ];
  for (const [id, state, attributes] of extra) {
    hass.states[id] = { entity_id: id, state, attributes };
    hass.entities = { ...hass.entities, [id]: entry(id, null) };
  }
}

/** Fake hass for the status view: vacuum.robert plus status, battery, progress and error sensors. */
export function hassForStatusView(options: StatusHassOptions = {}): Hass {
  const {
    vacuum_state = "cleaning",
    status = "cleaning",
    battery = "82",
    progress = "46",
    error = "none",
    language = "de",
    localized = true,
  } = options;

  const states: Hass["states"] = {
    "vacuum.robert": {
      entity_id: "vacuum.robert",
      state: vacuum_state,
      attributes: { friendly_name: "Robert", supported_features: 30524 },
    },
  };
  const entities: NonNullable<Hass["entities"]> = {
    "vacuum.robert": entry("vacuum.robert", null),
  };
  const add = (
    id: string,
    value: string | null,
    key: string | null,
    attributes: Record<string, unknown> = {},
  ) => {
    if (value === null) return;
    states[id] = { entity_id: id, state: value, attributes };
    entities[id] = entry(id, key);
  };
  add("sensor.robert_status", status, "status");
  add("sensor.robert_battery", battery, null, {
    device_class: "battery",
    unit_of_measurement: "%",
  });
  add("sensor.robert_cleaning_progress", progress, "clean_percent", { unit_of_measurement: "%" });
  add("sensor.robert_vacuum_error", error, "vacuum_error");

  const hass: Hass = { states, entities, devices: {}, language };
  if (localized) {
    hass.formatEntityState = (obj: HassEntity, state?: string) => {
      const raw = state ?? obj.state;
      return DE_LABELS[raw] ?? raw;
    };
  }
  return hass;
}
