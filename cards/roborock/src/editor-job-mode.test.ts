import { afterEach, describe, expect, it } from "vitest";
import "./editor";
import type { RoborockCardEditor } from "./editor";
import { computeLabel, editorForm, editorSchema, type FormField } from "./editor-schema";
import { queryAllDeep } from "./test-dom";
import type { AreaVisibility, RoborockCardConfig } from "./types";

/*
 * Increment 20a (v0.4.3, ADR 0009 decision 2 and 3): editor switch `show_job_mode`. Contract used here:
 * - `editorSchema(data)` has a boolean field `show_job_mode` inside the "Layout" group, only while the area
 *   "job" is visible (a missing area counts as visible, like in validateConfig);
 * - `computeLabel(field, language?)` and `editorForm(data, language?)`: de "Reinigungsmodus am Auftrag
 *   anzeigen", en "Show cleaning mode on job"; the language is given for this key only, every other text stays
 *   German. Without language: German;
 * - the editor element takes the language from `hass.language` and hands `computeLabel` to `ha-form`.
 */

type Data = Partial<RoborockCardConfig>;

const base: Data = { type: "custom:roborock-card", entity: "vacuum.robert" };
const find = (fields: FormField[], name: string): FormField | undefined => {
  for (const field of fields) {
    if (field.name === name) return field;
    const nested = field.schema ? find(field.schema, name) : undefined;
    if (nested) return nested;
  }
  return undefined;
};
const layoutGroup = (data: Data): FormField | undefined =>
  editorSchema(data).find((f) => f.type === "expandable" && f.title === "Layout");
const switchIn = (data: Data): FormField | undefined =>
  find(layoutGroup(data)?.schema ?? [], "show_job_mode");
const areasWith = (job: boolean): AreaVisibility => ({
  map: true,
  job,
  controls: true,
  dock: true,
});

describe("editor schema: job mode switch (AC-308, AC-314)", () => {
  it("AC-308: offers a boolean switch show_job_mode in the Layout group", () => {
    expect(switchIn({})?.type).toBe("boolean");
  });

  it("AC-308: places the switch directly behind the area switches", () => {
    const names = (layoutGroup({})?.schema ?? []).map((f) => f.name);
    expect(names.slice(0, 2)).toEqual(["areas", "show_job_mode"]);
  });

  it("AC-308: does not offer the switch outside the Layout group", () => {
    const outside = editorSchema({}).filter((f) => f.title !== "Layout");
    expect(find(outside, "show_job_mode")).toBeUndefined();
  });

  it("AC-308: offers the switch when areas are not configured", () => {
    expect(switchIn({ areas: undefined })).toBeDefined();
  });

  it("AC-308: offers the switch when the job area is visible", () => {
    expect(switchIn({ areas: areasWith(true) })).toBeDefined();
  });

  it("AC-314: offers no switch when the job area is hidden", () => {
    expect(switchIn({ areas: areasWith(false) })).toBeUndefined();
  });

  it("AC-314: offers no switch when partial YAML areas hide job", () => {
    const areas = { job: false } as AreaVisibility;
    expect(switchIn({ areas })).toBeUndefined();
  });

  it("AC-314: offers the switch again when the job area is shown again", () => {
    const hidden = switchIn({ areas: areasWith(false), show_job_mode: true });
    const shown = switchIn({ areas: areasWith(true), show_job_mode: true });
    expect([hidden, shown?.type]).toEqual([undefined, "boolean"]);
  });
});

