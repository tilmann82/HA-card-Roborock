import { describe, expect, it } from "vitest";
import { type ActionId, buildControls } from "./actions";

const ALL = 30524;
const START = 8192;
const PAUSE = 4;
const STOP = 8;
const RETURN_HOME = 16;
const ALL_FOUR = START | PAUSE | STOP | RETURN_HOME;

const ids = (features: unknown, state: string | null = "docked"): ActionId[] =>
  buildControls({ supported_features: features, state }).actions.map((a) => a.id);

const enabled = (features: unknown, state: string | null, id: ActionId): boolean | undefined =>
  buildControls({ supported_features: features, state }).actions.find((a) => a.id === id)?.enabled;

describe("buildControls: offered actions (AC-11, AC-12)", () => {
  it("AC-11: offers start, pause, stop and return_home in this order for 30524", () => {
    expect(ids(ALL)).toEqual(["start", "pause", "stop", "return_home"]);
  });

  it.each([
    ["start", ALL_FOUR & ~START, ["pause", "stop", "return_home"]],
    ["pause", ALL_FOUR & ~PAUSE, ["start", "stop", "return_home"]],
    ["stop", ALL_FOUR & ~STOP, ["start", "pause", "return_home"]],
    ["return_home", ALL_FOUR & ~RETURN_HOME, ["start", "pause", "stop"]],
  ])("AC-12: hides exactly %s when its flag is missing", (_missing, features, expected) => {
    expect(ids(features)).toEqual(expected);
  });
});

describe("buildControls: unknown flags and missing attribute (AC-13)", () => {
  it("AC-13: ignores unknown flags", () => {
    expect(ids(ALL_FOUR | (1 << 20))).toEqual(["start", "pause", "stop", "return_home"]);
  });

  it("AC-13: offers no actions when the attribute is missing", () => {
    expect(ids(undefined)).toEqual([]);
  });

  it("AC-13: requests a notice when the attribute is missing", () => {
    expect(buildControls({ supported_features: undefined, state: "docked" }).notice).toBe(
      "no_features",
    );
  });

  it("AC-13: requests no notice when the attribute is present", () => {
    expect(buildControls({ supported_features: ALL, state: "docked" }).notice).toBeNull();
  });

  it("AC-13: does not throw for a non-numeric attribute", () => {
    expect(() => buildControls({ supported_features: "abc", state: "docked" })).not.toThrow();
  });
});

describe("buildControls: activation by state (AC-14, AC-15, AC-16)", () => {
  it("AC-14: enables start while docked", () => {
    expect(enabled(ALL, "docked", "start")).toBe(true);
  });

  it("AC-16: disables pause while docked", () => {
    expect(enabled(ALL, "docked", "pause")).toBe(false);
  });

  // Assumption (spec silent): nothing to stop or return from while docked.
  it("AC-16: disables stop while docked (assumption)", () => {
    expect(enabled(ALL, "docked", "stop")).toBe(false);
  });

  it("AC-16: disables return_home while docked (assumption)", () => {
    expect(enabled(ALL, "docked", "return_home")).toBe(false);
  });

  it.each(["pause", "stop", "return_home"] as const)("AC-15: enables %s while cleaning", (id) => {
    expect(enabled(ALL, "cleaning", id)).toBe(true);
  });

  // Assumption (spec silent): start is not meaningful while already cleaning.
  it("AC-16: disables start while cleaning (assumption)", () => {
    expect(enabled(ALL, "cleaning", "start")).toBe(false);
  });

  // Assumption (spec silent): start resumes a paused run.
  it("AC-14: enables start while paused so the run can be resumed (assumption)", () => {
    expect(enabled(ALL, "paused", "start")).toBe(true);
  });

  it("AC-16: disables pause while paused", () => {
    expect(enabled(ALL, "paused", "pause")).toBe(false);
  });
});

describe("buildControls: activation table assumptions (AC-16)", () => {
  it.each([
    ["returning", { start: true, pause: true, stop: true, return_home: false }],
    ["idle", { start: true, pause: false, stop: false, return_home: true }],
    ["error", { start: true, pause: false, stop: false, return_home: true }],
    ["paused", { start: true, pause: false, stop: true, return_home: true }],
  ] as const)("AC-16: activates actions as assumed while %s (assumption)", (state, expected) => {
    const actions = buildControls({ supported_features: ALL, state }).actions;
    expect(Object.fromEntries(actions.map((a) => [a.id, a.enabled]))).toEqual(expected);
  });

  it.each(["unknown", "unavailable", null] as const)(
    "AC-17: disables every action while state is %s (assumption)",
    (state) => {
      const actions = buildControls({ supported_features: ALL, state }).actions;
      expect(actions.some((a) => a.enabled)).toBe(false);
    },
  );
});

describe("buildControls: unavailable device (AC-17)", () => {
  it("AC-17: keeps supported actions but disables every one when the vacuum is unavailable", () => {
    const actions = buildControls({ supported_features: ALL, state: "unavailable" }).actions;
    expect(actions.map((a) => [a.id, a.enabled])).toEqual([
      ["start", false],
      ["pause", false],
      ["stop", false],
      ["return_home", false],
    ]);
  });

  it("AC-17: disables every action while no state is known", () => {
    const actions = buildControls({ supported_features: ALL, state: null }).actions;
    expect(actions.some((a) => a.enabled)).toBe(false);
  });
});
