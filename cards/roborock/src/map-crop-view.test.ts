import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./index";
import type { AlphaSample } from "./core/map-crop";
import { hassForMap, MAP_IMAGE_ID, MAP_STATE_1, MAP_STATE_2, withMapState } from "./map-fixtures";
import { readAlpha } from "./map-pixels";
import { hassForMapSelect, IMG_GROUND, withSelectedMap } from "./map-select-fixtures";
import { byRole, deepText, mountCard, queryAllDeep, settle } from "./test-dom";

// The pixel adapter is faked (happy-dom has no canvas). Contract of the view (ADR 0007, 2B):
// `.map` carries the custom properties --rc-crop-x/-y/-w/-h/-r (fractions) and --rc-frame-ratio
// (plain number, the clamped ratio R) as inline style, only while a crop is shown.
vi.mock("./map-pixels", () => ({ readAlpha: vi.fn() }));
const readAlphaMock = vi.mocked(readAlpha);

beforeEach(() => {
  vi.useFakeTimers();
  readAlphaMock.mockReset();
  readAlphaMock.mockReturnValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/** Image of 100 x 100 px whose opaque content is `cw` wide, 56 high, at (10, 20). */
function sample(cw: number): AlphaSample {
  const width = 100;
  const height = 100;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 20; y < 76; y++) {
    for (let x = 10; x < 10 + cw; x++) data[(y * width + x) * 4 + 3] = 255;
  }
  return { data, width, height, scale: 1 };
}
// Crop = content + 2 % margin per side: (cw + 4) x 60 px, so the ratio r = (cw + 4) / 60.
const SQUARE = 56; // r = 1.0
const NEAR = 59; // r = 1.05, within 10 % of 1.0
const FAR = 68; // r = 1.2, beyond 10 % of 1.0

const mapArea = (root: ParentNode) => queryAllDeep(root, ".map")[0] as HTMLElement;
const mapImage = (root: ParentNode) =>
  queryAllDeep(root, ".map img")[0] as HTMLImageElement | undefined;
const prop = (root: ParentNode, name: string) => mapArea(root).style.getPropertyValue(name).trim();
const num = (root: ParentNode, name: string) => Number.parseFloat(prop(root, name));

async function loadImage(
  card: Awaited<ReturnType<typeof mountCard>>["card"],
  root: ParentNode,
  result: AlphaSample | null,
) {
  readAlphaMock.mockReturnValue(result);
  mapImage(root)?.dispatchEvent(new Event("load"));
  await settle(card);
}

describe("map crop view: measuring on load (AC-92, AC-96)", () => {
  it("AC-96: shows the loading state without crop properties until the image has loaded", async () => {
    const { root } = await mountCard(hassForMap());

    expect(mapArea(root).getAttribute("data-state")).toBe("loading");
    expect(prop(root, "--rc-crop-w")).toBe("");
    expect(prop(root, "--rc-frame-ratio")).toBe("");
  });

  it("AC-96: measures the pixels of the <img> that fired load", async () => {
    const { card, root } = await mountCard(hassForMap());
    const img = mapImage(root);

    await loadImage(card, root, sample(SQUARE));

    expect(readAlphaMock).toHaveBeenCalledTimes(1);
    expect(readAlphaMock.mock.calls[0]?.[0]).toBe(img);
  });

  it("AC-96: becomes ready together with the crop properties", async () => {
    const { card, root } = await mountCard(hassForMap());

    await loadImage(card, root, sample(SQUARE));

    expect(mapArea(root).getAttribute("data-state")).toBe("ready");
    expect(prop(root, "--rc-crop-w")).not.toBe("");
  });

  it("AC-92: sets the crop fractions from the content plus 2 % margin", async () => {
    const { card, root } = await mountCard(hassForMap());

    await loadImage(card, root, sample(SQUARE));

    expect(num(root, "--rc-crop-x")).toBeCloseTo(0.08, 5);
    expect(num(root, "--rc-crop-y")).toBeCloseTo(0.18, 5);
    expect(num(root, "--rc-crop-w")).toBeCloseTo(0.6, 5);
    expect(num(root, "--rc-crop-h")).toBeCloseTo(0.6, 5);
    expect(num(root, "--rc-crop-r")).toBeCloseTo(1, 5);
  });

  it("AC-94: sets the frame ratio to the ratio of the crop", async () => {
    const { card, root } = await mountCard(hassForMap());

    await loadImage(card, root, sample(FAR));

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(1.2, 5);
  });

  it("AC-94: limits the frame ratio to 2 for a very wide crop", async () => {
    const { card, root } = await mountCard(hassForMap());
    // opaque strip over the full width of a 200 x 40 image: crop ratio exceeds 2 / 1
    const thin: AlphaSample = {
      data: new Uint8ClampedArray(200 * 40 * 4),
      width: 200,
      height: 40,
      scale: 1,
    };
    for (let y = 18; y < 22; y++) {
      for (let x = 0; x < 200; x++) thin.data[(y * 200 + x) * 4 + 3] = 255;
    }

    await loadImage(card, root, thin);

    expect(num(root, "--rc-frame-ratio")).toBe(2);
  });
});

describe("map crop view: thin spurs are ignored (AC-102, AC-109)", () => {
  /** Square content 56 x 56 at (10, 20) plus a 1 px high, 6 px long spur to the right (y = 40). */
  function withSpur(): AlphaSample {
    const s = sample(SQUARE);
    for (let x = 66; x < 72; x++) s.data[(40 * s.width + x) * 4 + 3] = 255;
    return s;
  }

  it("AC-102: crops to the core without the spur (width 0.6 instead of 0.66)", async () => {
    const { card, root } = await mountCard(hassForMap());

    await loadImage(card, root, withSpur());

    expect(num(root, "--rc-crop-w")).toBeCloseTo(0.6, 5);
    expect(num(root, "--rc-crop-r")).toBeCloseTo(1, 5);
  });

  it("AC-109: derives the frame ratio from the core, not from the spur", async () => {
    const { card, root } = await mountCard(hassForMap());

    await loadImage(card, root, withSpur());

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(1, 5);
  });

  it("AC-109: measures the pixels only once", async () => {
    const { card, root } = await mountCard(hassForMap());

    await loadImage(card, root, withSpur());

    expect(readAlphaMock).toHaveBeenCalledTimes(1);
  });
});

describe("map crop view: fallback (AC-97)", () => {
  it("AC-97: shows the full image without crop properties when the pixels are not readable", async () => {
    const { card, root } = await mountCard(hassForMap());

    await loadImage(card, root, null);

    expect(mapArea(root).getAttribute("data-state")).toBe("ready");
    expect(prop(root, "--rc-crop-w")).toBe("");
    expect(prop(root, "--rc-frame-ratio")).toBe("");
  });

  it("AC-97: shows the full image when the image has no opaque pixel", async () => {
    const { card, root } = await mountCard(hassForMap());
    const empty: AlphaSample = {
      data: new Uint8ClampedArray(10 * 10 * 4),
      width: 10,
      height: 10,
      scale: 1,
    };

    await loadImage(card, root, empty);

    expect(mapArea(root).getAttribute("data-state")).toBe("ready");
    expect(prop(root, "--rc-crop-w")).toBe("");
  });

  it("AC-97: shows no error message and keeps the image in the fallback", async () => {
    const { card, root } = await mountCard(hassForMap());

    await loadImage(card, root, null);

    expect(mapImage(root)).toBeDefined();
    expect(
      byRole(root, "alert")
        .map((a) => deepText(a))
        .join(""),
    ).toBe("");
    expect(byRole(mapArea(root), "status")).toHaveLength(0);
  });

  it("AC-97: keeps the card operable (Start button stays enabled)", async () => {
    const { card, root } = await mountCard(hassForMap({ vacuum_state: "docked" }));

    await loadImage(card, root, null);

    const start = byRole(root, "button").find((b) => (b.textContent ?? "").includes("Start"));
    expect(start?.hasAttribute("disabled")).toBe(false);
  });
});

describe("map crop view: image stays untouched (AC-93, AC-100, AC-101)", () => {
  it("AC-93: keeps the same <img> element and its src when the crop is applied", async () => {
    const { card, root } = await mountCard(hassForMap());
    const img = mapImage(root);
    const src = img?.getAttribute("src");

    await loadImage(card, root, sample(SQUARE));

    expect(mapImage(root)).toBe(img);
    expect(img?.getAttribute("src")).toBe(src);
    expect(src).toContain(`/api/image_proxy/${MAP_IMAGE_ID}?token=tok1`);
  });

  it("AC-93: stores nothing in the browser (no localStorage or sessionStorage write)", async () => {
    const local = vi.spyOn(Storage.prototype, "setItem");
    const { card, root } = await mountCard(hassForMap());

    await loadImage(card, root, sample(SQUARE));

    expect(local).not.toHaveBeenCalled();
  });

  it("AC-100: makes no fetch call and creates no second Image object for the crop", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    const imageSpy = vi.spyOn(globalThis, "Image");
    const { card, root } = await mountCard(hassForMap());

    await loadImage(card, root, sample(SQUARE));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(imageSpy).not.toHaveBeenCalled();
  });

  it("AC-100: still renders exactly one <img> after the crop is applied", async () => {
    const { card, root } = await mountCard(hassForMap());

    await loadImage(card, root, sample(SQUARE));

    expect(queryAllDeep(root, "img")).toHaveLength(1);
  });

  it("AC-101: keeps alt text and adds no ARIA attributes or focusable elements to the cropped image", async () => {
    const { card, root } = await mountCard(hassForMap());
    const before = mapImage(root)?.getAttribute("alt");
    const focusables = () => queryAllDeep(root, "button, a, [tabindex], input, select").length;
    const focusableBefore = focusables();

    await loadImage(card, root, sample(SQUARE));

    const img = mapImage(root) as HTMLImageElement;
    expect(img.getAttribute("alt")).toBe(before);
    expect(img.getAttributeNames().filter((n) => n.startsWith("aria-") || n === "role")).toEqual(
      [],
    );
    expect(mapArea(root).hasAttribute("aria-busy")).toBe(false);
    expect(focusables()).toBe(focusableBefore);
  });

  it("AC-101: keeps the same alt text in the fallback", async () => {
    const { card, root } = await mountCard(hassForMap());
    const before = mapImage(root)?.getAttribute("alt");

    await loadImage(card, root, null);

    expect(mapImage(root)?.getAttribute("alt")).toBe(before);
  });
});

