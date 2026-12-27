import { describe, expect, it } from "vitest";
import { type RoleResolutionInput, resolveRoles } from "./roles";
import {
  findEntity,
  foreignEntityOnRobert,
  hiddenDock,
  hiddenIdentifiers,
  robertDevices,
  robertEntities,
  variantOf,
  zetaDevices,
  zetaEntities,
} from "./roles.fixtures";

const input = (overrides: Partial<RoleResolutionInput> = {}): RoleResolutionInput => ({
  anchor: "vacuum.robert",
  entities: robertEntities(),
  devices: robertDevices(),
  overrides: {},
  ...overrides,
});

describe("resolveRoles: automatic detection (AC-6)", () => {
  it("AC-6: assigns the status sensor of the vacuum device", () => {
    expect(resolveRoles(input()).roles.status).toBe("sensor.robert_status");
  });

  it("AC-6: assigns the battery sensor via device_class battery", () => {
    expect(resolveRoles(input()).roles.battery).toBe("sensor.robert_battery");
  });

  it("AC-6: assigns the error sensor", () => {
    expect(resolveRoles(input()).roles.error).toBe("sensor.robert_vacuum_error");
  });

  it("AC-6: assigns the progress sensor", () => {
    expect(resolveRoles(input()).roles.progress).toBe("sensor.robert_cleaning_progress");
  });

  it("AC-6: assigns the current room sensor", () => {
    expect(resolveRoles(input()).roles.current_room).toBe("sensor.robert_current_room");
  });

  it("AC-6: assigns the selected map select", () => {
    expect(resolveRoles(input()).roles.selected_map).toBe("select.robert_selected_map");
  });

  it("AC-6: assigns the cleaning mode select", () => {
    expect(resolveRoles(input()).roles.cleaning_mode).toBe("select.robert_cleaning_mode");
  });

  it("AC-6: assigns the mop mode select", () => {
    expect(resolveRoles(input()).roles.mop_mode).toBe("select.robert_mop_mode");
  });

  it("AC-6: assigns the mop intensity select", () => {
    expect(resolveRoles(input()).roles.mop_intensity).toBe("select.robert_mop_intensity");
  });

  it("AC-6: assigns the only map image of the vacuum device", () => {
    expect(resolveRoles(input()).roles.map_image).toBe("image.robert_map_0");
  });

  it("AC-6: assigns the dock error sensor from the dock device", () => {
    expect(resolveRoles(input()).roles.dock_error).toBe("sensor.robert_dock_error");
  });

  it("AC-6: reports the dock device that was found", () => {
    expect(resolveRoles(input()).dock_device_id).toBe("dev_robert_dock");
  });

  it("AC-6: picks the alphabetically first entity id when several match a role", () => {
    const extra = variantOf("sensor.robert_battery", { entity_id: "sensor.a_robert_battery_copy" });
    const result = resolveRoles(input({ entities: [...robertEntities(), extra] }));

    expect(result.roles.battery).toBe("sensor.a_robert_battery_copy");
  });

  it("AC-6: ignores entities of another platform on the vacuum device", () => {
    const result = resolveRoles(
      input({
        entities: [
          foreignEntityOnRobert(),
          ...robertEntities().filter((e) => e.translation_key !== "status"),
        ],
      }),
    );

    expect(result.roles.status).toBeNull();
  });
});

