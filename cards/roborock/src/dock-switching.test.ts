import { afterEach, describe, expect, it } from "vitest";
import { deferred } from "./controls-fixtures";
import {
  DOCK_IDS,
  dockErrorOf,
  dockLive,
  dockTile,
  flush,
  mountDock,
  referencedText,
  switchCalls,
  withDockState,
} from "./dock-fixtures";
import "./index";
import { deepText, queryAllDeep } from "./test-dom";

/*
 * Switching a dock tile in the card (increment 17f, v0.4.1; AC-234, AC-235, AC-238, A-7; ADR 0006 Y-3;
 * design brief docs/design/roborock-card-v0.4.1-dock-vorgabe.md). Contract (selectors as in
 * dock-section.test.ts), plus:
 * - A tap on `button.dock-tile` calls `callSwitch(hass, entity_id, state === "off")` once through the
 *   `DockSwitcher` (private card field `dockSwitcher`), i.e. `switch.turn_on` / `switch.turn_off` with
 *   `{ entity_id }`, no dialog. The card calls `dockSwitcher.sync({ connected: hass.connected })` on every
 *   hass update and `dockSwitcher.reset()` in `setConfig` (also when the entity does not change).
 * - No optimistic state: `aria-checked` and the state text follow only the next hass update.
 * - Pending: `aria-busy="true"` on that tile (no `aria-disabled`), absent otherwise; further taps send nothing.
 * - Failure: `p.dock-error` in the same `.dock-item` below the tile (i18n `dock_failed`, de "Konnte nicht
 *   geschaltet werden"), the tile points to it with `aria-describedby`; the always present
 *   `div.dock-live[aria-live=polite]` of the section carries the same text once; the message and the live
 *   text disappear when the tile is operated again; no retry.
 */

afterEach(() => {
  localStorage.clear();
  document.body.innerHTML = "";
});

const MESSAGE = "Konnte nicht geschaltet werden";
const busy = (tile: HTMLElement | undefined): string | null =>
  tile?.getAttribute("aria-busy") ?? null;

describe("one call per tap (AC-234)", () => {
  it("AC-234: turns an off switch on with exactly one call", async () => {
    const { root, card, hass } = await mountDock({ dock: { dock_mop_drying: "off" } });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(switchCalls(hass)).toEqual([["turn_on", DOCK_IDS.dock_mop_drying]]);
  });

  it("AC-234: turns an on switch off with exactly one call", async () => {
    const { root, card, hass } = await mountDock({ dock: { dock_child_lock: "on" } });
    dockTile(root, "dock_child_lock")?.click();
    await flush(card);
    expect(switchCalls(hass)).toEqual([["turn_off", DOCK_IDS.dock_child_lock]]);
  });

  it("AC-234: asks for no confirmation before switching the child lock", async () => {
    const { root, card, hass } = await mountDock();
    dockTile(root, "dock_child_lock")?.click();
    await flush(card);
    expect([queryAllDeep(root, "dialog").length, switchCalls(hass).length]).toEqual([0, 1]);
  });

  it("AC-234: calls no other service than the switch", async () => {
    const { root, card, hass } = await mountDock();
    const before = hass.callService.mock.calls.length;
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    const added = hass.callService.mock.calls.slice(before).map((c) => `${c[0]}.${c[1]}`);
    expect(added).toEqual(["switch.turn_on"]);
  });
});

describe("no optimistic state (AC-234, A-7)", () => {
  it("AC-234: keeps the old state while the call is pending", async () => {
    const answer = deferred();
    const { root, card } = await mountDock({ switchCall: () => answer.promise });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(dockTile(root, "dock_mop_drying")?.getAttribute("aria-checked")).toBe("false");
  });

  it("AC-234: keeps the old state after a successful call until HA reports the new one", async () => {
    const { root, card } = await mountDock();
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(dockTile(root, "dock_mop_drying")?.getAttribute("aria-checked")).toBe("false");
  });

  it("AC-234: follows the state once HA reports it", async () => {
    const { root, card, update, hass } = await mountDock();
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    await update(withDockState(hass, "dock_mop_drying", "on"));
    expect(dockTile(root, "dock_mop_drying")?.getAttribute("aria-checked")).toBe("true");
  });
});

