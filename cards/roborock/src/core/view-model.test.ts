import { describe, expect, it } from "vitest";
import { resolveRoles } from "./roles";
import { robertDevices, robertEntities } from "./roles.fixtures";
import { buildStatusViewModel, type EntityReading, type StatusViewInput } from "./view-model";

const VACUUM = "vacuum.robert";
const STATUS = "sensor.robert_status";
const BATTERY = "sensor.robert_battery";
const PROGRESS = "sensor.robert_cleaning_progress";
const ERROR = "sensor.robert_vacuum_error";

const reading = (state: string, label?: string): EntityReading =>
  label === undefined ? { state } : { state, label };

function input(
  readings: Record<string, EntityReading> | null,
  overrides: Partial<StatusViewInput> = {},
): StatusViewInput {
  return {
    anchor: VACUUM,
    resolution: resolveRoles({
      anchor: VACUUM,
      entities: robertEntities(),
      devices: robertDevices(),
      overrides: {},
    }),
    readings,
    registry_loaded: true,
    loading_timed_out: false,
    ...overrides,
  };
}

const cleaning = (extra: Record<string, EntityReading> = {}): Record<string, EntityReading> => ({
  [VACUUM]: reading("cleaning"),
  [STATUS]: reading("cleaning", "Reinigt"),
  [BATTERY]: reading("82"),
  [PROGRESS]: reading("46"),
  [ERROR]: reading("none", "Kein Fehler"),
  ...extra,
});

describe("buildStatusViewModel: ready (AC-9)", () => {
  it("AC-9: reports kind ready when the vacuum has a state", () => {
    expect(buildStatusViewModel(input(cleaning())).kind).toBe("ready");
  });

  it("AC-9: uses the localized label of the status sensor as status text", () => {
    expect(buildStatusViewModel(input(cleaning())).status).toBe("Reinigt");
  });

  it("AC-9: reports the battery as percent", () => {
    expect(buildStatusViewModel(input(cleaning())).battery?.percent).toBe(82);
  });

  it("AC-9: formats the battery text with a percent sign", () => {
    expect(buildStatusViewModel(input(cleaning())).battery?.text).toMatch(/^82\s?%$/);
  });

  it("AC-9: reports the cleaning progress as percent", () => {
    expect(buildStatusViewModel(input(cleaning())).progress?.percent).toBe(46);
  });

  it("AC-9: enables controls when ready", () => {
    expect(buildStatusViewModel(input(cleaning())).controls_enabled).toBe(true);
  });

  it("AC-9: is not stale when ready", () => {
    expect(buildStatusViewModel(input(cleaning())).stale).toBe(false);
  });

  it("AC-9: rounds fractional percent values to integers", () => {
    const vm = buildStatusViewModel(input(cleaning({ [PROGRESS]: reading("46.6") })));
    expect(vm.progress?.percent).toBe(47);
  });
});

describe("buildStatusViewModel: status source and tolerance (AC-9)", () => {
  it("AC-9: falls back to the vacuum state label when the status sensor is unknown", () => {
    const vm = buildStatusViewModel(
      input(cleaning({ [STATUS]: reading("unknown"), [VACUUM]: reading("docked", "Angedockt") })),
    );
    expect(vm.status).toBe("Angedockt");
  });

  it("AC-9: falls back to the vacuum state when the status role is missing", () => {
    const entities = robertEntities().filter((e) => e.entity_id !== STATUS);
    const resolution = resolveRoles({
      anchor: VACUUM,
      entities,
      devices: robertDevices(),
      overrides: {},
    });
    const vm = buildStatusViewModel(
      input({ [VACUUM]: reading("docked", "Angedockt") }, { resolution }),
    );
    expect(vm.status).toBe("Angedockt");
  });

  it("AC-9: makes an untranslated raw state readable", () => {
    const vm = buildStatusViewModel(
      input(cleaning({ [STATUS]: reading("segment_cleaning", "segment_cleaning") })),
    );
    expect(vm.status).toBe("Segment cleaning");
  });

  it("AC-9: makes an unknown raw state readable when no label is given", () => {
    const vm = buildStatusViewModel(input(cleaning({ [STATUS]: reading("segment_cleaning") })));
    expect(vm.status).toBe("Segment cleaning");
  });

  it("AC-18: shows the placeholder dash when neither status source has a usable value", () => {
    const vm = buildStatusViewModel(
      input(cleaning({ [STATUS]: reading("unknown"), [VACUUM]: reading("unknown") })),
    );
    expect(vm.status).toBe("–");
  });
});

