import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FEATURES } from "./controls-fixtures";
import "./index";
import { HELPER_ID, hassForMode, type ModeHassOptions } from "./mode-fixtures";
import { keyedResponse } from "./rooms-fixtures";
import { deepText, groupName, mountCard, openSettings, queryAllDeep, settle } from "./test-dom";

/*
 * DOM contract of the settings area as its own view (increment 16c; AC-202, AC-203, AC-210, AC-217,
 * AC-218; ADR 0006 X-7). The ui-designer may refine the look, not the contract:
 * - `ui/settings-view.ts` renders the disclosure `.rooms-settings` (toggle `.rooms-settings-toggle`,
 *   summary `.rooms-settings-summary`, panel `.rooms-settings-panel`, class names unchanged). The card
 *   renders it as its own element directly BELOW the room area: never inside `.rooms`, after `.rooms` in
 *   document order, and without a room area (no SEND_COMMAND) after `.controls`.
 * - It exists when the default mode picker is `ready` or `empty` (inclusive its warning), or when the
 *   room list is shown (state rooms, then also while a reload runs: the last settled state stays).
 *   Otherwise (no helper, helper unavailable/unknown and no room list) there is no area at all.
 * - "Wiederholungen" (segment choice, group `.segmented` labelled by its visible caption) and its note
 *   `.repeat-note` exist only with a shown room list. Without it the summary holds only the mode part
 *   (AC-129: "<Modus>" / "Standardmodus prüfen"), never "n×".
 * - Order in the panel, also for Tab and reading: mode select (native), repeats. No positive tabindex.
 * Not automated (visual check by the ui-designer): look in light/dark, 320 px, 44 px targets, no jump.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

/** Mounts the card; `helper` false means no `cleaning_mode_helper` in the config. */
async function mountMode(options: ModeHassOptions = {}, helper = true) {
  const hass = hassForMode(options);
  const mounted = await mountCard(hass, helper ? { cleaning_mode_helper: HELPER_ID } : {});
  await flush(mounted.card);
  return mounted;
}

/** The card without SEND_COMMAND: no room area (AC-35). */
const NO_ROOMS: ModeHassOptions = { supported_features: DEFAULT_FEATURES };
const EMPTY_ROOMS: ModeHassOptions = { getMaps: () => Promise.resolve(keyedResponse([])) };
const FAILED_ROOMS: ModeHassOptions = { getMaps: () => Promise.reject(new Error("offline")) };
const LOADING_ROOMS: ModeHassOptions = { getMaps: () => new Promise(() => {}) };

const area = (root: ParentNode) => queryAllDeep(root, ".rooms-settings")[0];
const rooms = (root: ParentNode) => queryAllDeep(root, ".rooms")[0];
const toggle = (root: ParentNode) => queryAllDeep(root, ".rooms-settings-toggle")[0];
const summary = (root: ParentNode): string =>
  (queryAllDeep(root, ".rooms-settings-summary")[0]?.textContent ?? "").replace(/\s+/g, " ").trim();
const select = (root: ParentNode) => queryAllDeep(root, ".rooms-mode select")[0];
const repeatGroup = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, '.rooms-settings [role="radiogroup"]').find((g) =>
    /Wiederholungen|Repetitions/i.test(groupName(g)),
  ) as HTMLElement | undefined;
const radios = (root: ParentNode): HTMLElement[] =>
  queryAllDeep(repeatGroup(root) ?? root, '[role="radio"]') as HTMLElement[];

