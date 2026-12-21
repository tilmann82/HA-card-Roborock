import type { RoleResolution } from "../core/roles";
import type { EntityReading } from "../core/view-model";
import type { Hass } from "../types";

/** Entity ids the status view reads: the anchor plus status, battery, progress and error roles. */
export function statusEntityIds(resolution: RoleResolution, anchor: string): string[] {
  const { status, battery, progress, error } = resolution.roles;
  return [anchor, status, battery, progress, error].filter((id): id is string => id !== null);
}

/** True once hass delivers entity registry entries (AC-88). */
export const isRegistryLoaded = (hass: Hass | undefined): boolean =>
  Object.keys(hass?.entities ?? {}).length > 0;

/**
 * Thin adapter: reads the given entities from hass. Returns null while hass has no states yet,
 * so the view stays in the loading state (AC-88).
 */
export function toStatusReadings(
  hass: Hass | undefined,
  entityIds: readonly string[],
): Record<string, EntityReading> | null {
  if (!hass || Object.keys(hass.states).length === 0) return null;
  const readings: Record<string, EntityReading> = {};
  for (const id of entityIds) {
    const stateObj = hass.states[id];
    if (!stateObj) continue;
    readings[id] = { state: stateObj.state, label: hass.formatEntityState?.(stateObj) ?? null };
  }
  return readings;
}