describe("editor texts: job mode switch label (AC-308, AC-316)", () => {
  it("AC-308: labels the switch in German without a language", () => {
    expect(computeLabel({ name: "show_job_mode" })).toBe("Reinigungsmodus am Auftrag anzeigen");
  });

  it("AC-308: labels the switch in German for language de", () => {
    expect(computeLabel({ name: "show_job_mode" }, "de")).toBe(
      "Reinigungsmodus am Auftrag anzeigen",
    );
  });

  it("AC-308: labels the switch in English for language en", () => {
    expect(computeLabel({ name: "show_job_mode" }, "en")).toBe("Show cleaning mode on job");
  });

  it("AC-308: labels the switch in English for a regional English language", () => {
    expect(computeLabel({ name: "show_job_mode" }, "en-GB")).toBe("Show cleaning mode on job");
  });

  it("AC-316: gives editorForm the same label for the switch", () => {
    expect(editorForm({}, "en").computeLabel({ name: "show_job_mode" })).toBe(
      "Show cleaning mode on job",
    );
  });

  it("AC-316: keeps every other editor text German, also for language en", () => {
    expect(editorForm({}, "en").computeLabel({ name: "layout" })).toBe("Anordnung");
  });

  it("AC-305: labels the mop mode override field 'Wisch-Modus'", () => {
    expect(computeLabel({ name: "mop_mode" })).toBe("Wisch-Modus");
  });

  it("AC-305: restricts the mop mode override field to select entities", () => {
    const field = find(editorSchema({}), "mop_mode");
    expect([field?.selector?.entity?.filter].flat().map((f) => f?.domain)).toEqual(["select"]);
  });
});

describe("editor element: job mode switch (AC-308, AC-311, AC-314, AC-316)", () => {
  interface FormEl extends HTMLElement {
    schema: FormField[];
    data: Record<string, unknown>;
    computeLabel: (field: { name: string }) => string;
  }
  const mounted: HTMLElement[] = [];
  afterEach(() => {
    for (const el of mounted.splice(0)) el.remove();
  });

  async function mountEditor(config: Data, hass?: unknown): Promise<RoborockCardEditor> {
    const editor = document.createElement("roborock-card-editor") as RoborockCardEditor;
    if (hass) editor.hass = hass;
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

  it("AC-308: hands the switch to ha-form for a visible job area", async () => {
    const editor = await mountEditor(base);
    expect(find(formOf(editor).schema, "show_job_mode")?.type).toBe("boolean");
  });

  it("AC-308: shows the switch on when the configuration turns it on", async () => {
    const editor = await mountEditor({ ...base, show_job_mode: true });
    expect(formOf(editor).data.show_job_mode).toBe(true);
  });

  it("AC-308: shows the switch off when the configuration does not have the option", async () => {
    const editor = await mountEditor(base);
    expect(formOf(editor).data.show_job_mode).toBeFalsy();
  });

  it("AC-308: passes the English label to ha-form for hass language en", async () => {
    const editor = await mountEditor(base, { language: "en" });
    expect(formOf(editor).computeLabel({ name: "show_job_mode" })).toBe(
      "Show cleaning mode on job",
    );
  });

  it("AC-308: passes the German label to ha-form for hass language de", async () => {
    const editor = await mountEditor(base, { language: "de" });
    expect(formOf(editor).computeLabel({ name: "show_job_mode" })).toBe(
      "Reinigungsmodus am Auftrag anzeigen",
    );
  });

  it("AC-314: hands ha-form no switch while the job area is hidden", async () => {
    const editor = await mountEditor({ ...base, areas: areasWith(false), show_job_mode: true });
    expect(find(formOf(editor).schema, "show_job_mode")).toBeUndefined();
  });

  it("AC-314: keeps the stored value in the form data while the job area is hidden", async () => {
    const editor = await mountEditor({ ...base, areas: areasWith(false), show_job_mode: true });
    expect(formOf(editor).data.show_job_mode).toBe(true);
  });

  it("AC-314: keeps the stored value in config-changed when another field is edited", async () => {
    const editor = await mountEditor({ ...base, areas: areasWith(false), show_job_mode: true });
    const changes: Array<Record<string, unknown>> = [];
    editor.addEventListener("config-changed", (event) => {
      changes.push((event as CustomEvent<{ config: Record<string, unknown> }>).detail.config);
    });
    const data = formOf(editor).data;
    formOf(editor).dispatchEvent(
      new CustomEvent("value-changed", { detail: { value: { ...data, layout: "stacked" } } }),
    );
    expect(changes[0]?.show_job_mode).toBe(true);
  });
});
