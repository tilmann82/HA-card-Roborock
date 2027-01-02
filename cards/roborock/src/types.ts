/** Minimaler Ausschnitt des Home-Assistant-Frontend-Typs `hass`, den diese Karte braucht. */
export interface HassEntity {
  entity_id: string;
  state: string;
  last_updated?: string;
  /** ISO time of the last state change (HA server clock); the run time base (ADR 0006, F-9). */
  last_changed?: string;
  attributes: {
    friendly_name?: string;
    unit_of_measurement?: string;
    [key: string]: unknown;
  };
}

/** Eintrag der Entity-Registry, wie ihn das HA-Frontend in `hass.entities` bereitstellt. */
export interface HassEntityRegistryEntry {
  entity_id: string;
  platform?: string;
  device_id?: string | null;
  translation_key?: string | null;
}

/** Eintrag der Device-Registry in `hass.devices`; `identifiers` fehlt für Nicht-Admins (U-1). */
export interface HassDeviceRegistryEntry {
  id: string;
  name?: string | null;
  identifiers?: Array<[string, string]>;
  via_device_id?: string | null;
  config_entries?: string[];
}

/** `hass.locale` of the HA frontend (subset). */
export interface HassLocale {
  language: string;
  /** "language" and "system" follow the locale, "12" and "24" force the clock format. */
  time_format?: "language" | "system" | "12" | "24";
  /** "server" = HA server time zone, "local" = browser time zone. */
  time_zone?: "server" | "local";
}

export interface Hass {
  states: Record<string, HassEntity>;
  entities?: Record<string, HassEntityRegistryEntry>;
  devices?: Record<string, HassDeviceRegistryEntry>;
  language?: string;
  /** False while the HA frontend has no connection to the server; absent means unknown (X-4). */
  connected?: boolean;
  /** User profile locale of the HA frontend (language, 12/24 h, time zone choice). */
  locale?: HassLocale;
  /** HA core configuration; only the server time zone is used. */
  config?: { time_zone?: string };
  /** HA frontend formatter for localized state text; falls back to the raw state when untranslated. */
  formatEntityState?: (stateObj: HassEntity, state?: string) => string;
  /** Prefixes a relative path with the HA base URL (absent in some environments). */
  hassUrl?: (path?: string) => string;
  /** WebSocket command of the HA frontend, e.g. `history/history_during_period` (no admin needed). */
  callWS?: <T>(message: { type: string; [key: string]: unknown }) => Promise<T>;
  callService?: (
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
    target?: Record<string, unknown>,
    notifyOnError?: boolean,
    returnResponse?: boolean,
  ) => Promise<unknown>;
}

/** Rollen, deren Entität sich per `entities` überschreiben lässt (ADR 0006). */
export const ROLES = [
  "status",
  "battery",
  "error",
  "progress",
  "current_room",
  "selected_map",
  "map_image",
  "cleaning_mode",
  "mop_mode",
  "mop_intensity",
  "dock_error",
  "dnd",
  "last_clean_end",
  "dock_mop_drying",
  "dock_mop_washing",
  "dock_dust_emptying",
  "dock_child_lock",
] as const;

export type Role = (typeof ROLES)[number];

/** Content areas of the card that can be shown or hidden (ADR 0008, Z-1). */
export type Area = "map" | "job" | "controls" | "dock";

/** Visibility per area; the normalized configuration always carries all four. */
export type AreaVisibility = Record<Area, boolean>;

export type LayoutName = "standard" | "stacked" | "map_left" | "map_right";

/** Column ratio of the two-column templates; first number = map column ("auto" = follows the map). */
export type ColumnRatio = "1-1" | "3-2" | "2-1" | "auto";

export interface RoborockCardConfig {
  type: string;
  entity: string;
  name?: string;
  job_helper?: string;
  /** input_select helper holding the default cleaning mode (AC-112). */
  cleaning_mode_helper?: string;
  entities?: Partial<Record<Role, string>>;
  /** Normalized by validateConfig (ADR 0008, Z-1): all four areas, defaults filled in. */
  areas: AreaVisibility;
  layout: LayoutName;
  column_ratio: ColumnRatio;
  map_height_follows_width: boolean;
  /** Integer 120 to 4000; only effective with map_height_follows_width. */
  map_max_height?: number;
  /** Normalized by validateConfig: a missing option is off (ADR 0009, decision 2). */
  show_job_mode: boolean;
}

declare global {
  interface Window {
    customCards?: Array<{ type: string; name: string; description?: string; preview?: boolean }>;
  }
}