describe("buildStatusViewModel: error (AC-10)", () => {
  it("AC-10: reports the localized error text when the sensor reports an error", () => {
    const vm = buildStatusViewModel(
      input(cleaning({ [ERROR]: reading("main_brush_jammed", "Hauptbürste blockiert") })),
    );
    expect(vm.error).toBe("Hauptbürste blockiert");
  });

  it("AC-10: reports no error for the state none, even with a label", () => {
    expect(buildStatusViewModel(input(cleaning())).error).toBeNull();
  });

  it("AC-10: reports no error when the error sensor is unknown", () => {
    const vm = buildStatusViewModel(input(cleaning({ [ERROR]: reading("unknown") })));
    expect(vm.error).toBeNull();
  });

  it("AC-10: reports no error when the error sensor is unavailable", () => {
    const vm = buildStatusViewModel(input(cleaning({ [ERROR]: reading("unavailable") })));
    expect(vm.error).toBeNull();
  });

  it("AC-10: makes an untranslated error code readable", () => {
    const vm = buildStatusViewModel(input(cleaning({ [ERROR]: reading("main_brush_jammed") })));
    expect(vm.error).toBe("Main brush jammed");
  });

  it("AC-10: reports no error when the error role is missing", () => {
    const entities = robertEntities().filter((e) => e.entity_id !== ERROR);
    const resolution = resolveRoles({
      anchor: VACUUM,
      entities,
      devices: robertDevices(),
      overrides: {},
    });
    expect(buildStatusViewModel(input(cleaning(), { resolution })).error).toBeNull();
  });
});

describe("buildStatusViewModel: unknown values and missing roles (AC-18)", () => {
  it("AC-18: shows a dash for an unknown battery", () => {
    const vm = buildStatusViewModel(input(cleaning({ [BATTERY]: reading("unknown") })));
    expect(vm.battery).toEqual({ percent: null, text: "–" });
  });

  it("AC-18: shows a dash for an unavailable progress sensor", () => {
    const vm = buildStatusViewModel(input(cleaning({ [PROGRESS]: reading("unavailable") })));
    expect(vm.progress).toEqual({ percent: null, text: "–" });
  });

  it("AC-18: omits only the progress area when the progress role is missing", () => {
    const entities = robertEntities().filter((e) => e.entity_id !== PROGRESS);
    const resolution = resolveRoles({
      anchor: VACUUM,
      entities,
      devices: robertDevices(),
      overrides: {},
    });
    const vm = buildStatusViewModel(input(cleaning(), { resolution }));
    expect([vm.progress, vm.battery?.percent, vm.kind]).toEqual([null, 82, "ready"]);
  });

  it("AC-18: omits the battery area when the battery role is missing", () => {
    const entities = robertEntities().filter((e) => e.entity_id !== BATTERY);
    const resolution = resolveRoles({
      anchor: VACUUM,
      entities,
      devices: robertDevices(),
      overrides: {},
    });
    expect(buildStatusViewModel(input(cleaning(), { resolution })).battery).toBeNull();
  });

  it("AC-18: treats a resolved role without any reading as unknown", () => {
    const readings = cleaning();
    delete readings[PROGRESS];
    expect(buildStatusViewModel(input(readings)).progress).toEqual({ percent: null, text: "–" });
  });

  it.each([
    ["not numeric", "abc"],
    ["empty", ""],
    ["NaN", "NaN"],
    ["negative", "-5"],
    ["above 100", "150"],
  ])("AC-18: treats a %s percent value as invalid and shows a dash", (_name, raw) => {
    const vm = buildStatusViewModel(input(cleaning({ [PROGRESS]: reading(raw) })));
    expect(vm.progress).toEqual({ percent: null, text: "–" });
  });

  it.each([
    ["0", 0],
    ["100", 100],
  ])("AC-18: accepts the boundary value %s", (raw, expected) => {
    const vm = buildStatusViewModel(input(cleaning({ [BATTERY]: reading(raw) })));
    expect(vm.battery?.percent).toBe(expected);
  });
});

describe("buildStatusViewModel: loading (AC-88)", () => {
  it("AC-88: is loading while hass is not available", () => {
    expect(buildStatusViewModel(input(null)).kind).toBe("loading");
  });

  it("AC-88: is loading while the vacuum has no state yet", () => {
    const readings = cleaning();
    delete readings[VACUUM];
    expect(buildStatusViewModel(input(readings)).kind).toBe("loading");
  });

  it("AC-88: shows no error while loading", () => {
    expect(buildStatusViewModel(input(null)).error).toBeNull();
  });

  it("AC-88: disables controls while loading", () => {
    expect(buildStatusViewModel(input(null)).controls_enabled).toBe(false);
  });

  it("AC-88: shows no values while loading", () => {
    const vm = buildStatusViewModel(input(null));
    expect([vm.status, vm.battery, vm.progress]).toEqual([null, null, null]);
  });
});

