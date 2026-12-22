// Increment 8b (ADR 0007): pure crop logic. Signatures chosen where the ADR leaves them open:
//  - AlphaSample { data (RGBA), width, height, scale }; scale = original pixels per sample pixel.
//  - contentBounds(sample) -> { left, top, right, bottom } in sample pixels (right/bottom exclusive)
//    or null if every alpha is 0. For scale > 1 the box grows by one sample pixel per side (clamped).
//  - cropFromBounds(bounds, width, height) -> { x, y, w, h, r }: fractions 0..1 incl. 2 % margin,
//    clamped to the image; r = unclamped ratio w*W / (h*H). Width/height are those of the bounds' grid.
//  - clampRatio(r) limits to 1/2..2. sampleFactor(w, h) = ceil(sqrt(px / MAX_SAMPLE_PIXELS)), min 1.
//  - nextFrame(state, event): event "measured" { imageKey, crop | null } or "reset".
//    Reducer clamps crop.r itself. State { ratio: number | null, imageKey: string | null }.
//  - cropStyle(crop) -> { "--rc-crop-x|y|w|h|r": String(value) }.
import { describe, expect, it } from "vitest";
import {
  type AlphaSample,
  type Crop,
  clampRatio,
  contentBounds,
  cropFromBounds,
  cropStyle,
  INITIAL_FRAME,
  nextFrame,
  sampleFactor,
} from "./map-crop";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  alpha?: number;
}

const sampleOf = (width: number, height: number, rects: Rect[], scale = 1): AlphaSample => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const { x, y, w, h, alpha = 255 } of rects) {
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) {
        const i = (row * width + col) * 4;
        data[i] = 10;
        data[i + 1] = 20;
        data[i + 2] = 30;
        data[i + 3] = alpha;
      }
    }
  }
  return { data, width, height, scale };
};

const crop = (r: number): Crop => ({ x: 0.1, y: 0.1, w: 0.5, h: 0.5, r });

describe("contentBounds: bounding box of non-transparent pixels (AC-92)", () => {
  it("AC-92: returns the box around content surrounded by transparent border", () => {
    const sample = sampleOf(100, 100, [{ x: 20, y: 30, w: 20, h: 40 }]);
    expect(contentBounds(sample)).toEqual({ left: 20, top: 30, right: 40, bottom: 70 });
  });

  it("AC-92: covers several separate content areas with one box", () => {
    const sample = sampleOf(100, 100, [
      { x: 10, y: 50, w: 5, h: 5 },
      { x: 80, y: 20, w: 5, h: 5 },
    ]);
    expect(contentBounds(sample)).toEqual({ left: 10, top: 20, right: 85, bottom: 55 });
  });

  it("AC-92: includes a single pixel in the corner (e.g. robot at the edge)", () => {
    const sample = sampleOf(100, 100, [
      { x: 40, y: 40, w: 10, h: 10 },
      { x: 99, y: 99, w: 1, h: 1 },
    ]);
    expect(contentBounds(sample)).toEqual({ left: 40, top: 40, right: 100, bottom: 100 });
  });

  it("AC-92: returns the full image when content reaches all edges", () => {
    const sample = sampleOf(8, 6, [{ x: 0, y: 0, w: 8, h: 6 }]);
    expect(contentBounds(sample)).toEqual({ left: 0, top: 0, right: 8, bottom: 6 });
  });

  it("AC-92: handles a 1x1 filled image", () => {
    expect(contentBounds(sampleOf(1, 1, [{ x: 0, y: 0, w: 1, h: 1 }]))).toEqual({
      left: 0,
      top: 0,
      right: 1,
      bottom: 1,
    });
  });

  it("AC-97: returns null for a 1x1 transparent image", () => {
    expect(contentBounds(sampleOf(1, 1, []))).toBeNull();
  });

  it("AC-97: returns null for a fully transparent image", () => {
    expect(contentBounds(sampleOf(50, 40, []))).toBeNull();
  });

  it("AC-92: counts alpha 1 as content", () => {
    const sample = sampleOf(20, 20, [{ x: 5, y: 6, w: 2, h: 2, alpha: 1 }]);
    expect(contentBounds(sample)).toEqual({ left: 5, top: 6, right: 7, bottom: 8 });
  });

  it("AC-92: treats alpha 0 as transparent even when color channels are set", () => {
    const sample = sampleOf(20, 20, [
      { x: 0, y: 0, w: 20, h: 20, alpha: 0 },
      { x: 8, y: 9, w: 2, h: 2 },
    ]);
    expect(contentBounds(sample)).toEqual({ left: 8, top: 9, right: 10, bottom: 11 });
  });

  it("AC-92: widens the box by one sample pixel per side when scale > 1", () => {
    const sample = sampleOf(50, 50, [{ x: 10, y: 20, w: 5, h: 5 }], 2);
    expect(contentBounds(sample)).toEqual({ left: 9, top: 19, right: 16, bottom: 26 });
  });

  it("AC-92: clamps the widened box to the sample edges when scale > 1", () => {
    const sample = sampleOf(50, 50, [{ x: 0, y: 0, w: 50, h: 50 }], 3);
    expect(contentBounds(sample)).toEqual({ left: 0, top: 0, right: 50, bottom: 50 });
  });

  it("AC-97: still returns null for a transparent sample with scale > 1", () => {
    expect(contentBounds(sampleOf(50, 50, [], 2))).toBeNull();
  });
});

