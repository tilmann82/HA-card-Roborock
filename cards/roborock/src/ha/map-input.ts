import type { MapImageCandidate } from "../core/map-image";
import type { MapSelectReading } from "../core/map-select";
import type { MapImageReading } from "../core/map-view-model";
import type { RoleResolution } from "../core/roles";
import type { Hass } from "../types";

/** Entity ids of the map area: map select, current room and every image of the device. */
export function mapEntityIds(resolution: RoleResolution): string[] {
  const { selected_map, current_room, map_image } = resolution.roles;
  return [selected_map, current_room, map_image, ...resolution.map_images].filter(
    (id): id is string => id !== null,
  );
}

/** Thin adapter: the image entities as candidates with their friendly names. */
export function toMapCandidates(
  hass: Hass | undefined,
  entityIds: readonly string[],
): MapImageCandidate[] {
  return entityIds.map((entity_id) => {
    const name = hass?.states[entity_id]?.attributes.friendly_name;
    return { entity_id, friendly_name: typeof name === "string" ? name : null };
  });
}

/** Thin adapter: state and options of the map select; undefined when it does not exist. */
export function toMapSelectReading(
  hass: Hass | undefined,
  entityId: string | null,
): MapSelectReading | undefined {
  const stateObj = entityId === null ? undefined : hass?.states[entityId];
  return stateObj ? { state: stateObj.state, options: stateObj.attributes.options } : undefined;
}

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
