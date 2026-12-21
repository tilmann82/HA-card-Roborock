import type { MapImageReading } from "../core/map-view-model";
import type { Hass } from "../types";

/** Thin adapter: reads the map image entity; the relative picture URL gets HA's base URL if known. */
export function toMapReading(
  hass: Hass | undefined,
  entityId: string | null,
): MapImageReading | undefined {
  const stateObj = entityId === null ? undefined : hass?.states[entityId];
  if (!stateObj) return undefined;
  const picture = stateObj.attributes.entity_picture;
  return {
    state: stateObj.state,
    last_updated: stateObj.last_updated ?? null,
    entity_picture:
      typeof picture === "string" ? (hass?.hassUrl ? hass.hassUrl(picture) : picture) : null,
  };
}
