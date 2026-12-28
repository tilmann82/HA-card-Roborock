import { afterEach, describe, expect, it, vi } from "vitest";
import { measureColumns } from "./layout-measure";

/*
 * Increment 18g (v0.4.2; ADR 0008 Z-7; AC-282): DOM adapter of the "Automatisch" column ratio. happy-dom has no
 * layout, so getBoundingClientRect, clientHeight and getComputedStyle are stubbed per element.
 * Reference height = available height - overhead; overhead = map column height - frame height; minimum 120 px.
 * Automatic height: available = height of the neighbour (rest) column.
 * Fixed height: available = inner height of ha-card minus the block padding of .view (NOT the height of .view, which
 * grows with its content: min-block-size 100%, flex 1 0 auto).
 */

interface Boxes {
  mapColumn: { width: number; height: number };
  restColumn: { width: number; height: number };
  frame: { height: number };
  card: { clientHeight: number; paddingTop?: number; paddingBottom?: number };
  view: { clientHeight: number; paddingTop: number; paddingBottom: number };
  height: "auto" | "fixed";
  frameSelector: string;
  withRest: boolean;
}

const DEFAULTS: Boxes = {
  mapColumn: { width: 400, height: 500 },
  restColumn: { width: 536, height: 800 },
  frame: { height: 300 },
  card: { clientHeight: 700 },
  view: { clientHeight: 700, paddingTop: 16, paddingBottom: 16 },
  height: "auto",
  frameSelector: "map",
  withRest: true,
};

const paddings = new Map<Element, { top: number; bottom: number }>();

function rect(width: number, height: number): DOMRect {
  return { width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height } as DOMRect;
}

function box(element: Element, size: { width?: number; height: number }): void {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(rect(size.width ?? 0, size.height));
}

function client(element: Element, height: number): void {
  Object.defineProperty(element, "clientHeight", { configurable: true, value: height });
}

function build(overrides: Partial<Boxes> = {}): HTMLElement {
  const b = { ...DEFAULTS, ...overrides };
  const root = document.createElement("div");
  const frameClass = b.frameSelector === "skeleton" ? "skeleton map-block" : "map";
  root.innerHTML = `<ha-card><section class="view" data-layout="split" data-height="${b.height}">
    <div class="layout-column" id="map-col"><div class="${frameClass}"></div></div>
    ${b.withRest ? '<div class="layout-column" id="rest-col"></div>' : ""}
  </section></ha-card>`;
  const card = root.querySelector("ha-card") as Element;
  const view = root.querySelector(".view") as Element;
  const mapCol = root.querySelector("#map-col") as Element;
  const restCol = root.querySelector("#rest-col");
  const frame = root.querySelector(`.${frameClass.split(" ")[0]}`) as Element;
  box(mapCol, b.mapColumn);
  if (restCol) box(restCol, b.restColumn);
  box(frame, b.frame);
  client(card, b.card.clientHeight);
  client(view, b.view.clientHeight);
  paddings.set(card, { top: b.card.paddingTop ?? 0, bottom: b.card.paddingBottom ?? 0 });
  paddings.set(view, { top: b.view.paddingTop, bottom: b.view.paddingBottom });
  return root;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  paddings.clear();
});

function stubComputedStyle(): void {
  vi.stubGlobal("getComputedStyle", (element: Element) => {
    const padding = paddings.get(element) ?? { top: 0, bottom: 0 };
    return { paddingTop: `${padding.top}px`, paddingBottom: `${padding.bottom}px` };
  });
}

describe("measureColumns (AC-282)", () => {
  it("AC-282: total is the sum of both column widths", () => {
    stubComputedStyle();

    expect(measureColumns(build())?.total).toBe(936);
  });

  it("AC-282: automatic height uses the neighbour height minus the overhead of the map column", () => {
    stubComputedStyle();

    // overhead = 500 - 300 = 200; available = 800 -> 600
    expect(measureColumns(build())?.refHeight).toBe(600);
  });

  it("AC-282: the reference height is at least 120 px", () => {
    stubComputedStyle();

    // 250 - 200 = 50 -> 120
    expect(measureColumns(build({ restColumn: { width: 536, height: 250 } }))?.refHeight).toBe(120);
  });

  it("AC-282: the overhead is also taken from a loading skeleton frame", () => {
    stubComputedStyle();

    expect(measureColumns(build({ frameSelector: "skeleton" }))?.refHeight).toBe(600);
  });

  it("AC-282: fixed height uses the inner height of ha-card minus the padding of the view and the overhead", () => {
    stubComputedStyle();

    // 700 - 32 - 200 = 468
    expect(measureColumns(build({ height: "fixed" }))?.refHeight).toBe(468);
  });

  it("AC-282: fixed height ignores the neighbour column height", () => {
    stubComputedStyle();

    const root = build({ height: "fixed", restColumn: { width: 536, height: 2000 } });

    expect(measureColumns(root)?.refHeight).toBe(468);
  });

  it("AC-282: fixed height stays the same when the view overflows ha-card", () => {
    stubComputedStyle();
    const fitting = measureColumns(build({ height: "fixed" }))?.refHeight;

    const overflowing = measureColumns(
      build({ height: "fixed", view: { clientHeight: 1400, paddingTop: 16, paddingBottom: 16 } }),
    )?.refHeight;

    expect(overflowing).toBe(fitting);
  });

  it("AC-282: fixed height respects the minimum of 120 px", () => {
    stubComputedStyle();

    const root = build({ height: "fixed", card: { clientHeight: 300 } });

    expect(measureColumns(root)?.refHeight).toBe(120);
  });

  it("AC-282: returns null without a split view", () => {
    stubComputedStyle();
    const root = document.createElement("div");
    root.innerHTML = '<ha-card><section class="view" data-layout="standard"></section></ha-card>';

    expect(measureColumns(root)).toBeNull();
  });

  it("AC-282: returns null without the neighbour column", () => {
    stubComputedStyle();

    expect(measureColumns(build({ withRest: false }))).toBeNull();
  });

  it("AC-282: returns null without a map frame", () => {
    stubComputedStyle();
    const root = document.createElement("div");
    root.innerHTML = `<ha-card><section class="view" data-layout="split" data-height="auto">
      <div class="layout-column"></div><div class="layout-column"></div></section></ha-card>`;

    expect(measureColumns(root)).toBeNull();
  });

  it("AC-282: returns null when both columns have width 0", () => {
    stubComputedStyle();

    const root = build({
      mapColumn: { width: 0, height: 500 },
      restColumn: { width: 0, height: 800 },
    });

    expect(measureColumns(root)).toBeNull();
  });
});