describe("map crop view: follow-up images (AC-98)", () => {
  async function shownSquare() {
    const hass = hassForMap();
    const mounted = await mountCard(hass);
    await loadImage(mounted.card, mounted.root, sample(SQUARE));
    return { ...mounted, hass };
  }

  it("AC-98: keeps the old crop and stays ready until the follow-up image has loaded", async () => {
    const { root, update, hass } = await shownSquare();

    await update(withMapState(hass, MAP_STATE_2));

    expect(mapArea(root).getAttribute("data-state")).toBe("ready");
    expect(num(root, "--rc-crop-w")).toBeCloseTo(0.6, 5);
  });

  it("AC-98: takes the new crop of the follow-up image", async () => {
    const { card, root, update, hass } = await shownSquare();
    await update(withMapState(hass, MAP_STATE_2));

    await loadImage(card, root, sample(NEAR));

    expect(num(root, "--rc-crop-w")).toBeCloseTo(0.63, 5);
  });

  it("AC-98: keeps the frame ratio when the new ratio differs by at most 10 %", async () => {
    const { card, root, update, hass } = await shownSquare();
    await update(withMapState(hass, MAP_STATE_2));

    await loadImage(card, root, sample(NEAR));

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(1, 5);
  });

  it("AC-98: takes the new frame ratio when it differs by more than 10 %", async () => {
    const { card, root, update, hass } = await shownSquare();
    await update(withMapState(hass, MAP_STATE_2));

    await loadImage(card, root, sample(FAR));

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(1.2, 5);
  });

  it("AC-97: a follow-up image that cannot be measured shows the full image in the kept frame ratio", async () => {
    const { card, root, update, hass } = await shownSquare();
    await update(withMapState(hass, MAP_STATE_2));

    await loadImage(card, root, null);

    expect(prop(root, "--rc-crop-w")).toBe("");
    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(1, 5);
    expect(mapArea(root).getAttribute("data-state")).toBe("ready");
  });

  it("AC-98: measures the follow-up image on the same <img> element", async () => {
    const { card, root, update, hass } = await shownSquare();
    const img = mapImage(root);
    await update(withMapState(hass, MAP_STATE_2));

    await loadImage(card, root, sample(NEAR));

    expect(mapImage(root)).toBe(img);
    expect(readAlphaMock.mock.calls.at(-1)?.[0]).toBe(img);
  });
});