describe("buildStatusViewModel: unavailable (AC-17, AC-89)", () => {
  it("AC-17: is unavailable immediately when the vacuum state is unavailable", () => {
    const vm = buildStatusViewModel(input(cleaning({ [VACUUM]: reading("unavailable") })));
    expect(vm.kind).toBe("unavailable");
  });

  it("AC-17: disables controls when unavailable", () => {
    const vm = buildStatusViewModel(input(cleaning({ [VACUUM]: reading("unavailable") })));
    expect(vm.controls_enabled).toBe(false);
  });

  it("AC-17: marks the last known values as stale", () => {
    const vm = buildStatusViewModel(input(cleaning({ [VACUUM]: reading("unavailable") })));
    expect(vm.stale).toBe(true);
  });

  it("AC-17: keeps the last known battery value", () => {
    const vm = buildStatusViewModel(input(cleaning({ [VACUUM]: reading("unavailable") })));
    expect(vm.battery?.percent).toBe(82);
  });

  it("AC-17: shows no error banner content when unavailable", () => {
    const vm = buildStatusViewModel(input(cleaning({ [VACUUM]: reading("unavailable") })));
    expect(vm.error).toBeNull();
  });

  it("AC-17: does not treat an unknown vacuum state as unavailable", () => {
    const vm = buildStatusViewModel(input(cleaning({ [VACUUM]: reading("unknown") })));
    expect(vm.kind).toBe("ready");
  });

  it("AC-89: is unavailable after the timeout when no state arrived", () => {
    const vm = buildStatusViewModel(input(null, { loading_timed_out: true }));
    expect(vm.kind).toBe("unavailable");
  });

  it("AC-89: disables controls after the timeout", () => {
    const vm = buildStatusViewModel(input(null, { loading_timed_out: true }));
    expect(vm.controls_enabled).toBe(false);
  });

  it("AC-89: shows the content when the state arrives after the timeout", () => {
    const vm = buildStatusViewModel(input(cleaning(), { loading_timed_out: true }));
    expect(vm.kind).toBe("ready");
  });

  it("AC-88 vs AC-17: without timeout and without state it stays loading, not unavailable", () => {
    const vm = buildStatusViewModel(input(null, { loading_timed_out: false }));
    expect(vm.kind).toBe("loading");
  });
});

describe("buildStatusViewModel: missing anchor (config error)", () => {
  const missing = () => {
    const resolution = resolveRoles({
      anchor: "vacuum.gone",
      entities: robertEntities(),
      devices: robertDevices(),
      overrides: {},
    });
    return input(cleaning(), { anchor: "vacuum.gone", resolution });
  };

  it("config error: reports kind config_error when the anchor entity does not exist", () => {
    expect(buildStatusViewModel(missing()).kind).toBe("config_error");
  });

  it("config error: names the missing entity", () => {
    expect(buildStatusViewModel(missing()).config_error).toEqual({ entity_id: "vacuum.gone" });
  });

  it("config error: disables controls", () => {
    expect(buildStatusViewModel(missing()).controls_enabled).toBe(false);
  });

  it("config error: takes precedence over the loading timeout", () => {
    const vm = buildStatusViewModel({ ...missing(), loading_timed_out: true });
    expect(vm.kind).toBe("config_error");
  });

  it("config error: is null for a healthy configuration", () => {
    expect(buildStatusViewModel(input(cleaning())).config_error).toBeNull();
  });

  it("AC-88: is loading, not a config error, while the registry is not loaded yet", () => {
    const vm = buildStatusViewModel({ ...missing(), readings: {}, registry_loaded: false });
    expect(vm.kind).toBe("loading");
  });

  it("AC-88: reports no config error while the registry is not loaded yet", () => {
    const vm = buildStatusViewModel({ ...missing(), readings: {}, registry_loaded: false });
    expect(vm.config_error).toBeNull();
  });

  it("AC-88: is not a config error when the anchor has a state but no registry entry", () => {
    const vm = buildStatusViewModel({
      ...missing(),
      readings: { "vacuum.gone": reading("docked", "Angedockt") },
    });
    expect(vm.kind).toBe("ready");
  });

  it("config error: is reported once the registry is loaded and the anchor is nowhere", () => {
    const vm = buildStatusViewModel({ ...missing(), readings: {}, registry_loaded: true });
    expect(vm.kind).toBe("config_error");
  });
});
