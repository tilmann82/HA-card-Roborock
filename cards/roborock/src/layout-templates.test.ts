import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import { hassForDock, withoutState } from "./dock-fixtures";
import "./index";
import { JOB_ID } from "./job-fixtures";
import { hassForMap } from "./map-fixtures";
import { HELPER_ID } from "./mode-fixtures";
import { hassForRunCard } from "./run-card-fixtures";
import { HISTORY_RUNNING, LIVE_RUNNING, T } from "./run-fixtures";
import { groupName, type Mounted, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Increment 18e (v0.4.2; ADR 0008 Z-4; AC-251 to AC-257, AC-259, AC-264, AC-274, AC-275).
 * Contract (docs/design/roborock-card-v0.4.2-editor-regionen-vorgabe.md, section 18e; ADR 0008 Z-3/Z-4):
 * - The card observes `ha-card` with a ResizeObserver and plans with `wide` = observed content width >= 800 px.
 *   Before the first observation `wide` is false. The observer is disconnected when the card is removed.
 * - `section.view` carries `data-layout` = plan kind ("standard" | "stack" | "split"), `data-side` ("left" | "right")
 *   only in split, and `data-ratio` = config `column_ratio` ("1-1" | "3-2" | "2-1"; "auto" is increment 18g).
 *   `.placeholder` carries the same `data-layout`.
 * - Split: two `div.layout-column` direct children of `section.view`, in plan order (map right: rest first, map last).
 *   Stack and Standard have no `.layout-column`.
 * - Loading in stack/split: skeleton parts inside the columns; the dock sits in its column (rest column, last
 *   position), not behind the placeholder. In Standard the dock stays a sibling behind `.placeholder` (v0.4.1).
 * Real widths, tracks and heights are measured in e2e-ha/layout-templates-v042.spec.ts; happy-dom has no layout.
 */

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

/** Controllable animation frames: callbacks run only when a test calls `runFrame()`. */
const frames = {
  next: 1,
  pending: new Map<number, FrameRequestCallback>(),
  cancelled: [] as number[],
  reset(): void {
    this.next = 1;
    this.pending.clear();
    this.cancelled = [];
  },
  runFrame(): void {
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
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = frames.next++;
    frames.pending.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.cancelled.push(id);
    frames.pending.delete(id);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

/** hass in which Karte, Auftrag, Bedienung and Dock all have content. */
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
type AreaName = "map" | "job" | "controls" | "dock";
const only = (...shown: AreaName[]) => ({
  areas: Object.fromEntries(
    (["map", "job", "controls", "dock"] as const).map((area) => [area, shown.includes(area)]),
  ),
});

const NAMES = { map: "Karte", job: "Auftrag", controls: "Bedienung", dock: "Dock" } as const;
const NAME_LIST = Object.values(NAMES) as string[];

async function flush(card: Mounted["card"]): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

/** Mounts the card, reports the container width and waits for the re-render. */
async function mount(
  width: number | null,
  config: Record<string, unknown> = {},
  hass: ControlsHass = fullHass(),
): Promise<Mounted> {
  const mounted = await mountCard(hass, { ...FULL_CONFIG, ...config });
  await flush(mounted.card);
  if (width !== null) await resize(mounted, width);
  return mounted;
}

function emitWidth(width: number): void {
  for (const observer of FakeResizeObserver.instances) {
    if (!observer.disconnected) observer.emit(width);
  }
}

/** Reports a width and lets the card render in the next animation frame. */
async function resize(mounted: Mounted, width: number): Promise<void> {
  emitWidth(width);
  frames.runFrame();
  await flush(mounted.card);
}

const view = (root: ParentNode): HTMLElement | null => root.querySelector("section.view");
const columns = (root: ParentNode): HTMLElement[] =>
  Array.from(view(root)?.querySelectorAll(":scope > .layout-column") ?? []) as HTMLElement[];
const regionNamesIn = (scope: ParentNode): string[] =>
  (queryAllDeep(scope, "section[aria-labelledby]") as HTMLElement[])
    .map(groupName)
    .filter((name) => NAME_LIST.includes(name));
const regionNames = (root: ParentNode): string[] => regionNamesIn(root);
const columnNames = (root: ParentNode): string[][] => columns(root).map(regionNamesIn);

describe("the card measures its width (AC-251, ADR 0008 Z-3)", () => {
  it("AC-251: observes the ha-card element", async () => {
    await mount(null);

    expect(
      FakeResizeObserver.instances.some((observer) =>
        observer.targets.some((target) => target.localName === "ha-card"),
      ),
    ).toBe(true);
  });

  it("AC-251: stays single column before the observer reported a width", async () => {
    const { root } = await mount(null, { layout: "map_left" });

    expect(columns(root)).toHaveLength(0);
  });

  it("AC-251: disconnects the observer when the card is removed", async () => {
    const { card } = await mount(null);

    card.remove();

    expect(FakeResizeObserver.instances.every((observer) => observer.disconnected)).toBe(true);
  });

  it("AC-251: a width change does not re-render synchronously in the observer callback", async () => {
    const mounted = await mount(600, { layout: "map_left" });

    emitWidth(1000);
    await flush(mounted.card);

    expect(view(mounted.root)?.getAttribute("data-layout")).toBe("stack");
  });

  it("AC-251: the re-render follows in the next animation frame", async () => {
    const mounted = await mount(600, { layout: "map_left" });

    emitWidth(1000);
    frames.runFrame();
    await flush(mounted.card);

    expect(view(mounted.root)?.getAttribute("data-layout")).toBe("split");
  });

  it("AC-251: several callbacks in one frame give exactly one render", async () => {
    const mounted = await mount(600, { layout: "map_left" });
    const render = vi.spyOn(mounted.card as unknown as { render(): unknown }, "render");

    emitWidth(1000);
    emitWidth(900);
    emitWidth(1100);
    frames.runFrame();
    await flush(mounted.card);

    expect(render).toHaveBeenCalledTimes(1);
  });

  it("AC-251: the frame uses the last measured width", async () => {
    const mounted = await mount(600, { layout: "map_left" });

    emitWidth(1000);
    emitWidth(500);
    frames.runFrame();
    await flush(mounted.card);

    expect(view(mounted.root)?.getAttribute("data-layout")).toBe("stack");
  });

  it("AC-251: removing the card cancels a pending animation frame", async () => {
    const mounted = await mount(600, { layout: "map_left" });

    emitWidth(1000);
    const requested = frames.next - 1;
    mounted.card.remove();

    expect(frames.cancelled).toContain(requested);
  });

  it("AC-251: nothing renders after the card was removed with a pending frame", async () => {
    const mounted = await mount(600, { layout: "map_left" });
    const render = vi.spyOn(mounted.card as unknown as { render(): unknown }, "render");

    emitWidth(1000);
    mounted.card.remove();
    frames.runFrame();
    await flush(mounted.card);

    expect(render).not.toHaveBeenCalled();
  });

  it("AC-251: builds the split from exactly 800 px", async () => {
    const { root } = await mount(800, { layout: "map_left" });

    expect(columns(root)).toHaveLength(2);
  });

  it("AC-251: stays single column at 799 px", async () => {
    const { root } = await mount(799, { layout: "map_left" });

    expect(columns(root)).toHaveLength(0);
  });
});

describe("data-layout per template (AC-252, AC-253, AC-254, AC-255)", () => {
  it.each([
    ["standard", 600, "standard"],
    ["standard", 1000, "standard"],
    ["stacked", 600, "stack"],
    ["stacked", 1000, "stack"],
    ["map_left", 600, "stack"],
    ["map_left", 1000, "split"],
    ["map_right", 600, "stack"],
    ["map_right", 1000, "split"],
  ] as const)("AC-252: layout %s at %i px has data-layout=%s", async (layout, width, expected) => {
    const { root } = await mount(width, { layout });

    expect(view(root)?.getAttribute("data-layout")).toBe(expected);
  });

  it("AC-252: the default layout is Standard at every width", async () => {
    const { root } = await mount(1000);

    expect(view(root)?.getAttribute("data-layout")).toBe("standard");
  });

  it.each([
    ["map_left", "left"],
    ["map_right", "right"],
  ] as const)("AC-254: layout %s in split has data-side=%s", async (layout, side) => {
    const { root } = await mount(1000, { layout });

    expect(view(root)?.getAttribute("data-side")).toBe(side);
  });

  it.each(["standard", "stacked"] as const)(
    "AC-253: layout %s has no data-side",
    async (layout) => {
      const { root } = await mount(1000, { layout });

      expect(view(root)?.hasAttribute("data-side")).toBe(false);
    },
  );

  it("AC-257: data-ratio defaults to 1-1", async () => {
    const { root } = await mount(1000, { layout: "map_left" });

    expect(view(root)?.getAttribute("data-ratio")).toBe("1-1");
  });

  it.each(["1-1", "3-2", "2-1"] as const)(
    "AC-257: data-ratio carries column_ratio %s",
    async (ratio) => {
      const { root } = await mount(1000, { layout: "map_right", column_ratio: ratio });

      expect(view(root)?.getAttribute("data-ratio")).toBe(ratio);
    },
  );

  it("AC-252: keeps data-layout=standard when the width changes", async () => {
    const mounted = await mount(600);

    await resize(mounted, 1200);

    expect(view(mounted.root)?.getAttribute("data-layout")).toBe("standard");
  });
});

describe("DOM structure per template (AC-251, AC-253, AC-254, AC-255)", () => {
  it("AC-253: Gestapelt at 1000 px lists Karte, Auftrag, Bedienung, Dock without columns", async () => {
    const { root } = await mount(1000, { layout: "stacked" });

    expect({ names: regionNames(root), columns: columns(root).length }).toEqual({
      names: ["Karte", "Auftrag", "Bedienung", "Dock"],
      columns: 0,
    });
  });

  it("AC-251: Standard has no layout columns", async () => {
    const { root } = await mount(1000);

    expect(columns(root)).toHaveLength(0);
  });

  it("AC-254: Karte links has Karte in the first column and the rest in the second", async () => {
    const { root } = await mount(1000, { layout: "map_left" });

    expect(columnNames(root)).toEqual([["Karte"], ["Auftrag", "Bedienung", "Dock"]]);
  });

  it("AC-255: Karte rechts has the rest in the first column and Karte last in the DOM", async () => {
    const { root } = await mount(1000, { layout: "map_right" });

    expect(columnNames(root)).toEqual([["Auftrag", "Bedienung", "Dock"], ["Karte"]]);
  });

  it("AC-274: Karte rechts below 800 px lists Karte first without columns", async () => {
    const { root } = await mount(600, { layout: "map_right" });

    expect(regionNames(root)).toEqual(["Karte", "Auftrag", "Bedienung", "Dock"]);
  });

  it("AC-274: Karte rechts moves Karte behind the rest when the card grows to 800 px", async () => {
    const mounted = await mount(600, { layout: "map_right" });

    await resize(mounted, 800);

    expect(regionNames(mounted.root)).toEqual(["Auftrag", "Bedienung", "Dock", "Karte"]);
  });

  it("AC-274: Karte rechts keeps the same <img> element when the card grows (no reload)", async () => {
    const mounted = await mount(600, { layout: "map_right" });
    const before = queryAllDeep(mounted.root, ".map img")[0];

    await resize(mounted, 1000);

    expect({
      found: before !== undefined,
      same: queryAllDeep(mounted.root, ".map img")[0] === before,
    }).toEqual({
      found: true,
      same: true,
    });
  });

  it("AC-274: Karte links keeps the same <img> element when the width changes", async () => {
    const mounted = await mount(1000, { layout: "map_left" });
    const before = queryAllDeep(mounted.root, ".map img")[0];

    await resize(mounted, 600);

    expect({
      found: before !== undefined,
      same: queryAllDeep(mounted.root, ".map img")[0] === before,
    }).toEqual({
      found: true,
      same: true,
    });
  });

  it("AC-253: the columns are direct children of section.view in split", async () => {
    const { root } = await mount(1000, { layout: "map_left" });

    expect(
      Array.from(view(root)?.children ?? []).filter((el) => el.matches(".layout-column")),
    ).toHaveLength(2);
  });

  it("AC-274: the columns are not focusable or Tab stops", async () => {
    const { root } = await mount(1000, { layout: "map_left" });

    expect(
      columns(root).some(
        (column) => column.hasAttribute("tabindex") || column.hasAttribute("role"),
      ),
    ).toBe(false);
  });
});

describe("two-column templates need Karte and a second area (AC-256)", () => {
  it.each(["map_left", "map_right"] as const)(
    "AC-256: %s without Karte is a stack",
    async (layout) => {
      const { root } = await mount(1000, { layout, ...only("job", "controls", "dock") });

      expect({
        kind: view(root)?.getAttribute("data-layout"),
        columns: columns(root).length,
      }).toEqual({
        kind: "stack",
        columns: 0,
      });
    },
  );

  it.each(["map_left", "map_right"] as const)(
    "AC-256: %s with only Karte is a stack",
    async (layout) => {
      const { root } = await mount(1000, { layout, ...only("map") });

      expect({
        kind: view(root)?.getAttribute("data-layout"),
        columns: columns(root).length,
      }).toEqual({
        kind: "stack",
        columns: 0,
      });
    },
  );

  it("AC-254: Karte links with Karte and only Dock has the Dock in the second column", async () => {
    const { root } = await mount(1000, { layout: "map_left", ...only("map", "dock") });

    expect(columnNames(root)).toEqual([["Karte"], ["Dock"]]);
  });

  it("AC-255: Karte rechts with Karte and only Bedienung has Bedienung in the first column", async () => {
    const { root } = await mount(1000, { layout: "map_right", ...only("map", "controls") });

    expect(columnNames(root)).toEqual([["Bedienung"], ["Karte"]]);
  });
});

describe("loading skeleton in the templates (AC-269 within 18e)", () => {
  const loading = (config: Record<string, unknown>, width: number | null = 1000) =>
    mount(width, config, withoutState(fullHass(), "vacuum.robert"));

  it("AC-269: Standard keeps the skeleton and the dock as siblings behind .placeholder", async () => {
    const { root } = await loading({});

    expect(root.querySelector(".placeholder")?.getAttribute("data-layout")).toBe("standard");
  });

  it("AC-269: the placeholder of Karte links carries data-layout=split", async () => {
    const { root } = await loading({ layout: "map_left" });

    expect(root.querySelector(".placeholder")?.getAttribute("data-layout")).toBe("split");
  });

  it("AC-269: the placeholder of Gestapelt carries data-layout=stack", async () => {
    const { root } = await loading({ layout: "stacked" });

    expect(root.querySelector(".placeholder")?.getAttribute("data-layout")).toBe("stack");
  });

  it("AC-269: the skeleton columns of Karte links hold the map skeleton and the controls skeleton", async () => {
    const { root } = await loading({ layout: "map_left" });
    const [first, second] = Array.from(root.querySelectorAll(".placeholder .layout-column"));

    expect({
      map: first?.querySelectorAll(".skeleton.map-block").length,
      controls: second?.querySelectorAll(".skeleton.controls-block").length,
    }).toEqual({ map: 1, controls: 1 });
  });

  it("AC-269: the skeleton of Karte rechts has the map skeleton in the second column", async () => {
    const { root } = await loading({ layout: "map_right" });
    const [first, second] = Array.from(root.querySelectorAll(".placeholder .layout-column"));

    expect({
      first: first?.querySelectorAll(".skeleton.map-block").length,
      second: second?.querySelectorAll(".skeleton.map-block").length,
    }).toEqual({ first: 0, second: 1 });
  });

  it("AC-269: Karte links has no skeleton column below 800 px", async () => {
    const { root } = await loading({ layout: "map_left" }, 600);

    expect(root.querySelectorAll(".layout-column")).toHaveLength(0);
  });

  it("AC-269: in the split the Dock is not a sibling of the placeholder", async () => {
    const { root } = await loading({ layout: "map_left" });
    const placeholder = root.querySelector(".placeholder");
    const sibling = placeholder?.nextElementSibling;

    expect(sibling?.matches("section.dock, .dock") ?? false).toBe(false);
  });

  it("AC-269: in Gestapelt the Dock is not a sibling of the placeholder", async () => {
    const { root } = await loading({ layout: "stacked" });
    const placeholder = root.querySelector(".placeholder");

    expect(placeholder?.nextElementSibling?.matches("section.dock, .dock") ?? false).toBe(false);
  });

  it("AC-269: in Standard the Dock stays a sibling behind the placeholder", async () => {
    const { root } = await loading({});
    const placeholder = root.querySelector(".placeholder");

    expect(placeholder?.nextElementSibling?.matches("section.dock, .dock")).toBe(true);
  });

  it("AC-269: the skeleton of Karte links has the Dock last in the second column", async () => {
    const { root } = await loading({ layout: "map_left" });
    const second = root.querySelectorAll(".placeholder .layout-column")[1];

    expect(second?.lastElementChild?.matches("section.dock, .dock")).toBe(true);
  });

  it("AC-269: the dock exists exactly once while loading in the split", async () => {
    const { root } = await loading({ layout: "map_left" });

    expect(queryAllDeep(root, "section.dock")).toHaveLength(1);
  });

  it("AC-269: the split has two columns while loading and after the vacuum is ready (no jump)", async () => {
    const mounted = await loading({ layout: "map_left" });
    const before = mounted.root.querySelectorAll(".layout-column").length;

    await mounted.update(fullHass());

    expect({ before, after: columns(mounted.root).length }).toEqual({ before: 2, after: 2 });
  });
});
