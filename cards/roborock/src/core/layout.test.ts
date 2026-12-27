import { describe, expect, it } from "vitest";
import type { Area, AreaVisibility, LayoutName } from "../types";
import {
  AREAS,
  areaHasContent,
  autoColumn,
  bannerPlace,
  frameMode,
  minColumns,
  planLayout,
} from "./layout";

const visible = (...shown: Area[]): AreaVisibility => ({
  map: shown.includes("map"),
  job: shown.includes("job"),
  controls: shown.includes("controls"),
  dock: shown.includes("dock"),
});

const ALL = visible("map", "job", "controls", "dock");

describe("AREAS (ADR 0008, Z-3)", () => {
  it("AC-251: lists the areas in the reading order map, job, controls, dock", () => {
    expect([...AREAS]).toEqual(["map", "job", "controls", "dock"]);
  });
});

describe("planLayout: standard and stacked", () => {
  it.each([true, false])("AC-252: standard stays one standard block for wide=%s", (wide) => {
    const plan = planLayout({ layout: "standard", areas: ALL, wide });

    expect(plan).toEqual({
      kind: "standard",
      side: null,
      columns: [["map", "job", "controls", "dock"]],
    });
  });

  it("AC-244: standard drops hidden areas from the column", () => {
    const plan = planLayout({
      layout: "standard",
      areas: visible("map", "controls", "dock"),
      wide: true,
    });

    expect(plan.columns).toEqual([["map", "controls", "dock"]]);
  });

  it.each([true, false])("AC-253: stacked is one column in reading order for wide=%s", (wide) => {
    const plan = planLayout({ layout: "stacked", areas: ALL, wide });

    expect(plan).toEqual({
      kind: "stack",
      side: null,
      columns: [["map", "job", "controls", "dock"]],
    });
  });
});

describe("planLayout: below 800 px every template is single column (AC-251)", () => {
  it.each<LayoutName>(["stacked", "map_left", "map_right"])(
    "AC-251: %s is a stack in reading order when not wide",
    (layout) => {
      const plan = planLayout({ layout, areas: ALL, wide: false });

      expect(plan).toEqual({
        kind: "stack",
        side: null,
        columns: [["map", "job", "controls", "dock"]],
      });
    },
  );

  it("AC-251: map_right keeps the map first when not wide", () => {
    const plan = planLayout({ layout: "map_right", areas: ALL, wide: false });

    expect(plan.columns[0]?.[0]).toBe("map");
  });
});

describe("planLayout: map_left and map_right when wide", () => {
  it("AC-254: map_left puts the map left and the rest right in reading order", () => {
    const plan = planLayout({ layout: "map_left", areas: ALL, wide: true });

    expect(plan).toEqual({
      kind: "split",
      side: "left",
      columns: [["map"], ["job", "controls", "dock"]],
    });
  });

  it("AC-255: map_right lists the neighbour column before the map column in DOM order", () => {
    const plan = planLayout({ layout: "map_right", areas: ALL, wide: true });

    expect(plan).toEqual({
      kind: "split",
      side: "right",
      columns: [["job", "controls", "dock"], ["map"]],
    });
  });

  it.each<[LayoutName, Area[]]>([
    ["map_left", ["map", "dock"]],
    ["map_right", ["map", "dock"]],
    ["map_left", ["map", "job"]],
  ])("AC-254: %s splits map from a single other area %j", (layout, shown) => {
    const plan = planLayout({ layout, areas: visible(...shown), wide: true });
    const rest = shown.filter((area) => area !== "map");

    expect(plan.kind).toBe("split");
    expect(plan.columns.flat().sort()).toEqual([...shown].sort());
    expect(plan.columns.find((column) => !column.includes("map"))).toEqual(rest);
  });
});

describe("planLayout: split without a second column falls back to a stack (AC-256)", () => {
  it.each<LayoutName>(["map_left", "map_right"])(
    "AC-256: %s with only the map is a stack",
    (layout) => {
      const plan = planLayout({ layout, areas: visible("map"), wide: true });

      expect(plan).toEqual({ kind: "stack", side: null, columns: [["map"]] });
    },
  );

  it.each<LayoutName>(["map_left", "map_right"])(
    "AC-256: %s without the map is a stack in reading order",
    (layout) => {
      const plan = planLayout({
        layout,
        areas: visible("job", "controls", "dock"),
        wide: true,
      });

      expect(plan).toEqual({
        kind: "stack",
        side: null,
        columns: [["job", "controls", "dock"]],
      });
    },
  );
});

describe("bannerPlace (AC-265)", () => {
  it("AC-265: sits behind the map when the map is visible", () => {
    expect(bannerPlace(ALL)).toBe("after-map");
  });

  it("AC-265: sits behind the map even when the map is the only area", () => {
    expect(bannerPlace(visible("map"))).toBe("after-map");
  });

  it("AC-265: sits before the controls when only the controls are visible", () => {
    expect(bannerPlace(visible("controls", "dock"))).toBe("before-controls");
  });

  it.each<[Area[]]>([[["job"]], [["dock"]], [["job", "dock"]]])(
    "AC-265: is not rendered without map and controls (%j)",
    (shown) => {
      expect(bannerPlace(visible(...shown))).toBeNull();
    },
  );
});

