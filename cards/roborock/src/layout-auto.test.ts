import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import type { AlphaSample } from "./core/map-crop";
import { hassForDock } from "./dock-fixtures";
import "./index";
import { JOB_ID } from "./job-fixtures";
import { measureColumns } from "./layout-measure";
import { hassForMap } from "./map-fixtures";
import { readAlpha } from "./map-pixels";
import { HELPER_ID } from "./mode-fixtures";
import { hassForRunCard } from "./run-card-fixtures";
import { HISTORY_RUNNING, LIVE_RUNNING, T } from "./run-fixtures";
import { type Mounted, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Increment 18g (v0.4.2; ADR 0008 Z-7; AC-282, AC-283): the card wires the AutoColumnController (see
 * auto-column.test.ts for the trigger logic). Contract chosen here:
 * - `src/layout-measure.ts` exports `measureColumns(root: ParentNode): { total, refHeight } | null` (the DOM adapter,
 *   faked here: happy-dom has no layout). The card calls it with its render root.
 * - Active only for split + column_ratio "auto" (width >= 800 px, two columns). Otherwise no measuring at all.
 * - After a measurement `section.view` carries inline custom properties `--rc-map-col` (px, = autoColumn(...)) and
 *   `--rc-ref-h` (px, the reference height) and the attribute `data-measured`. Before the first measurement none of
 *   the three exist (CSS then falls back to 1fr 1fr and the clamped frame).
 * - While loading (no crop) the same variables are set with raw = null (1 : 1).
 * Real tracks and heights: e2e-ha/layout-auto-v042.spec.ts and src/layout-auto-css.test.ts (CSS text).
 */

vi.mock("./map-pixels", () => ({ readAlpha: vi.fn() }));
vi.mock("./layout-measure", () => ({ measureColumns: vi.fn() }));
const readAlphaMock = vi.mocked(readAlpha);
const measureMock = vi.mocked(measureColumns);

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  targets: Element[] = [];
  disconnected = false;
  constructor(private readonly callback: (entries: unknown[], observer: unknown) => void) {
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element): void {
    this.targets.push(target);
  }
  unobserve(): void {}
  disconnect(): void {
    this.disconnected = true;
  }
  emit(width: number, height: number): void {
    const entries = this.targets.map((target) => ({
      target,
      contentRect: { width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height },
    }));
    this.callback(entries, this);
  }
}

const frames = {
  next: 1,
  pending: new Map<number, FrameRequestCallback>(),
  reset(): void {
    this.next = 1;
    this.pending.clear();
  },
  run(): void {
    const callbacks = Array.from(this.pending.values());
    this.pending.clear();
    for (const callback of callbacks) callback(0);
  },
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date((T + 210) * 1000));
  FakeResizeObserver.instances = [];
  frames.reset();
  readAlphaMock.mockReset();
  readAlphaMock.mockReturnValue(null);
  measureMock.mockReset();
  measureMock.mockReturnValue({ total: 936, refHeight: 600 });
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = frames.next++;
    frames.pending.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.pending.delete(id);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

function fullHass(): ControlsHass {
  const run = hassForRunCard(LIVE_RUNNING, HISTORY_RUNNING);
  const dock = hassForDock();
  const map = hassForMap();
  return Object.assign(run, {
    states: { ...dock.states, ...map.states, ...run.states },
    entities: { ...dock.entities, ...map.entities, ...run.entities },
    devices: { ...dock.devices },
  });
}

const FULL_CONFIG = { job_helper: JOB_ID, cleaning_mode_helper: HELPER_ID };

/** Image of 100 x 100 px; crop = content + 2 % margin: (cw + 4) x 60 px, ratio r = (cw + 4) / 60. */
function sample(cw: number): AlphaSample {
  const width = 100;
  const height = 100;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 20; y < 76; y++) {
    for (let x = 10; x < 10 + cw; x++) data[(y * width + x) * 4 + 3] = 255;
  }
  return { data, width, height, scale: 1 };
}
const R_08 = 44; // r = 0.8
const R_10 = 56; // r = 1.0
const R_105 = 59; // r = 1.05, within 10 % of 1.0
const R_12 = 68; // r = 1.2, beyond 10 % of 1.0
const R_WIDE = 90; // r = 1.567
const R_NARROW = 20; // r = 0.4

function emitSize(width: number, height = 600): void {
  for (const observer of FakeResizeObserver.instances) {
    if (!observer.disconnected) observer.emit(width, height);
  }
}

async function flush(card: Mounted["card"]): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

/** Reports the width, runs the frames until the card and the controller are quiet. */
async function report(mounted: Mounted, width: number, height = 600): Promise<void> {
  for (let i = 0; i < 4; i++) {
    emitSize(width, height);
    frames.run();
    await flush(mounted.card);
  }
}

