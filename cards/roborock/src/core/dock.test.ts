import { describe, expect, it } from "vitest";
import { buildDock, type DockRole, type DockTileInput, dockTiles } from "./dock";

/*
 * Increment 17e (v0.4.1): pure dock model (ADR 0006 Y-3; spec AC-232 to AC-237, AC-239, A-7).
 * Contract chosen by the test-engineer:
 *
 *   dockTiles({ roles, overrides, states }): DockTileInput[]
 *     roles      resolved dock roles (resolveRoles().roles), null = not found
 *     overrides  config.entities of the four dock roles (also without registry entry)
 *     states     hass.states (only `state` is read)
 *     entity_id = overrides[role] ?? roles[role]; a tile exists only when that entity is in `states`.
 *     Result in fixed order mop drying, mop washing, dust emptying, child lock; no gaps.
 *   buildDock({ tiles, vacuum_state, pending, failed }): DockModel | null
 *     null when there are no tiles (no section, AC-232); else
 *     { robot_unavailable, tiles: [{ role, label_key, state, disabled, pending, error }] }
 *     label_key is an i18n text key: "dock_mop_drying" | "dock_mop_washing" | "dock_dust_emptying"
 *     | "dock_child_lock" (same string as the role). state: "on" | "off" | "unavailable"
 *     (unavailable and unknown, and anything else that is not on/off).
 *     disabled: own entity unavailable/unknown, or vacuum unavailable/unknown (AC-237).
 *     Run locks never flow in (AC-239); pending/failed are sets of roles from the DockSwitcher.
 */

const ids: Record<DockRole, string> = {
  dock_mop_drying: "switch.robert_mop_drying",
  dock_mop_washing: "switch.robert_mop_washing",
  dock_dust_emptying: "switch.robert_dust_emptying",
  dock_child_lock: "switch.robert_child_lock",
};

const allRoles = (): Record<DockRole, string> => ({ ...ids });
const statesFor = (state: string, only?: DockRole[]) =>
  Object.fromEntries(
    (Object.keys(ids) as DockRole[])
      .filter((r) => only === undefined || only.includes(r))
      .map((r) => [ids[r], { state }]),
  );

describe("dockTiles: which tiles exist (AC-232, AC-233, AC-236, AC-238)", () => {
  it("AC-233: returns the tiles in the fixed order regardless of the input order", () => {
    const tiles = dockTiles({
      roles: {
        dock_child_lock: ids.dock_child_lock,
        dock_mop_washing: ids.dock_mop_washing,
        dock_dust_emptying: ids.dock_dust_emptying,
        dock_mop_drying: ids.dock_mop_drying,
      },
      overrides: {},
      states: statesFor("off"),
    });
    expect(tiles.map((t) => t.role)).toEqual([
      "dock_mop_drying",
      "dock_mop_washing",
      "dock_dust_emptying",
      "dock_child_lock",
    ]);
  });

  it("AC-233: carries the entity id and the raw state of each tile", () => {
    const tiles = dockTiles({
      roles: { dock_mop_drying: ids.dock_mop_drying },
      overrides: {},
      states: { [ids.dock_mop_drying]: { state: "on" } },
    });
    expect(tiles).toEqual([
      { role: "dock_mop_drying", entity_id: ids.dock_mop_drying, state: "on" },
    ]);
  });

  it("AC-233: leaves no gap when a role is not detected", () => {
    const tiles = dockTiles({
      roles: { ...allRoles(), dock_mop_washing: null },
      overrides: {},
      states: statesFor("off"),
    });
    expect(tiles.map((t) => t.role)).toEqual([
      "dock_mop_drying",
      "dock_dust_emptying",
      "dock_child_lock",
    ]);
  });

  it("AC-236: omits a tile whose entity is missing in hass.states", () => {
    const tiles = dockTiles({
      roles: allRoles(),
      overrides: {},
      states: statesFor("off", ["dock_mop_drying", "dock_child_lock"]),
    });
    expect(tiles.map((t) => t.role)).toEqual(["dock_mop_drying", "dock_child_lock"]);
  });

  it("AC-236: keeps a tile whose entity is unavailable", () => {
    const tiles = dockTiles({
      roles: { dock_child_lock: ids.dock_child_lock },
      overrides: {},
      states: { [ids.dock_child_lock]: { state: "unavailable" } },
    });
    expect(tiles.map((t) => t.state)).toEqual(["unavailable"]);
  });

  it("AC-238: an override replaces the detected entity", () => {
    const tiles = dockTiles({
      roles: allRoles(),
      overrides: { dock_child_lock: "switch.my_lock" },
      states: { ...statesFor("off"), "switch.my_lock": { state: "on" } },
    });
    expect(tiles.find((t) => t.role === "dock_child_lock")).toEqual({
      role: "dock_child_lock",
      entity_id: "switch.my_lock",
      state: "on",
    });
  });

  it("AC-238: an override works without a detected role (no registry entry)", () => {
    const tiles = dockTiles({
      roles: { dock_child_lock: null },
      overrides: { dock_child_lock: "switch.template_lock" },
      states: { "switch.template_lock": { state: "off" } },
    });
    expect(tiles.map((t) => t.entity_id)).toEqual(["switch.template_lock"]);
  });

  it("AC-236: an override pointing to a missing entity yields no tile, even if the role was detected", () => {
    const tiles = dockTiles({
      roles: { dock_child_lock: ids.dock_child_lock },
      overrides: { dock_child_lock: "switch.gone" },
      states: { [ids.dock_child_lock]: { state: "off" } },
    });
    expect(tiles).toEqual([]);
  });

  it("AC-232: returns no tiles when nothing is detected or configured", () => {
    expect(dockTiles({ roles: {}, overrides: {}, states: statesFor("off") })).toEqual([]);
  });
});

