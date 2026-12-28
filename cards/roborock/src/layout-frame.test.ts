import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./index";
import type { AlphaSample } from "./core/map-crop";
import { withoutState } from "./dock-fixtures";
import { hassForMap } from "./map-fixtures";
import { readAlpha } from "./map-pixels";
import type { RoborockCard } from "./roborock-card";
import { queryAllDeep, settle } from "./test-dom";

/*
 * Increment 18f (v0.4.2; ADR 0008 Z-5, Z-6; AC-258, AC-260, AC-263, AC-278, AC-279, AC-281, AC-285, AC-286, AC-287).
 * Contract (docs/design/roborock-card-v0.4.2-editor-regionen-vorgabe.md, section 18f):
 * - `.map` carries `data-frame` = "reference" | "fill" | "follow" | "clamped" = frameMode(...) with
 *   fixed = (card property `layout` === "grid" and typeof grid_options.rows === "number"),
 *   follow = map_height_follows_width, split = plan.kind === "split", ratio_auto = column_ratio "auto".
 *   `.skeleton.map-block` carries the same `data-frame` (no jump skeleton -> map).
 * - `section.view` carries `data-height` = "fixed" | "auto" (Z-6).
 * - `--rc-frame-ratio` on `.map` = clamped `ratio` (clamped, reference, fill: unchanged, v0.4.1) or `raw` (follow).
 *   `--rc-map-max` = "<map_max_height>px" on `.map`, only in follow and only while a crop is shown.
 *   Without a crop (loading, error, unavailable) neither variable is set (AC-285).
 * - `ha-card` gets tabindex="0", role="region" and aria-label "Karte" when the height is fixed and only
 *   "Karte" is visible (keyboard scrolling, WCAG 2.1.1); never otherwise.
 * Real heights and scrolling are measured in e2e-ha/layout-frame-v042.spec.ts; happy-dom has no layout.
 */

vi.mock("./map-pixels", () => ({ readAlpha: vi.fn() }));
const readAlphaMock = vi.mocked(readAlpha);

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  targets: Element[] = [];
  constructor(private readonly callback: (entries: unknown[], observer: unknown) => void) {
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element): void {
    this.targets.push(target);
  }
  unobserve(): void {}
  disconnect(): void {}
  emit(width: number): void {
    const entries = this.targets.map((target) => ({
      target,
      contentRect: { width, height: 600, x: 0, y: 0, top: 0, left: 0, right: width, bottom: 600 },
      contentBoxSize: [{ inlineSize: width, blockSize: 600 }],
      borderBoxSize: [{ inlineSize: width, blockSize: 600 }],
    }));
    this.callback(entries, this);
  }
}

const frames = new Map<number, FrameRequestCallback>();
let nextFrameId = 1;

