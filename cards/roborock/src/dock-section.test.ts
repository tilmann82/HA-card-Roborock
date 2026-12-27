import { afterEach, describe, expect, it, vi } from "vitest";
import { withVacuumState } from "./controls-fixtures";
import type { DockRole } from "./core/dock";
import {
  DOCK_IDS,
  DOCK_LABELS,
  DOCK_ORDER,
  dockSection,
  dockTile,
  dockTileEls,
  flush,
  mountDock,
  referencedText,
  switchCalls,
  textOf,
  withDockState,
  withoutState,
} from "./dock-fixtures";
import "./index";
import { keyedResponse } from "./rooms-fixtures";
import { deepText, groupName, openSettings, queryAllDeep } from "./test-dom";

/*
 * Dock section in the card (increment 17f, v0.4.1; AC-232, AC-233, AC-236, AC-237, AC-239, AC-240;
 * ADR 0006 Y-3; design brief docs/design/roborock-card-v0.4.1-dock-vorgabe.md is authoritative). Contract:
 * - `section.dock[aria-labelledby]`: sibling after `.rooms-settings` (not inside it, not inside `.rooms`),
 *   always open (no toggle, no element with aria-expanded), not rendered at all without a tile.
 *   Heading `h3` (i18n `dock_title`, "Dock") named by the section's `aria-labelledby`.
 * - Optional `p.dock-note` ("Roboter nicht verfuegbar", i18n `dock_robot_unavailable`) only while the
 *   vacuum is unavailable/unknown/missing; the section points to it with `aria-describedby`.
 * - `div.dock-grid` holds one `div.dock-item` per tile in the order mop drying, mop washing, dust emptying,
 *   child lock (DOM order = Tab order, no placeholder). Each item holds `button.dock-tile[type=button]
 *   [role=switch][aria-checked]` (native button: Enter and Space are native) with `.dock-label` (i18n
 *   `dock_<role>`), `.dock-state` (i18n `dock_state_on|off`, or `dock_unavailable`) and one decorative
 *   `svg.icon[aria-hidden=true]` with the paths of the brief. The accessible name is the label only
 *   (`aria-labelledby` on `.dock-label`).
 * - Locked tile (entity unavailable/unknown, or robot unavailable): `aria-disabled="true"`, never the
 *   `disabled` attribute, still in the Tab order, a click sends nothing. An unavailable entity shows
 *   `dock_unavailable` instead of On/Off and points to that text with `aria-describedby`.
 * - No run lock: the tiles work while the vacuum cleans, pauses or returns (AC-239).
 * Not automated (visual check): container-query grid, colors, focus ring, forced-colors, 320 px.
 */

afterEach(() => {
  localStorage.clear();
  document.body.innerHTML = "";
});

const labelsOf = (root: ParentNode): (string | null)[] =>
  dockTileEls(root).map((t) => textOf(t, ".dock-label"));
const stateOf = (tile: HTMLElement | undefined): string | null =>
  tile ? textOf(tile, ".dock-state") : null;
const allLocked = (root: ParentNode): (string | null)[] =>
  dockTileEls(root).map((t) => t.getAttribute("aria-disabled"));

