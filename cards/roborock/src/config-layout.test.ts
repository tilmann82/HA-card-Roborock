import { describe, expect, it } from "vitest";
import { validateConfig } from "./config";

/*
 * Increment 18a (v0.4.2): layout configuration (ADR 0008, Z-1).
 * Keys: areas { map, job, controls, dock }, layout, column_ratio, map_height_follows_width, map_max_height.
 * validateConfig returns the normalized configuration with all defaults filled in.
 */

const base = { type: "custom:roborock-card", entity: "vacuum.robert" };
const withOptions = (options: Record<string, unknown>) => ({ ...base, ...options });
const ALL_AREAS = { map: true, job: true, controls: true, dock: true };

describe("validateConfig: defaults without new keys (AC-243)", () => {
  it("AC-243: shows all four areas", () => {
    expect(validateConfig(base).areas).toEqual(ALL_AREAS);
  });

  it("AC-243: uses the standard layout", () => {
    expect(validateConfig(base).layout).toBe("standard");
  });

  it("AC-243: uses the column ratio 1-1", () => {
    expect(validateConfig(base).column_ratio).toBe("1-1");
  });

  it("AC-243: keeps the map height not following the width", () => {
    expect(validateConfig(base).map_height_follows_width).toBe(false);
  });

  it("AC-243: sets no maximum map height", () => {
    expect(validateConfig(base).map_max_height).toBeUndefined();
  });

  it("AC-243: still accepts grid_options with a row count without error", () => {
    expect(() =>
      validateConfig(withOptions({ grid_options: { rows: 8, columns: 12 } })),
    ).not.toThrow();
  });
});

describe("validateConfig: areas (AC-244, AC-246, AC-249)", () => {
  it("AC-244: treats a missing area key as visible", () => {
    expect(validateConfig(withOptions({ areas: { dock: false } })).areas).toEqual({
      ...ALL_AREAS,
      dock: false,
    });
  });

  it("AC-244: treats an empty areas object like the default", () => {
    expect(validateConfig(withOptions({ areas: {} })).areas).toEqual(ALL_AREAS);
  });

  it("AC-244: accepts a single visible area", () => {
    const areas = { map: false, job: false, controls: true, dock: false };

    expect(validateConfig(withOptions({ areas })).areas).toEqual(areas);
  });

  it("AC-246: rejects a configuration with all four areas hidden", () => {
    const areas = { map: false, job: false, controls: false, dock: false };

    expect(() => validateConfig(withOptions({ areas }))).toThrow(
      "Mindestens ein Bereich muss sichtbar sein",
    );
  });

  it("AC-249: names the unknown area and the valid ones", () => {
    expect(() => validateConfig(withOptions({ areas: { sidebar: true } }))).toThrow(
      "Unbekannter Bereich in 'areas': sidebar. Gültig: map, job, controls, dock",
    );
  });

  it("AC-249: rejects an area value that is not a boolean", () => {
    expect(() => validateConfig(withOptions({ areas: { map: "yes" } }))).toThrow(/areas\.map/);
  });

  it.each([["map", "job"], "map", 5])(
    "AC-249: rejects areas that is not an object (%j)",
    (areas) => {
      expect(() => validateConfig(withOptions({ areas }))).toThrow(/'areas'/);
    },
  );
});

describe("validateConfig: layout (AC-249)", () => {
  it.each(["standard", "stacked", "map_left", "map_right"])(
    "AC-249: accepts the layout %s",
    (layout) => {
      expect(validateConfig(withOptions({ layout })).layout).toBe(layout);
    },
  );

  it("AC-249: names the wrong layout value", () => {
    expect(() => validateConfig(withOptions({ layout: "grid" }))).toThrow(/grid/);
  });

  it("AC-249: names the valid layout values", () => {
    expect(() => validateConfig(withOptions({ layout: "grid" }))).toThrow(
      /standard, stacked, map_left, map_right/,
    );
  });

  it("AC-249: treats an empty layout as not set", () => {
    expect(validateConfig(withOptions({ layout: "" })).layout).toBe("standard");
  });
});

describe("validateConfig: column_ratio (AC-249)", () => {
  it.each(["1-1", "3-2", "2-1", "auto"])("AC-249: accepts the column ratio %s", (column_ratio) => {
    expect(validateConfig(withOptions({ layout: "map_left", column_ratio })).column_ratio).toBe(
      column_ratio,
    );
  });

  it("AC-249: names the wrong column ratio value", () => {
    expect(() => validateConfig(withOptions({ column_ratio: "3:2" }))).toThrow(/3:2/);
  });

  it("AC-249: names the valid column ratio values", () => {
    expect(() => validateConfig(withOptions({ column_ratio: "3:2" }))).toThrow(
      /1-1, 3-2, 2-1, auto/,
    );
  });

  it("AC-249: rejects the YAML 1.1 sexagesimal number 182 that an unquoted 3:2 turns into", () => {
    expect(() => validateConfig(withOptions({ column_ratio: 182 }))).toThrow(/182/);
  });

  it("AC-249: treats an empty column ratio as not set", () => {
    expect(validateConfig(withOptions({ column_ratio: "" })).column_ratio).toBe("1-1");
  });

  it.each(["standard", "stacked"])("AC-249: a valid column ratio with %s is no error", (layout) => {
    expect(() => validateConfig(withOptions({ layout, column_ratio: "2-1" }))).not.toThrow();
  });
});

describe("validateConfig: map height (AC-249, AC-277, AC-280)", () => {
  it("AC-277: accepts map_height_follows_width true", () => {
    expect(
      validateConfig(withOptions({ map_height_follows_width: true })).map_height_follows_width,
    ).toBe(true);
  });

  it.each(["yes", 1, "true"])("AC-277: rejects map_height_follows_width %j", (value) => {
    expect(() => validateConfig(withOptions({ map_height_follows_width: value }))).toThrow(
      /'map_height_follows_width'/,
    );
  });

  it.each([120, 900, 4000])("AC-280: accepts map_max_height %s", (map_max_height) => {
    const config = validateConfig(withOptions({ map_height_follows_width: true, map_max_height }));

    expect(config.map_max_height).toBe(map_max_height);
  });

  it.each([119, 4001, 1.5, 0, -300, "abc", "900"])(
    "AC-280: rejects map_max_height %j",
    (map_max_height) => {
      expect(() =>
        validateConfig(withOptions({ map_height_follows_width: true, map_max_height })),
      ).toThrow(/'map_max_height'/);
    },
  );

  it("AC-280: names the valid range in the error", () => {
    expect(() =>
      validateConfig(withOptions({ map_height_follows_width: true, map_max_height: 119 })),
    ).toThrow(/120.*4000/);
  });

  it("AC-280: treats an empty map_max_height as not set", () => {
    const config = validateConfig(
      withOptions({ map_height_follows_width: true, map_max_height: "" }),
    );

    expect(config.map_max_height).toBeUndefined();
  });

  it("AC-280: rejects an invalid map_max_height while map_height_follows_width is off", () => {
    expect(() =>
      validateConfig(withOptions({ map_height_follows_width: false, map_max_height: 119 })),
    ).toThrow(/'map_max_height'/);
  });

  it("AC-249: a valid map_max_height without map_height_follows_width is no error", () => {
    expect(() => validateConfig(withOptions({ map_max_height: 900 }))).not.toThrow();
  });
});
