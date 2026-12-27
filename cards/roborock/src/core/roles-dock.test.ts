import { describe, expect, it } from "vitest";
import { ROLES } from "../types";
import { type RoleEntity, type RoleResolutionInput, resolveRoles } from "./roles";
import { hiddenIdentifiers, robertDevices, robertEntities } from "./roles.fixtures";

/*
 * Increment 17e (v0.4.1): four dock roles (ADR 0006 Y-3; spec AC-232, AC-236, AC-238).
 *
 * Contract (from ADR Y-3): roles dock_mop_drying, dock_mop_washing, dock_dust_emptying, dock_child_lock;
 * domain switch, platform roborock; translation_key mop_drying, mop_washing, dust_emptying,
 * child_lock. Searched on the dock device; when nothing is found there (or there is no dock device)
 * on the vacuum device (`fallback_vacuum`). Overrides behave like all other roles (registry entry
 * required in resolveRoles); the override without registry entry is handled in core/dock.ts.
 */

const sw = (entity_id: string, device_id: string | null, translation_key: string): RoleEntity => ({
  entity_id,
  domain: "switch",
  device_id,
  platform: "roborock",
  translation_key,
  device_class: null,
});

const dockSwitches = (): RoleEntity[] => [
  sw("switch.robert_dock_mop_drying", "dev_robert_dock", "mop_drying"),
  sw("switch.robert_dock_mop_washing", "dev_robert_dock", "mop_washing"),
  sw("switch.robert_dock_dust_emptying", "dev_robert_dock", "dust_emptying"),
  sw("switch.robert_dock_child_lock", "dev_robert_dock", "child_lock"),
];

const input = (over: Partial<RoleResolutionInput> = {}): RoleResolutionInput => ({
  anchor: "vacuum.robert",
  entities: [...robertEntities(), ...dockSwitches()],
  devices: robertDevices(),
  overrides: {},
  ...over,
});

describe("resolveRoles: dock roles exist (AC-238)", () => {
  it.each(["dock_mop_drying", "dock_mop_washing", "dock_dust_emptying", "dock_child_lock"])(
    "AC-238: %s is an overridable role",
    (role) => {
      expect(ROLES as readonly string[]).toContain(role);
    },
  );
});

describe("resolveRoles: dock switches on the dock device (AC-232)", () => {
  it.each([
    ["dock_mop_drying", "switch.robert_dock_mop_drying"],
    ["dock_mop_washing", "switch.robert_dock_mop_washing"],
    ["dock_dust_emptying", "switch.robert_dock_dust_emptying"],
    ["dock_child_lock", "switch.robert_dock_child_lock"],
  ] as const)("AC-232: assigns %s to the switch of the dock device", (role, expected) => {
    expect(resolveRoles(input()).roles[role]).toBe(expected);
  });

  it("AC-232: assigns the dock roles also when the registry hides identifiers (name fallback)", () => {
    const resolution = resolveRoles(input({ devices: hiddenIdentifiers(robertDevices()) }));
    expect(resolution.roles.dock_child_lock).toBe("switch.robert_dock_child_lock");
  });

  it("AC-232: does not mix up the dock switches with the do-not-disturb switch", () => {
    expect(resolveRoles(input()).roles.dnd).toBe("switch.robert_do_not_disturb");
  });

  it("AC-232: ignores a switch with the right key from another integration", () => {
    const foreign: RoleEntity = {
      ...sw("switch.foreign_lock", "dev_robert_dock", "child_lock"),
      platform: "other",
    };
    const resolution = resolveRoles(input({ entities: [...robertEntities(), foreign] }));
    expect(resolution.roles.dock_child_lock).toBeNull();
  });

  it("AC-232: ignores an entity with the right key but a different domain", () => {
    const wrong: RoleEntity = {
      ...sw("sensor.robert_dock_child_lock", "dev_robert_dock", "child_lock"),
      domain: "sensor",
    };
    const resolution = resolveRoles(input({ entities: [...robertEntities(), wrong] }));
    expect(resolution.roles.dock_child_lock).toBeNull();
  });
});

