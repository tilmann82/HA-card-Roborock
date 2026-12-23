import type { RoleResolution } from "./roles";

/** Neutral reading of one entity. `label` is the already localized state text, if the adapter has one. */
export interface EntityReading {
  state: string;
  label?: string | null;
}

export interface StatusViewInput {
  /** Anchor entity_id of the vacuum (config `entity`). */
  anchor: string;
  resolution: RoleResolution;
  /** Readings by entity_id; null while hass (connection data) is not available yet (AC-88). */
  readings: Readonly<Record<string, EntityReading>> | null;
  /** False while the entity registry is still empty; counts like missing data (AC-88). */
  registry_loaded: boolean;
  /** True once the loading placeholder has been shown for more than 10 s (AC-89). */
  loading_timed_out: boolean;
}

export type ViewKind = "loading" | "ready" | "unavailable" | "config_error";

export interface PercentValue {
  /** Integer 0 to 100, or null when unknown, unavailable or invalid. */
  percent: number | null;
  /** "82 %" or the placeholder "–" (AC-18). */
  text: string;
}

export interface StatusViewModel {
  kind: ViewKind;
  /** Localized status text, "–" when unknown; null while loading or on config error. */
  status: string | null;
  /** null = role not found, area is omitted (AC-18). */
  battery: PercentValue | null;
  /** null = role not found, area is omitted (AC-18). */
  progress: PercentValue | null;
  /** Error text, or null when the error sensor reports "no error" or is unknown (AC-10). */
  error: string | null;
  controls_enabled: boolean;
  /** True when the shown values are the last known ones (unavailable, AC-17). */
  stale: boolean;
  config_error: { entity_id: string } | null;
}

const PLACEHOLDER = "–";
const NUMBER_PATTERN = /^\d+(\.\d+)?$/;

type Readings = Readonly<Record<string, EntityReading>>;

const isUnusable = (state: string): boolean => state === "unknown" || state === "unavailable";

/** "segment_cleaning" becomes "Segment cleaning". */
function humanize(raw: string): string {
  const text = raw.replaceAll("_", " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Localized label when the adapter has a real translation, otherwise a readable form of the raw state. */
export function textOf(reading: EntityReading): string {
  const label = reading.label?.trim();
  return label && label !== reading.state ? label : humanize(reading.state);
}

const readingOf = (readings: Readings, entityId: string | null): EntityReading | undefined =>
  entityId === null ? undefined : readings[entityId];

function percentOf(readings: Readings, entityId: string | null): PercentValue | null {
  if (entityId === null) return null;
  const unknown: PercentValue = { percent: null, text: PLACEHOLDER };
  const raw = readings[entityId]?.state.trim();
  if (raw === undefined || !NUMBER_PATTERN.test(raw)) return unknown;
  const percent = Math.round(Number(raw));
  return percent <= 100 ? { percent, text: `${percent} %` } : unknown;
}

function statusOf(readings: Readings, resolution: RoleResolution, anchor: string): string {
  const candidates = [readingOf(readings, resolution.roles.status), readings[anchor]];
  for (const reading of candidates) {
    if (reading && !isUnusable(reading.state)) return textOf(reading);
  }
  return PLACEHOLDER;
}

function errorOf(readings: Readings, resolution: RoleResolution): string | null {
  const reading = readingOf(readings, resolution.roles.error);
  if (!reading || reading.state === "none" || isUnusable(reading.state)) return null;
  return textOf(reading);
}

const NO_VALUES: StatusViewModel = {
  kind: "loading",
  status: null,
  battery: null,
  progress: null,
  error: null,
  controls_enabled: false,
  stale: false,
  config_error: null,
};

export function buildStatusViewModel(input: StatusViewInput): StatusViewModel {
  const { anchor, resolution, readings, registry_loaded, loading_timed_out } = input;

  const vacuum = readings?.[anchor];
  if (registry_loaded && readings !== null && !resolution.anchor_found && vacuum === undefined) {
    return { ...NO_VALUES, kind: "config_error", config_error: { entity_id: anchor } };
  }

  if (readings === null || !registry_loaded || vacuum === undefined) {
    return { ...NO_VALUES, kind: loading_timed_out ? "unavailable" : "loading" };
  }

  const unavailable = vacuum.state === "unavailable";
  return {
    ...NO_VALUES,
    kind: unavailable ? "unavailable" : "ready",
    status: statusOf(readings, resolution, anchor),
    battery: percentOf(readings, resolution.roles.battery),
    progress: percentOf(readings, resolution.roles.progress),
    error: unavailable ? null : errorOf(readings, resolution),
    controls_enabled: !unavailable,
    stale: unavailable,
  };
}
