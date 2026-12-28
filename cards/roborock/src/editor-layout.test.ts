import { afterEach, describe, expect, it } from "vitest";
import "./editor";
import type { RoborockCardEditor } from "./editor";
import { editorSchema } from "./editor-schema";
import "./index";
import { RoborockCard } from "./roborock-card";
import { queryAllDeep } from "./test-dom";
import type { RoborockCardConfig } from "./types";

/*
 * Increment 18b (v0.4.2): editor element `roborock-card-editor` (ADR 0008, Z-2; AC-247, AC-250, AC-280,
 * AC-284). Contract:
 * - `setConfig(config)` stores the config; the element renders one `ha-form` (property `schema` =
 *   `editorSchema(data)`, `data` = the configuration, `error` = field errors by name);
 * - `ha-form` reports edits as `value-changed` with `detail.value` = the new data;
 * - the editor answers with a bubbling, composed `config-changed` (`detail.config`), except for an invalid
 *   `map_max_height`, which is shown as field error and not passed on;
 * - `ha-alert` appears for layout standard/stacked/unset (AC-284);
 * - the editor keeps its data after an edit (HA calls `setConfig` again, but the form must not wait for it).
 */

const base: Partial<RoborockCardConfig> = { type: "custom:roborock-card", entity: "vacuum.robert" };
const HINT =
  "Bei fester Höhe im Raster erhält das Kartenbild nur die Resthöhe. Für ein großes Kartenbild ‚Karte links‘ oder ‚Karte rechts‘ wählen oder ‚Höhe folgt Breite‘ mit automatischer Höhe nutzen.";

interface FormEl extends HTMLElement {
  schema: ReturnType<typeof editorSchema>;
  data: Record<string, unknown>;
  error?: Record<string, string>;
}