/** Mounts a split card with "Automatisch" and lets it measure. */
async function mountAuto(config: Record<string, unknown> = {}, width = 1000): Promise<Mounted> {
  const mounted = await mountCard(fullHass(), {
    ...FULL_CONFIG,
    layout: "map_left",
    column_ratio: "auto",
    ...config,
  });
  await flush(mounted.card);
  await report(mounted, width);
  return mounted;
}

const view = (root: ParentNode): HTMLElement =>
  queryAllDeep(root, "section.view")[0] as HTMLElement;
const prop = (root: ParentNode, name: string): string =>
  view(root).style.getPropertyValue(name).trim();
const px = (root: ParentNode, name: string): number => Number.parseFloat(prop(root, name));
const mapImage = (root: ParentNode) =>
  queryAllDeep(root, ".map img")[0] as HTMLImageElement | undefined;

async function loadImage(mounted: Mounted, cw: number): Promise<void> {
  readAlphaMock.mockReturnValue(sample(cw));
  mapImage(mounted.root)?.dispatchEvent(new Event("load"));
  await flush(mounted.card);
  await report(mounted, 1000);
}

describe("track widths from the measured column (AC-282)", () => {
  it("AC-282: before the first measurement there are no column variables", async () => {
    const mounted = await mountCard(fullHass(), {
      ...FULL_CONFIG,
      layout: "map_left",
      column_ratio: "auto",
    });
    await flush(mounted.card);

    expect([prop(mounted.root, "--rc-map-col"), prop(mounted.root, "--rc-ref-h")]).toEqual([
      "",
      "",
    ]);
    expect(view(mounted.root).hasAttribute("data-measured")).toBe(false);
  });

  it("AC-282: without a crop (loading) the map column is half of both columns", async () => {
    const { root } = await mountAuto();

    expect(px(root, "--rc-map-col")).toBe(468);
  });

  it("AC-282: the reference height is published as --rc-ref-h", async () => {
    const { root } = await mountAuto();

    expect(px(root, "--rc-ref-h")).toBe(600);
  });

  it("AC-282: a measured view is marked with data-measured", async () => {
    const { root } = await mountAuto();

    expect(view(root).hasAttribute("data-measured")).toBe(true);
  });

  it("AC-282: a crop of ratio 0.8 makes the column 0.8 x reference height", async () => {
    const mounted = await mountAuto();

    await loadImage(mounted, R_08);

    expect(px(mounted.root, "--rc-map-col")).toBe(480);
  });

  it("AC-282: a very wide crop is limited to 2/3 of both columns, the neighbour keeps 320 px", async () => {
    const mounted = await mountAuto();

    await loadImage(mounted, R_WIDE);

    // 2/3 of 936 = 624, but 936 - 320 = 616 wins (R-1).
    expect(px(mounted.root, "--rc-map-col")).toBe(616);
  });

  it("AC-282: a very narrow crop is limited to 1/3 of both columns", async () => {
    const mounted = await mountAuto();

    await loadImage(mounted, R_NARROW);

    expect(px(mounted.root, "--rc-map-col")).toBe(312);
  });

  it("AC-282: at 800 px the neighbour column is not narrower than 320 px", async () => {
    measureMock.mockReturnValue({ total: 736, refHeight: 600 });
    const mounted = await mountAuto({}, 800);

    await loadImage(mounted, R_WIDE);

    expect(736 - px(mounted.root, "--rc-map-col")).toBeGreaterThanOrEqual(320);
  });

  it("AC-282: below 480 px of both columns one third wins over the neighbour minimum", async () => {
    measureMock.mockReturnValue({ total: 450, refHeight: 600 });
    const mounted = await mountAuto();

    await loadImage(mounted, R_WIDE);

    expect(px(mounted.root, "--rc-map-col")).toBe(150);
  });

  it("AC-282: the values are set as pixel lengths", async () => {
    const { root } = await mountAuto();

    expect([prop(root, "--rc-map-col"), prop(root, "--rc-ref-h")]).toEqual(["468px", "600px"]);
  });

  it("AC-282: the map frame is in reference mode (height follows the reference, not the width)", async () => {
    const { root } = await mountAuto({ map_height_follows_width: true });

    expect(queryAllDeep(root, ".map")[0]?.getAttribute("data-frame")).toBe("reference");
  });
});

