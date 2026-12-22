import { render } from "lit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ControlsHass, deferred, describeCall, withVacuumState } from "./controls-fixtures";
import type { MapSelectModel } from "./core/map-select";
import { translator } from "./i18n";
import { type MapBarState, renderMapBar } from "./ui/map-select-view";
import "./index";
import {
  hassForMapSelect,
  IMG_GROUND,
  IMG_UPPER,
  ROOM_ID,
  SELECT_ID,
  withCurrentRoom,
  withSelectedMap,
} from "./map-select-fixtures";
import { deepText, filledAlerts, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * DOM contract assumed by these tests (no mock-up for the map select exists yet; the ui-designer may
 * refine the look, not the contract): a native <select> inside an element `.map-select`, labelled
 * with the text "Karte"/"Map"; the options are the map names. A hint element is linked to the select
 * via aria-describedby. Current room: a row with the label "Aktueller Raum"/"Current room".
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];

const mapSelect = (root: ParentNode): HTMLSelectElement | undefined =>
  queryAllDeep(root, ".map-select select")[0] as HTMLSelectElement | undefined;
const mapImg = (root: ParentNode): HTMLImageElement | undefined =>
  queryAllDeep(root, ".map img")[0] as HTMLImageElement | undefined;
const isDisabled = (el: Element | undefined): boolean =>
  el !== undefined && (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true");
const isBusy = (el: Element | undefined): boolean => el?.getAttribute("aria-busy") === "true";

/** Accessible name from aria-label, aria-labelledby or an associated <label>. */
function nameOf(root: ParentNode, el: Element): string {
  const direct = el.getAttribute("aria-label");
  if (direct) return direct;
  const labelledby = el.getAttribute("aria-labelledby");
  if (labelledby) {
    return labelledby
      .split(/\s+/)
      .map((id) => deepText(queryAllDeep(root, `[id="${id}"]`)[0] ?? el))
      .join(" ");
  }
  const id = el.getAttribute("id");
  const label =
    (id ? queryAllDeep(root, `label[for="${id}"]`)[0] : undefined) ?? el.closest("label");
  return label?.textContent?.trim() ?? "";
}

/** Text of the element that the select points to via aria-describedby. */
function describedText(root: ParentNode, el: Element): string {
  const ids = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
  return ids
    .map((id) => {
      const target = queryAllDeep(root, `[id="${id}"]`)[0];
      return target ? deepText(target) : "";
    })
    .join(" ")
    .trim();
}

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

/** The user picks an option in the select (the change event of a native select). */
async function choose(card: CardRef, select: HTMLSelectElement | undefined, option: string) {
  if (!select) throw new Error("test: map select not found");
  select.value = option;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  await flush(card);
}

const calls = (hass: ControlsHass) => hass.callService.mock.calls.map((c) => describeCall(c));

describe("map select: display (AC-28)", () => {
  it("AC-28: lists the map names as options in order", async () => {
    const { root } = await mountCard(hassForMapSelect());
    const options = [...(mapSelect(root)?.options ?? [])].map((o) => o.value);
    expect(options).toEqual(["Erdgeschoss", "Obergeschoss"]);
  });

  it("AC-28: shows the current map as the selected option", async () => {
    const { root } = await mountCard(hassForMapSelect({ selected: "Obergeschoss" }));
    expect(mapSelect(root)?.value).toBe("Obergeschoss");
  });

  it("AC-22: gives the select a German accessible name mentioning the map", async () => {
    const { root } = await mountCard(hassForMapSelect());
    const select = mapSelect(root);
    expect(select ? nameOf(root, select) : "").toMatch(/karte/i);
  });

  it("AC-22: localizes the accessible name to English", async () => {
    const { root } = await mountCard(hassForMapSelect({ language: "en" }));
    const select = mapSelect(root);
    expect(select ? nameOf(root, select) : "").toMatch(/map/i);
  });

  it.each(["unknown", "unavailable"])(
    "AC-110: shows a disabled, selected placeholder option with the text '–' first when the select state is '%s'",
    async (state) => {
      const { root } = await mountCard(hassForMapSelect({ selected: state }));
      const first = mapSelect(root)?.options[0];
      expect([first?.value, first?.disabled, first?.selected, first?.textContent?.trim()]).toEqual([
        "",
        true,
        true,
        "–",
      ]);
    },
  );

  it("AC-28: shows no placeholder option when the current map is known", async () => {
    const { root } = await mountCard(hassForMapSelect({ selected: "Erdgeschoss" }));
    expect([...(mapSelect(root)?.options ?? [])].some((o) => o.value === "")).toBe(false);
  });

  it("AC-28: removes the placeholder once the select state is a known map", async () => {
    const hass = hassForMapSelect({ selected: "unknown" });
    const m = await mountCard(hass);
    await m.update(withSelectedMap(hass, "Obergeschoss"));
    expect([...(mapSelect(m.root)?.options ?? [])].map((o) => o.value)).toEqual([
      "Erdgeschoss",
      "Obergeschoss",
    ]);
  });

  it("AC-28: shows no selector when the select offers only one map", async () => {
    const { root } = await mountCard(hassForMapSelect({ options: ["Erdgeschoss"] }));
    expect(mapSelect(root)).toBeUndefined();
  });

  it("AC-18: shows no selector when the select entity does not exist and the card still works", async () => {
    const { root } = await mountCard(hassForMapSelect({ selected: null }));
    expect([mapSelect(root), mapImg(root) !== undefined]).toEqual([undefined, true]);
  });

  it("AC-28: follows the select state when it changes in hass", async () => {
    const hass = hassForMapSelect();
    const m = await mountCard(hass);
    await m.update(withSelectedMap(hass, "Obergeschoss"));
    expect(mapSelect(m.root)?.value).toBe("Obergeschoss");
  });
});

describe("map select: choosing a map (AC-28)", () => {
  it("AC-28: calls select.select_option for the select entity with the chosen option", async () => {
    const hass = hassForMapSelect();
    const { card, root } = await mountCard(hass);
    await choose(card, mapSelect(root), "Obergeschoss");
    const [call] = calls(hass);
    expect([
      call?.domain,
      call?.service,
      call?.rest.includes(`"entity_id":"${SELECT_ID}"`),
      call?.rest.includes('"option":"Obergeschoss"'),
    ]).toEqual(["select", "select_option", true, true]);
  });

  it("AC-28: calls exactly one service for one choice", async () => {
    const hass = hassForMapSelect();
    const { card, root } = await mountCard(hass);
    await choose(card, mapSelect(root), "Obergeschoss");
    expect(hass.callService).toHaveBeenCalledTimes(1);
  });

  it("AC-28: shows the image of the new map after the select state changed", async () => {
    const hass = hassForMapSelect();
    const m = await mountCard(hass);
    await choose(m.card, mapSelect(m.root), "Obergeschoss");
    await m.update(withSelectedMap(hass, "Obergeschoss"));
    expect(mapImg(m.root)?.getAttribute("src")).toContain(IMG_UPPER);
  });
});

describe("map select: waiting state (AC-28, like action-runner)", () => {
  async function waiting() {
    const call = deferred();
    const hass = hassForMapSelect({ callService: () => call.promise });
    const m = await mountCard(hass);
    await choose(m.card, mapSelect(m.root), "Obergeschoss");
    return { ...m, hass, call };
  }

  it("shows a busy indication while the service call is pending", async () => {
    const { root } = await waiting();
    expect(isBusy(mapSelect(root))).toBe(true);
  });

  it("calls the service only once when a second choice is made while waiting", async () => {
    const { card, root, hass } = await waiting();
    await choose(card, mapSelect(root), "Erdgeschoss");
    expect(hass.callService).toHaveBeenCalledTimes(1);
  });

  it("shows the actually selected map again when a second choice is discarded while waiting", async () => {
    const call = deferred();
    const hass = hassForMapSelect({
      options: ["Erdgeschoss", "Obergeschoss", "Keller"],
      callService: () => call.promise,
    });
    const { card, root } = await mountCard(hass);
    await choose(card, mapSelect(root), "Obergeschoss");
    await choose(card, mapSelect(root), "Keller");
    expect(mapSelect(root)?.value).toBe("Erdgeschoss");
  });

  it("ends the waiting state when the select state changes", async () => {
    const { update, root, hass } = await waiting();
    await update(withSelectedMap(hass, "Obergeschoss"));
    expect(isBusy(mapSelect(root))).toBe(false);
  });

  it("keeps the select operable after the state change", async () => {
    const { update, root, hass } = await waiting();
    await update(withSelectedMap(hass, "Obergeschoss"));
    expect(isDisabled(mapSelect(root))).toBe(false);
  });
});

describe("map select: failed call (AC-19, AC-90)", () => {
  async function failing() {
    const hass = hassForMapSelect({ callService: () => Promise.reject(new Error("offline")) });
    const m = await mountCard(hass);
    await choose(m.card, mapSelect(m.root), "Obergeschoss");
    return { ...m, hass };
  }

  it("AC-19: shows an alert that names the failed map change", async () => {
    const { root } = await failing();
    expect(
      filledAlerts(root)
        .map((a) => deepText(a))
        .join(" "),
    ).toMatch(/karte.*fehlgeschlagen|fehlgeschlagen.*karte/i);
  });

  it("AC-19: ends the waiting state after the failure", async () => {
    const { root } = await failing();
    expect(isBusy(mapSelect(root))).toBe(false);
  });

  it("AC-19: keeps the select operable so the choice can be repeated", async () => {
    const { root } = await failing();
    expect(isDisabled(mapSelect(root))).toBe(false);
  });

  it("AC-19: keeps showing the previous map after the failure", async () => {
    const { root } = await failing();
    expect(mapImg(root)?.getAttribute("src")).toContain(IMG_GROUND);
  });

  it("AC-19: shows the English failure text when hass.language is en", async () => {
    const hass = hassForMapSelect({
      language: "en",
      callService: () => Promise.reject(new Error("offline")),
    });
    const m = await mountCard(hass);
    await choose(m.card, mapSelect(m.root), "Obergeschoss");
    expect(
      filledAlerts(m.root)
        .map((a) => deepText(a))
        .join(" "),
    ).toMatch(/failed/i);
  });
});

describe("map select: time limit without feedback (AC-90)", () => {
  async function silent(language = "de") {
    const hass = hassForMapSelect({ language, callService: () => new Promise(() => {}) });
    const m = await mountCard(hass);
    await choose(m.card, mapSelect(m.root), "Obergeschoss");
    return m;
  }

  it("AC-90: still waits just before 20 seconds without an alert text", async () => {
    const { card, root } = await silent();
    await vi.advanceTimersByTimeAsync(19_999);
    await settle(card);
    expect([isBusy(mapSelect(root)), filledAlerts(root).length]).toEqual([true, 0]);
  });

  it("AC-90: shows the German no-response hint and ends the wait after 20 seconds", async () => {
    const { card, root } = await silent();
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(card);
    expect([
      isBusy(mapSelect(root)),
      filledAlerts(root)
        .map((a) => deepText(a))
        .join(" "),
    ]).toEqual([false, expect.stringMatching(/keine rückmeldung vom gerät/i)]);
  });

  it("AC-90: shows the English no-response hint after 20 seconds", async () => {
    const { card, root } = await silent("en");
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(card);
    expect(
      filledAlerts(root)
        .map((a) => deepText(a))
        .join(" "),
    ).toMatch(/no response/i);
  });

  it("AC-90: makes the select operable again after 20 seconds", async () => {
    const { card, root } = await silent();
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(card);
    expect(isDisabled(mapSelect(root))).toBe(false);
  });

  it("AC-90: shows no hint when the select state changes before the limit", async () => {
    const hass = hassForMapSelect({ callService: () => new Promise(() => {}) });
    const m = await mountCard(hass);
    await choose(m.card, mapSelect(m.root), "Obergeschoss");
    await vi.advanceTimersByTimeAsync(10_000);
    await m.update(withSelectedMap(hass, "Obergeschoss"));
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(m.card);
    expect(filledAlerts(m.root)).toHaveLength(0);
  });
});

describe("map select: select unavailable (AC-110)", () => {
  const unavailable = (extra: Parameters<typeof hassForMapSelect>[0] = {}) =>
    hassForMapSelect({ selected: "unavailable", ...extra });

  it.each(["unavailable", "unknown"])(
    "AC-110: disables the picker when the select state is '%s'",
    async (state) => {
      const { root } = await mountCard(hassForMapSelect({ selected: state }));
      expect(isDisabled(mapSelect(root))).toBe(true);
    },
  );

  it.each([
    ["missing options", null],
    ["an empty option list", []],
  ])("AC-110: shows a disabled picker with %s", async (_label, options) => {
    const { root } = await mountCard(unavailable({ options }));
    const first = mapSelect(root);
    expect([
      isDisabled(first),
      first?.options[0]?.textContent?.trim(),
      first?.options[0]?.selected,
      first?.value,
    ]).toEqual([true, "–", true, ""]);
  });

  it("AC-110: explains the state with a German hint linked via aria-describedby", async () => {
    const { root } = await mountCard(unavailable());
    const select = mapSelect(root);
    expect(select ? describedText(root, select) : "").toMatch(/kartenauswahl nicht verfügbar/i);
  });

  it("AC-110: explains the state in English when hass.language is en", async () => {
    const { root } = await mountCard(unavailable({ language: "en" }));
    const select = mapSelect(root);
    expect(select ? describedText(root, select) : "").toMatch(/map selection unavailable/i);
  });

  it("AC-110: does not announce the hint as an alert", async () => {
    const { root } = await mountCard(unavailable());
    expect(filledAlerts(root)).toHaveLength(0);
  });

  it("AC-110: does not call a service when a choice is made on the unavailable picker", async () => {
    const hass = unavailable();
    const { card, root } = await mountCard(hass);
    await choose(card, mapSelect(root), "");
    await choose(card, mapSelect(root), "Erdgeschoss");
    expect(hass.callService).not.toHaveBeenCalled();
  });

  it("AC-110: does not start a pending state when a choice is made on the unavailable picker", async () => {
    const hass = unavailable();
    const { card, root } = await mountCard(hass);
    const select = mapSelect(root);
    if (select) select.disabled = false;
    await choose(card, select, "Erdgeschoss");
    expect(isBusy(mapSelect(root))).toBe(false);
  });

  it("AC-110: shows no picker when the unavailable select offers exactly one option", async () => {
    const { root } = await mountCard(unavailable({ options: ["Erdgeschoss"] }));
    expect(mapSelect(root)).toBeUndefined();
  });

  it("AC-110: shows no picker when the select entity was not found", async () => {
    const { root } = await mountCard(hassForMapSelect({ selected: null }));
    expect(mapSelect(root)).toBeUndefined();
  });

  it("AC-110: shows no unavailable hint while the select has a known map", async () => {
    const { root } = await mountCard(hassForMapSelect({ selected: "Erdgeschoss" }));
    expect(deepText(root)).not.toMatch(/kartenauswahl nicht verfügbar/i);
  });

  it("AC-110: links both hints when the lock and the unavailable select meet", async () => {
    const { root } = await mountCard(unavailable({ vacuum_state: "cleaning" }));
    const select = mapSelect(root);
    const text = select ? describedText(root, select) : "";
    expect([isDisabled(select), /reinigung/i.test(text), /nicht verfügbar/i.test(text)]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("AC-110: points aria-describedby only at existing elements", async () => {
    const { root } = await mountCard(unavailable({ vacuum_state: "cleaning" }));
    const ids = (mapSelect(root)?.getAttribute("aria-describedby") ?? "").split(/\s+/);
    expect(ids.every((id) => queryAllDeep(root, `[id="${id}"]`).length === 1)).toBe(true);
  });

  it("AC-110: makes the picker operable again when the select becomes available", async () => {
    const hass = unavailable();
    const m = await mountCard(hass);
    await m.update(withSelectedMap(hass, "Obergeschoss"));
    const select = mapSelect(m.root);
    expect([isDisabled(select), select ? describedText(m.root, select) : "missing"]).toEqual([
      false,
      "",
    ]);
  });

  it("AC-110: shows the picker when the select becomes unavailable later", async () => {
    const hass = hassForMapSelect();
    const m = await mountCard(hass);
    await m.update(withSelectedMap(hass, "unavailable"));
    expect(isDisabled(mapSelect(m.root))).toBe(true);
  });
});

describe("map select: lock while a job runs (AC-29, v0.2.5)", () => {
  it.each(["paused", "returning"])(
    "AC-29: disables the select while the vacuum is %s",
    async (state) => {
      const { root } = await mountCard(hassForMapSelect({ vacuum_state: state }));
      expect(isDisabled(mapSelect(root))).toBe(true);
    },
  );

  it.each(["paused", "returning"])(
    "AC-29: explains the lock with the hint while the vacuum is %s",
    async (state) => {
      const { root } = await mountCard(hassForMapSelect({ vacuum_state: state }));
      const select = mapSelect(root);
      expect(select ? describedText(root, select) : "").toMatch(/während der reinigung gesperrt/i);
    },
  );

  it("AC-29: does not call a service when a choice is made while paused", async () => {
    const hass = hassForMapSelect({ vacuum_state: "paused" });
    const { card, root } = await mountCard(hass);
    await choose(card, mapSelect(root), "Obergeschoss");
    expect(hass.callService).not.toHaveBeenCalled();
  });

  it("AC-29: keeps the select disabled when the vacuum starts cleaning while a change is pending", async () => {
    const call = deferred();
    const hass = hassForMapSelect({ callService: () => call.promise });
    const m = await mountCard(hass);
    await choose(m.card, mapSelect(m.root), "Obergeschoss");
    await m.update(withVacuumState(hass, "cleaning"));
    expect([isBusy(mapSelect(m.root)), isDisabled(mapSelect(m.root))]).toEqual([true, true]);
  });

  it("AC-110: keeps the select disabled when it becomes unavailable while a change is pending", async () => {
    const call = deferred();
    const hass = hassForMapSelect({ callService: () => call.promise });
    const m = await mountCard(hass);
    await choose(m.card, mapSelect(m.root), "Obergeschoss");
    await m.update(withSelectedMap(hass, "unavailable"));
    expect(isDisabled(mapSelect(m.root))).toBe(true);
  });

  it.each(["idle", "error"])(
    "AC-29: keeps the select operable while the vacuum is %s",
    async (state) => {
      const { root } = await mountCard(hassForMapSelect({ vacuum_state: state }));
      expect(isDisabled(mapSelect(root))).toBe(false);
    },
  );

  it("AC-29: does not lock when the vacuum itself is unavailable", async () => {
    const { root } = await mountCard(hassForMapSelect({ vacuum_state: "unavailable" }));
    const select = mapSelect(root);
    expect([isDisabled(select), select ? describedText(root, select) : "missing"]).toEqual([
      false,
      "",
    ]);
  });
});

describe("map select: lock while cleaning (AC-29)", () => {
  it("AC-29: disables the select while the vacuum is cleaning", async () => {
    const { root } = await mountCard(hassForMapSelect({ vacuum_state: "cleaning" }));
    expect(isDisabled(mapSelect(root))).toBe(true);
  });

  it("AC-29: keeps the selector visible with the current map while locked", async () => {
    const { root } = await mountCard(hassForMapSelect({ vacuum_state: "cleaning" }));
    expect(mapSelect(root)?.value).toBe("Erdgeschoss");
  });

  it("AC-29: explains the lock with a German hint linked via aria-describedby", async () => {
    const { root } = await mountCard(hassForMapSelect({ vacuum_state: "cleaning" }));
    const select = mapSelect(root);
    expect(select ? describedText(root, select) : "").toMatch(/reinigung/i);
  });

  it("AC-29: explains the lock in English when hass.language is en", async () => {
    const { root } = await mountCard(
      hassForMapSelect({ vacuum_state: "cleaning", language: "en" }),
    );
    const select = mapSelect(root);
    expect(select ? describedText(root, select) : "").toMatch(/cleaning/i);
  });

  it("AC-29: does not call a service when a choice is made while locked", async () => {
    const hass = hassForMapSelect({ vacuum_state: "cleaning" });
    const { card, root } = await mountCard(hass);
    await choose(card, mapSelect(root), "Obergeschoss");
    expect(hass.callService).not.toHaveBeenCalled();
  });

  it("AC-29: neither disables the select nor shows a hint while docked", async () => {
    const { root } = await mountCard(hassForMapSelect({ vacuum_state: "docked" }));
    const select = mapSelect(root);
    expect([isDisabled(select), select ? describedText(root, select) : "missing"]).toEqual([
      false,
      "",
    ]);
  });

  it("AC-29: unlocks the select when the vacuum stops cleaning", async () => {
    const hass = hassForMapSelect({ vacuum_state: "cleaning" });
    const m = await mountCard(hass);
    await m.update(withVacuumState(hass, "docked"));
    expect(isDisabled(mapSelect(m.root))).toBe(false);
  });

  it("AC-29: locks the select when the vacuum starts cleaning", async () => {
    const hass = hassForMapSelect({ vacuum_state: "docked" });
    const m = await mountCard(hass);
    await m.update(withVacuumState(hass, "cleaning"));
    expect(isDisabled(mapSelect(m.root))).toBe(true);
  });
});

describe("map bar notices: error with lock and unavailable select (AC-110)", () => {
  const model: MapSelectModel = {
    visible: true,
    options: ["Erdgeschoss", "Obergeschoss"],
    current: null,
    locked: true,
    unavailable: true,
  };
  const barState = (extra: Partial<MapBarState>): MapBarState => ({
    room: null,
    select: model,
    pending: null,
    failed: false,
    timedOut: false,
    ambiguous: false,
    idBase: "t",
    ...extra,
  });
  function bar(extra: Partial<MapBarState>): HTMLElement {
    const host = document.createElement("div");
    document.body.append(host);
    render(
      renderMapBar(barState(extra), translator("de"), () => {}),
      host,
    );
    return host;
  }
  const noticeCount = (host: HTMLElement) => host.querySelectorAll(".notice").length;
  const describedIds = (host: HTMLElement) =>
    (host.querySelector("select")?.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .filter(Boolean);

  it.each([
    ["failed", { failed: true }],
    ["timedOut", { timedOut: true }],
  ])("AC-110: keeps the unavailable hint when %s, locked and unavailable meet", (_l, extra) => {
    expect(bar(extra).textContent).toMatch(/kartenauswahl nicht verfügbar/i);
  });

  it.each([
    ["failed", { failed: true }],
    ["timedOut", { timedOut: true }],
  ])("AC-110: shows at most two notices when %s, locked and unavailable meet", (_l, extra) => {
    expect(noticeCount(bar(extra))).toBeLessThanOrEqual(2);
  });

  it.each([
    ["failed", { failed: true }],
    ["timedOut", { timedOut: true }],
  ])("AC-110: points aria-describedby only at existing ids when %s", (_l, extra) => {
    const host = bar(extra);
    const ids = describedIds(host);
    expect(
      ids.length > 0 && ids.every((id) => host.querySelectorAll(`[id="${id}"]`).length === 1),
    ).toBe(true);
  });
});

describe("current room (AC-30)", () => {
  const rowLabel = /aktueller raum/i;

  it("AC-30: shows the room name with its label", async () => {
    const { root } = await mountCard(hassForMapSelect({ room: "Küche" }));
    expect(deepText(root)).toMatch(/aktueller raum.*küche/i);
  });

  it("AC-30: shows the English label when hass.language is en", async () => {
    const { root } = await mountCard(hassForMapSelect({ room: "Küche", language: "en" }));
    expect(deepText(root)).toMatch(/current room.*küche/i);
  });

  it.each(["", "unknown", "unavailable", "none"])(
    "AC-30: hides the area when the sensor state is '%s'",
    async (state) => {
      const { root } = await mountCard(hassForMapSelect({ room: state }));
      expect(deepText(root)).not.toMatch(rowLabel);
    },
  );

  it("AC-30: hides the area when the sensor does not exist", async () => {
    const { root } = await mountCard(hassForMapSelect({ room: null }));
    expect(deepText(root)).not.toMatch(rowLabel);
  });

  it("AC-30: shows the new room when the sensor changes", async () => {
    const hass = hassForMapSelect({ room: "Küche" });
    const m = await mountCard(hass);
    await m.update(withCurrentRoom(hass, "Wohnzimmer"));
    expect(deepText(m.root)).toMatch(/aktueller raum.*wohnzimmer/i);
  });

  it("AC-30: hides the area when the sensor becomes unknown", async () => {
    const hass = hassForMapSelect({ room: "Küche" });
    const m = await mountCard(hass);
    await m.update(withCurrentRoom(hass, "unknown"));
    expect(deepText(m.root)).not.toMatch(rowLabel);
  });

  it("AC-30: shows the area when the sensor gets a value after being unknown", async () => {
    const hass = hassForMapSelect({ room: "unknown" });
    const m = await mountCard(hass);
    await m.update(withCurrentRoom(hass, "Küche"));
    expect(deepText(m.root)).toMatch(/aktueller raum.*küche/i);
  });

  it("AC-30: shows the room independent of the map select (single map)", async () => {
    const { root } = await mountCard(
      hassForMapSelect({ room: "Küche", options: ["Erdgeschoss"], images: "ground" }),
    );
    expect(deepText(root)).toMatch(/aktueller raum.*küche/i);
  });

  it("AC-30: shows the room name via the override current_room", async () => {
    const hass = hassForMapSelect({ room: "Küche" });
    const { root } = await mountCard(hass, { entities: { current_room: ROOM_ID } });
    expect(deepText(root)).toMatch(/küche/i);
  });
});

describe("map image follows the selected map (AC-31)", () => {
  it("AC-31: shows the image of the selected map Erdgeschoss", async () => {
    const { root } = await mountCard(hassForMapSelect({ selected: "Erdgeschoss" }));
    expect(mapImg(root)?.getAttribute("src")).toContain(IMG_GROUND);
  });

  it("AC-31: shows the image of the selected map Obergeschoss", async () => {
    const { root } = await mountCard(hassForMapSelect({ selected: "Obergeschoss" }));
    expect(mapImg(root)?.getAttribute("src")).toContain(IMG_UPPER);
  });

  it("AC-31: switches the image when the selected map changes in hass", async () => {
    const hass = hassForMapSelect({ selected: "Erdgeschoss" });
    const m = await mountCard(hass);
    await m.update(withSelectedMap(hass, "Obergeschoss"));
    expect(mapImg(m.root)?.getAttribute("src")).toContain(IMG_UPPER);
  });

  it("AC-31: keeps the same .map element when the map switches", async () => {
    const hass = hassForMapSelect({ selected: "Erdgeschoss" });
    const m = await mountCard(hass);
    const before = queryAllDeep(m.root, ".map")[0];
    await m.update(withSelectedMap(hass, "Obergeschoss"));
    expect(queryAllDeep(m.root, ".map")[0]).toBe(before);
  });

  it("AC-32: calls no service when the selected map changes in hass (no own position queries)", async () => {
    const hass = hassForMapSelect({ selected: "Erdgeschoss" });
    const m = await mountCard(hass);
    await m.update(withSelectedMap(hass, "Obergeschoss"));
    expect(hass.callService).not.toHaveBeenCalled();
  });

  it("AC-31: shows no ambiguity hint when the map name matches", async () => {
    const { root } = await mountCard(hassForMapSelect({ selected: "Obergeschoss" }));
    expect(deepText(root)).not.toMatch(/nicht eindeutig/i);
  });

  it("AC-31: shows the first image with a German hint when no image matches the selected map", async () => {
    const { root } = await mountCard(hassForMapSelect({ selected: "Keller" }));
    expect([mapImg(root)?.getAttribute("src")?.includes(IMG_GROUND), deepText(root)]).toEqual([
      true,
      expect.stringMatching(/bild nicht eindeutig/i),
    ]);
  });

  it("AC-31: shows the English hint when hass.language is en", async () => {
    const { root } = await mountCard(hassForMapSelect({ selected: "Keller", language: "en" }));
    expect(deepText(root)).toMatch(/image (is )?(not unique|ambiguous|unclear)|ambiguous image/i);
  });

  it.each(["unknown", "unavailable"])(
    "AC-31: shows the first image with the hint when the select state is '%s'",
    async (state) => {
      const { root } = await mountCard(hassForMapSelect({ selected: state }));
      expect([mapImg(root)?.getAttribute("src")?.includes(IMG_GROUND), deepText(root)]).toEqual([
        true,
        expect.stringMatching(/nicht eindeutig/i),
      ]);
    },
  );

  it("AC-31: removes the hint once the select state matches again", async () => {
    const hass = hassForMapSelect({ selected: "unknown" });
    const m = await mountCard(hass);
    await m.update(withSelectedMap(hass, "Obergeschoss"));
    expect(deepText(m.root)).not.toMatch(/nicht eindeutig/i);
  });

  it("AC-24: shows the only image without a hint when there is one image and no match", async () => {
    const { root } = await mountCard(
      hassForMapSelect({ images: "ground", selected: "Keller", options: ["Erdgeschoss"] }),
    );
    expect([mapImg(root)?.getAttribute("src")?.includes(IMG_GROUND), deepText(root)]).toEqual([
      true,
      expect.not.stringMatching(/nicht eindeutig/i),
    ]);
  });

  it("AC-7: the map_image override pins one image regardless of the selected map, without a hint", async () => {
    const { root } = await mountCard(hassForMapSelect({ selected: "Obergeschoss" }), {
      entities: { map_image: IMG_GROUND },
    });
    expect([mapImg(root)?.getAttribute("src")?.includes(IMG_GROUND), deepText(root)]).toEqual([
      true,
      expect.not.stringMatching(/nicht eindeutig/i),
    ]);
  });

  it("AC-27: shows an empty state instead of a broken image when the matching image is unavailable", async () => {
    const hass = hassForMapSelect({ selected: "Obergeschoss" });
    const upper = hass.states[IMG_UPPER];
    if (!upper) throw new Error("fixture: upper image missing");
    hass.states = { ...hass.states, [IMG_UPPER]: { ...upper, state: "unavailable" } };
    const { root } = await mountCard(hass);
    expect([mapImg(root), queryAllDeep(root, ".map")[0]?.getAttribute("data-state")]).toEqual([
      undefined,
      "unavailable",
    ]);
  });
});