describe("resolveRoles: overrides (AC-7 logic)", () => {
  it("AC-7: an override wins over the automatically detected entity", () => {
    const entities = [
      ...robertEntities(),
      variantOf("sensor.robert_battery", { entity_id: "sensor.robert_akku", platform: "template" }),
    ];

    const result = resolveRoles(input({ entities, overrides: { battery: "sensor.robert_akku" } }));

    expect(result.roles.battery).toBe("sensor.robert_akku");
  });

  it("AC-7: an override keeps its value although detection would find a different entity", () => {
    const result = resolveRoles(input({ overrides: { status: "sensor.robert_current_room" } }));

    expect(result.roles.status).toBe("sensor.robert_current_room");
  });

  it("AC-7: an override does not change other roles", () => {
    const result = resolveRoles(input({ overrides: { status: "sensor.robert_current_room" } }));

    expect(result.roles.battery).toBe("sensor.robert_battery");
  });

  it("AC-18: an override to a non-existing entity yields no entity for that role", () => {
    const result = resolveRoles(input({ overrides: { battery: "sensor.gone" } }));

    expect(result.roles.battery).toBeNull();
  });

  it("AC-18: an override to a non-existing entity is reported as invalid", () => {
    const result = resolveRoles(input({ overrides: { battery: "sensor.gone" } }));

    expect(result.invalid_overrides).toEqual(["battery"]);
  });

  it("AC-18: valid overrides are not reported as invalid", () => {
    const result = resolveRoles(input({ overrides: { battery: "sensor.robert_battery" } }));

    expect(result.invalid_overrides).toEqual([]);
  });
});

describe("resolveRoles: several Roborock devices", () => {
  const both = (anchor: string): RoleResolutionInput =>
    input({
      anchor,
      entities: [...zetaEntities(), ...robertEntities()],
      devices: [...zetaDevices(), ...robertDevices()],
    });

  it("uses only entities of the anchor device for Robert", () => {
    const result = resolveRoles(both("vacuum.robert"));

    expect(result.roles.status).toBe("sensor.robert_status");
  });

  it("uses only entities of the anchor device for Zeta", () => {
    const result = resolveRoles(both("vacuum.zeta"));

    expect(result.roles.status).toBe("sensor.zeta_status");
  });

  it("assigns only the dock of the anchor robot", () => {
    const result = resolveRoles(both("vacuum.zeta"));

    expect(result.roles.dock_error).toBe("sensor.zeta_dock_error");
  });

  it("never assigns any entity of the other robot", () => {
    const result = resolveRoles(both("vacuum.robert"));

    const assigned = Object.values(result.roles).filter((id): id is string => id !== null);
    expect(assigned.filter((id) => id.includes("zeta"))).toEqual([]);
  });

  it("leaves a role empty instead of borrowing it from the other robot", () => {
    // Zeta has no mop_mode select, Robert has one.
    const result = resolveRoles(both("vacuum.zeta"));

    expect(result.roles.mop_mode).toBeNull();
  });
});

describe("resolveRoles: no dock", () => {
  const withoutDock = (): RoleResolutionInput =>
    input({
      entities: robertEntities().filter((e) => e.device_id !== "dev_robert_dock"),
      devices: robertDevices().filter((d) => d.id !== "dev_robert_dock"),
    });

  it("reports no dock role when the device has no dock", () => {
    expect(resolveRoles(withoutDock()).roles.dock_error).toBeNull();
  });

  it("reports no dock device when the device has no dock", () => {
    expect(resolveRoles(withoutDock()).dock_device_id).toBeNull();
  });

  it("still resolves vacuum roles without a dock", () => {
    expect(resolveRoles(withoutDock()).roles.battery).toBe("sensor.robert_battery");
  });

  it("does not assign the dock of another robot", () => {
    const result = resolveRoles(
      input({
        entities: [...withoutDock().entities, ...zetaEntities()],
        devices: [...withoutDock().devices, ...zetaDevices()],
      }),
    );

    expect(result.roles.dock_error).toBeNull();
  });

  it("does not report the dock of another robot as dock device", () => {
    const result = resolveRoles(
      input({
        entities: [...withoutDock().entities, ...zetaEntities()],
        devices: [...withoutDock().devices, ...zetaDevices()],
      }),
    );

    expect(result.dock_device_id).toBeNull();
  });
});