beforeEach(() => {
  vi.useFakeTimers();
  readAlphaMock.mockReset();
  readAlphaMock.mockReturnValue(null);
  FakeResizeObserver.instances = [];
  frames.clear();
  nextFrameId = 1;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextFrameId++;
    frames.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

type AreaName = "map" | "job" | "controls" | "dock";
const only = (...shown: AreaName[]) => ({
  areas: Object.fromEntries(
    (["map", "job", "controls", "dock"] as const).map((area) => [area, shown.includes(area)]),
  ),
});

const GRID_ROWS_8 = { grid_options: { rows: 8 } };

/** Content of `cw` x `ch` px at (10, 10) in a 400 x 400 image; the crop adds 2 % (8 px) per side. */
function sample(cw: number, ch: number): AlphaSample {
  const width = 400;
  const height = 400;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 10; y < 10 + ch; y++) {
    for (let x = 10; x < 10 + cw; x++) data[(y * width + x) * 4 + 3] = 255;
  }
  return { data, width, height, scale: 1 };
}
/** Crop ratios: (cw + 16) / (ch + 16). */
const WIDE_3 = sample(152, 40); // 168 / 56 = 3
const TALL_04 = sample(44, 134); // 60 / 150 = 0.4

interface Options {
  config?: Record<string, unknown>;
  /** Value of the card property `layout` that HA sets; `undefined` leaves it untouched. */
  haLayout?: string;
  hass?: ReturnType<typeof hassForMap>;
  width?: number;
}

async function mount({ config = {}, haLayout, hass = hassForMap(), width }: Options = {}) {
  const card = document.createElement("roborock-card") as RoborockCard;
  card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert", ...config });
  if (haLayout !== undefined) (card as unknown as { layout: string }).layout = haLayout;
  card.hass = hass;
  document.body.append(card);
  await settle(card);
  if (width !== undefined) {
    for (const observer of FakeResizeObserver.instances) observer.emit(width);
    for (const callback of Array.from(frames.values())) callback(0);
    frames.clear();
    await vi.advanceTimersByTimeAsync(0);
    await settle(card);
  }
  return { card, root: card.shadowRoot ?? card };
}

const mapArea = (root: ParentNode) => queryAllDeep(root, ".map")[0] as HTMLElement | undefined;
const view = (root: ParentNode) => root.querySelector("section.view");
const haCard = (root: ParentNode) => root.querySelector("ha-card");
const prop = (root: ParentNode, name: string) =>
  mapArea(root)?.style.getPropertyValue(name).trim() ?? "";
const num = (root: ParentNode, name: string) => Number.parseFloat(prop(root, name));

async function loaded(options: Options, result: AlphaSample | null) {
  const mounted = await mount(options);
  readAlphaMock.mockReturnValue(result);
  queryAllDeep(mounted.root, ".map img")[0]?.dispatchEvent(new Event("load"));
  await settle(mounted.card);
  return mounted;
}

describe("data-frame: mode per configuration (ADR 0008 Z-5, frameMode)", () => {
  it("AC-259: uses the clamped mode by default (v0.4.1 pixel-identical)", async () => {
    const { root } = await mount();

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("clamped");
  });

  it("AC-278: uses the follow mode with map_height_follows_width", async () => {
    const { root } = await mount({ config: { map_height_follows_width: true } });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("follow");
  });

  it("AC-279: uses the follow mode with map_height_follows_width and a maximum height", async () => {
    const { root } = await mount({
      config: { map_height_follows_width: true, map_max_height: 400 },
    });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("follow");
  });

  it("AC-260: uses the fill mode with a fixed grid height", async () => {
    const { root } = await mount({ config: GRID_ROWS_8, haLayout: "grid" });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("fill");
  });

  it("AC-260: the fixed grid height wins over map_height_follows_width", async () => {
    const { root } = await mount({
      config: { ...GRID_ROWS_8, map_height_follows_width: true },
      haLayout: "grid",
    });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("fill");
  });

  it.each(["stacked", "map_left", "map_right"])(
    "AC-260: the fixed grid height applies to the template %s",
    async (layout) => {
      const { root } = await mount({ config: { ...GRID_ROWS_8, layout }, haLayout: "grid" });

      expect(mapArea(root)?.getAttribute("data-frame")).toBe("fill");
    },
  );

  it("AC-282: split with column_ratio auto uses the reference mode", async () => {
    const { root } = await mount({
      config: { layout: "map_left", column_ratio: "auto" },
      width: 1000,
    });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("reference");
  });

  it("AC-282: the reference mode wins over map_height_follows_width", async () => {
    const { root } = await mount({
      config: { layout: "map_left", column_ratio: "auto", map_height_follows_width: true },
      width: 1000,
    });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("reference");
  });

  it("AC-282: the reference mode wins over a fixed grid height", async () => {
    const { root } = await mount({
      config: { layout: "map_right", column_ratio: "auto", ...GRID_ROWS_8 },
      haLayout: "grid",
      width: 1000,
    });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("reference");
  });

  it("AC-282: column_ratio auto below 800 px is no split and keeps the clamped mode", async () => {
    const { root } = await mount({
      config: { layout: "map_left", column_ratio: "auto" },
      width: 600,
    });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("clamped");
  });

  it("AC-282: column_ratio auto in Standard keeps the clamped mode", async () => {
    const { root } = await mount({ config: { column_ratio: "auto" }, width: 1000 });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("clamped");
  });

  it("AC-278: the mode follows the width when the template changes between split and stack", async () => {
    const { card, root } = await mount({
      config: { layout: "map_left", column_ratio: "auto" },
      width: 1000,
    });

    for (const observer of FakeResizeObserver.instances) observer.emit(600);
    for (const callback of Array.from(frames.values())) callback(0);
    frames.clear();
    await vi.advanceTimersByTimeAsync(0);
    await settle(card);

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("clamped");
  });
});

describe("fixed grid height detection (ADR 0008 Z-6; AC-286, AC-287)", () => {
  it("AC-287: marks the view as fixed with layout grid and a numeric row count", async () => {
    const { root } = await mount({ config: GRID_ROWS_8, haLayout: "grid" });

    expect(view(root)?.getAttribute("data-height")).toBe("fixed");
  });

  it("AC-287: marks the view as auto without grid_options", async () => {
    const { root } = await mount({ haLayout: "grid" });

    expect(view(root)?.getAttribute("data-height")).toBe("auto");
  });

  it("AC-287: marks the view as auto with rows 'auto'", async () => {
    const { root } = await mount({ config: { grid_options: { rows: "auto" } }, haLayout: "grid" });

    expect(view(root)?.getAttribute("data-height")).toBe("auto");
  });

  it("AC-287: keeps the clamped mode with rows 'auto' in the section view", async () => {
    const { root } = await mount({ config: { grid_options: { rows: "auto" } }, haLayout: "grid" });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("clamped");
  });

  it("AC-286: a copied numeric rows value without the property layout stays auto (masonry)", async () => {
    const { root } = await mount({ config: GRID_ROWS_8 });

    expect(view(root)?.getAttribute("data-height")).toBe("auto");
  });

  it("AC-286: a copied numeric rows value without the property layout keeps the clamped mode", async () => {
    const { root } = await mount({ config: GRID_ROWS_8 });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("clamped");
  });

  it.each(["panel", "auto", "masonry"])(
    "AC-286: layout %s with numeric rows stays auto",
    async (haLayout) => {
      const { root } = await mount({ config: GRID_ROWS_8, haLayout });

      expect(view(root)?.getAttribute("data-height")).toBe("auto");
    },
  );

  it("AC-286: a copied numeric rows value in the panel view still follows map_height_follows_width", async () => {
    const { root } = await mount({
      config: { ...GRID_ROWS_8, map_height_follows_width: true },
      haLayout: "panel",
    });

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("follow");
  });

  it("AC-286: shows no configuration error for rows in a masonry view", async () => {
    const { root } = await mount({ config: GRID_ROWS_8 });

    expect(view(root)?.getAttribute("data-kind")).not.toBe("config_error");
  });

  it("AC-287: reacts when HA sets the property layout after the first render", async () => {
    const { card, root } = await mount({ config: GRID_ROWS_8 });

    (card as unknown as { layout: string }).layout = "grid";
    await settle(card);

    expect(view(root)?.getAttribute("data-height")).toBe("fixed");
  });
});

describe("frame ratio per mode (AC-278, AC-281, AC-243)", () => {
  it("AC-243: the clamped mode limits a wide crop to 2/1", async () => {
    const { root } = await loaded({}, WIDE_3);

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(2, 6);
  });

  it("AC-243: the clamped mode limits a tall crop to 1/2", async () => {
    const { root } = await loaded({}, TALL_04);

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(0.5, 6);
  });

  it("AC-278: the follow mode uses the unclamped wide ratio 3", async () => {
    const { root } = await loaded({ config: { map_height_follows_width: true } }, WIDE_3);

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(3, 6);
  });

  it("AC-281: the follow mode uses the unclamped tall ratio 0.4", async () => {
    const { root } = await loaded({ config: { map_height_follows_width: true } }, TALL_04);

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(0.4, 6);
  });

  it("AC-258: the follow mode still sets the crop properties for fitting", async () => {
    const { root } = await loaded({ config: { map_height_follows_width: true } }, TALL_04);

    expect(prop(root, "--rc-crop-r")).not.toBe("");
  });

  it("AC-278: the follow mode keeps the ratio while a new crop stays within 10 %", async () => {
    const mounted = await loaded({ config: { map_height_follows_width: true } }, WIDE_3);
    readAlphaMock.mockReturnValue(sample(162, 40)); // 178 / 56 = 3.18 (6 % above 3)
    queryAllDeep(mounted.root, ".map img")[0]?.dispatchEvent(new Event("load"));
    await settle(mounted.card);

    expect(num(mounted.root, "--rc-frame-ratio")).toBeCloseTo(3, 6);
  });

  it("AC-278: the follow mode takes a new ratio beyond 10 %", async () => {
    const mounted = await loaded({ config: { map_height_follows_width: true } }, WIDE_3);
    readAlphaMock.mockReturnValue(sample(184, 40)); // 200 / 56 = 3.57
    queryAllDeep(mounted.root, ".map img")[0]?.dispatchEvent(new Event("load"));
    await settle(mounted.card);

    expect(num(mounted.root, "--rc-frame-ratio")).toBeCloseTo(200 / 56, 6);
  });
});

describe("maximum height (AC-279; ADR 0008 Z-5)", () => {
  it("AC-279: sets --rc-map-max in px in the follow mode", async () => {
    const { root } = await loaded(
      { config: { map_height_follows_width: true, map_max_height: 400 } },
      WIDE_3,
    );

    expect(prop(root, "--rc-map-max")).toBe("400px");
  });

  it.each([120, 4000])("AC-280: accepts the limit value %s", async (value) => {
    const { root } = await loaded(
      { config: { map_height_follows_width: true, map_max_height: value } },
      TALL_04,
    );

    expect(prop(root, "--rc-map-max")).toBe(`${value}px`);
  });

  it("AC-278: sets no --rc-map-max in the follow mode without a maximum height", async () => {
    const { root } = await loaded({ config: { map_height_follows_width: true } }, TALL_04);

    expect(prop(root, "--rc-map-max")).toBe("");
  });

  it("AC-249: map_max_height has no effect without map_height_follows_width", async () => {
    const { root } = await loaded({ config: { map_max_height: 400 } }, TALL_04);

    expect(prop(root, "--rc-map-max")).toBe("");
  });

  it("AC-260: a fixed grid height ignores the maximum height", async () => {
    const { root } = await loaded(
      {
        config: { ...GRID_ROWS_8, map_height_follows_width: true, map_max_height: 400 },
        haLayout: "grid",
      },
      TALL_04,
    );

    expect(prop(root, "--rc-map-max")).toBe("");
  });

  it("AC-263: a tall crop at a fixed grid height still gets the fill mode", async () => {
    const { root } = await loaded({ config: GRID_ROWS_8, haLayout: "grid" }, TALL_04);

    expect(mapArea(root)?.getAttribute("data-frame")).toBe("fill");
  });
});

describe("no crop shown: standard ratio (AC-285)", () => {
  it("AC-285: follow sets no frame ratio before the first crop", async () => {
    const { root } = await mount({ config: { map_height_follows_width: true } });

    expect(prop(root, "--rc-frame-ratio")).toBe("");
  });

  it("AC-285: follow sets no maximum height before the first crop", async () => {
    const { root } = await mount({
      config: { map_height_follows_width: true, map_max_height: 400 },
    });

    expect(prop(root, "--rc-map-max")).toBe("");
  });

  it("AC-285: follow sets no frame ratio when the image has no usable crop", async () => {
    const { root } = await loaded({ config: { map_height_follows_width: true } }, null);

    expect(prop(root, "--rc-frame-ratio")).toBe("");
  });

  it("AC-285: follow keeps the crop marker off while no crop is shown", async () => {
    const { root } = await mount({ config: { map_height_follows_width: true } });

    expect(mapArea(root)?.hasAttribute("data-crop")).toBe(false);
  });

  it("AC-285: follow jumps to raw and the maximum height with the first crop", async () => {
    const { root } = await loaded(
      { config: { map_height_follows_width: true, map_max_height: 400 } },
      WIDE_3,
    );

    expect([num(root, "--rc-frame-ratio") > 2.9, prop(root, "--rc-map-max")]).toEqual([
      true,
      "400px",
    ]);
  });

  it("AC-285: follow drops the variables again when the map becomes unavailable", async () => {
    const mounted = await loaded(
      { config: { map_height_follows_width: true, map_max_height: 400 } },
      WIDE_3,
    );

    await mounted.card.updateComplete;
    mounted.card.hass = hassForMap({ map_state: "unavailable" });
    await settle(mounted.card);

    expect([prop(mounted.root, "--rc-frame-ratio"), prop(mounted.root, "--rc-map-max")]).toEqual([
      "",
      "",
    ]);
  });

  it("AC-285: the fill mode does not depend on the crop (no maximum, no ratio change)", async () => {
    const { root } = await loaded({ config: GRID_ROWS_8, haLayout: "grid" }, WIDE_3);

    expect(prop(root, "--rc-map-max")).toBe("");
  });
});

describe("skeleton takes the same frame mode (AC-285; no jump skeleton -> map)", () => {
  const loading = () => withoutState(hassForMap(), "vacuum.robert");
  const skeleton = (root: ParentNode) => queryAllDeep(root, ".skeleton.map-block")[0];

  it("AC-259: the skeleton is clamped by default", async () => {
    const { root } = await mount({ hass: loading() });

    expect(skeleton(root)?.getAttribute("data-frame")).toBe("clamped");
  });

  it("AC-285: the skeleton is follow with map_height_follows_width", async () => {
    const { root } = await mount({
      config: { map_height_follows_width: true },
      hass: loading(),
    });

    expect(skeleton(root)?.getAttribute("data-frame")).toBe("follow");
  });

  it("AC-260: the skeleton is fill with a fixed grid height", async () => {
    const { root } = await mount({ config: GRID_ROWS_8, haLayout: "grid", hass: loading() });

    expect(skeleton(root)?.getAttribute("data-frame")).toBe("fill");
  });

  it("AC-285: the skeleton sets no frame variables", async () => {
    const { root } = await mount({
      config: { map_height_follows_width: true, map_max_height: 400 },
      hass: loading(),
    });
    const style = (skeleton(root) as HTMLElement | undefined)?.style;

    expect([
      style?.getPropertyValue("--rc-frame-ratio"),
      style?.getPropertyValue("--rc-map-max"),
    ]).toEqual(["", ""]);
  });
});

describe("keyboard access to the scroll area (WCAG 2.1.1; ADR 0008 row 18f)", () => {
  it("AC-260: ha-card is focusable with a fixed height and only Karte visible", async () => {
    const { root } = await mount({
      config: { ...GRID_ROWS_8, ...only("map") },
      haLayout: "grid",
    });

    expect(haCard(root)?.getAttribute("tabindex")).toBe("0");
  });

  it("AC-260: ha-card is a region with a fixed height and only Karte visible", async () => {
    const { root } = await mount({
      config: { ...GRID_ROWS_8, ...only("map") },
      haLayout: "grid",
    });

    expect(haCard(root)?.getAttribute("role")).toBe("region");
  });

  it("AC-260: ha-card is named by the heading of the inner Karte region, not by its own label", async () => {
    const { root } = await mount({
      config: { ...GRID_ROWS_8, ...only("map") },
      haLayout: "grid",
    });
    const card = haCard(root);
    const labelledBy = card?.getAttribute("aria-labelledby");
    const heading = labelledBy ? root.querySelector(`[id="${labelledBy}"]`) : null;

    expect([card?.hasAttribute("aria-label"), heading?.textContent?.trim()]).toEqual([
      false,
      "Karte",
    ]);
  });

  it("AC-260: the inner Karte section is no second region when ha-card is the region", async () => {
    const { root } = await mount({
      config: { ...GRID_ROWS_8, ...only("map") },
      haLayout: "grid",
    });
    const section = root.querySelector("section.region-map");

    expect([
      section?.hasAttribute("role"),
      section?.hasAttribute("aria-labelledby"),
      section?.querySelector("h2, h3")?.textContent?.trim(),
    ]).toEqual([false, false, "Karte"]);
  });

  it("AC-260: exactly one region is named Karte with a fixed height and only Karte visible", async () => {
    const { root } = await mount({
      config: { ...GRID_ROWS_8, ...only("map") },
      haLayout: "grid",
    });
    const named = [...root.querySelectorAll("[role='region']")].filter((el) => {
      const id = el.getAttribute("aria-labelledby");
      const text = id ? root.querySelector(`[id="${id}"]`)?.textContent?.trim() : undefined;
      return (el.getAttribute("aria-label") ?? text) === "Karte";
    });

    expect(named).toHaveLength(1);
  });

  it("AC-260: without a fixed scroll area the inner Karte section stays the region", async () => {
    const { root } = await mount({ config: only("map"), haLayout: "grid" });
    const section = root.querySelector("section.region-map");
    const id = section?.getAttribute("aria-labelledby");

    expect([
      section?.getAttribute("role"),
      id ? root.querySelector(`[id="${id}"]`)?.textContent?.trim() : undefined,
      haCard(root)?.hasAttribute("role"),
      haCard(root)?.hasAttribute("aria-labelledby"),
    ]).toEqual(["region", "Karte", false, false]);
  });

  it("AC-260: ha-card stays out of the tab order when another area is visible", async () => {
    const { root } = await mount({
      config: { ...GRID_ROWS_8, ...only("map", "controls") },
      haLayout: "grid",
    });

    expect(haCard(root)?.hasAttribute("tabindex")).toBe(false);
  });

  it("AC-260: ha-card has no region role when another area is visible", async () => {
    const { root } = await mount({
      config: { ...GRID_ROWS_8, ...only("map", "controls") },
      haLayout: "grid",
    });

    expect(haCard(root)?.hasAttribute("role")).toBe(false);
  });

  it("AC-286: ha-card stays out of the tab order with automatic height and only Karte", async () => {
    const { root } = await mount({ config: only("map"), haLayout: "grid" });

    expect(haCard(root)?.hasAttribute("tabindex")).toBe(false);
  });

  it("AC-286: ha-card stays out of the tab order in a masonry view with only Karte", async () => {
    const { root } = await mount({ config: { ...GRID_ROWS_8, ...only("map") } });

    expect(haCard(root)?.hasAttribute("tabindex")).toBe(false);
  });

  it("AC-260: without the area Karte there is no fill mode and ha-card is not focusable", async () => {
    const { root } = await mount({
      config: { ...GRID_ROWS_8, ...only("controls") },
      haLayout: "grid",
    });

    expect([mapArea(root), haCard(root)?.hasAttribute("tabindex")]).toEqual([undefined, false]);
  });
});
