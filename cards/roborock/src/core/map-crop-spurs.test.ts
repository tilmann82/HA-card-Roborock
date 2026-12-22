// Increment 8e (ADR 0007, addendum v0.2.3): spur detection, AC-102 to AC-108 (logic only).
// Signatures as in the ADR, open details resolved the simplest way:
//  - coreBounds(sample) -> Bounds | null, same grid and exclusive right/bottom as contentBounds.
//  - acceptCore(content, core) -> Bounds: `core` if finite, non-empty and >= 20 % of the content
//    area (exactly 20 % stays), else `content`.
//  - scale > 1 (ADR decision 4): sides without removal keep the one-cell widening of contentBounds;
//    sides stopped by a dense line get no widening; sides stopped by the cap give one cell back
//    (removed = cap - 1). The cap rounds down in sample cells: floor(0.12 * extent of content box).
//  - Downscaled test images are built with a box filter (cell mean, rounded), see downscale().
import { describe, expect, it } from "vitest";
import {
  type AlphaSample,
  acceptCore,
  type Bounds,
  contentBounds,
  coreBounds,
  cropFromBounds,
} from "./map-crop";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const sampleOf = (width: number, height: number, rects: Rect[], scale = 1): AlphaSample => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const { x, y, w, h } of rects) {
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) data[(row * width + col) * 4 + 3] = 255;
    }
  }
  return { data, width, height, scale };
};

/** Box filter: each cell is the rounded mean alpha of its k x k block (partial blocks at the edge). */
const downscale = (s: AlphaSample, k: number): AlphaSample => {
  const width = Math.ceil(s.width / k);
  const height = Math.ceil(s.height / k);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let cy = 0; cy < height; cy++) {
    for (let cx = 0; cx < width; cx++) {
      let sum = 0;
      let n = 0;
      for (let y = cy * k; y < Math.min(s.height, cy * k + k); y++) {
        for (let x = cx * k; x < Math.min(s.width, cx * k + k); x++) {
          sum += s.data[(y * s.width + x) * 4 + 3] ?? 0;
          n++;
        }
      }
      data[(cy * width + cx) * 4 + 3] = Math.round(sum / n);
    }
  }
  return { data, width, height, scale: s.scale * k };
};

type Side = "left" | "top" | "right" | "bottom";

const box = (left: number, top: number, right: number, bottom: number): Bounds => ({
  left,
  top,
  right,
  bottom,
});

/** Test image P (spec): 1000 x 1000, square 200..800, plus optional extra rects. */
const P = (extra: Rect[] = []) =>
  sampleOf(1000, 1000, [{ x: 200, y: 200, w: 600, h: 600 }, ...extra]);
const SPUR_RIGHT_60: Rect = { x: 800, y: 500, w: 60, h: 3 };
const SPUR_RIGHT_150: Rect = { x: 800, y: 500, w: 150, h: 3 };

describe("coreBounds: removes thin spurs (AC-102)", () => {
  it("AC-102: test image P yields the square as core", () => {
    expect(coreBounds(P([SPUR_RIGHT_60]))).toEqual(box(200, 200, 800, 800));
  });

  it("AC-102: crop of test image P spans 0.18 to 0.82 on both axes with ratio 1", () => {
    const core = coreBounds(P([SPUR_RIGHT_60]));
    if (!core) throw new Error("core expected");

    const crop = cropFromBounds(core, 1000, 1000);

    expect([crop.x, crop.y, crop.w, crop.h, crop.r]).toEqual([
      0.18,
      0.18,
      expect.closeTo(0.64, 10),
      expect.closeTo(0.64, 10),
      1,
    ]);
  });

  it("AC-102: contentBounds still includes the spur (v0.2.2 behaviour unchanged)", () => {
    expect(contentBounds(P([SPUR_RIGHT_60]))).toEqual(box(200, 200, 860, 800));
  });

  it("AC-102: removes a spur on the left side", () => {
    expect(coreBounds(P([{ x: 140, y: 500, w: 60, h: 3 }]))).toEqual(box(200, 200, 800, 800));
  });

  it("AC-102: removes a spur on the top side", () => {
    expect(coreBounds(P([{ x: 500, y: 140, w: 3, h: 60 }]))).toEqual(box(200, 200, 800, 800));
  });

  it("AC-102: removes a spur on the bottom side", () => {
    expect(coreBounds(P([{ x: 500, y: 800, w: 3, h: 60 }]))).toEqual(box(200, 200, 800, 800));
  });

  it("AC-102: removes spurs on all four sides at once", () => {
    const spurs: Rect[] = [
      SPUR_RIGHT_60,
      { x: 140, y: 300, w: 60, h: 3 },
      { x: 400, y: 140, w: 3, h: 60 },
      { x: 600, y: 800, w: 3, h: 60 },
    ];
    expect(coreBounds(P(spurs))).toEqual(box(200, 200, 800, 800));
  });

  it("AC-97: returns null for a fully transparent image", () => {
    expect(coreBounds(sampleOf(10, 10, []))).toBeNull();
  });

  it("AC-97: returns null for a 1x1 transparent image", () => {
    expect(coreBounds(sampleOf(1, 1, []))).toBeNull();
  });
});