describe("pending state (AC-234)", () => {
  it("AC-234: marks the tile busy while the call runs", async () => {
    const answer = deferred();
    const { root, card } = await mountDock({ switchCall: () => answer.promise });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(busy(dockTile(root, "dock_mop_drying"))).toBe("true");
  });

  it("AC-234: ignores a second tap on the busy tile", async () => {
    const answer = deferred();
    const { root, card, hass } = await mountDock({ switchCall: () => answer.promise });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    dockTile(root, "dock_mop_drying")?.click();
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(switchCalls(hass).length).toBe(1);
  });

  it("AC-234: does not lock the busy tile with aria-disabled", async () => {
    const answer = deferred();
    const { root, card } = await mountDock({ switchCall: () => answer.promise });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(dockTile(root, "dock_mop_drying")?.getAttribute("aria-disabled")).toBeNull();
  });

  it("AC-234: leaves the other tiles idle and operable", async () => {
    const answer = deferred();
    const { root, card, hass } = await mountDock({ switchCall: () => answer.promise });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    dockTile(root, "dock_child_lock")?.click();
    await flush(card);
    expect([busy(dockTile(root, "dock_mop_washing")), switchCalls(hass).map((c) => c[1])]).toEqual([
      null,
      [DOCK_IDS.dock_mop_drying, DOCK_IDS.dock_child_lock],
    ]);
  });

  it("AC-234: clears the busy mark when the call is answered", async () => {
    const answer = deferred();
    const { root, card } = await mountDock({ switchCall: () => answer.promise });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    answer.resolve({ context: {} });
    await flush(card);
    expect(busy(dockTile(root, "dock_mop_drying"))).toBeNull();
  });

  it("AC-234: accepts a new tap after the answer", async () => {
    const { root, card, hass } = await mountDock();
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(switchCalls(hass).length).toBe(2);
  });
});