describe("sampleFactor: downscaling above the pixel budget (ADR 0007)", () => {
  it("uses full resolution up to 4 megapixels", () => {
    expect(sampleFactor(2000, 2000)).toBe(1);
  });

  it("uses factor 2 just above 4 megapixels", () => {
    expect(sampleFactor(2001, 2000)).toBe(2);
  });

  it("uses factor 2 at 16 megapixels", () => {
    expect(sampleFactor(4000, 4000)).toBe(2);
  });

  it("rounds the factor up to the next integer", () => {
    expect(sampleFactor(4001, 4000)).toBe(3);
  });

  it("uses factor 1 for a tiny image", () => {
    expect(sampleFactor(1, 1)).toBe(1);
  });
});

describe("cropFromBounds: 2 % margin and clamping (AC-92)", () => {
  it("AC-92: adds 2 % of image width left/right and 2 % of height top/bottom", () => {
    const c = cropFromBounds({ left: 20, top: 30, right: 40, bottom: 70 }, 100, 100);
    expect(c.x).toBeCloseTo(0.18);
    expect(c.y).toBeCloseTo(0.28);
    expect(c.w).toBeCloseTo(0.24);
    expect(c.h).toBeCloseTo(0.44);
  });

  it("AC-92: uses width for horizontal and height for vertical margin on non-square images", () => {
    const c = cropFromBounds({ left: 100, top: 50, right: 200, bottom: 100 }, 400, 200);
    expect(c.x).toBeCloseTo((100 - 8) / 400);
    expect(c.y).toBeCloseTo((50 - 4) / 200);
    expect(c.w).toBeCloseTo((100 + 16) / 400);
    expect(c.h).toBeCloseTo((50 + 8) / 200);
  });

  it("AC-92: clamps the margin at the image edges", () => {
    const c = cropFromBounds({ left: 0, top: 1, right: 100, bottom: 99 }, 100, 100);
    expect(c.x).toBe(0);
    expect(c.y).toBe(0);
    expect(c.w).toBe(1);
    expect(c.h).toBe(1);
  });

  it("AC-92: clamps only the side that hits the edge", () => {
    const c = cropFromBounds({ left: 1, top: 30, right: 50, bottom: 60 }, 100, 100);
    expect(c.x).toBe(0);
    expect(c.w).toBeCloseTo(0.52);
  });

  it("AC-92: returns the whole image for a 1x1 filled image", () => {
    const c = cropFromBounds({ left: 0, top: 0, right: 1, bottom: 1 }, 1, 1);
    expect(c).toEqual({ x: 0, y: 0, w: 1, h: 1, r: 1 });
  });

  it("AC-94: reports the ratio of the crop in pixels", () => {
    const c = cropFromBounds({ left: 20, top: 30, right: 40, bottom: 70 }, 100, 100);
    expect(c.r).toBeCloseTo(24 / 44);
  });

  it("AC-94: includes image aspect in the ratio for non-square images", () => {
    const c = cropFromBounds({ left: 0, top: 0, right: 400, bottom: 100 }, 400, 200);
    expect(c.r).toBeCloseTo(400 / (100 + 4));
  });

  it("AC-94: does not clamp the reported ratio itself", () => {
    const c = cropFromBounds({ left: 0, top: 0, right: 1000, bottom: 10 }, 1000, 1000);
    expect(c.r).toBeGreaterThan(2);
  });
});

describe("clampRatio (AC-94)", () => {
  it("AC-94: raises ratios below 1/2 to 1/2", () => {
    expect(clampRatio(0.3)).toBe(0.5);
  });

  it("AC-94: keeps exactly 1/2", () => {
    expect(clampRatio(0.5)).toBe(0.5);
  });

  it("AC-94: keeps ratios inside the range", () => {
    expect(clampRatio(1.37)).toBe(1.37);
  });

  it("AC-94: keeps exactly 2/1", () => {
    expect(clampRatio(2)).toBe(2);
  });

  it("AC-94: lowers ratios above 2/1 to 2/1", () => {
    expect(clampRatio(3.5)).toBe(2);
  });
});