describe("resolveRoles: missing data", () => {
  it("AC-18: reports null for every role when the device has no matching entities", () => {
    const result = resolveRoles(
      input({ entities: [findEntity(robertEntities(), "vacuum.robert")] }),
    );

    expect(result.roles.progress).toBeNull();
  });

  it("AC-18: does not throw for entities without a device id", () => {
    const orphan = variantOf("sensor.robert_status", {
      entity_id: "sensor.orphan",
      device_id: null,
    });

    expect(() => resolveRoles(input({ entities: [...robertEntities(), orphan] }))).not.toThrow();
  });

  it("AC-18: never assigns an entity without a device id", () => {
    const orphan = variantOf("sensor.robert_status", {
      entity_id: "sensor.a_orphan",
      device_id: null,
    });

    const result = resolveRoles(input({ entities: [...robertEntities(), orphan] }));

    expect(result.roles.status).toBe("sensor.robert_status");
  });

  it("AC-18: does not throw when the device list is empty", () => {
    expect(() => resolveRoles(input({ devices: [] }))).not.toThrow();
  });

  it("AC-18: contains every role as key, also when nothing is found", () => {
    const result = resolveRoles(input({ entities: [], devices: [] }));

    expect(Object.keys(result.roles).sort()).toEqual(
      [
        "status",
        "battery",
        "error",
        "progress",
        "current_room",
        "selected_map",
        "map_image",
        "cleaning_mode",
        "mop_mode",
        "mop_intensity",
        "dock_error",
        "dnd",
        "last_clean_end",
        "dock_mop_drying",
        "dock_mop_washing",
        "dock_dust_emptying",
        "dock_child_lock",
      ].sort(),
    );
  });
});

describe("resolveRoles: dock fallback without identifiers (U-1)", () => {
  const hidden = (): RoleResolutionInput =>
    input({ devices: robertDevices().map((d) => ({ ...d, identifiers: null })) });

  it("U-1: finds the dock by name and shared config entry when identifiers are hidden", () => {
    expect(resolveRoles(hidden()).roles.dock_error).toBe("sensor.robert_dock_error");
  });

  it("U-1: reports no dock when identifiers are hidden and no name matches", () => {
    const devices = hidden().devices.map((d) =>
      d.id === "dev_robert_dock" ? { ...d, name: "Something else" } : d,
    );

    expect(resolveRoles(input({ devices })).roles.dock_error).toBeNull();
  });

  it("U-1: reports no dock when the name matches but the config entries differ", () => {
    const devices = hidden().devices.map((d) =>
      d.id === "dev_robert_dock" ? { ...d, config_entries: ["entry_other"] } : d,
    );

    expect(resolveRoles(input({ devices })).roles.dock_error).toBeNull();
  });
});

describe("resolveRoles: dock name fallback with a shared config entry (U-1)", () => {
  const twoRobots = (anchor: string): RoleResolutionInput =>
    input({
      anchor,
      entities: [...robertEntities(), ...zetaEntities()],
      devices: hiddenIdentifiers([...robertDevices(), ...zetaDevices()]),
    });

  it("U-1: each robot gets its own dock when both share one config entry (Robert)", () => {
    expect(resolveRoles(twoRobots("vacuum.robert")).dock_device_id).toBe("dev_robert_dock");
  });

  it("U-1: each robot gets its own dock when both share one config entry (Zeta)", () => {
    expect(resolveRoles(twoRobots("vacuum.zeta")).roles.dock_error).toBe("sensor.zeta_dock_error");
  });

  it("U-1: an unambiguous name match still resolves the dock", () => {
    const result = resolveRoles(input({ devices: hiddenIdentifiers(robertDevices()) }));

    expect(result.dock_device_id).toBe("dev_robert_dock");
  });

  describe("two docks with the identical name", () => {
    const ambiguous = (): RoleResolutionInput => {
      const second = hiddenDock("dev_robert_dock_2", "Robert Dock");
      return input({
        entities: [...robertEntities(), second.entity],
        devices: [...hiddenIdentifiers(robertDevices()), second.device],
      });
    };

    it("U-1: reports no dock device instead of guessing", () => {
      expect(resolveRoles(ambiguous()).dock_device_id).toBeNull();
    });

    it("U-1: leaves the dock roles empty instead of guessing", () => {
      expect(resolveRoles(ambiguous()).roles.dock_error).toBeNull();
    });

    it("U-1: still resolves the vacuum roles", () => {
      expect(resolveRoles(ambiguous()).roles.battery).toBe("sensor.robert_battery");
    });
  });
});

