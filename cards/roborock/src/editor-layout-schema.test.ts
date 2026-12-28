import { describe, expect, it } from "vitest";
import { computeHelper, computeLabel, editorSchema, type FormField } from "./editor-schema";
import type { AreaVisibility, RoborockCardConfig } from "./types";

/*
 * Increment 18b (v0.4.2): `editorSchema(data)` is a pure function of the configuration (ADR 0008, Z-2).
 * Contract used here:
 * - the four area switches are boolean fields map | job | controls | dock inside a group named "areas";
 * - top-level (or group-nested) fields "layout" and "column_ratio" are selects, "map_height_follows_width"
 *   is a boolean, "map_max_height" is a number selector; fields are found by name anywhere in the tree;
 * - the single visible area gets `disabled: true`; `computeHelper(field, data)` explains why.
 */

type Data = Partial<RoborockCardConfig>;

const find = (fields: FormField[], name: string): FormField | undefined => {
  for (const field of fields) {
    if (field.name === name) return field;
    const nested = field.schema ? find(field.schema, name) : undefined;
    if (nested) return nested;
  }
  return undefined;
};
const field = (data: Data, name: string): FormField | undefined => find(editorSchema(data), name);
const areaField = (data: Data, area: string): FormField | undefined =>
  find(find(editorSchema(data), "areas")?.schema ?? [], area);

const only = (area: keyof AreaVisibility): AreaVisibility => ({
  map: false,
  job: false,
  controls: false,
  dock: false,
  [area]: true,
});

const LOCK_TEXT = "Mindestens ein Bereich muss sichtbar sein";

describe("editor layout schema: area switches (AC-248, AC-247)", () => {
  it.each([
    ["map", "Karte"],
    ["job", "Auftrag"],
    ["controls", "Bedienung"],
    ["dock", "Dock"],
  ])("AC-248: offers a switch for the area %s labelled %s", (area, label) => {
    expect([areaField({}, area)?.type, computeLabel({ name: area })]).toEqual(["boolean", label]);
  });

  it("AC-247: locks the only visible area's switch", () => {
    expect(areaField({ areas: only("job") }, "job")?.disabled).toBe(true);
  });

  it("AC-247: leaves the switches of hidden areas operable when one area is visible", () => {
    expect(areaField({ areas: only("job") }, "map")?.disabled).not.toBe(true);
  });

  it.each([
    ["no areas configured", {}],
    ["two areas visible", { areas: { ...only("job"), dock: true } }],
  ])("AC-247: locks no switch with %s", (_title, data: Data) => {
    const locked = ["map", "job", "controls", "dock"].filter(
      (area) => areaField(data, area)?.disabled === true,
    );
    expect(locked).toEqual([]);
  });

  // Partial YAML areas: a missing area counts as visible, like validateAreas in config.ts.
  it("AC-247: locks 'map' when YAML hides all other areas and omits map", () => {
    const areas = { job: false, controls: false, dock: false } as AreaVisibility;
    expect(areaField({ areas }, "map")?.disabled).toBe(true);
  });

  it("AC-247: locks 'dock' when YAML hides all other areas and omits dock", () => {
    const areas = { map: false, job: false, controls: false } as AreaVisibility;
    expect(areaField({ areas }, "dock")?.disabled).toBe(true);
  });

  it("AC-247: explains the locked switch of a partial areas object with the hint text", () => {
    const areas = { job: false, controls: false, dock: false } as AreaVisibility;
    expect(computeHelper({ name: "map" }, { areas })).toBe(LOCK_TEXT);
  });

  it("AC-247: locks no switch when a partial areas object leaves two areas visible", () => {
    const areas = { job: false, controls: false } as AreaVisibility;
    const locked = ["map", "job", "controls", "dock"].filter(
      (area) => areaField({ areas }, area)?.disabled === true,
    );
    expect(locked).toEqual([]);
  });

  it("AC-247: explains the locked switch with the hint text", () => {
    expect(computeHelper({ name: "job" }, { areas: only("job") })).toBe(LOCK_TEXT);
  });

  it("AC-247: shows no lock hint at an operable switch", () => {
    expect(computeHelper({ name: "map" }, { areas: only("job") })).toBeUndefined();
  });

  it("AC-247: shows no lock hint when two areas are visible", () => {
    expect(
      computeHelper({ name: "job" }, { areas: { ...only("job"), dock: true } }),
    ).toBeUndefined();
  });
});

