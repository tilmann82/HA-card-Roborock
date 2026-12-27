import { describe, expect, it } from "vitest";
import { describeCall, hassForControls } from "../controls-fixtures";
import { callSwitch } from "./services";

/*
 * Increment 17e (v0.4.1): callSwitch(hass, entityId, turnOn) -> switch.turn_on / switch.turn_off
 * with { entity_id }; rejects when the call fails or hass.callService is missing (AC-234, AC-235).
 */

describe("callSwitch (AC-234, AC-235)", () => {
  it("AC-234: turns on with switch.turn_on for the entity", async () => {
    const hass = hassForControls();
    await callSwitch(hass, "switch.robert_dock_child_lock", true);
    const call = describeCall(hass.callService.mock.calls[0] ?? []);
    expect([
      call.domain,
      call.service,
      call.rest.includes('"entity_id":"switch.robert_dock_child_lock"'),
    ]).toEqual(["switch", "turn_on", true]);
  });

  it("AC-234: turns off with switch.turn_off for the entity", async () => {
    const hass = hassForControls();
    await callSwitch(hass, "switch.robert_dock_child_lock", false);
    const call = describeCall(hass.callService.mock.calls[0] ?? []);
    expect([call.domain, call.service]).toEqual(["switch", "turn_off"]);
  });

  it("AC-234: calls the service exactly once", async () => {
    const hass = hassForControls();
    await callSwitch(hass, "switch.robert_dock_child_lock", true);
    expect(hass.callService).toHaveBeenCalledTimes(1);
  });

  it("AC-235: rejects when the service call fails", async () => {
    const hass = hassForControls({ callService: () => Promise.reject(new Error("offline")) });
    await expect(callSwitch(hass, "switch.robert_dock_child_lock", true)).rejects.toThrow(
      "offline",
    );
  });

  it("AC-235: rejects when hass.callService is not available", async () => {
    const hass = { ...hassForControls(), callService: undefined };
    await expect(callSwitch(hass, "switch.robert_dock_child_lock", true)).rejects.toThrow();
  });
});
