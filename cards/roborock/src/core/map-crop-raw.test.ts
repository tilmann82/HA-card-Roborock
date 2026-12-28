import { describe, expect, it } from "vitest";
import { type Crop, type FrameState, INITIAL_FRAME, nextFrame } from "./map-crop";

/*
 * Increment 18f (v0.4.2; ADR 0008 Z-5, option A; AC-278, AC-281, AC-263, AC-243).
 * `FrameState.raw` is the unclamped ratio of the shown crop. It follows the same rules as `ratio`
 * (10 % threshold relative to the kept value, reset on entity change and "reset"), but is compared
 * on its own values. `ratio` stays the clamped value of v0.4.1.
 * `raw` is read through a cast until the field exists in the type.
 */

type WithRaw = FrameState & { raw: number | null };
const rawOf = (state: FrameState): number | null | undefined => (state as WithRaw).raw;

const crop = (r: number): Crop => ({ x: 0, y: 0, w: 1, h: 1, r });
const measured = (state: FrameState, r: number | null, imageKey = "image.a"): FrameState =>
  nextFrame(state, { type: "measured", imageKey, crop: r === null ? null : crop(r) });
const shown = (r: number, imageKey = "image.a") => measured(INITIAL_FRAME, r, imageKey);

describe("nextFrame.raw: first image (AC-278, AC-281)", () => {
  it("AC-278: starts without a raw ratio", () => {
    expect(rawOf(INITIAL_FRAME)).toBeNull();
  });

  it.each([0.3, 0.5, 0.8, 1, 2, 3.5])(
    "AC-278: takes the unclamped ratio %s of the first crop",
    (r) => {
      expect(rawOf(shown(r))).toBe(r);
    },
  );

  it("AC-243: keeps the clamped ratio for a wide crop (3.5 -> 2)", () => {
    expect(shown(3.5).ratio).toBe(2);
  });

  it("AC-243: keeps the clamped ratio for a tall crop (0.3 -> 0.5)", () => {
    expect(shown(0.3).ratio).toBe(0.5);
  });

  it("AC-285: keeps raw null when the first image has no crop", () => {
    expect(rawOf(measured(INITIAL_FRAME, null))).toBeNull();
  });
});

describe("nextFrame.raw: 10 % threshold relative to the kept value (AC-283)", () => {
  const values = [0.3, 0.5, 1, 3, 4];

  it.each(values)("AC-283: keeps R=%s when r is 7 %% above", (R) => {
    expect(rawOf(measured(shown(R), R * 1.07))).toBe(R);
  });

  it.each(values)("AC-283: keeps R=%s when r is 7 %% below", (R) => {
    expect(rawOf(measured(shown(R), R * 0.93))).toBe(R);
  });

  it.each(values)("AC-283: keeps R=%s when r is exactly 10 %% above", (R) => {
    expect(rawOf(measured(shown(R), R * 1.1))).toBe(R);
  });

  it.each(values)("AC-283: keeps R=%s when r is exactly 10 %% below", (R) => {
    expect(rawOf(measured(shown(R), R * 0.9))).toBe(R);
  });

  it.each(values)("AC-283: takes the new value when r is 12 %% above R=%s", (R) => {
    expect(rawOf(measured(shown(R), R * 1.12))).toBeCloseTo(R * 1.12, 9);
  });

  it.each(values)("AC-283: takes the new value when r is 12 %% below R=%s", (R) => {
    expect(rawOf(measured(shown(R), R * 0.88))).toBeCloseTo(R * 0.88, 9);
  });

  it("AC-283: compares against the kept value, not against the previous image (no summed drift)", () => {
    let s = shown(3);
    s = measured(s, 3.24);
    s = measured(s, 3.48);
    expect(rawOf(s)).toBe(3.48);
  });
});

describe("nextFrame.raw: independent of the clamped ratio (AC-243)", () => {
  it("AC-281: raw moves beyond the clamp while ratio stays at the limit", () => {
    const s = measured(shown(2.2), 2.5);

    expect({ raw: rawOf(s), ratio: s.ratio }).toEqual({ raw: 2.5, ratio: 2 });
  });

  it("AC-243: ratio stays put when only raw crosses its own threshold", () => {
    const s = measured(shown(3), 3.5);

    expect(s.ratio).toBe(2);
  });

  it("AC-243: raw stays put when only the ratio would have changed nothing", () => {
    const s = measured(shown(3), 3.2);

    expect({ raw: rawOf(s), ratio: s.ratio }).toEqual({ raw: 3, ratio: 2 });
  });

  it("AC-263: a tall crop below the lower limit keeps its raw ratio 1/3", () => {
    const s = shown(1 / 3);

    expect({ raw: rawOf(s), ratio: s.ratio }).toEqual({ raw: 1 / 3, ratio: 0.5 });
  });
});

describe("nextFrame.raw: image changes and reset (same rules as ratio)", () => {
  it("AC-283: another image entity takes the new raw even within 10 %", () => {
    expect(rawOf(measured(shown(3, "image.a"), 3.1, "image.b"))).toBe(3.1);
  });

  it("AC-97: keeps raw when a follow-up image of the same entity has no crop", () => {
    expect(rawOf(measured(shown(3), null))).toBe(3);
  });

  it("AC-97: drops raw when another entity has no crop", () => {
    expect(rawOf(measured(shown(3, "image.a"), null, "image.b"))).toBeNull();
  });

  it("AC-97: a reset clears raw", () => {
    expect(rawOf(nextFrame(shown(3), { type: "reset" }))).toBeNull();
  });
});