describe("failed call (AC-235)", () => {
  const failing = () => ({ switchCall: () => Promise.reject(new Error("offline")) });

  it("AC-235: shows the message below the failed tile", async () => {
    const { root, card } = await mountDock(failing());
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    const error = dockErrorOf(dockTile(root, "dock_mop_washing"));
    expect(error ? deepText(error) : null).toBe(MESSAGE);
  });

  it("AC-235: places the message after the tile in the same item", async () => {
    const { root, card } = await mountDock(failing());
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    const tile = dockTile(root, "dock_mop_washing");
    const error = dockErrorOf(tile);
    const after = Boolean(
      error && (tile?.compareDocumentPosition(error) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(after).toBe(true);
  });

  it("AC-235: assigns the message to the tile with aria-describedby", async () => {
    const { root, card } = await mountDock(failing());
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    expect(referencedText(dockTile(root, "dock_mop_washing"), "aria-describedby")).toContain(
      MESSAGE,
    );
  });

  it("AC-235: shows the message at the failed tile only", async () => {
    const { root, card } = await mountDock(failing());
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    expect(queryAllDeep(root, "p.dock-error").length).toBe(1);
  });

  it("AC-235: announces the message once through the polite live region", async () => {
    const { root, card } = await mountDock(failing());
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    const live = dockLive(root);
    expect([live?.getAttribute("aria-live"), live ? deepText(live) : null]).toEqual([
      "polite",
      MESSAGE,
    ]);
  });

  it("AC-235: keeps the same live region element when the message appears", async () => {
    const { root, card } = await mountDock(failing());
    const before = dockLive(root);
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    expect(dockLive(root)).toBe(before);
  });

  it("AC-235: does not make the visible message a live region itself", async () => {
    const { root, card } = await mountDock(failing());
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    const error = dockErrorOf(dockTile(root, "dock_mop_washing"));
    expect([error?.getAttribute("aria-live"), error?.getAttribute("role")]).toEqual([null, null]);
  });

  it("AC-235: announces the message only once across later renders", async () => {
    const { root, card, update, hass } = await mountDock(failing());
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    await update(withDockState(hass, "dock_child_lock", "on"));
    const live = dockLive(root);
    expect(live ? deepText(live) : null).toBe(MESSAGE);
  });

  it("AC-235: shows the HA state on the failed tile", async () => {
    const { root, card } = await mountDock({
      ...failing(),
      dock: { dock_mop_washing: "on" },
    });
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    expect(dockTile(root, "dock_mop_washing")?.getAttribute("aria-checked")).toBe("true");
  });

  it("AC-235: clears the busy mark after the failure", async () => {
    const { root, card } = await mountDock(failing());
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    expect(busy(dockTile(root, "dock_mop_washing"))).toBeNull();
  });

  it("AC-235: does not retry the call", async () => {
    const { root, card, hass } = await mountDock(failing());
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    await new Promise((resolve) => setTimeout(resolve, 50));
    await flush(card);
    expect(switchCalls(hass).length).toBe(1);
  });

  it("AC-235: removes the message while the tile is operated again", async () => {
    let attempt = 0;
    const second = deferred();
    const { root, card } = await mountDock({
      switchCall: () => (attempt++ === 0 ? Promise.reject(new Error("offline")) : second.promise),
    });
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    expect(queryAllDeep(root, "p.dock-error")).toEqual([]);
  });

  it("AC-235: empties the live region when the tile is operated again", async () => {
    let attempt = 0;
    const second = deferred();
    const { root, card } = await mountDock({
      switchCall: () => (attempt++ === 0 ? Promise.reject(new Error("offline")) : second.promise),
    });
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    const live = dockLive(root);
    expect(live ? deepText(live) : null).toBe("");
  });

  it("AC-235: shows no message after a successful call", async () => {
    const { root, card } = await mountDock();
    dockTile(root, "dock_mop_washing")?.click();
    await flush(card);
    expect(queryAllDeep(root, "p.dock-error")).toEqual([]);
  });
});

describe("reset and connection (AC-234, AC-235, A-7)", () => {
  const override = { entities: { dock_mop_drying: "switch.custom_dry" } };

  it("AC-235: shows no late error at the new entity after the configuration changed", async () => {
    const answer = deferred();
    const { root, card } = await mountDock({
      switchCall: () => answer.promise,
      extraStates: { "switch.custom_dry": "off" },
    });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    card.setConfig({
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      cleaning_mode_helper: "input_select.robert_standardmodus",
      ...override,
    });
    await flush(card);
    answer.reject(new Error("late"));
    await flush(card);
    expect(queryAllDeep(root, "p.dock-error")).toEqual([]);
  });

  it("AC-234: drops the busy mark when the configuration changed", async () => {
    const answer = deferred();
    const { root, card } = await mountDock({
      switchCall: () => answer.promise,
      extraStates: { "switch.custom_dry": "off" },
    });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    card.setConfig({
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      cleaning_mode_helper: "input_select.robert_standardmodus",
      ...override,
    });
    await flush(card);
    expect(busy(dockTile(root, "dock_mop_drying"))).toBeNull();
  });

  it("AC-234: switches the new entity after the configuration changed", async () => {
    const answer = deferred();
    const { root, card, hass } = await mountDock({
      switchCall: () => answer.promise,
      extraStates: { "switch.custom_dry": "off" },
    });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    card.setConfig({
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      cleaning_mode_helper: "input_select.robert_standardmodus",
      ...override,
    });
    await flush(card);
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(switchCalls(hass).map((c) => c[1])).toEqual([
      DOCK_IDS.dock_mop_drying,
      "switch.custom_dry",
    ]);
  });

  it("AC-234: sends nothing while the connection to HA is lost", async () => {
    const { root, card, update, hass } = await mountDock();
    await update({ ...hass, connected: false });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(switchCalls(hass)).toEqual([]);
  });

  it("AC-234: switches again when the connection is back", async () => {
    const { root, card, update, hass } = await mountDock();
    await update({ ...hass, connected: false });
    await update({ ...hass, connected: true });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(switchCalls(hass).length).toBe(1);
  });

  it("AC-235: shows no message for a tap that was dropped because of the lost connection", async () => {
    const { root, card, update, hass } = await mountDock();
    await update({ ...hass, connected: false });
    dockTile(root, "dock_mop_drying")?.click();
    await flush(card);
    expect(queryAllDeep(root, "p.dock-error")).toEqual([]);
  });
});