describe("coreBounds: stops at the first dense line (AC-103)", () => {
  it("AC-103: keeps a thin gap between two separate rooms", () => {
    const s = sampleOf(200, 100, [
      { x: 10, y: 10, w: 40, h: 80 },
      { x: 70, y: 10, w: 40, h: 80 },
    ]);
    expect(coreBounds(s)).toEqual(box(10, 10, 110, 90));
  });

  it("AC-103: keeps a corridor that is thinner than the threshold between two rooms", () => {
    const s = sampleOf(200, 100, [
      { x: 10, y: 10, w: 40, h: 80 },
      { x: 50, y: 50, w: 20, h: 1 },
      { x: 70, y: 10, w: 40, h: 80 },
    ]);
    expect(coreBounds(s)).toEqual(box(10, 10, 110, 90));
  });

  it("AC-103: removes a splitter and its transparent gap in front of the floor plan", () => {
    // splitter x 34..36 (1 px high), gap x 36..40, floor plan x 40..100
    const s = sampleOf(120, 120, [
      { x: 40, y: 20, w: 60, h: 80 },
      { x: 34, y: 50, w: 2, h: 1 },
    ]);
    expect(coreBounds(s)).toEqual(box(40, 20, 100, 100));
  });

  it("AC-103: opposite sides never overlap (only the thickest column survives between caps)", () => {
    // 2 px wide vertical bar at x 50..52, one thin horizontal line across the whole image
    const s = sampleOf(100, 100, [
      { x: 50, y: 0, w: 2, h: 100 },
      { x: 0, y: 50, w: 100, h: 1 },
    ]);
    const core = coreBounds(s);
    expect(core).toEqual(box(12, 0, 88, 100));
  });

  it("AC-103: a gap column that is not dense does not end the removal", () => {
    // spur with a hole: two spur parts (x 120..123, 125..128), gap between them, then the floor plan
    const s = sampleOf(200, 100, [
      { x: 20, y: 10, w: 100, h: 80 },
      { x: 120, y: 50, w: 3, h: 1 },
      { x: 125, y: 50, w: 3, h: 1 },
    ]);
    expect(coreBounds(s)).toEqual(box(20, 10, 120, 90));
  });
});

describe("coreBounds: cap of 12 % per side (AC-104)", () => {
  it("AC-104: removes exactly the cap from a 150 px spur (core ends at 860)", () => {
    expect(coreBounds(P([SPUR_RIGHT_150]))?.right).toBe(860);
  });

  it("AC-104: leaves the other sides of test image P with the long spur untouched", () => {
    expect(coreBounds(P([SPUR_RIGHT_150]))).toEqual(box(200, 200, 860, 800));
  });

  it("AC-104: evaluates the sides independently (short top spur is removed fully)", () => {
    const s = P([SPUR_RIGHT_150, { x: 500, y: 140, w: 3, h: 60 }]);
    expect(coreBounds(s)).toEqual(box(200, 200, 860, 800));
  });

  it("AC-104: the cap refers to the content box, not to the whole image", () => {
    // 60 x 60 square in a 1000 x 1000 image with a 1 px high spur of 30 px: cap = floor(0.12 * 90) = 10
    const s = sampleOf(1000, 1000, [
      { x: 400, y: 400, w: 60, h: 60 },
      { x: 460, y: 420, w: 30, h: 1 },
    ]);
    expect(coreBounds(s)?.right).toBe(490 - 10);
  });
});