describe("resolveRoles: anchor lookup (anchor_found)", () => {
  it("reports anchor_found when the anchor is in the registry", () => {
    expect(resolveRoles(input()).anchor_found).toBe(true);
  });

  it("reports anchor_found false when the anchor is not in the registry", () => {
    expect(resolveRoles(input({ anchor: "vacuum.missing" })).anchor_found).toBe(false);
  });

  it("assigns no role when the anchor is not in the registry", () => {
    const result = resolveRoles(input({ anchor: "vacuum.missing" }));

    expect(Object.values(result.roles).every((id) => id === null)).toBe(true);
  });

  it("does not throw when the anchor is not in the registry", () => {
    expect(() => resolveRoles(input({ anchor: "vacuum.missing" }))).not.toThrow();
  });

  it("keeps anchor_found true when overrides are set", () => {
    const result = resolveRoles(input({ overrides: { battery: "sensor.robert_status" } }));

    expect(result.anchor_found).toBe(true);
  });

  it("keeps anchor_found false although a valid override is set", () => {
    const result = resolveRoles(
      input({ anchor: "vacuum.missing", overrides: { battery: "sensor.robert_status" } }),
    );

    expect(result.anchor_found).toBe(false);
  });
});

// Increment 8: the provisional "first image alphabetically" rule is replaced. With several images the
// assignment depends on the select state (core/map-image.ts), so the role stays open here.
describe("resolveRoles: map images of the device (AC-31, ADR 0006 rule 6)", () => {
  const twoMaps = () => [
    ...robertEntities(),
    variantOf("image.robert_map_0", { entity_id: "image.robert_erdgeschoss" }),
    variantOf("image.robert_map_0", { entity_id: "image.robert_obergeschoss" }),
  ];

  it("AC-31: lists all image entities of the vacuum device sorted by entity_id", () => {
    expect(resolveRoles(input({ entities: twoMaps() })).map_images).toEqual([
      "image.robert_erdgeschoss",
      "image.robert_map_0",
      "image.robert_obergeschoss",
    ]);
  });

  it("AC-31: lists the only image when there is one", () => {
    expect(resolveRoles(input()).map_images).toEqual(["image.robert_map_0"]);
  });

  it("AC-31: never lists images of another device", () => {
    const entities = [...robertEntities(), ...zetaEntities()];
    const devices = [...robertDevices(), ...zetaDevices()];

    expect(resolveRoles(input({ entities, devices })).map_images).toEqual(["image.robert_map_0"]);
  });

  it("AC-31: never lists images of another integration on the vacuum device", () => {
    const foreign = variantOf("image.robert_map_0", {
      entity_id: "image.robert_foreign",
      platform: "other",
    });

    expect(resolveRoles(input({ entities: [...robertEntities(), foreign] })).map_images).toEqual([
      "image.robert_map_0",
    ]);
  });

  it("AC-31: leaves the map_image role open when several images exist (the select decides)", () => {
    expect(resolveRoles(input({ entities: twoMaps() })).roles.map_image).toBeNull();
  });

  it("AC-31: the override still sets map_image and the list stays complete", () => {
    const result = resolveRoles(
      input({ entities: twoMaps(), overrides: { map_image: "image.robert_obergeschoss" } }),
    );

    expect([result.roles.map_image, result.map_images.length]).toEqual([
      "image.robert_obergeschoss",
      3,
    ]);
  });

  it("AC-31: lists no images when the anchor is not in the registry", () => {
    expect(resolveRoles(input({ anchor: "vacuum.missing" })).map_images).toEqual([]);
  });
});
