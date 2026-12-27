import { describe, expect, it } from "vitest";
import "./index";
import type { RoborockCard } from "./roborock-card";

// Increment 18a (v0.4.2): getGridOptions per instance (ADR 0008, Z-6; AC-272).
// HA reads the grid sizes on the instance on every query, so they may depend on the configuration.

const ALL = { map: true, job: true, controls: true, dock: true };

function cardWith(
  areas?: Partial<Record<"map" | "job" | "controls" | "dock", boolean>>,
  extra = {},
) {
  const card = document.createElement("roborock-card") as RoborockCard;
  card.setConfig({
    type: "custom:roborock-card",
    entity: "vacuum.robert",
    ...(areas ? { areas } : {}),
    ...extra,
  });
  return card;
}

describe("roborock-card instance getGridOptions (AC-272)", () => {
  it("AC-272: reports 12 columns and automatic rows for the default configuration", () => {
    expect(cardWith().getGridOptions()).toMatchObject({ columns: 12, rows: "auto", min_rows: 2 });
  });

  it("AC-272: reports a minimum of 6 columns with all areas visible", () => {
    expect(cardWith(ALL).getGridOptions()).toMatchObject({ min_columns: 6 });
  });

  it.each([
    ["map only", { map: true, job: false, controls: false, dock: false }],
    ["controls only", { map: false, job: false, controls: true, dock: false }],
    ["job and controls", { map: false, job: true, controls: true, dock: false }],
  ])("AC-272: reports a minimum of 6 columns with %s", (_name, areas) => {
    expect(cardWith(areas).getGridOptions()).toMatchObject({ min_columns: 6 });
  });

  it.each([
    ["job only", { map: false, job: true, controls: false, dock: false }],
    ["dock only", { map: false, job: false, controls: false, dock: true }],
    ["job and dock", { map: false, job: true, controls: false, dock: true }],
  ])("AC-272: reports a minimum of 3 columns with %s", (_name, areas) => {
    expect(cardWith(areas).getGridOptions()).toMatchObject({ min_columns: 3 });
  });

  it.each([ALL, { map: false, job: true, controls: false, dock: true }])(
    "AC-272: reports column values that are multiples of 3 (%j)",
    (areas) => {
      const { columns, min_columns } = cardWith(areas).getGridOptions();

      expect([columns % 3, min_columns % 3]).toEqual([0, 0]);
    },
  );

  it("AC-272: keeps automatic rows even when HA stored a fixed row count", () => {
    const options = cardWith(ALL, { grid_options: { rows: 8 } }).getGridOptions();

    expect(options.rows).toBe("auto");
  });

  it("AC-272: follows a later configuration change on the same instance", () => {
    const card = cardWith({ map: false, job: true, controls: false, dock: true });
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert" });

    expect(card.getGridOptions()).toMatchObject({ min_columns: 6 });
  });

  it("AC-272: the static default still assumes all areas (minimum 6 columns)", () => {
    const card = document.createElement("roborock-card") as RoborockCard;
    const staticOptions = (card.constructor as typeof RoborockCard).getGridOptions();

    expect(staticOptions).toMatchObject({ columns: 12, min_columns: 6, rows: "auto", min_rows: 2 });
  });
});