describe("map crop view: spurs in follow-up images (AC-98, AC-102, AC-109)", () => {
  /** Square 56 x 56 plus a spur to the right, `len` px long and `thick` px high, starting at y = 40. */
  function withSpurOf(len: number, thick: number): AlphaSample {
    const s = sample(SQUARE);
    for (let y = 40; y < 40 + thick; y++) {
      for (let x = 66; x < 66 + len; x++) s.data[(y * s.width + x) * 4 + 3] = 255;
    }
    return s;
  }

  async function shownSquare() {
    const hass = hassForMap();
    const mounted = await mountCard(hass);
    await loadImage(mounted.card, mounted.root, sample(SQUARE));
    await mounted.update(withMapState(hass, MAP_STATE_2));
    return mounted;
  }

  // The square has a maximum fill of 56, so the 10 % threshold is 5.6: a spur must be 6 px thick to count.
  it("AC-102: a follow-up spur below the 10 % threshold neither widens the crop nor the frame", async () => {
    const { card, root } = await shownSquare();

    await loadImage(card, root, withSpurOf(6, 1));

    expect(num(root, "--rc-crop-w")).toBeCloseTo(0.6, 5);
    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(1, 5);
  });

  it("AC-102: a follow-up spur above the 10 % threshold widens the crop", async () => {
    const { card, root } = await shownSquare();

    await loadImage(card, root, withSpurOf(3, 6));

    expect(num(root, "--rc-crop-w")).toBeCloseTo(0.63, 5);
  });

  it("AC-98: keeps the frame ratio when a spur above the threshold changes the ratio by less than 10 %", async () => {
    const { card, root } = await shownSquare();

    await loadImage(card, root, withSpurOf(3, 6));

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(1, 5);
  });

  it("AC-98: takes the new frame ratio when a spur above the threshold changes it by 10 % or more", async () => {
    const { card, root } = await shownSquare();

    await loadImage(card, root, withSpurOf(12, 6));

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(1.2, 5);
  });
});

