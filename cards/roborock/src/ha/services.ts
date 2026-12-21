import type { ActionId } from "../core/actions";
import type { Hass } from "../types";

const SERVICES: Record<ActionId, string> = {
  start: "start",
  pause: "pause",
  stop: "stop",
  return_home: "return_to_base",
};

/** Calls the matching vacuum service; rejects when the call fails so the caller can show feedback. */
export async function callVacuumAction(
  hass: Hass,
  entityId: string,
  action: ActionId,
): Promise<void> {
  if (!hass.callService) throw new Error("hass.callService is not available");
  await hass.callService("vacuum", SERVICES[action], { entity_id: entityId });
}