const tile = (role: DockRole, state: string): DockTileInput => ({
  role,
  entity_id: ids[role],
  state,
});
const none = new Set<DockRole>();

describe("buildDock: section and order (AC-232, AC-233)", () => {
  it("AC-232: returns null when there are no tiles", () => {
    expect(
      buildDock({ tiles: [], vacuum_state: "docked", pending: none, failed: none }),
    ).toBeNull();
  });

  it("AC-233: keeps the order of the given tiles and names the label keys by role", () => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", "off"), tile("dock_child_lock", "on")],
      vacuum_state: "docked",
      pending: none,
      failed: none,
    });
    expect(model?.tiles.map((t) => t.label_key)).toEqual(["dock_mop_drying", "dock_child_lock"]);
  });

  it.each([
    ["on", "on"],
    ["off", "off"],
  ] as const)("AC-233: maps entity state %s to tile state %s", (raw, expected) => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", raw)],
      vacuum_state: "docked",
      pending: none,
      failed: none,
    });
    expect(model?.tiles[0]?.state).toBe(expected);
  });
});

describe("buildDock: unavailable entity (AC-236)", () => {
  it.each(["unavailable", "unknown"])("AC-236: locks a tile whose entity is %s", (raw) => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", raw)],
      vacuum_state: "docked",
      pending: none,
      failed: none,
    });
    expect([model?.tiles[0]?.state, model?.tiles[0]?.disabled]).toEqual(["unavailable", true]);
  });

  it("AC-236: locks only the unavailable tile, the others stay operable", () => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", "unavailable"), tile("dock_mop_washing", "off")],
      vacuum_state: "docked",
      pending: none,
      failed: none,
    });
    expect(model?.tiles.map((t) => t.disabled)).toEqual([true, false]);
  });

  it("AC-236: a tile with state on or off is operable", () => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", "on")],
      vacuum_state: "docked",
      pending: none,
      failed: none,
    });
    expect(model?.tiles[0]?.disabled).toBe(false);
  });
});

describe("buildDock: robot unavailable (AC-237)", () => {
  it.each(["unavailable", "unknown"])("AC-237: locks all tiles when the vacuum is %s", (vacuum) => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", "on"), tile("dock_child_lock", "off")],
      vacuum_state: vacuum,
      pending: none,
      failed: none,
    });
    expect(model?.tiles.map((t) => t.disabled)).toEqual([true, true]);
  });

  it("AC-237: keeps the on/off state of the tiles visible", () => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", "on"), tile("dock_child_lock", "off")],
      vacuum_state: "unavailable",
      pending: none,
      failed: none,
    });
    expect(model?.tiles.map((t) => t.state)).toEqual(["on", "off"]);
  });

  it.each([undefined, null])(
    "AC-237: locks all tiles when the vacuum entity is missing (%s)",
    (vacuum) => {
      const model = buildDock({
        tiles: [tile("dock_mop_drying", "on"), tile("dock_child_lock", "off")],
        vacuum_state: vacuum,
        pending: none,
        failed: none,
      });
      expect(model?.tiles.map((t) => t.disabled)).toEqual([true, true]);
    },
  );

  it.each([undefined, null])(
    "AC-237: flags robot_unavailable when the vacuum entity is missing (%s)",
    (vacuum) => {
      const model = buildDock({
        tiles: [tile("dock_mop_drying", "on")],
        vacuum_state: vacuum,
        pending: none,
        failed: none,
      });
      expect(model?.robot_unavailable).toBe(true);
    },
  );

  it("AC-237: flags robot_unavailable for the shared hint", () => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", "on")],
      vacuum_state: "unknown",
      pending: none,
      failed: none,
    });
    expect(model?.robot_unavailable).toBe(true);
  });

  it("AC-237: does not flag robot_unavailable for a reachable vacuum", () => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", "on")],
      vacuum_state: "docked",
      pending: none,
      failed: none,
    });
    expect(model?.robot_unavailable).toBe(false);
  });
});

describe("buildDock: no run locks (AC-239)", () => {
  it.each(["cleaning", "paused", "returning", "docked", "idle"])(
    "AC-239: tiles stay operable while the vacuum is %s",
    (vacuum) => {
      const model = buildDock({
        tiles: [tile("dock_mop_washing", "off")],
        vacuum_state: vacuum,
        pending: none,
        failed: none,
      });
      expect(model?.tiles[0]?.disabled).toBe(false);
    },
  );
});

describe("buildDock: pending and error flags (AC-234, AC-235)", () => {
  it("AC-234: marks only the pending role as pending", () => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", "off"), tile("dock_mop_washing", "off")],
      vacuum_state: "docked",
      pending: new Set<DockRole>(["dock_mop_washing"]),
      failed: none,
    });
    expect(model?.tiles.map((t) => t.pending)).toEqual([false, true]);
  });

  it("AC-235: marks only the failed role with an error", () => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", "off"), tile("dock_mop_washing", "off")],
      vacuum_state: "docked",
      pending: none,
      failed: new Set<DockRole>(["dock_mop_drying"]),
    });
    expect(model?.tiles.map((t) => t.error)).toEqual([true, false]);
  });

  it("AC-235: after a failure the tile shows the HA state, not the attempted one (A-7)", () => {
    const model = buildDock({
      tiles: [tile("dock_mop_drying", "off")],
      vacuum_state: "docked",
      pending: none,
      failed: new Set<DockRole>(["dock_mop_drying"]),
    });
    expect(model?.tiles[0]?.state).toBe("off");
  });
});