describe("map crop view: other map (AC-99)", () => {
  function hassWithSecondImage() {
    const hass = hassForMap();
    hass.states["image.other_map"] = {
      entity_id: "image.other_map",
      state: MAP_STATE_1,
      last_updated: MAP_STATE_1,
      attributes: { entity_picture: "/api/image_proxy/image.other_map?token=t2" },
    };
    hass.entities = {
      ...hass.entities,
      "image.other_map": {
        entity_id: "image.other_map",
        platform: "roborock",
        device_id: "dev_robert",
        translation_key: null,
      },
    };
    return hass;
  }

  it("AC-99: takes the ratio of a different image entity without the 10 % threshold", async () => {
    const hass = hassWithSecondImage();
    const { card, root } = await mountCard(hass, { entities: { map_image: MAP_IMAGE_ID } });
    await loadImage(card, root, sample(SQUARE));

    card.setConfig({
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      entities: { map_image: "image.other_map" },
    });
    await settle(card);
    await loadImage(card, root, sample(NEAR));

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(1.05, 5);
  });

  it("AC-99: takes the new ratio without threshold when only the map selection changes (pinned image entity)", async () => {
    const hass = hassForMapSelect();
    const { card, root, update } = await mountCard(hass, { entities: { map_image: IMG_GROUND } });
    await loadImage(card, root, sample(SQUARE));

    await update(withSelectedMap(hass, "Obergeschoss"));
    await loadImage(card, root, sample(NEAR));

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(1.05, 5);
  });

  it("AC-99: treats the image after unavailable as a first image (no threshold)", async () => {
    const hass = hassForMap();
    const { card, root, update } = await mountCard(hass);
    await loadImage(card, root, sample(SQUARE));
    await update(withMapState(hass, "unavailable"));
    await update(withMapState(hass, MAP_STATE_2));

    await loadImage(card, root, sample(NEAR));

    expect(num(root, "--rc-frame-ratio")).toBeCloseTo(1.05, 5);
  });
});