describe("resolveRoles: fallback to the vacuum device (ADR Y-3)", () => {
  it("AC-232: finds a dock role on the vacuum device when the dock device has none", () => {
    const onRobot = sw("switch.robert_child_lock", "dev_robert", "child_lock");
    const entities = [
      ...robertEntities(),
      ...dockSwitches().filter((e) => e.translation_key !== "child_lock"),
      onRobot,
    ];
    expect(resolveRoles(input({ entities })).roles.dock_child_lock).toBe(
      "switch.robert_child_lock",
    );
  });

  it("AC-232: finds a dock role on the vacuum device when there is no dock device at all", () => {
    const onRobot = sw("switch.robert_child_lock", "dev_robert", "child_lock");
    const resolution = resolveRoles(
      input({
        entities: [...robertEntities(), onRobot],
        devices: robertDevices().filter((d) => d.id !== "dev_robert_dock"),
      }),
    );
    expect(resolution.roles.dock_child_lock).toBe("switch.robert_child_lock");
  });

  it("AC-232: the dock device wins when both devices offer the role", () => {
    const onRobot = sw("switch.robert_child_lock", "dev_robert", "child_lock");
    const resolution = resolveRoles(input({ entities: [...input().entities, onRobot] }));
    expect(resolution.roles.dock_child_lock).toBe("switch.robert_dock_child_lock");
  });

  it("AC-232: a dock role on the vacuum device does not leak to other roles", () => {
    const onRobot = sw("switch.robert_child_lock", "dev_robert", "child_lock");
    const resolution = resolveRoles(input({ entities: [...robertEntities(), onRobot] }));
    expect(resolution.roles.dock_mop_drying).toBeNull();
  });

  it("AC-232: dock_error is not affected by the fallback (stays on the dock device only)", () => {
    const wrongDevice = {
      ...sw("sensor.robert_dock_error_on_robot", "dev_robert", "dock_error"),
      domain: "sensor",
    };
    const entities = robertEntities().filter((e) => e.entity_id !== "sensor.robert_dock_error");
    const resolution = resolveRoles(input({ entities: [...entities, wrongDevice] }));
    expect(resolution.roles.dock_error).toBeNull();
  });

  it("AC-232: never takes a dock switch of another robot", () => {
    const zetaLock = sw("switch.zeta_child_lock", "dev_zeta", "child_lock");
    const entities = [
      ...robertEntities(),
      ...dockSwitches().filter((e) => e.translation_key !== "child_lock"),
      zetaLock,
    ];
    expect(resolveRoles(input({ entities })).roles.dock_child_lock).toBeNull();
  });
});

describe("resolveRoles: missing role and overrides (AC-236, AC-238)", () => {
  it("AC-236: a role without a matching entity resolves to null", () => {
    const entities = [...robertEntities(), ...dockSwitches().slice(0, 3)];
    expect(resolveRoles(input({ entities })).roles.dock_child_lock).toBeNull();
  });

  it("AC-238: without any dock switch all four roles are null", () => {
    const roles = resolveRoles(input({ entities: robertEntities() })).roles;
    expect([
      roles.dock_mop_drying,
      roles.dock_mop_washing,
      roles.dock_dust_emptying,
      roles.dock_child_lock,
    ]).toEqual([null, null, null, null]);
  });

  it("AC-238: an override with a registry entry replaces the detected entity", () => {
    const other = sw("switch.other_lock", "dev_other", "child_lock");
    const resolution = resolveRoles(
      input({
        entities: [...input().entities, other],
        overrides: { dock_child_lock: "switch.other_lock" },
      }),
    );
    expect(resolution.roles.dock_child_lock).toBe("switch.other_lock");
  });

  it("AC-238: an override for one role leaves the other dock roles detected", () => {
    const other = sw("switch.other_lock", "dev_other", "child_lock");
    const resolution = resolveRoles(
      input({
        entities: [...input().entities, other],
        overrides: { dock_child_lock: "switch.other_lock" },
      }),
    );
    expect(resolution.roles.dock_mop_washing).toBe("switch.robert_dock_mop_washing");
  });

  it("AC-238: an override without registry entry yields role null and is listed as invalid (handled in core/dock.ts)", () => {
    const resolution = resolveRoles(
      input({ overrides: { dock_child_lock: "switch.template_lock" } }),
    );
    expect([resolution.roles.dock_child_lock, resolution.invalid_overrides]).toEqual([
      null,
      ["dock_child_lock"],
    ]);
  });
});