describe("coreBounds: identical to contentBounds without spurs (AC-105)", () => {
  const cases: Array<[string, AlphaSample]> = [
    ["fully filled image", sampleOf(8, 6, [{ x: 0, y: 0, w: 8, h: 6 }])],
    ["filled rectangle", sampleOf(100, 100, [{ x: 20, y: 30, w: 20, h: 40 }])],
    ["1 px wide content", sampleOf(20, 20, [{ x: 5, y: 5, w: 1, h: 10 }])],
    ["1 px high content", sampleOf(20, 20, [{ x: 5, y: 5, w: 10, h: 1 }])],
    ["single pixel", sampleOf(20, 20, [{ x: 7, y: 9, w: 1, h: 1 }])],
    ["1x1 filled image", sampleOf(1, 1, [{ x: 0, y: 0, w: 1, h: 1 }])],
    [
      "two separate areas",
      sampleOf(100, 100, [
        { x: 10, y: 50, w: 5, h: 5 },
        { x: 80, y: 20, w: 5, h: 5 },
      ]),
    ],
    [
      "corner pixel next to a block",
      sampleOf(100, 100, [
        { x: 40, y: 40, w: 10, h: 10 },
        { x: 99, y: 99, w: 1, h: 1 },
      ]),
    ],
  ];

  it.each(cases)("AC-105: %s", (_name, s) => {
    expect(coreBounds(s)).toEqual(contentBounds(s));
  });

  it("AC-105: a column filled exactly to the threshold counts as not thin", () => {
    // max fill 50, threshold 1.0, spur fill 1 -> not thin
    const s = sampleOf(100, 100, [
      { x: 10, y: 10, w: 20, h: 50 },
      { x: 30, y: 30, w: 5, h: 1 },
    ]);
    expect(coreBounds(s)).toEqual(box(10, 10, 35, 60));
  });

  it("AC-105: a column just below the threshold counts as thin", () => {
    // max fill 51, threshold 1.02, spur fill 1 -> thin
    const s = sampleOf(100, 100, [
      { x: 10, y: 10, w: 40, h: 51 },
      { x: 50, y: 30, w: 3, h: 1 },
    ]);
    expect(coreBounds(s)).toEqual(box(10, 10, 50, 61));
  });
});

describe("acceptCore: plausibility fallback (AC-106)", () => {
  const content = box(0, 0, 100, 100);

  it("AC-106: keeps a plausible core", () => {
    expect(acceptCore(content, box(10, 10, 90, 90))).toEqual(box(10, 10, 90, 90));
  });

  it("AC-106: falls back to the content box for an empty core", () => {
    expect(acceptCore(content, box(50, 50, 50, 90))).toEqual(content);
  });

  it("AC-106: falls back to the content box for an inverted core", () => {
    expect(acceptCore(content, box(60, 10, 40, 90))).toEqual(content);
  });

  it("AC-106: falls back below 20 % of the content area", () => {
    expect(acceptCore(content, box(0, 0, 40, 40))).toEqual(content);
  });

  it("AC-106: keeps a core of exactly 20 % of the content area", () => {
    expect(acceptCore(content, box(0, 0, 50, 40))).toEqual(box(0, 0, 50, 40));
  });

  it("AC-106: falls back for a core with NaN values", () => {
    expect(acceptCore(content, box(Number.NaN, 0, 90, 90))).toEqual(content);
  });

  it("AC-106: falls back for a core with infinite values", () => {
    expect(acceptCore(content, box(0, 0, Number.POSITIVE_INFINITY, 90))).toEqual(content);
  });
});

