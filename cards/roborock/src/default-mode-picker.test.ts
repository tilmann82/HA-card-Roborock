import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FEATURES } from "./controls-fixtures";
import "./index";
import {
  HELPER_ID,
  hassForMode,
  helperCalls,
  MODE_OPTIONS,
  type ModeHassOptions,
  modeCalls,
  withHelper,
} from "./mode-fixtures";
import { deepText, mountCard, openSettings, queryAllDeep, settle } from "./test-dom";

/*
 * DOM contract assumed by these tests (increment 10b; AC-121; the ui-designer may refine the look,
 * not the contract). Everything lives inside the settings area `.rooms-settings` (since 16c rendered
 * by the card below the room area, independent of the room list, AC-217), and only with a configured
 * `cleaning_mode_helper`:
 * - Helper usable: `.rooms-mode select` (native select, keyboard operable) with the accessible
 *   name de "Standard-Reinigungsmodus" / en "Default cleaning mode" (aria-label, aria-labelledby or
 *   <label>). One option per helper option that is also an option of the select "Reinigungsmodus", in
 *   helper order; option value = raw option, option text = hass.formatEntityState of the SELECT
 *   entity for that option (localized, e.g. "Wischen"); select.value = helper state. It stays
 *   enabled in every vacuum state.
 * - Change event on that select: exactly one input_select.select_option {entity_id: <helper>,
 *   option} and no call on the device select. The shown value always follows the helper state of
 *   hass, so after a failed call the old value is shown again.
 * - Failure: `.rooms-mode-error` (persistent role="alert" container, empty before) gets
 *   de "Standard-Reinigungsmodus konnte nicht geändert werden", en "Default cleaning mode could
 *   not be changed". The next successful change or a new helper state clears it.
 * - No helper option is a select option: no `select` there, `.rooms-mode-empty` with de
 *   "Passe die Optionen des Helfers an die Optionen des Reinigungsmodus an.", en "Match the
 *   helper's options to the options of the cleaning mode."
 * - Helper value is no select option (but other options fit): picker still shown, plus
 *   `.rooms-mode-warning` containing the raw value and de "ist am Gerät nicht verfügbar",
 *   en "is not available on the device".
 * - Helper missing/unavailable/unknown: no `select`, `.rooms-mode-notice` (see
 *   default-mode-start.test.ts). Not configured: none of these elements exists.
 * Not testable in happy-dom: touch target of at least 44 px (ui-designer/reviewer check).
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
type Mounted = Awaited<ReturnType<typeof mountMode>>;

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function mountMode(options: ModeHassOptions = {}, helperConfigured = true) {
  const hass = hassForMode(options);
  const mounted = await mountCard(
    hass,
    helperConfigured ? { cleaning_mode_helper: HELPER_ID } : {},
  );
  await flush(mounted.card);
  // The picker lives in the collapsed settings area (AC-128); these tests are about the picker,
  // so they open the area like a user would. Without a picker (no helper) it is opened as well.
  if (queryAllDeep(mounted.root, ".rooms-settings-toggle").length > 0) {
    await openSettings(mounted.card);
  }
  return { hass, ...mounted };
}

const picker = (root: ParentNode): HTMLSelectElement | undefined =>
  queryAllDeep(root, ".rooms-mode select")[0] as HTMLSelectElement | undefined;
const textOf = (root: ParentNode, selector: string): string | undefined => {
  const el = queryAllDeep(root, selector)[0];
  return el ? deepText(el) : undefined;
};
const optionValues = (root: ParentNode): string[] =>
  [...(picker(root)?.options ?? [])].map((o) => o.value);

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

async function choose(m: Mounted, option: string): Promise<void> {
  const select = picker(m.root);
  if (!select) throw new Error("test: picker not found");
  select.value = option;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  await flush(m.card);
}

describe("default mode picker: display (AC-121)", () => {
  it("AC-121: labels the picker Standard-Reinigungsmodus in German", async () => {
    const m = await mountMode();
    const select = picker(m.root);
    expect(select ? nameOf(m.root, select) : "").toMatch(/Standard-Reinigungsmodus/);
  });

  it("AC-121: labels the picker Default cleaning mode in English", async () => {
    const m = await mountMode({ language: "en" });
    const select = picker(m.root);
    expect(select ? nameOf(m.root, select) : "").toMatch(/Default cleaning mode/);
  });

  it("AC-121: shows the helper value as the selected option", async () => {
    const m = await mountMode({ helper: "vacuum" });
    expect(picker(m.root)?.value).toBe("vacuum");
  });

  it("AC-121: offers all helper options that are options of the select, except custom (AC-221)", async () => {
    const m = await mountMode();
    expect(optionValues(m.root)).toEqual(MODE_OPTIONS.filter((o) => o !== "custom"));
  });

  it("AC-121: offers only helper options that are also options of the select", async () => {
    const m = await mountMode({ helperOptions: ["vacuum", "turbo", "mop"] });
    expect(optionValues(m.root)).toEqual(["vacuum", "mop"]);
  });

  it("AC-121: labels the options with the localized names of the cleaning mode select", async () => {
    const m = await mountMode();
    const texts = [...(picker(m.root)?.options ?? [])].map((o) => (o.textContent ?? "").trim());
    expect(texts).toEqual(["Saugen", "Saugen und Wischen", "Wischen", "Smart-Modus"]);
  });

  it("AC-121: follows a new helper state from hass", async () => {
    const m = await mountMode();
    await m.update(withHelper(m.hass, "smart_mode"));
    expect(picker(m.root)?.value).toBe("smart_mode");
  });

  it("AC-217: shows exactly one picker in the settings area without SEND_COMMAND and without repeats", async () => {
    const m = await mountMode({ supported_features: DEFAULT_FEATURES });
    expect([
      queryAllDeep(m.root, "select").length,
      queryAllDeep(m.root, ".rooms-settings .rooms-mode select").length,
      queryAllDeep(m.root, '.rooms-settings [role="radiogroup"]').length,
    ]).toEqual([1, 1, 0]);
  });

  it("AC-115: shows no picker when no helper is configured", async () => {
    const m = await mountMode({}, false);
    expect(picker(m.root)).toBeUndefined();
  });

  it.each([
    ["missing", { helper: null }],
    ["unavailable", { helper: "unavailable" }],
    ["unknown", { helper: "unknown" }],
  ] as const)("AC-115: shows no picker when the helper is %s", async (_n, opts) => {
    const m = await mountMode(opts);
    expect(picker(m.root)).toBeUndefined();
  });

  it("AC-121: shows no warning while the helper value is valid", async () => {
    const m = await mountMode();
    expect(queryAllDeep(m.root, ".rooms-mode-warning")).toHaveLength(0);
  });

  it.each(["cleaning", "paused", "returning"])(
    "AC-121: keeps the picker operable while the vacuum is %s",
    async (state) => {
      const m = await mountMode({ vacuum_state: state });
      const select = picker(m.root);
      expect([
        select !== undefined,
        select?.disabled,
        select?.getAttribute("aria-disabled"),
      ]).toEqual([true, false, null]);
    },
  );
});

describe("default mode picker: change (AC-121)", () => {
  it("AC-121: calls input_select.select_option at the helper exactly once", async () => {
    const m = await mountMode();
    await choose(m, "vacuum");
    expect(helperCalls(m.hass)).toEqual([
      ["input_select", "select_option", { entity_id: HELPER_ID, option: "vacuum" }],
    ]);
  });

  it("AC-121: does not touch the device select when the user changes the default", async () => {
    const m = await mountMode();
    await choose(m, "vacuum");
    expect(modeCalls(m.hass)).toHaveLength(0);
  });

  it("AC-121: shows the new helper state after the helper followed", async () => {
    const m = await mountMode();
    await choose(m, "vacuum");
    await m.update(withHelper(m.hass, "vacuum"));
    expect(picker(m.root)?.value).toBe("vacuum");
  });

  it("AC-121: shows no error before anything fails", async () => {
    const m = await mountMode();
    expect(textOf(m.root, ".rooms-mode-error")).toBe("");
  });

  it("AC-121: keeps the error container as a live region", async () => {
    const m = await mountMode();
    expect(queryAllDeep(m.root, ".rooms-mode-error")[0]?.getAttribute("role")).toBe("alert");
  });

  it("AC-121: shows an error when the call fails", async () => {
    const m = await mountMode({ helperSelectOption: () => Promise.reject(new Error("denied")) });
    await choose(m, "vacuum");
    expect(textOf(m.root, ".rooms-mode-error")).toMatch(/konnte nicht geändert werden/);
  });

  it("AC-121: shows the error in English", async () => {
    const m = await mountMode({
      language: "en",
      helperSelectOption: () => Promise.reject(new Error("denied")),
    });
    await choose(m, "vacuum");
    expect(textOf(m.root, ".rooms-mode-error")).toMatch(/could not be changed/);
  });

  it("AC-121: keeps showing the old value when the call fails", async () => {
    const m = await mountMode({ helperSelectOption: () => Promise.reject(new Error("denied")) });
    await choose(m, "vacuum");
    expect(picker(m.root)?.value).toBe("mop");
  });

  it("AC-121: clears the error after a successful change", async () => {
    let fail = true;
    const m = await mountMode({
      helperSelectOption: () => (fail ? Promise.reject(new Error("denied")) : Promise.resolve({})),
    });
    await choose(m, "vacuum");
    fail = false;
    await choose(m, "smart_mode");
    expect(textOf(m.root, ".rooms-mode-error")).toBe("");
  });
});

describe("default mode picker: custom is not selectable (AC-221, AC-222)", () => {
  const customOption = (root: ParentNode) =>
    [...(picker(root)?.options ?? [])].find((o) => o.value === "custom");

  it("AC-221: does not offer custom while another mode is the default", async () => {
    const m = await mountMode({ helper: "mop" });
    expect(customOption(m.root)).toBeUndefined();
  });

  it("AC-221: keeps smart_mode selectable", async () => {
    const m = await mountMode({ helper: "mop" });
    const smart = [...(picker(m.root)?.options ?? [])].find((o) => o.value === "smart_mode");
    expect([smart !== undefined, smart?.disabled]).toEqual([true, false]);
  });

  it("AC-221: shows the empty state when custom was the only matching option", async () => {
    const m = await mountMode({ helper: "custom", helperOptions: ["custom", "foo"] });
    expect(queryAllDeep(m.root, ".rooms-mode-empty")).toHaveLength(1);
  });

  it("AC-222: shows custom as a disabled, selected option when the helper is on custom", async () => {
    const m = await mountMode({ helper: "custom" });
    const o = customOption(m.root);
    expect([o?.disabled, o?.selected, picker(m.root)?.value]).toEqual([true, true, "custom"]);
  });

  it("AC-222: shows custom readable as Benutzerdefiniert", async () => {
    const m = await mountMode({ helper: "custom" });
    expect((customOption(m.root)?.textContent ?? "").trim()).toBe("Benutzerdefiniert");
  });

  it("AC-222: shows the note 'In der Karte nicht wählbar' in `.rooms-mode-note`", async () => {
    const m = await mountMode({ helper: "custom" });
    expect(textOf(m.root, ".rooms-mode-note")).toMatch(/In der Karte nicht wählbar/);
  });

  it("AC-222: shows the note in English", async () => {
    const m = await mountMode({ helper: "custom", language: "en" });
    expect(textOf(m.root, ".rooms-mode-note")).toMatch(/Not selectable in this card/);
  });

  it("AC-222: relates the note to the picker with aria-describedby", async () => {
    const m = await mountMode({ helper: "custom" });
    const ids = (picker(m.root)?.getAttribute("aria-describedby") ?? "").split(/\s+/);
    const note = queryAllDeep(m.root, ".rooms-mode-note")[0];
    expect(note !== undefined && ids.includes(note.id)).toBe(true);
  });

  it("AC-222: shows no note while the helper is on a selectable mode", async () => {
    const m = await mountMode({ helper: "mop" });
    expect(queryAllDeep(m.root, ".rooms-mode-note")).toHaveLength(0);
  });

  it("AC-222: removes the note when the helper changes to another mode", async () => {
    const m = await mountMode({ helper: "custom" });
    await m.update(withHelper(m.hass, "mop"));
    expect(queryAllDeep(m.root, ".rooms-mode-note")).toHaveLength(0);
  });

  it("AC-222: shows no unavailable-warning for custom", async () => {
    const m = await mountMode({ helper: "custom" });
    expect(queryAllDeep(m.root, ".rooms-mode-warning")).toHaveLength(0);
  });
});

describe("default mode picker: empty and invalid states (AC-121)", () => {
  const unmatched = { helper: "foo", helperOptions: ["foo", "bar"] };

  it("AC-121: shows no select when no helper option is an option of the select", async () => {
    const m = await mountMode(unmatched);
    expect(picker(m.root)).toBeUndefined();
  });

  it("AC-121: tells the user to adapt the helper options in the empty state", async () => {
    const m = await mountMode(unmatched);
    expect(textOf(m.root, ".rooms-mode-empty")).toMatch(/Optionen des Helfers/);
  });

  it("AC-121: tells the user in English to adapt the helper options", async () => {
    const m = await mountMode({ ...unmatched, language: "en" });
    expect(textOf(m.root, ".rooms-mode-empty")).toMatch(/helper's options/);
  });

  it("AC-121: shows the empty state when the select Reinigungsmodus does not exist", async () => {
    const m = await mountMode({ mode: null });
    expect(queryAllDeep(m.root, ".rooms-mode-empty")).toHaveLength(1);
  });

  const invalid = { helper: "turbo", helperOptions: ["turbo", "vacuum", "mop"] };

  it("AC-121: shows the unreadable helper value in a warning", async () => {
    const m = await mountMode(invalid);
    expect(textOf(m.root, ".rooms-mode-warning")).toMatch(/turbo/);
  });

  it("AC-121: says in the warning that the value is not available on the device", async () => {
    const m = await mountMode(invalid);
    expect(textOf(m.root, ".rooms-mode-warning")).toMatch(/ist am Gerät nicht verfügbar/);
  });

  it("AC-121: says in the English warning that the value is not available on the device", async () => {
    const m = await mountMode({ ...invalid, language: "en" });
    expect(textOf(m.root, ".rooms-mode-warning")).toMatch(/not available on the device/);
  });

  it("AC-121: still offers the valid options next to the warning", async () => {
    const m = await mountMode(invalid);
    expect(optionValues(m.root)).toEqual(["vacuum", "mop"]);
  });

  it("AC-121: removes the warning when the helper is set to a valid value", async () => {
    const m = await mountMode(invalid);
    await m.update(withHelper(m.hass, "mop"));
    expect(queryAllDeep(m.root, ".rooms-mode-warning")).toHaveLength(0);
  });
});
