import { describe, expect, it } from "vitest";
import { parseFeatures } from "./features";

// HA VacuumEntityFeature bits: PAUSE=4, STOP=8, RETURN_HOME=16, START=8192.
const PAUSE = 4;
const STOP = 8;
const RETURN_HOME = 16;
const START = 8192;
const ALL_FOUR = START | PAUSE | STOP | RETURN_HOME;

describe("parseFeatures: known flags (AC-11)", () => {
  it("AC-11: recognizes START, PAUSE, STOP and RETURN_HOME in 30524", () => {
    const { start, pause, stop, return_home } = parseFeatures(30524);
    expect({ start, pause, stop, return_home }).toEqual({
      start: true,
      pause: true,
      stop: true,
      return_home: true,
    });
  });
});

describe("parseFeatures: FAN_SPEED (AC-194, AC-48)", () => {
  const FAN_SPEED = 32;

  it("AC-194: recognizes FAN_SPEED (32)", () => {
    expect(parseFeatures(ALL_FOUR | FAN_SPEED).fan_speed).toBe(true);
  });

  it("AC-48: reports FAN_SPEED as unsupported when the flag is missing", () => {
    expect(parseFeatures(ALL_FOUR).fan_speed).toBe(false);
  });

  it("AC-48: reports FAN_SPEED as unsupported when the attribute is not available", () => {
    expect(parseFeatures(undefined).fan_speed).toBe(false);
  });
});

describe("parseFeatures: missing single flags (AC-12)", () => {
  it.each([
    ["start", ALL_FOUR & ~START],
    ["pause", ALL_FOUR & ~PAUSE],
    ["stop", ALL_FOUR & ~STOP],
    ["return_home", ALL_FOUR & ~RETURN_HOME],
  ] as const)(
    "AC-12: reports only %s as unsupported when its flag is missing",
    (missing, value) => {
      const { start, pause, stop, return_home } = parseFeatures(value);
      const unsupported = Object.entries({ start, pause, stop, return_home })
        .filter(([, supported]) => !supported)
        .map(([name]) => name);
      expect(unsupported).toEqual([missing]);
    },
  );
});

describe("parseFeatures: unknown and missing attribute (AC-13)", () => {
  it("AC-13: ignores unknown bits and keeps the known flags", () => {
    const withUnknown = ALL_FOUR | (1 << 20) | (1 << 14);
    const { start, pause, stop, return_home } = parseFeatures(withUnknown);
    expect([start, pause, stop, return_home]).toEqual([true, true, true, true]);
  });

  it("AC-13: reports no supported flag for the value 0", () => {
    const { start, pause, stop, return_home } = parseFeatures(0);
    expect([start, pause, stop, return_home]).toEqual([false, false, false, false]);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a non-numeric string", "abc"],
    ["NaN", Number.NaN],
  ])("AC-13: marks the attribute as not available when it is %s", (_label, raw) => {
    expect(parseFeatures(raw).available).toBe(false);
  });

  it("AC-13: offers no flag when the attribute is missing", () => {
    const { start, pause, stop, return_home } = parseFeatures(undefined);
    expect([start, pause, stop, return_home]).toEqual([false, false, false, false]);
  });

  it("AC-13: marks a numeric attribute as available", () => {
    expect(parseFeatures(30524).available).toBe(true);
  });
});
