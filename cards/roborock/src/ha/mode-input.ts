import type { ModeEntity } from "../core/default-mode";
import type { Hass } from "../types";

/** Thin adapter: a select-like entity of hass as neutral core input; null when it does not exist. */
export function toModeEntity(hass: Hass | undefined, entityId: string | null): ModeEntity | null {
  const stateObj = entityId === null ? undefined : hass?.states[entityId];
  if (!stateObj) return null;
  const options = stateObj.attributes.options;
  return {
    state: stateObj.state,
    options: Array.isArray(options)
      ? options.filter((option): option is string => typeof option === "string")
      : [],
  };
}