const mounted: HTMLElement[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

async function mountEditor(config: Partial<RoborockCardConfig>): Promise<RoborockCardEditor> {
  const editor = document.createElement("roborock-card-editor") as RoborockCardEditor;
  editor.setConfig(config);
  document.body.append(editor);
  mounted.push(editor);
  await editor.updateComplete;
  return editor;
}

const formOf = (editor: HTMLElement): FormEl => {
  const found = queryAllDeep(editor.shadowRoot ?? editor, "ha-form")[0];
  if (!found) throw new Error("no ha-form rendered");
  return found as FormEl;
};
const alertsOf = (editor: HTMLElement): Element[] =>
  queryAllDeep(editor.shadowRoot ?? editor, "ha-alert");

async function edit(editor: RoborockCardEditor, value: Record<string, unknown>): Promise<void> {
  formOf(editor).dispatchEvent(new CustomEvent("value-changed", { detail: { value } }));
  await editor.updateComplete;
}

function collectChanges(editor: HTMLElement): Array<Record<string, unknown>> {
  const changes: Array<Record<string, unknown>> = [];
  editor.addEventListener("config-changed", (event) => {
    changes.push((event as CustomEvent<{ config: Record<string, unknown> }>).detail.config);
  });
  return changes;
}

const names = (fields: ReturnType<typeof editorSchema>): string[] =>
  fields.flatMap((f) => [f.name, ...names(f.schema ?? [])]);

describe("editor element: registration (ADR 0008, Z-2)", () => {
  it("ADR-Z2: card offers the editor through getConfigElement", async () => {
    const element = await (
      RoborockCard as unknown as { getConfigElement(): Promise<HTMLElement> | HTMLElement }
    ).getConfigElement();
    expect(element.localName).toBe("roborock-card-editor");
  });

  it("ADR-Z2: card no longer offers getConfigForm", () => {
    expect((RoborockCard as unknown as { getConfigForm?: unknown }).getConfigForm).toBeUndefined();
  });
});

describe("editor element: form and schema (AC-247, AC-250)", () => {
  it("AC-250: renders one ha-form", async () => {
    const editor = await mountEditor(base);
    expect(queryAllDeep(editor.shadowRoot ?? editor, "ha-form")).toHaveLength(1);
  });

  it("AC-250: hands the form the schema computed from the configuration", async () => {
    const editor = await mountEditor({ ...base, layout: "map_left" });
    expect(names(formOf(editor).schema)).toEqual(
      names(editorSchema({ ...base, layout: "map_left" })),
    );
  });

  it("AC-250: hands the form the configuration as data", async () => {
    const editor = await mountEditor({ ...base, layout: "map_left" });
    expect(formOf(editor).data).toMatchObject({ entity: "vacuum.robert", layout: "map_left" });
  });

  it("AC-250: shows the column ratio after the layout changed to map_left, without setConfig", async () => {
    const editor = await mountEditor(base);
    await edit(editor, { ...base, layout: "map_left" });
    expect(names(formOf(editor).schema)).toContain("column_ratio");
  });

  it("AC-247: locks the last visible area in the rendered schema", async () => {
    const areas = { map: false, job: true, controls: false, dock: false };
    const editor = await mountEditor({ ...base, areas });
    const locked = formOf(editor)
      .schema.flatMap((f) => f.schema ?? [])
      .flatMap((f) => [f, ...(f.schema ?? [])])
      .filter((f) => f.disabled === true)
      .map((f) => f.name);
    expect(locked).toEqual(["job"]);
  });
});

describe("editor element: preview via config-changed (AC-250)", () => {
  it("AC-250: sends config-changed with the new layout", async () => {
    const editor = await mountEditor(base);
    const changes = collectChanges(editor);
    await edit(editor, { ...base, layout: "map_right" });
    expect(changes.map((c) => c.layout)).toEqual(["map_right"]);
  });

  it("AC-250: keeps entity and type in the sent config", async () => {
    const editor = await mountEditor(base);
    const changes = collectChanges(editor);
    await edit(editor, { ...base, layout: "stacked" });
    expect(changes[0]).toMatchObject({ type: "custom:roborock-card", entity: "vacuum.robert" });
  });

  it("AC-250: sends config-changed when an area is switched off", async () => {
    const editor = await mountEditor(base);
    const changes = collectChanges(editor);
    const areas = { map: true, job: false, controls: true, dock: true };
    await edit(editor, { ...base, areas });
    expect(changes.map((c) => c.areas)).toEqual([areas]);
  });

  it("AC-250: sends config-changed when 'Höhe folgt Breite' is switched on", async () => {
    const editor = await mountEditor(base);
    const changes = collectChanges(editor);
    await edit(editor, { ...base, map_height_follows_width: true });
    expect(changes.map((c) => c.map_height_follows_width)).toEqual([true]);
  });

  it("AC-250: sends config-changed when the column ratio changes", async () => {
    const editor = await mountEditor({ ...base, layout: "map_left" });
    const changes = collectChanges(editor);
    await edit(editor, { ...base, layout: "map_left", column_ratio: "2-1" });
    expect(changes.map((c) => c.column_ratio)).toEqual(["2-1"]);
  });

  it("AC-250: lets the event bubble out of the shadow root", async () => {
    const editor = await mountEditor(base);
    const seen: boolean[] = [];
    document.body.addEventListener("config-changed", () => seen.push(true), { once: true });
    await edit(editor, { ...base, layout: "stacked" });
    expect(seen).toEqual([true]);
  });
});

describe("editor element: max height field error (AC-280)", () => {
  const on = { ...base, map_height_follows_width: true };

  it.each([[119], [4001], [1.5], [-5]])(
    "AC-280: shows a field error with the valid range for %s",
    async (value) => {
      const editor = await mountEditor(on);
      await edit(editor, { ...on, map_max_height: value });
      expect(formOf(editor).error?.map_max_height).toMatch(/120.*4000/);
    },
  );

  it.each([[119], [4001], [1.5]])("AC-280: does not pass %s on to HA", async (value) => {
    const editor = await mountEditor(on);
    const changes = collectChanges(editor);
    await edit(editor, { ...on, map_max_height: value });
    expect(changes).toEqual([]);
  });

  it.each([[120], [4000], [800]])("AC-280: accepts %s and passes it on", async (value) => {
    const editor = await mountEditor(on);
    const changes = collectChanges(editor);
    await edit(editor, { ...on, map_max_height: value });
    expect(changes.map((c) => c.map_max_height)).toEqual([value]);
  });

  it("AC-280: shows no field error for a valid value", async () => {
    const editor = await mountEditor(on);
    await edit(editor, { ...on, map_max_height: 800 });
    expect(formOf(editor).error?.map_max_height).toBeUndefined();
  });

  it("AC-280: clears the field error once the value is valid again", async () => {
    const editor = await mountEditor(on);
    await edit(editor, { ...on, map_max_height: 119 });
    await edit(editor, { ...on, map_max_height: 500 });
    expect(formOf(editor).error?.map_max_height).toBeUndefined();
  });

  it("AC-280: treats an emptied field as not set and passes the change on", async () => {
    const editor = await mountEditor({ ...on, map_max_height: 500 });
    const changes = collectChanges(editor);
    await edit(editor, { ...on, map_max_height: "" });
    expect(changes).toHaveLength(1);
  });

  it("AC-280: shows no field error for an emptied field", async () => {
    const editor = await mountEditor({ ...on, map_max_height: 500 });
    await edit(editor, { ...on, map_max_height: "" });
    expect(formOf(editor).error?.map_max_height).toBeUndefined();
  });
});

describe("editor element: invalid max height does not block other edits (AC-280)", () => {
  const on = { ...base, map_height_follows_width: true };

  it("AC-280: sends another change together with an invalid max height", async () => {
    const editor = await mountEditor(on);
    const changes = collectChanges(editor);
    await edit(editor, { ...on, layout: "map_left", map_max_height: 119 });
    expect(changes.map((c) => c.layout)).toEqual(["map_left"]);
  });

  it("AC-280: omits the invalid max height from the sent config", async () => {
    const editor = await mountEditor(on);
    const changes = collectChanges(editor);
    await edit(editor, { ...on, layout: "map_left", map_max_height: 119 });
    expect(changes[0]).not.toHaveProperty("map_max_height");
  });

  it("AC-280: keeps the field error while another change is sent", async () => {
    const editor = await mountEditor(on);
    await edit(editor, { ...on, layout: "map_left", map_max_height: 119 });
    expect(formOf(editor).error?.map_max_height).toMatch(/120.*4000/);
  });

  it("AC-280: discards invalid max height and its error when 'Höhe folgt Breite' is switched off", async () => {
    const editor = await mountEditor(on);
    await edit(editor, { ...on, map_max_height: 119 });
    await edit(editor, { ...base, map_height_follows_width: false, map_max_height: 119 });
    expect(formOf(editor).error?.map_max_height).toBeUndefined();
  });

  it("AC-280: sends config-changed without max height when the switch is turned off", async () => {
    const editor = await mountEditor(on);
    await edit(editor, { ...on, map_max_height: 119 });
    const changes = collectChanges(editor);
    await edit(editor, { ...base, map_height_follows_width: false, map_max_height: 119 });
    expect(changes).toEqual([{ ...base, map_height_follows_width: false }]);
  });
});

describe("editor element: pre-filled defaults are shown, not written (AC-248)", () => {
  it("AC-248: shows layout 'standard' in the form data without a configured layout", async () => {
    const editor = await mountEditor(base);
    expect(formOf(editor).data.layout).toBe("standard");
  });

  it("AC-248: shows column ratio '1-1' in the form data for map_left without a ratio", async () => {
    const editor = await mountEditor({ ...base, layout: "map_left" });
    expect(formOf(editor).data.column_ratio).toBe("1-1");
  });

  it("AC-248: shows a configured column ratio instead of the default", async () => {
    const editor = await mountEditor({ ...base, layout: "map_left", column_ratio: "2-1" });
    expect(formOf(editor).data.column_ratio).toBe("2-1");
  });

  it("AC-248: does not write the default layout when another field changes", async () => {
    const editor = await mountEditor(base);
    const changes = collectChanges(editor);
    await edit(editor, { ...base, layout: "standard", map_height_follows_width: true });
    expect(changes[0]).not.toHaveProperty("layout");
  });

  it("AC-248: does not write the default column ratio when another field changes", async () => {
    const editor = await mountEditor({ ...base, layout: "map_left" });
    const changes = collectChanges(editor);
    await edit(editor, {
      ...base,
      layout: "map_left",
      column_ratio: "1-1",
      map_height_follows_width: true,
    });
    expect(changes[0]).not.toHaveProperty("column_ratio");
  });

  it("AC-248: still sends the other changed field alongside the dropped defaults", async () => {
    const editor = await mountEditor(base);
    const changes = collectChanges(editor);
    await edit(editor, { ...base, layout: "standard", map_height_follows_width: true });
    expect(changes.map((c) => c.map_height_follows_width)).toEqual([true]);
  });

  it("AC-248: writes layout 'standard' when the user changes back from map_left", async () => {
    const editor = await mountEditor({ ...base, layout: "map_left" });
    const changes = collectChanges(editor);
    await edit(editor, { ...base, layout: "standard" });
    expect(changes.map((c) => c.layout)).toEqual(["standard"]);
  });

  it("AC-248: keeps a configured default-valued layout in the sent config", async () => {
    const editor = await mountEditor({ ...base, layout: "standard" });
    const changes = collectChanges(editor);
    await edit(editor, { ...base, layout: "standard", map_height_follows_width: true });
    expect(changes[0]).toMatchObject({ layout: "standard" });
  });
});

describe("editor element: hint for fixed grid height (AC-284)", () => {
  it.each([["standard"], ["stacked"]] as const)(
    "AC-284: shows the hint with layout %s",
    async (layout) => {
      const editor = await mountEditor({ ...base, layout });
      expect(alertsOf(editor).map((a) => a.textContent?.replace(/\s+/g, " ").trim())).toContain(
        HINT,
      );
    },
  );

  it("AC-284: shows the hint without a configured layout (default standard)", async () => {
    const editor = await mountEditor(base);
    expect(alertsOf(editor)).toHaveLength(1);
  });

  it.each([["map_left"], ["map_right"]] as const)(
    "AC-284: hides the hint with layout %s",
    async (layout) => {
      const editor = await mountEditor({ ...base, layout });
      expect(alertsOf(editor)).toHaveLength(0);
    },
  );

  it("AC-284: shows the hint after switching to stacked", async () => {
    const editor = await mountEditor({ ...base, layout: "map_left" });
    await edit(editor, { ...base, layout: "stacked" });
    expect(alertsOf(editor)).toHaveLength(1);
  });

  it("AC-284: hides the hint after switching to map_right", async () => {
    const editor = await mountEditor(base);
    await edit(editor, { ...base, layout: "map_right" });
    expect(alertsOf(editor)).toHaveLength(0);
  });
});