describe("editor layout schema: arrangement and column ratio (AC-248)", () => {
  it("AC-248: offers the arrangement select with the four layouts in order", () => {
    const labels = field({}, "layout")?.selector?.select?.options.map((o) => o.label);
    expect(labels).toEqual(["Standard", "Gestapelt", "Karte links", "Karte rechts"]);
  });

  it("AC-248: uses the config values as option values of the arrangement", () => {
    const values = field({}, "layout")?.selector?.select?.options.map((o) => o.value);
    expect(values).toEqual(["standard", "stacked", "map_left", "map_right"]);
  });

  it("AC-248: labels the arrangement select 'Anordnung'", () => {
    expect(computeLabel({ name: "layout" })).toBe("Anordnung");
  });

  it("AC-248: labels the layout group 'Layout'", () => {
    const group = editorSchema({}).find((f) => f.type === "expandable" && f.title === "Layout");
    expect(group).toBeDefined();
  });

  it.each([["map_left"], ["map_right"]] as const)(
    "AC-248: offers the column ratio with layout %s, in order 1:1, 3:2, 2:1, Automatisch",
    (layout) => {
      const labels = field({ layout }, "column_ratio")?.selector?.select?.options.map(
        (o) => o.label,
      );
      expect(labels).toEqual(["1:1", "3:2", "2:1", "Automatisch"]);
    },
  );

  it("AC-248: uses the config values as option values of the column ratio", () => {
    const values = field({ layout: "map_left" }, "column_ratio")?.selector?.select?.options.map(
      (o) => o.value,
    );
    expect(values).toEqual(["1-1", "3-2", "2-1", "auto"]);
  });

  // AC-248 states "erste Zahl = Kartenspalte"; the label now says so (was plain 'Spaltenanteil').
  it("AC-248: labels the column ratio 'Spaltenanteil (Karte : Rest)'", () => {
    expect(computeLabel({ name: "column_ratio" })).toBe("Spaltenanteil (Karte : Rest)");
  });

  it.each([["standard"], ["stacked"], [undefined]] as const)(
    "AC-248: hides the column ratio with layout %s",
    (layout) => {
      expect(field(layout ? { layout } : {}, "column_ratio")).toBeUndefined();
    },
  );
});

describe("editor layout schema: height follows width (AC-277, AC-280)", () => {
  it("AC-277: offers the switch 'Höhe folgt Breite'", () => {
    expect([
      field({}, "map_height_follows_width")?.type,
      computeLabel({ name: "map_height_follows_width" }),
    ]).toEqual(["boolean", "Höhe folgt Breite"]);
  });

  it("AC-277: explains the switch", () => {
    expect(computeHelper({ name: "map_height_follows_width" })).toBe(
      "Das Kartenbild wird so hoch, wie sein Seitenverhältnis bei der verfügbaren Breite braucht",
    );
  });

  it("AC-277: hides 'Höchsthöhe Kartenbild' while the switch is off", () => {
    expect(field({ map_height_follows_width: false }, "map_max_height")).toBeUndefined();
  });

  it("AC-277: hides 'Höchsthöhe Kartenbild' without a configured switch", () => {
    expect(field({}, "map_max_height")).toBeUndefined();
  });

  it("AC-277: shows 'Höchsthöhe Kartenbild' when the switch is on", () => {
    expect(field({ map_height_follows_width: true }, "map_max_height")).toBeDefined();
  });

  it("AC-277: labels the max height field", () => {
    expect(computeLabel({ name: "map_max_height" })).toBe("Höchsthöhe Kartenbild");
  });

  it("AC-277: offers the max height as a px number field", () => {
    const number = field({ map_height_follows_width: true }, "map_max_height")?.selector?.number;
    expect(number?.unit_of_measurement).toBe("px");
  });

  it("AC-280: does not force the max height (field is optional)", () => {
    expect(field({ map_height_follows_width: true }, "map_max_height")?.required).not.toBe(true);
  });
});

describe("editor layout schema: entity fields stay (AC-8)", () => {
  it("AC-8: keeps the entity field required", () => {
    expect(field({ layout: "map_left" }, "entity")?.required).toBe(true);
  });
});