describe("coreBounds with scale > 1 (AC-107)", () => {
  // 1200 x 1200 image, square 240..960 (aligned to 2 and 3 cells), 3 px high spur at y 600..603.
  const square: Rect = { x: 240, y: 240, w: 720, h: 720 };
  const spur72: Rect = { x: 960, y: 600, w: 72, h: 3 };
  const spur180: Rect = { x: 960, y: 600, w: 180, h: 3 };
  const full = (extra: Rect[]) => sampleOf(1200, 1200, [square, ...extra]);
  // Bounds of the full-resolution result in original pixels.
  const reference = (extra: Rect[]) => {
    const b = coreBounds(full(extra));
    if (!b) throw new Error("core expected");
    return b;
  };

  it.each([2, 3])(
    "AC-107: k=%i without spur keeps the one-cell widening (identical to contentBounds)",
    (k) => {
      const s = downscale(full([]), k);
      expect(coreBounds(s)).toEqual(contentBounds(s));
      expect(coreBounds(s)).toEqual(box(240 / k - 1, 240 / k - 1, 960 / k + 1, 960 / k + 1));
    },
  );

  it.each([2, 3])("AC-107: k=%i stops at the dense line without extra widening", (k) => {
    const core = coreBounds(downscale(full([spur72]), k));
    expect(core).toEqual(box(240 / k - 1, 240 / k - 1, 960 / k, 960 / k + 1));
  });

  const sideCases: Array<[Side, Rect]> = [
    ["left", { x: 168, y: 600, w: 72, h: 3 }],
    ["right", spur72],
    ["top", { x: 600, y: 168, w: 3, h: 72 }],
    ["bottom", { x: 600, y: 960, w: 3, h: 72 }],
  ];
  const combos = ([2, 3] as const).flatMap((k) =>
    sideCases.map(([side, r]) => [k, side, r] as const),
  );

  it.each(combos)(
    "AC-107: k=%i deviates at most k pixels from full resolution on the %s side, only outwards",
    (k, side, spur) => {
      const core = coreBounds(downscale(full([spur]), k));
      const ref = reference([spur]);
      if (!core) throw new Error("core expected");
      const outward = {
        left: ref.left - core.left * k,
        top: ref.top - core.top * k,
        right: core.right * k - ref.right,
        bottom: core.bottom * k - ref.bottom,
      };
      expect(outward[side]).toBeGreaterThanOrEqual(0);
      expect(outward[side]).toBeLessThanOrEqual(k);
    },
  );

  it.each(combos)(
    "AC-107: k=%i never moves the other sides inwards when a spur is on the %s side",
    (k, side, spur) => {
      const core = coreBounds(downscale(full([spur]), k));
      const ref = reference([spur]);
      if (!core) throw new Error("core expected");
      const outward = {
        left: ref.left - core.left * k,
        top: ref.top - core.top * k,
        right: core.right * k - ref.right,
        bottom: core.bottom * k - ref.bottom,
      };
      for (const other of ["left", "top", "right", "bottom"] as const) {
        expect(outward[other]).toBeGreaterThanOrEqual(0);
        if (other !== side) expect(outward[other]).toBeLessThanOrEqual(k);
      }
    },
  );

  it.each([
    [2, 517],
    [3, 345],
  ])("AC-107: k=%i gives one cell back where the cap stops (right = %i cells)", (k, right) => {
    const core = coreBounds(downscale(full([spur180]), k));
    expect(core?.right).toBe(right);
  });

  it.each([2, 3])(
    "AC-107: k=%i never cuts more than full resolution at the cap, deviation <= 2k",
    (k) => {
      const core = coreBounds(downscale(full([spur180]), k));
      const ref = reference([spur180]);
      if (!core) throw new Error("core expected");
      expect(core.right * k - ref.right).toBeGreaterThanOrEqual(0);
      expect(core.right * k - ref.right).toBeLessThanOrEqual(2 * k);
    },
  );
});

describe("coreBounds: symbols at the end of a spur (AC-108)", () => {
  // 400 x 200: floor plan x 20..220, y 20..180 (max column fill 160, threshold 3.2), spur at y = 100.
  const plan: Rect = { x: 20, y: 20, w: 200, h: 160 };

  it("AC-108: a thick symbol at the end of the spur stops the removal", () => {
    const s = sampleOf(400, 200, [
      plan,
      { x: 220, y: 100, w: 20, h: 1 },
      { x: 240, y: 90, w: 20, h: 20 },
    ]);
    expect(coreBounds(s)).toEqual(box(20, 20, 260, 180));
  });

  it("AC-108: a symbol thinner than the threshold is removed like a spur", () => {
    const s = sampleOf(400, 200, [
      plan,
      { x: 220, y: 100, w: 20, h: 1 },
      { x: 240, y: 99, w: 2, h: 2 },
    ]);
    expect(coreBounds(s)).toEqual(box(20, 20, 220, 180));
  });
});
