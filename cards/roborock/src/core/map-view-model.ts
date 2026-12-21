/** Neutral reading of the map image entity. The core knows nothing about hass types. */
export interface MapImageReading {
  /** Image entity state: timestamp of the last image update, "unavailable" or "unknown". */
  state: string;
  last_updated?: string | null;
  /** `entity_picture` attribute: relative URL that already carries the access token. */
  entity_picture?: string | null;
}

/** Load progress of the <img> element, reported by the UI. */
export type MapLoad = "pending" | "loaded" | "failed";

export interface MapViewInput {
  /** Resolved map image role (override or detected), or null when there is none. */
  entity_id: string | null;
  /** Reading of that entity, undefined when it is not in the states. */
  reading: MapImageReading | undefined;
  load: MapLoad;
}

export type MapKind = "loading" | "ready" | "empty" | "unavailable" | "error";

export interface MapViewModel {
  kind: MapKind;
  /** Image URL with cache buster; set for "loading" and "ready" only. */
  src: string | null;
}

const NO_IMAGE_STATES = new Set(["unknown", ""]);

/** Appends the image state as cache buster: a new state or `last_updated` yields a new URL. */
function withCacheBuster(picture: string, reading: MapImageReading): string {
  const key = encodeURIComponent(`${reading.state}|${reading.last_updated ?? ""}`);
  return `${picture}${picture.includes("?") ? "&" : "?"}v=${key}`;
}

export function buildMapViewModel({ entity_id, reading, load }: MapViewInput): MapViewModel {
  if (entity_id === null || reading === undefined) return { kind: "empty", src: null };
  if (reading.state === "unavailable") return { kind: "unavailable", src: null };
  if (NO_IMAGE_STATES.has(reading.state) || !reading.entity_picture) {
    return { kind: "empty", src: null };
  }
  if (load === "failed") return { kind: "error", src: null };
  return {
    kind: load === "loaded" ? "ready" : "loading",
    src: withCacheBuster(reading.entity_picture, reading),
  };
}
