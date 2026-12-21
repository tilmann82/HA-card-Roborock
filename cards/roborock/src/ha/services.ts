import type { ActionId } from "../core/actions";
import type { Hass } from "../types";

const SERVICES: Record<ActionId, string> = {
  start: "start",
  pause: "pause",
  stop: "stop",
  return_home: "return_to_base",
};

/** Sets an option of a select entity; rejects when the call fails so the caller can show feedback. */
export async function callSelectOption(
  hass: Hass,
  entityId: string,
  option: string,
): Promise<void> {
  if (!hass.callService) throw new Error("hass.callService is not available");
  await hass.callService("select", "select_option", { entity_id: entityId, option });
}

/** Calls the matching vacuum service; rejects when the call fails so the caller can show feedback. */
export async function callVacuumAction(
  hass: Hass,
  entityId: string,
  action: ActionId,
): Promise<void> {
  if (!hass.callService) throw new Error("hass.callService is not available");
  await hass.callService("vacuum", SERVICES[action], { entity_id: entityId });
}