describe("section: place and visibility (AC-232)", () => {
  it("AC-232: shows a section named Dock with a heading", async () => {
    const { root } = await mountDock();
    const section = dockSection(root);
    const heading = section ? queryAllDeep(section, "h3")[0] : undefined;
    expect([heading ? deepText(heading) : null, section ? groupName(section) : null]).toEqual([
      "Dock",
      "Dock",
    ]);
  });

  it("AC-232: places the section after the settings area, outside of it", async () => {
    const { root } = await mountDock();
    const settings = queryAllDeep(root, ".rooms-settings")[0];
    const section = dockSection(root);
    const follows = Boolean(
      section &&
        (settings?.compareDocumentPosition(section) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect([
      follows,
      section ? settings?.contains(section) : null,
      section?.closest(".rooms"),
    ]).toEqual([true, false, null]);
  });

  it("AC-232: shows the section while the settings area is collapsed", async () => {
    const { root } = await mountDock();
    const toggle = queryAllDeep(root, ".rooms-settings-toggle")[0];
    expect([toggle?.getAttribute("aria-expanded"), dockTileEls(root).length]).toEqual(["false", 4]);
  });

  it("AC-232: keeps the section when the settings area is opened", async () => {
    const { root, card } = await mountDock();
    await openSettings(card);
    expect(dockTileEls(root).length).toBe(4);
  });

  it("AC-232: has no toggle in the section", async () => {
    const { root } = await mountDock();
    const section = dockSection(root) as HTMLElement;
    expect(queryAllDeep(section, "[aria-expanded], details, .rooms-settings-toggle")).toEqual([]);
  });

  it("AC-232: keeps the section in the room error state", async () => {
    const { root } = await mountDock({ getMaps: () => Promise.reject(new Error("offline")) });
    expect(dockTileEls(root).length).toBe(4);
  });

  it("AC-232: keeps the section in the empty room state", async () => {
    const { root } = await mountDock({ getMaps: () => Promise.resolve(keyedResponse([])) });
    expect(dockTileEls(root).length).toBe(4);
  });

  it("AC-232: renders no section without any dock switch", async () => {
    const { root } = await mountDock({
      dock: {
        dock_mop_drying: null,
        dock_mop_washing: null,
        dock_dust_emptying: null,
        dock_child_lock: null,
      },
    });
    expect(dockSection(root)).toBeUndefined();
  });

  it("AC-232: renders no Dock heading without any dock switch", async () => {
    const { root } = await mountDock({
      dock: {
        dock_mop_drying: null,
        dock_mop_washing: null,
        dock_dust_emptying: null,
        dock_child_lock: null,
      },
    });
    const headings = queryAllDeep(root, "h3").map((h) => deepText(h));
    expect(headings).not.toContain("Dock");
  });
});

describe("tiles: order, content, semantics (AC-233)", () => {
  it("AC-233: shows the four tiles in the fixed order", async () => {
    const { root } = await mountDock();
    expect(labelsOf(root)).toEqual(DOCK_ORDER.map((role) => DOCK_LABELS[role]));
  });

  it("AC-233: closes the gap when a tile is missing", async () => {
    const { root } = await mountDock({ dock: { dock_mop_washing: null } });
    expect(labelsOf(root)).toEqual(["Mopp-Trocknung", "Staubentleerung", "Kindersicherung"]);
  });

  it("AC-233: shows a single tile when only one switch exists", async () => {
    const { root } = await mountDock({
      dock: { dock_mop_drying: null, dock_mop_washing: null, dock_dust_emptying: null },
    });
    expect(labelsOf(root)).toEqual(["Kindersicherung"]);
  });

  it("AC-233: puts every tile into its own item of one grid", async () => {
    const { root } = await mountDock();
    const grid = queryAllDeep(root, "section.dock .dock-grid")[0] as HTMLElement;
    const items = [...grid.children].map((item) => [
      item.classList.contains("dock-item"),
      item.querySelectorAll("button.dock-tile").length,
    ]);
    expect(items).toEqual([
      [true, 1],
      [true, 1],
      [true, 1],
      [true, 1],
    ]);
  });

  it.each([
    ["on", "An", "true"],
    ["off", "Aus", "false"],
  ])("AC-233: shows state %s as text %s with aria-checked %s", async (state, text, checked) => {
    const { root } = await mountDock({ dock: { dock_mop_drying: state } });
    const tile = dockTile(root, "dock_mop_drying");
    expect([stateOf(tile), tile?.getAttribute("aria-checked")]).toEqual([text, checked]);
  });

  it("AC-233: makes every tile a native button with the switch role", async () => {
    const { root } = await mountDock();
    const tiles = dockTileEls(root);
    expect(tiles.map((t) => [t.localName, t.getAttribute("type"), t.getAttribute("role")])).toEqual(
      tiles.map(() => ["button", "button", "switch"]),
    );
  });

  it("AC-233: keeps every tile in the Tab order", async () => {
    const { root } = await mountDock();
    const tabindex = dockTileEls(root).map((t) => t.getAttribute("tabindex"));
    expect(tabindex.every((value) => value === null || Number(value) >= 0)).toBe(true);
  });

  it("AC-233: names a tile by its label alone, without the state", async () => {
    const { root } = await mountDock({ dock: { dock_dust_emptying: "on" } });
    expect(groupName(dockTile(root, "dock_dust_emptying") as HTMLElement)).toBe("Staubentleerung");
  });

  it("AC-233: gives each tile exactly one icon hidden from screen readers", async () => {
    const { root } = await mountDock();
    const icons = dockTileEls(root).map((t) =>
      queryAllDeep(t, "svg.icon").map((svg) => svg.getAttribute("aria-hidden")),
    );
    expect(icons).toEqual([["true"], ["true"], ["true"], ["true"]]);
  });

  it.each([
    ["dock_mop_drying", "M7 9c-1.5-1.6 1.5-2.4 0-4M12 9c-1.5-1.6 1.5-2.4 0-4"],
    ["dock_mop_washing", "M12 2.5c2.2 2.6 3.5 4.2 3.5 6a3.5 3.5 0 0 1-7 0c0-1.8 1.3-3.4 3.5-6Z"],
    ["dock_dust_emptying", "M6.5 8h11l1.5 11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z"],
    ["dock_child_lock", "M12 2.5l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10v-6Z"],
  ] as const)("AC-233: draws the icon of %s from the brief", async (role, path) => {
    const { root } = await mountDock();
    const svg = queryAllDeep(dockTile(root, role) as HTMLElement, "svg.icon")[0];
    expect(svg?.innerHTML).toContain(path);
  });
});

describe("locked tiles: entity unavailable (AC-236)", () => {
  it("AC-236: omits a tile whose entity has no state in HA", async () => {
    const { root, update, hass } = await mountDock();
    await update(withoutState(hass, DOCK_IDS.dock_mop_washing));
    expect(labelsOf(root)).toEqual(["Mopp-Trocknung", "Staubentleerung", "Kindersicherung"]);
  });

  it.each(["unavailable", "unknown"])(
    "AC-236: locks a tile whose entity is %s with aria-disabled",
    async (state) => {
      const { root } = await mountDock({ dock: { dock_child_lock: state } });
      const tile = dockTile(root, "dock_child_lock");
      expect([tile?.getAttribute("aria-disabled"), tile?.hasAttribute("disabled")]).toEqual([
        "true",
        false,
      ]);
    },
  );

  it("AC-236: shows Nicht verfügbar instead of An/Aus", async () => {
    const { root } = await mountDock({ dock: { dock_child_lock: "unavailable" } });
    expect(stateOf(dockTile(root, "dock_child_lock"))).toBe("Nicht verfügbar");
  });

  it("AC-236: describes the locked tile with the unavailable text", async () => {
    const { root } = await mountDock({ dock: { dock_child_lock: "unavailable" } });
    const tile = dockTile(root, "dock_child_lock");
    expect(referencedText(tile, "aria-describedby")).toContain("Nicht verfügbar");
  });

  it("AC-236: keeps a locked tile reachable by Tab", async () => {
    const { root } = await mountDock({ dock: { dock_child_lock: "unavailable" } });
    const tabindex = dockTile(root, "dock_child_lock")?.getAttribute("tabindex");
    expect(tabindex === null || Number(tabindex) >= 0).toBe(true);
  });

  it("AC-236: sends nothing when a locked tile is triggered", async () => {
    const { root, card, hass } = await mountDock({ dock: { dock_child_lock: "unavailable" } });
    dockTile(root, "dock_child_lock")?.click();
    await flush(card);
    expect(switchCalls(hass)).toEqual([]);
  });

  it("AC-236: keeps the other tiles operable", async () => {
    const { root } = await mountDock({ dock: { dock_child_lock: "unavailable" } });
    expect(dockTile(root, "dock_mop_drying")?.getAttribute("aria-disabled")).not.toBe("true");
  });

  it("AC-236: unlocks the tile without reload when the entity reports off again", async () => {
    const { root, update, hass } = await mountDock({ dock: { dock_child_lock: "unavailable" } });
    await update(withDockState(hass, "dock_child_lock", "off"));
    expect(dockTile(root, "dock_child_lock")?.getAttribute("aria-disabled")).not.toBe("true");
  });

  it("AC-236: shows Aus again after the entity recovers", async () => {
    const { root, update, hass } = await mountDock({ dock: { dock_child_lock: "unavailable" } });
    await update(withDockState(hass, "dock_child_lock", "off"));
    expect(stateOf(dockTile(root, "dock_child_lock"))).toBe("Aus");
  });
});

describe("locked tiles: robot unavailable (AC-237)", () => {
  it.each(["unavailable", "unknown"])(
    "AC-237: locks all tiles while the vacuum is %s",
    async (state) => {
      const { root } = await mountDock({ vacuum_state: state });
      expect(allLocked(root)).toEqual(["true", "true", "true", "true"]);
    },
  );

  it("AC-237: keeps showing An/Aus from HA while the vacuum is unavailable", async () => {
    const { root } = await mountDock({
      vacuum_state: "unavailable",
      dock: { dock_mop_drying: "on", dock_mop_washing: "off" },
    });
    expect([
      stateOf(dockTile(root, "dock_mop_drying")),
      stateOf(dockTile(root, "dock_mop_washing")),
    ]).toEqual(["An", "Aus"]);
  });

  it("AC-237: shows one hint Roboter nicht verfügbar below the heading", async () => {
    const { root } = await mountDock({ vacuum_state: "unavailable" });
    const section = dockSection(root) as HTMLElement;
    const notes = queryAllDeep(section, "p.dock-note");
    const heading = queryAllDeep(section, "h3")[0] as HTMLElement;
    const grid = queryAllDeep(section, ".dock-grid")[0] as HTMLElement;
    const follows = (a: Element, b: Element | undefined) =>
      Boolean(b && a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect([
      notes.map((n) => deepText(n)),
      follows(heading, notes[0]),
      follows(notes[0] as Element, grid),
    ]).toEqual([["Roboter nicht verfügbar"], true, true]);
  });

  it("AC-237: points the section to the hint with aria-describedby", async () => {
    const { root } = await mountDock({ vacuum_state: "unavailable" });
    expect(referencedText(dockSection(root), "aria-describedby")).toContain(
      "Roboter nicht verfügbar",
    );
  });

  it("AC-237: shows no hint while the vacuum is reachable", async () => {
    const { root } = await mountDock();
    expect(queryAllDeep(root, "p.dock-note")).toEqual([]);
  });

  it("AC-237: sends nothing while the vacuum is unavailable", async () => {
    const { root, card, hass } = await mountDock({ vacuum_state: "unavailable" });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(switchCalls(hass)).toEqual([]);
  });

  it("AC-237: locks the tiles when the vacuum becomes unavailable", async () => {
    const { root, update, hass } = await mountDock();
    await update(withVacuumState(hass, "unavailable"));
    expect(allLocked(root)).toEqual(["true", "true", "true", "true"]);
  });

  it("AC-237: unlocks the tiles without reload when the vacuum reports docked again", async () => {
    const { root, update, hass } = await mountDock({ vacuum_state: "unavailable" });
    await update(withVacuumState(hass, "docked"));
    expect([allLocked(root).includes("true"), queryAllDeep(root, "p.dock-note").length]).toEqual([
      false,
      0,
    ]);
  });

  it("AC-237: treats a missing vacuum entity like an unavailable one", async () => {
    const { root, update, hass } = await mountDock();
    await update(withoutState(hass, "vacuum.robert"));
    expect(allLocked(root)).toEqual(["true", "true", "true", "true"]);
  });

  it("AC-237: shows the robot hint when the vacuum entity is missing", async () => {
    const { root, update, hass } = await mountDock();
    await update(withoutState(hass, "vacuum.robert"));
    expect(textOf(root, "section.dock p.dock-note")).toBe("Roboter nicht verfügbar");
  });
});

describe("no run lock (AC-239)", () => {
  it.each(["cleaning", "paused", "returning", "docked"])(
    "AC-239: leaves the tiles operable while the vacuum is %s",
    async (state) => {
      const { root } = await mountDock({ vacuum_state: state });
      expect(allLocked(root)).toEqual([null, null, null, null]);
    },
  );

  it.each(["cleaning", "paused", "returning"])(
    "AC-239: switches a tile while the vacuum is %s",
    async (state) => {
      const { root, card, hass } = await mountDock({ vacuum_state: state });
      dockTile(root, "dock_mop_washing")?.click();
      await flush(card);
      expect(switchCalls(hass)).toEqual([["turn_on", DOCK_IDS.dock_mop_washing]]);
    },
  );
});

describe("structure for the visual check (AC-240)", () => {
  it("AC-240: gives a live region to the section, empty at first", async () => {
    const { root } = await mountDock();
    const live = queryAllDeep(root, "section.dock .dock-live")[0];
    expect([live?.getAttribute("aria-live"), live ? deepText(live) : null]).toEqual(["polite", ""]);
  });

  it("AC-240: shows no error message before any failure", async () => {
    const { root } = await mountDock();
    expect(queryAllDeep(root, "p.dock-error")).toEqual([]);
  });
});

describe("re-rendering (AC-234, AC-232)", () => {
  it("AC-234: follows a change of a dock switch from outside", async () => {
    const { root, update, hass } = await mountDock();
    await update(withDockState(hass, "dock_dust_emptying", "on"));
    expect(dockTile(root, "dock_dust_emptying")?.getAttribute("aria-checked")).toBe("true");
  });

  it("AC-232: does not render again when an unrelated entity changes", async () => {
    const { card, update, hass } = await mountDock();
    const render = vi.spyOn(card as unknown as { render: () => unknown }, "render");
    await update({
      ...hass,
      states: {
        ...hass.states,
        "sensor.somewhere_else": { entity_id: "sensor.somewhere_else", state: "1", attributes: {} },
      },
    });
    expect(render).not.toHaveBeenCalled();
  });
});

describe("override from the configuration (AC-238)", () => {
  const override = { entities: { dock_child_lock: "switch.custom_lock" } };

  const options = { extraStates: { "switch.custom_lock": "on" } };

  it("AC-238: shows the tile of an override with the state of the override entity", async () => {
    // The detected child lock is off, the override entity is on.
    const { root } = await mountDock(options, override);
    expect(dockTile(root, "dock_child_lock")?.getAttribute("aria-checked")).toBe("true");
  });

  it("AC-238: shows one tile per role when an override replaces the detected entity", async () => {
    const { root } = await mountDock(options, override);
    expect(labelsOf(root)).toEqual(DOCK_ORDER.map((role) => DOCK_LABELS[role]));
  });

  it("AC-238: switches the override entity, not the detected one", async () => {
    const { root, card, hass } = await mountDock(options, override);
    dockTile(root, "dock_child_lock")?.click();
    await flush(card);
    expect(switchCalls(hass)).toEqual([["turn_off", "switch.custom_lock"]]);
  });

  it("AC-238: omits the tile when the override entity has no state in HA", async () => {
    const { root } = await mountDock({}, override);
    expect(labelsOf(root)).toEqual(["Mopp-Trocknung", "Moppwäsche", "Staubentleerung"]);
  });
});

describe("all roles keep their own entity (AC-233)", () => {
  it.each(DOCK_ORDER)("AC-233: %s switches only its own entity", async (role: DockRole) => {
    const { root, card, hass } = await mountDock();
    dockTile(root, role)?.click();
    await flush(card);
    expect(switchCalls(hass)).toEqual([["turn_on", DOCK_IDS[role]]]);
  });
});
