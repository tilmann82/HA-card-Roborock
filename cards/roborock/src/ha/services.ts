import type { ActionId } from "../core/actions";
import {
  buildSegmentCleanCall,
  type RepeatCount,
  type RoomSelection,
} from "../core/room-selection";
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

/** Sets an option of an input_select helper; rejects when the call fails. */
export async function callHelperOption(
  hass: Hass,
  entityId: string,
  option: string,
): Promise<void> {
  if (!hass.callService) throw new Error("hass.callService is not available");
  await hass.callService("input_select", "select_option", { entity_id: entityId, option });
}

/** Sets the fan speed of the vacuum; rejects when the call fails. */
export async function callFanSpeed(hass: Hass, entityId: string, fanSpeed: string): Promise<void> {
  if (!hass.callService) throw new Error("hass.callService is not available");
  await hass.callService("vacuum", "set_fan_speed", { entity_id: entityId, fan_speed: fanSpeed });
}

/** Switches a switch entity on or off; rejects when the call fails. */
export async function callSwitch(hass: Hass, entityId: string, turnOn: boolean): Promise<void> {
  if (!hass.callService) throw new Error("hass.callService is not available");
  await hass.callService("switch", turnOn ? "turn_on" : "turn_off", { entity_id: entityId });
}

/** Writes the text of an input_text helper; rejects when the call fails. */
export async function callJobValue(hass: Hass, entityId: string, value: string): Promise<void> {
  if (!hass.callService) throw new Error("hass.callService is not available");
  await hass.callService("input_text", "set_value", { entity_id: entityId, value });
}

/** Starts the cleaning of the selected rooms; rejects when the call fails. */
export async function callSegmentClean(
  hass: Hass,
  entityId: string,
  selection: RoomSelection,
  repeat: RepeatCount,
): Promise<void> {
  if (!hass.callService) throw new Error("hass.callService is not available");
  const call = buildSegmentCleanCall(entityId, selection, repeat);
  await hass.callService(call.domain, call.service, call.data);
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