describe("nextFrame: first image (AC-96, AC-97)", () => {
  it("AC-94: takes the clamped ratio of the first crop", () => {
    const s = nextFrame(INITIAL_FRAME, { type: "measured", imageKey: "image.a", crop: crop(0.3) });
    expect(s.ratio).toBe(0.5);
  });

  it("AC-94: takes an in-range ratio of the first crop unchanged", () => {
    const s = nextFrame(INITIAL_FRAME, { type: "measured", imageKey: "image.a", crop: crop(0.8) });
    expect(s.ratio).toBe(0.8);
  });

  it("AC-97: keeps the default ratio (null) when the first image has no crop", () => {
    const s = nextFrame(INITIAL_FRAME, { type: "measured", imageKey: "image.a", crop: null });
    expect(s.ratio).toBeNull();
  });

  it("AC-98: remembers the image entity of the measured image", () => {
    const s = nextFrame(INITIAL_FRAME, { type: "measured", imageKey: "image.a", crop: crop(1) });
    expect(s.imageKey).toBe("image.a");
  });
});

describe("nextFrame: 10 % threshold is robust against floating point (AC-98)", () => {
  const ratios = [0.5, 0.7, 1.3, 1.7, 2];
  const start = (R: number) =>
    nextFrame(INITIAL_FRAME, { type: "measured", imageKey: "image.a", crop: crop(R) });
  const next = (R: number, r: number) =>
    nextFrame(start(R), { type: "measured", imageKey: "image.a", crop: crop(r) }).ratio;

  it.each(ratios)("AC-98: keeps R=%s when r is exactly 10 %% above", (R) => {
    expect(next(R, R * 1.1)).toBe(R);
  });

  it.each(ratios)("AC-98: keeps R=%s when r is exactly 10 %% below", (R) => {
    expect(next(R, R * 0.9)).toBe(R);
  });

  it.each(ratios)("AC-98: takes the new ratio when r is just above 10 %% over R=%s", (R) => {
    const r = R * 1.1 + 1e-6;

    expect(next(R, r)).toBeCloseTo(clampRatio(r), 9);
  });

  it.each(ratios)("AC-98: takes the new ratio when r is just below 10 %% under R=%s", (R) => {
    const r = R * 0.9 - 1e-6;

    expect(next(R, r)).toBeCloseTo(clampRatio(r), 9);
  });
});

describe("nextFrame: follow-up image of the same entity (AC-98)", () => {
  const shown = (r: number) =>
    nextFrame(INITIAL_FRAME, { type: "measured", imageKey: "image.a", crop: crop(r) });
  const follow = (r: number, ratio: number) =>
    nextFrame(shown(ratio), { type: "measured", imageKey: "image.a", crop: crop(r) });

  it("AC-98: keeps R when the new ratio is slightly larger within 10 %", () => {
    expect(follow(1.05, 1).ratio).toBe(1);
  });

  it("AC-98: keeps R when the new ratio is slightly smaller within 10 %", () => {
    expect(follow(0.95, 1).ratio).toBe(1);
  });

  it("AC-98: keeps R when the deviation is exactly 10 % above", () => {
    expect(follow(1.1, 1).ratio).toBe(1);
  });

  it("AC-98: keeps R when the deviation is exactly 10 % below", () => {
    expect(follow(0.9, 1).ratio).toBe(1);
  });

  it("AC-98: takes the new ratio when it is more than 10 % above R", () => {
    expect(follow(1.11, 1).ratio).toBe(1.11);
  });

  it("AC-98: takes the new ratio when it is more than 10 % below R", () => {
    expect(follow(0.89, 1).ratio).toBe(0.89);
  });

  it("AC-98: measures the deviation relative to R, not to the new ratio", () => {
    // |1.5 - 1.35| / 1.35 = 0.111 (> 10 %), but |1.5 - 1.35| / 1.5 = 0.10
    expect(follow(1.5, 1.35).ratio).toBe(1.5);
  });

  it("AC-98: compares the clamped ratio, not the raw one", () => {
    // raw 2.4 deviates by 20 % from 2, clamped 2 deviates by 0 %
    expect(follow(2.4, 2).ratio).toBe(2);
  });

  it("AC-98: compares against R and not against the previous image (no summed drift)", () => {
    let s = shown(1);
    s = nextFrame(s, { type: "measured", imageKey: "image.a", crop: crop(1.08) });
    s = nextFrame(s, { type: "measured", imageKey: "image.a", crop: crop(1.16) });
    expect(s.ratio).toBe(1.16);
  });

  it("AC-98: keeps R after several small deviations", () => {
    let s = shown(1);
    s = nextFrame(s, { type: "measured", imageKey: "image.a", crop: crop(1.08) });
    s = nextFrame(s, { type: "measured", imageKey: "image.a", crop: crop(0.93) });
    expect(s.ratio).toBe(1);
  });

  it("AC-97: keeps R when the follow-up image has no crop", () => {
    const s = nextFrame(shown(1.4), { type: "measured", imageKey: "image.a", crop: null });
    expect(s.ratio).toBe(1.4);
  });

  it("AC-97: a failed follow-up does not reset the remembered entity", () => {
    const s = nextFrame(shown(1.4), { type: "measured", imageKey: "image.a", crop: null });
    expect(s.imageKey).toBe("image.a");
  });

  it("AC-98: after a failed follow-up the next crop is still compared against R", () => {
    let s = shown(1.4);
    s = nextFrame(s, { type: "measured", imageKey: "image.a", crop: null });
    s = nextFrame(s, { type: "measured", imageKey: "image.a", crop: crop(1.45) });
    expect(s.ratio).toBe(1.4);
  });
});