/** True when `later` follows `earlier` in document order and neither contains the other. */
const follows = (earlier: Element | undefined, later: Element | undefined): boolean =>
  !!earlier &&
  !!later &&
  !earlier.contains(later) &&
  !later.contains(earlier) &&
  !!(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("settings area below the room area (AC-217)", () => {
  it("AC-217: renders the area outside of the room area", async () => {
    const { root } = await mountMode();
    expect([area(root) !== undefined, rooms(root)?.contains(area(root) ?? null)]).toEqual([
      true,
      false,
    ]);
  });

  it("AC-217: places the area after the room area", async () => {
    const { root } = await mountMode();
    expect(follows(rooms(root), area(root))).toBe(true);
  });

  it("AC-217: shows the area without a room area after the controls", async () => {
    const { root } = await mountMode(NO_ROOMS);
    expect([rooms(root), follows(queryAllDeep(root, ".controls")[0], area(root))]).toEqual([
      undefined,
      true,
    ]);
  });

  it("AC-217: shows the closed toggle with the mode picker without a room area", async () => {
    const { root, card } = await mountMode(NO_ROOMS);
    const closed = toggle(root)?.getAttribute("aria-expanded");
    await openSettings(card);
    expect([closed, select(root) !== undefined]).toEqual(["false", true]);
  });

  it.each([
    ["is loading", LOADING_ROOMS],
    ["is empty", EMPTY_ROOMS],
    ["failed", FAILED_ROOMS],
  ])("AC-217: shows the area with the mode picker while the room list %s", async (_label, o) => {
    const { root, card } = await mountMode(o);
    await openSettings(card);
    expect([area(root) !== undefined, select(root) !== undefined]).toEqual([true, true]);
  });

  it("AC-217: shows the area with the empty-state hint of the picker without rooms", async () => {
    const { root, card } = await mountMode({ ...NO_ROOMS, helperOptions: ["unknown_option"] });
    await openSettings(card);
    expect([
      select(root),
      deepText(queryAllDeep(root, ".rooms-mode-empty")[0] ?? root).length > 0,
    ]).toEqual([undefined, true]);
  });

  it("AC-217: shows the invalid-value warning of the picker without rooms", async () => {
    const { root, card } = await mountMode({ ...NO_ROOMS, helper: "turbo" });
    await openSettings(card);
    expect(deepText(queryAllDeep(root, ".rooms-mode-warning")[0] ?? root)).toMatch(/turbo/);
  });

  it.each([
    ["without a room area", NO_ROOMS],
    ["with an empty room list", EMPTY_ROOMS],
    ["with a failed room list", FAILED_ROOMS],
  ])("AC-217: shows no area at all without picker and %s", async (_label, o) => {
    const { root } = await mountMode(o, false);
    expect(area(root)).toBeUndefined();
  });

  it("AC-217: shows no area when the helper is unavailable and there is no room list", async () => {
    const { root } = await mountMode({ ...NO_ROOMS, helper: "unavailable" });
    expect(area(root)).toBeUndefined();
  });

  it("AC-217: still shows the area when the room list is shown but no helper is set", async () => {
    const { root } = await mountMode({}, false);
    expect(area(root) !== undefined).toBe(true);
  });
});

describe("repeats only with a loaded room list (AC-218)", () => {
  it.each([
    ["without a room area", NO_ROOMS],
    ["with an empty room list", EMPTY_ROOMS],
    ["with a failed room list", FAILED_ROOMS],
    ["while the room list loads", LOADING_ROOMS],
  ])("AC-218: has no repeats and no note %s", async (_label, o) => {
    const { root, card } = await mountMode(o);
    await openSettings(card);
    expect([repeatGroup(root), queryAllDeep(root, ".repeat-note")]).toEqual([undefined, []]);
  });

  it("AC-218: limits the summary to the mode part without a room list", async () => {
    const { root } = await mountMode({ ...NO_ROOMS, helper: "mop" });
    expect(summary(root)).toBe("Wischen");
  });

  it("AC-218: limits the summary to the check hint when the picker has no matching option", async () => {
    const { root } = await mountMode({ ...NO_ROOMS, helperOptions: ["unknown_option"] });
    expect(summary(root)).toBe("Standardmodus prüfen");
  });

  it("AC-218: names no repeat count in the accessible name of the toggle without a room list", async () => {
    const { root } = await mountMode({ ...EMPTY_ROOMS, helper: "mop" });
    expect(deepText(toggle(root) as Element)).not.toMatch(/×/);
  });

  it("AC-218: shows the repeats with the value 1 when the list loads after a failure", async () => {
    let call = 0;
    const { root, card } = await mountMode({
      getMaps: () =>
        call++ === 0
          ? Promise.reject(new Error("offline"))
          : Promise.resolve(keyedResponse([{ flag: 0, name: "", rooms: { "16": "Esszimmer" } }])),
    });
    const reload = queryAllDeep(root, "button").find((b) => /neu laden/i.test(deepText(b)));
    (reload as HTMLElement | undefined)?.click();
    await flush(card);
    await openSettings(card);
    expect([radios(root).map((r) => r.getAttribute("aria-checked")), summary(root)]).toEqual([
      ["true", "false", "false"],
      "1×, Wischen",
    ]);
  });

  it("AC-218: shows the repeats and the count in the summary with a loaded room list", async () => {
    const { root } = await mountMode();
    expect([repeatGroup(root) !== undefined, summary(root)]).toEqual([true, "1×, Wischen"]);
  });
});

describe("order in the opened area (AC-210)", () => {
  it("AC-210: puts the mode select before the repeats", async () => {
    const { root, card } = await mountMode();
    await openSettings(card);
    expect(follows(select(root), repeatGroup(root))).toBe(true);
  });

  it("AC-210: keeps the repeats without a gap when no picker exists", async () => {
    const { root, card } = await mountMode({}, false);
    await openSettings(card);
    const panel = queryAllDeep(root, ".rooms-settings-panel")[0];
    expect([select(root), panel?.contains(repeatGroup(root) ?? null)]).toEqual([undefined, true]);
  });

  it("AC-210: lets the Tab order follow the reading order (no positive tabindex)", async () => {
    const { root, card } = await mountMode();
    await openSettings(card);
    const positive = queryAllDeep(root, ".rooms-settings-panel [tabindex]").filter(
      (el) => Number(el.getAttribute("tabindex")) > 0,
    );
    expect(positive).toEqual([]);
  });

  it("AC-210: keeps the native select for the default mode", async () => {
    const { root, card } = await mountMode();
    await openSettings(card);
    expect([select(root)?.localName, queryAllDeep(root, ".rooms-mode [role=radio]")]).toEqual([
      "select",
      [],
    ]);
  });
});

describe("repeats as segment choice (AC-203, AC-193)", () => {
  it("AC-203: labels the repeats by a visible caption", async () => {
    const { root, card } = await mountMode();
    await openSettings(card);
    const caption = repeatGroup(root)?.getAttribute("aria-labelledby");
    const captionEl = caption ? (root as ShadowRoot).getElementById(caption) : null;
    expect([captionEl?.textContent?.trim(), captionEl?.closest("[aria-hidden='true']")]).toEqual([
      "Wiederholungen",
      null,
    ]);
  });

  it("AC-203: offers 1, 2 and 3 as radios in one group of the shared segment choice", async () => {
    const { root, card } = await mountMode();
    await openSettings(card);
    expect([
      radios(root).map((r) => r.textContent?.trim()),
      repeatGroup(root)?.classList.contains("segmented"),
    ]).toEqual([["1", "2", "3"], true]);
  });

  it("AC-203: applies a chosen repeat at once to the summary", async () => {
    const { root, card } = await mountMode();
    await openSettings(card);
    radios(root)[2]?.click();
    await flush(card);
    expect(summary(root)).toBe("3×, Wischen");
  });

  it("AC-203: chooses the next repeat with the arrow key", async () => {
    const { root, card } = await mountMode();
    await openSettings(card);
    radios(root)[0]?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
    await flush(card);
    expect(radios(root).map((r) => r.getAttribute("aria-checked"))).toEqual([
      "false",
      "true",
      "false",
    ]);
  });

  it("AC-193: describes the group by the note while no room is chosen", async () => {
    const { root, card } = await mountMode();
    await openSettings(card);
    const noteId = repeatGroup(root)?.getAttribute("aria-describedby") ?? "";
    expect((root as ShadowRoot).getElementById(noteId)?.textContent).toMatch(
      /nur für ausgewählte Räume/,
    );
  });
});

describe("header summary unchanged (AC-202)", () => {
  it("AC-202: names only the title, the repeat count and the mode in the toggle", async () => {
    const { root } = await mountMode();
    expect(deepText(toggle(root) as Element)).toBe("Einstellungen 1×, Wischen");
  });

  it("AC-202: names neither suction nor mop intensity in the toggle", async () => {
    const { root } = await mountMode();
    expect(deepText(toggle(root) as Element)).not.toMatch(
      /Saugstärke|Wisch-Intensität|Suction|Mop intensity/i,
    );
  });
});
