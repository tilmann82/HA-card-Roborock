import { describe, expect, it } from "vitest";
import { describeCall, hassForControls } from "../controls-fixtures";
import { callSelectOption, callVacuumAction } from "./services";

describe("callSelectOption: map selection (AC-28)", () => {
  it("AC-28: calls select.select_option with entity_id and option", async () => {
    const hass = hassForControls();
    await callSelectOption(hass, "select.robert_selected_map", "Obergeschoss");
    const call = describeCall(hass.callService.mock.calls[0] ?? []);
    expect([
      call.domain,
      call.service,
      call.rest.includes('"entity_id":"select.robert_selected_map"'),
      call.rest.includes('"option":"Obergeschoss"'),
    ]).toEqual(["select", "select_option", true, true]);
  });

  it("AC-28: calls the service exactly once per invocation", async () => {
    const hass = hassForControls();
    await callSelectOption(hass, "select.robert_selected_map", "Obergeschoss");
    expect(hass.callService).toHaveBeenCalledTimes(1);
  });

  it("AC-19: rejects when the service call fails so the caller can show feedback", async () => {
    const hass = hassForControls({ callService: () => Promise.reject(new Error("offline")) });
    await expect(callSelectOption(hass, "select.robert_selected_map", "Keller")).rejects.toThrow(
      "offline",
    );
  });

  it("AC-19: rejects when hass.callService is not available", async () => {
    const hass = hassForControls();
    const withoutService = { ...hass, callService: undefined };
    await expect(
      callSelectOption(withoutService, "select.robert_selected_map", "Keller"),
    ).rejects.toThrow();
  });
});

describe("callVacuumAction: service mapping (AC-14, AC-15)", () => {
  it("AC-14: calls vacuum.start for the given entity", async () => {
    const hass = hassForControls();
    await callVacuumAction(hass, "vacuum.robert", "start");
    const call = describeCall(hass.callService.mock.calls[0] ?? []);
    expect([call.domain, call.service, call.rest.includes("vacuum.robert")]).toEqual([
      "vacuum",
      "start",
      true,
    ]);
  });

  it.each([
    ["pause", "pause"],
    ["stop", "stop"],
    ["return_home", "return_to_base"],
  ] as const)("AC-15: maps %s to vacuum.%s for the given entity", async (action, service) => {
    const hass = hassForControls();
    await callVacuumAction(hass, "vacuum.robert", action);
    const call = describeCall(hass.callService.mock.calls[0] ?? []);
    expect([call.domain, call.service, call.rest.includes("vacuum.robert")]).toEqual([
      "vacuum",
      service,
      true,
    ]);
  });

  it("AC-14: calls the service exactly once per invocation", async () => {
    const hass = hassForControls();
    await callVacuumAction(hass, "vacuum.robert", "start");
    expect(hass.callService).toHaveBeenCalledTimes(1);
  });
});

describe("callVacuumAction: failure (AC-19)", () => {
  it("AC-19: rejects when the service call fails so the caller can show feedback", async () => {
    const hass = hassForControls({ callService: () => Promise.reject(new Error("offline")) });
    await expect(callVacuumAction(hass, "vacuum.robert", "stop")).rejects.toThrow("offline");
  });
});