describe("nextFrame: map switch (AC-99)", () => {
  const shownA = () =>
    nextFrame(INITIAL_FRAME, { type: "measured", imageKey: "image.a", crop: crop(1) });

  it("AC-99: takes the new ratio without threshold for another image entity", () => {
    const s = nextFrame(shownA(), { type: "measured", imageKey: "image.b", crop: crop(1.02) });
    expect(s.ratio).toBe(1.02);
  });

  it("AC-99: still clamps the new ratio to 1/2..2", () => {
    const s = nextFrame(shownA(), { type: "measured", imageKey: "image.b", crop: crop(5) });
    expect(s.ratio).toBe(2);
  });

  it("AC-99: falls back to the default ratio when the new map has no crop", () => {
    const s = nextFrame(shownA(), { type: "measured", imageKey: "image.b", crop: null });
    expect(s.ratio).toBeNull();
  });

  it("AC-99: remembers the new image entity", () => {
    const s = nextFrame(shownA(), { type: "measured", imageKey: "image.b", crop: crop(1) });
    expect(s.imageKey).toBe("image.b");
  });
});

describe("nextFrame: reset (empty, error, unavailable)", () => {
  it("AC-97: reset returns to the initial state", () => {
    const shown = nextFrame(INITIAL_FRAME, {
      type: "measured",
      imageKey: "image.a",
      crop: crop(1.4),
    });
    expect(nextFrame(shown, { type: "reset" })).toEqual(INITIAL_FRAME);
  });

  it("AC-98: after a reset the next image counts as first image (no threshold)", () => {
    let s = nextFrame(INITIAL_FRAME, { type: "measured", imageKey: "image.a", crop: crop(1) });
    s = nextFrame(s, { type: "reset" });
    s = nextFrame(s, { type: "measured", imageKey: "image.a", crop: crop(1.05) });
    expect(s.ratio).toBe(1.05);
  });

  it("does not mutate the previous state", () => {
    const before = nextFrame(INITIAL_FRAME, {
      type: "measured",
      imageKey: "image.a",
      crop: crop(1),
    });
    const snapshot = { ...before };
    nextFrame(before, { type: "measured", imageKey: "image.b", crop: crop(1.5) });
    expect(before).toEqual(snapshot);
  });
});

describe("cropStyle: crop to CSS custom properties (ADR 0007 decision 2B)", () => {
  it("AC-92: exposes the crop fractions as --rc-crop-x/y/w/h", () => {
    const style = cropStyle({ x: 0.25, y: 0.5, w: 0.5, h: 0.25, r: 1.5 });
    expect([
      style["--rc-crop-x"],
      style["--rc-crop-y"],
      style["--rc-crop-w"],
      style["--rc-crop-h"],
    ]).toEqual(["0.25", "0.5", "0.5", "0.25"]);
  });

  it("AC-94: exposes the crop ratio as --rc-crop-r", () => {
    expect(cropStyle({ x: 0.25, y: 0.5, w: 0.5, h: 0.25, r: 1.5 })["--rc-crop-r"]).toBe("1.5");
  });

  it("AC-94: exposes the unclamped ratio, the displayed ratio is set by the frame", () => {
    expect(cropStyle({ x: 0, y: 0, w: 1, h: 0.2, r: 5 })["--rc-crop-r"]).toBe("5");
  });
});