describe("minColumns (AC-272)", () => {
  it.each<[Area[]]>([
    [["map"]],
    [["controls"]],
    [["map", "controls"]],
    [["job", "controls", "dock"]],
  ])("AC-272: is 6 when map or controls are visible (%j)", (shown) => {
    expect(minColumns(visible(...shown))).toBe(6);
  });

  it.each<[Area[]]>([[["job"]], [["dock"]], [["job", "dock"]]])(
    "AC-272: is 3 without map and controls (%j)",
    (shown) => {
      expect(minColumns(visible(...shown))).toBe(3);
    },
  );
});

describe("frameMode precedence (ADR 0008, Z-5)", () => {
  const base = { fixed: false, follow: false, split: false, ratio_auto: false };

  it("AC-282: split with column_ratio auto uses the reference height", () => {
    expect(frameMode({ ...base, split: true, ratio_auto: true })).toBe("reference");
  });

  it("AC-282: the reference height beats a fixed grid height", () => {
    expect(frameMode({ ...base, split: true, ratio_auto: true, fixed: true })).toBe("reference");
  });

  it("AC-282: the reference height beats follow-width", () => {
    expect(frameMode({ ...base, split: true, ratio_auto: true, follow: true })).toBe("reference");
  });

  it("AC-260: a fixed grid height fills the column", () => {
    expect(frameMode({ ...base, fixed: true })).toBe("fill");
  });

  it("AC-260: a fixed grid height beats follow-width", () => {
    expect(frameMode({ ...base, fixed: true, follow: true })).toBe("fill");
  });

  it("AC-260: a fixed grid height fills in a split with a fixed ratio", () => {
    expect(frameMode({ ...base, fixed: true, split: true })).toBe("fill");
  });

  it("AC-278: follow-width uses the unclamped ratio", () => {
    expect(frameMode({ ...base, follow: true })).toBe("follow");
  });

  it("AC-282: column_ratio auto without a split has no effect", () => {
    expect(frameMode({ ...base, ratio_auto: true })).toBe("clamped");
  });

  it("AC-243: without any option the frame behaves like v0.4.1", () => {
    expect(frameMode(base)).toBe("clamped");
  });
});

describe("autoColumn (ADR 0008, Z-7, R-1 option a)", () => {
  it("AC-282: width equals ratio times reference height inside the limits", () => {
    expect(autoColumn({ raw: 1.2, refHeight: 500, total: 1000 })).toBeCloseTo(600, 5);
  });

  it.each([0.8, 1, 1.2, 1.3])(
    "AC-283: the frame covers the area fully inside the limits (r=%s)",
    (r) => {
      const width = autoColumn({ raw: r, refHeight: 600, total: 1400 });

      expect(width / 600).toBeCloseTo(r, 5);
    },
  );

  it("AC-282: is limited to one third of the total width below", () => {
    expect(autoColumn({ raw: 0.5, refHeight: 400, total: 1000 })).toBeCloseTo(1000 / 3, 5);
  });

  it("AC-282: is limited to two thirds of the total width above", () => {
    expect(autoColumn({ raw: 3, refHeight: 600, total: 1000 })).toBeCloseTo(2000 / 3, 5);
  });

  it("AC-282: shows a 1:1 frame without a crop", () => {
    expect(autoColumn({ raw: null, refHeight: 500, total: 1000 })).toBeCloseTo(500, 5);
  });

  it("AC-282: a missing crop is limited like any other ratio", () => {
    expect(autoColumn({ raw: null, refHeight: 200, total: 1000 })).toBeCloseTo(1000 / 3, 5);
  });

  it("R-1: leaves the neighbour column at least 320 px below the upper limit", () => {
    // 2/3 of 900 = 600 would leave 300 px; the minimum of 320 px wins.
    expect(autoColumn({ raw: 3, refHeight: 600, total: 900 })).toBeCloseTo(580, 5);
  });

  it.each([
    { total: 450, raw: 1, refHeight: 500 },
    { total: 300, raw: 3, refHeight: 600 },
  ])("R-1: one third of a narrow total ($total px) wins over the neighbour minimum", (input) => {
    expect(autoColumn(input)).toBeCloseTo(input.total / 3, 5);
  });

  it("R-1: applies the minimum width to ratios between the limits as well", () => {
    // r * H = 590 px is below 2/3 of 900 (600) but would leave only 310 px; the 320 px minimum caps it at 580.
    expect(autoColumn({ raw: 1.18, refHeight: 500, total: 900 })).toBeCloseTo(580, 5);
  });

  it("R-1: does not reduce a width that already leaves 320 px", () => {
    expect(autoColumn({ raw: 1, refHeight: 600, total: 1000 })).toBeCloseTo(600, 5);
  });
});

describe("areaHasContent (AC-268)", () => {
  const known = { vacuumKnown: true, hasDock: false, hasJob: false };

  it.each<Area>(["map", "controls"])("AC-268: %s has content once the vacuum is known", (area) => {
    expect(areaHasContent(area, known)).toBe(true);
  });

  it.each<Area>(["map", "controls"])("AC-268: %s has no content for an unknown vacuum", (area) => {
    expect(areaHasContent(area, { ...known, vacuumKnown: false })).toBe(false);
  });

  it("AC-268: dock has no content without dock tiles", () => {
    expect(areaHasContent("dock", known)).toBe(false);
  });

  it("AC-268: dock has content with dock tiles", () => {
    expect(areaHasContent("dock", { ...known, hasDock: true })).toBe(true);
  });

  it("AC-268: job has no content without a job list", () => {
    expect(areaHasContent("job", known)).toBe(false);
  });

  it("AC-268: job has content when the job list renders something", () => {
    expect(areaHasContent("job", { ...known, hasJob: true })).toBe(true);
  });
});