describe("no measuring outside split + Automatisch", () => {
  it("AC-282: a fixed ratio never measures", async () => {
    await mountAuto({ column_ratio: "2-1" });

    expect(measureMock).not.toHaveBeenCalled();
  });

  it("AC-282: a fixed ratio sets no column variables", async () => {
    const { root } = await mountAuto({ column_ratio: "2-1" });

    expect([prop(root, "--rc-map-col"), prop(root, "--rc-ref-h")]).toEqual(["", ""]);
  });

  it("AC-282: the stacked template never measures", async () => {
    await mountAuto({ layout: "stacked" });

    expect(measureMock).not.toHaveBeenCalled();
  });

  it("AC-282: below 800 px (single column) nothing is measured", async () => {
    await mountAuto({}, 600);

    expect(measureMock).not.toHaveBeenCalled();
  });

  it("AC-282: only the map area (no second column) never measures", async () => {
    await mountAuto({
      areas: { map: true, job: false, controls: false, dock: false },
    });

    expect(measureMock).not.toHaveBeenCalled();
  });

  it("AC-282: switching from Automatisch to a fixed ratio removes the variables", async () => {
    const mounted = await mountAuto();

    mounted.card.setConfig({
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      ...FULL_CONFIG,
      layout: "map_left",
      column_ratio: "2-1",
    });
    await flush(mounted.card);

    expect([prop(mounted.root, "--rc-map-col"), prop(mounted.root, "--rc-ref-h")]).toEqual([
      "",
      "",
    ]);
  });
});

describe("occasions at the card level (AC-283)", () => {
  it("AC-283: a height change of the content (settings open, rooms, banner) does not measure again", async () => {
    const mounted = await mountAuto();
    measureMock.mockClear();

    await report(mounted, 1000, 1400);

    expect(measureMock).not.toHaveBeenCalled();
  });

  it("AC-283: a height change of the content keeps both variables", async () => {
    const mounted = await mountAuto();
    const before = [prop(mounted.root, "--rc-map-col"), prop(mounted.root, "--rc-ref-h")];

    measureMock.mockReturnValue({ total: 936, refHeight: 999 });
    await report(mounted, 1000, 1400);

    expect([prop(mounted.root, "--rc-map-col"), prop(mounted.root, "--rc-ref-h")]).toEqual(before);
  });

  it("AC-283: a changed card width measures again", async () => {
    const mounted = await mountAuto();
    measureMock.mockClear();

    await report(mounted, 1200);

    expect(measureMock).toHaveBeenCalled();
  });

  it("AC-283: a changed card width updates the variables", async () => {
    const mounted = await mountAuto();

    measureMock.mockReturnValue({ total: 1136, refHeight: 700 });
    await report(mounted, 1200);

    expect([px(mounted.root, "--rc-map-col"), px(mounted.root, "--rc-ref-h")]).toEqual([568, 700]);
  });

  it("AC-283: the first crop measures again", async () => {
    const mounted = await mountAuto();
    measureMock.mockClear();

    await loadImage(mounted, R_10);

    expect(measureMock).toHaveBeenCalled();
  });

  it("AC-283: a crop change within the 10 % threshold does not measure again", async () => {
    const mounted = await mountAuto();
    await loadImage(mounted, R_10);
    measureMock.mockClear();

    await loadImage(mounted, R_105);

    expect(measureMock).not.toHaveBeenCalled();
  });

  it("AC-283: a crop change beyond the 10 % threshold measures again", async () => {
    const mounted = await mountAuto();
    await loadImage(mounted, R_10);
    measureMock.mockClear();

    await loadImage(mounted, R_12);

    expect(measureMock).toHaveBeenCalled();
  });

  it("AC-283: at most two measurements per occasion", async () => {
    const mounted = await mountAuto();
    measureMock.mockClear();
    let refHeight = 500;
    measureMock.mockImplementation(() => {
      refHeight += 10;
      return { total: 936, refHeight };
    });

    await report(mounted, 1300);

    expect(measureMock.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("AC-283: an occasion is measured at least once", async () => {
    const mounted = await mountAuto();
    measureMock.mockClear();

    await report(mounted, 1300);

    expect(measureMock.mock.calls.length).toBeGreaterThanOrEqual(1);
  });

  it("AC-243: the default configuration leaves section.view without a style attribute", async () => {
    const mounted = await mountCard(fullHass(), FULL_CONFIG);
    await flush(mounted.card);

    expect(view(mounted.root).hasAttribute("style")).toBe(false);
  });

  it("AC-283: the measurement is not taken in the observer callback", async () => {
    const mounted = await mountAuto();
    measureMock.mockClear();

    emitSize(1300);
    await flush(mounted.card);

    expect(measureMock).not.toHaveBeenCalled();
  });
});

describe("cleaning up (AC-283)", () => {
  it("AC-283: removing the card disconnects every observer", async () => {
    const { card } = await mountAuto();

    card.remove();

    expect(FakeResizeObserver.instances.every((observer) => observer.disconnected)).toBe(true);
  });

  it("AC-283: removing the card cancels a pending measurement", async () => {
    const mounted = await mountAuto();
    measureMock.mockClear();
    emitSize(1300);

    mounted.card.remove();
    frames.run();

    expect(measureMock).not.toHaveBeenCalled();
  });
});
