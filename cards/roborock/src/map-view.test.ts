import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./index";
import {
  hassForMap,
  MAP_IMAGE_ID,
  MAP_STATE_1,
  MAP_STATE_2,
  withMapState,
  withUnrelatedChange,
} from "./map-fixtures";
import { byRole, deepText, mountCard, queryAllDeep, startButton } from "./test-dom";

// DOM contract for the map area (proposal, confirmed by the implementer/ui-designer):
// one `.map` element with `data-state` = loading | ready | empty | unavailable | error;
// the image is an <img> inside `.map`. Pixel sizes are not measurable in happy-dom, the reserved
// area is covered by the CSS contract test in layout.test.ts.

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const mapArea = (root: ParentNode) => queryAllDeep(root, ".map")[0];
const mapImage = (root: ParentNode) =>
  queryAllDeep(root, ".map img")[0] as HTMLImageElement | undefined;
// v0.4.0 (AC-183): the one start button; "Start" is now "Alle Räume reinigen" without a selection.
const startEnabled = (root: ParentNode) => startButton(root)?.hasAttribute("disabled") === false;

describe("map view: image (AC-24)", () => {
  it("AC-24: shows the map image from the entity picture of the detected image entity", async () => {
    const { root } = await mountCard(hassForMap());

    expect(mapImage(root)?.getAttribute("src")).toContain(
      `/api/image_proxy/${MAP_IMAGE_ID}?token=tok1`,
    );
  });

  it("AC-24: shows the map image of an overridden image entity", async () => {
    const hass = hassForMap({ map_state: null });
    hass.states["image.custom"] = {
      entity_id: "image.custom",
      state: MAP_STATE_1,
      attributes: { entity_picture: "/api/image_proxy/image.custom?token=cc" },
    };
    hass.entities = {
      ...hass.entities,
      "image.custom": { entity_id: "image.custom", platform: "template", device_id: null },
    };

    const { root } = await mountCard(hass, { entities: { map_image: "image.custom" } });

    expect(mapImage(root)?.getAttribute("src")).toContain("/api/image_proxy/image.custom?token=cc");
  });

  it("AC-24: gives the image a descriptive alt text with the device name (de)", async () => {
    const { root } = await mountCard(hassForMap({ language: "de" }));

    expect(mapImage(root)?.getAttribute("alt")).toMatch(/Karte.*Robert|Robert.*Karte/i);
  });

  it("AC-24: gives the image a descriptive alt text with the device name (en)", async () => {
    const { root } = await mountCard(hassForMap({ language: "en", localized: false }));

    expect(mapImage(root)?.getAttribute("alt")).toMatch(/map.*Robert|Robert.*map/i);
  });

  it("AC-24: does not leave the alt text empty or equal to the entity id", async () => {
    const { root } = await mountCard(hassForMap());
    const alt = mapImage(root)?.getAttribute("alt") ?? "";

    expect(alt.trim().length).toBeGreaterThan(5);
    expect(alt).not.toContain(MAP_IMAGE_ID);
  });
});

describe("map view: loading (AC-26)", () => {
  it("AC-26: marks the map area busy and shows a loading state until the image has loaded", async () => {
    const { root } = await mountCard(hassForMap());

    expect(mapArea(root)?.getAttribute("data-state")).toBe("loading");
    expect(mapArea(root)?.getAttribute("aria-busy")).toBe("true");
  });

  it("AC-26: keeps the <img> in the DOM while loading so the browser can load it", async () => {
    const { root } = await mountCard(hassForMap());

    expect(mapImage(root)).toBeDefined();
  });

  it("AC-26: switches to ready and clears the busy mark when the image fires load", async () => {
    const { card, root } = await mountCard(hassForMap());

    mapImage(root)?.dispatchEvent(new Event("load"));
    await card.updateComplete;

    expect(mapArea(root)?.getAttribute("data-state")).toBe("ready");
    expect(mapArea(root)?.hasAttribute("aria-busy")).toBe(false);
  });

  it("AC-26: keeps the same <img> element when it switches from loading to ready (no layout jump)", async () => {
    const { card, root } = await mountCard(hassForMap());
    const before = mapImage(root);

    before?.dispatchEvent(new Event("load"));
    await card.updateComplete;

    expect(mapImage(root)).toBe(before);
  });
});

describe("map view: failures and empty state (AC-27)", () => {
  it("AC-27: replaces a broken image by an error state with visible text when img fires error", async () => {
    const { card, root } = await mountCard(hassForMap());

    mapImage(root)?.dispatchEvent(new Event("error"));
    await card.updateComplete;

    expect(mapArea(root)?.getAttribute("data-state")).toBe("error");
    expect(mapImage(root)).toBeUndefined();
    expect(deepText(mapArea(root) as Element)).toMatch(/Karte/i);
  });

  it("AC-27: announces the load error politely in a status region", async () => {
    const { card, root } = await mountCard(hassForMap());

    mapImage(root)?.dispatchEvent(new Event("error"));
    await card.updateComplete;

    const regions = byRole(mapArea(root) as Element, "status");
    expect(regions.map((r) => deepText(r)).join(" ")).toMatch(/Karte/i);
  });

  it("AC-27: tries the image again after the image state changed following an error", async () => {
    const hass = hassForMap();
    const { card, root, update } = await mountCard(hass);
    const failedSrc = mapImage(root)?.getAttribute("src");
    mapImage(root)?.dispatchEvent(new Event("error"));
    await card.updateComplete;

    await update(withMapState(hass, MAP_STATE_2));

    expect(mapImage(root)).toBeDefined();
    expect(mapImage(root)?.getAttribute("src")).not.toBe(failedSrc);
    expect(mapArea(root)?.getAttribute("data-state")).toBe("loading");
  });

  it("AC-27: shows the error state when the follow-up image after a state change fails as well", async () => {
    const hass = hassForMap();
    const { card, root, update } = await mountCard(hass);
    mapImage(root)?.dispatchEvent(new Event("load"));
    await card.updateComplete;
    await update(withMapState(hass, MAP_STATE_2));
    const followUp = mapImage(root);

    followUp?.dispatchEvent(new Event("error"));
    await card.updateComplete;

    expect(mapArea(root)?.getAttribute("data-state")).toBe("error");
    expect(mapImage(root)).toBeUndefined();
  });

  it("AC-27: shows an empty state with text and no <img> when there is no image entity", async () => {
    const { root } = await mountCard(hassForMap({ map_state: null }));

    expect(mapArea(root)?.getAttribute("data-state")).toBe("empty");
    expect(mapImage(root)).toBeUndefined();
    expect(deepText(mapArea(root) as Element)).toMatch(/Karte/i);
  });

  it("AC-27: shows an unavailable state with text and no <img> when the image entity is unavailable", async () => {
    const { root } = await mountCard(hassForMap({ map_state: "unavailable" }));

    expect(mapArea(root)?.getAttribute("data-state")).toBe("unavailable");
    expect(mapImage(root)).toBeUndefined();
    expect(deepText(mapArea(root) as Element)).toMatch(/nicht verfügbar/i);
  });

  it("AC-27: uses English text for the empty state when hass.language is en", async () => {
    const { root } = await mountCard(
      hassForMap({ map_state: null, language: "en", localized: false }),
    );

    expect(deepText(mapArea(root) as Element)).toMatch(/map/i);
  });

  it("AC-27: uses English text for the unavailable state when hass.language is en", async () => {
    const { root } = await mountCard(
      hassForMap({ map_state: "unavailable", language: "en", localized: false }),
    );

    expect(deepText(mapArea(root) as Element)).toMatch(/unavailable/i);
  });

  it("AC-27: uses English text for the error state when hass.language is en", async () => {
    const { card, root } = await mountCard(hassForMap({ language: "en", localized: false }));

    mapImage(root)?.dispatchEvent(new Event("error"));
    await card.updateComplete;

    expect(deepText(mapArea(root) as Element)).toMatch(/map/i);
  });

  it("AC-27: shows the empty state for an override that points to a missing entity", async () => {
    const { root } = await mountCard(hassForMap({ map_state: null }), {
      entities: { map_image: "image.missing" },
    });

    expect(mapArea(root)?.getAttribute("data-state")).toBe("empty");
  });

  it("AC-27: keeps Start usable while the image entity is missing", async () => {
    const { root } = await mountCard(hassForMap({ map_state: null, vacuum_state: "docked" }));

    expect(startEnabled(root)).toBe(true);
  });

  it("AC-27: keeps Start usable while the image entity is unavailable", async () => {
    const { root } = await mountCard(
      hassForMap({ map_state: "unavailable", vacuum_state: "docked" }),
    );

    expect(startEnabled(root)).toBe(true);
  });

  it("AC-27: keeps Start usable after the image failed to load", async () => {
    const { card, root } = await mountCard(hassForMap({ vacuum_state: "docked" }));

    mapImage(root)?.dispatchEvent(new Event("error"));
    await card.updateComplete;

    expect(startEnabled(root)).toBe(true);
  });

  it("AC-27: a missing image does not show an alert (AC-18: the rest of the card works)", async () => {
    const { root } = await mountCard(hassForMap({ map_state: null }));

    expect(byRole(root, "alert").filter((a) => deepText(a) !== "")).toHaveLength(0);
  });
});

describe("map view: live update (AC-25)", () => {
  it("AC-25: shows the new image when the image entity state changes, without remounting the card", async () => {
    const hass = hassForMap();
    const { card, root, update } = await mountCard(hass);
    const before = mapImage(root)?.getAttribute("src");

    await update(withMapState(hass, MAP_STATE_2));

    expect(mapImage(root)?.getAttribute("src")).not.toBe(before);
    expect(document.body.contains(card)).toBe(true);
  });

  it("AC-25: shows the new image when only the access token changes", async () => {
    const hass = hassForMap();
    const { root, update } = await mountCard(hass);

    await update(withMapState(hass, MAP_STATE_1, "tok2"));

    expect(mapImage(root)?.getAttribute("src")).toContain("token=tok2");
  });

  it("AC-25: does not change the image URL when only an unrelated shown entity changes", async () => {
    const hass = hassForMap();
    const { root, update } = await mountCard(hass);
    const before = mapImage(root)?.getAttribute("src");

    await update(withUnrelatedChange(hass));

    expect(before).toContain(MAP_IMAGE_ID);
    expect(mapImage(root)?.getAttribute("src")).toBe(before);
  });

  it("AC-25: keeps the same <img> element when an unrelated entity changes (no flicker)", async () => {
    const hass = hassForMap();
    const { card, root, update } = await mountCard(hass);
    mapImage(root)?.dispatchEvent(new Event("load"));
    await card.updateComplete;
    const before = mapImage(root);

    await update(withUnrelatedChange(hass));

    expect(mapImage(root)).toBe(before);
    expect(mapArea(root)?.getAttribute("data-state")).toBe("ready");
  });

  it("AC-25: keeps showing the loaded image while the next image loads (no empty frame)", async () => {
    const hass = hassForMap();
    const { card, root, update } = await mountCard(hass);
    mapImage(root)?.dispatchEvent(new Event("load"));
    await card.updateComplete;

    await update(withMapState(hass, MAP_STATE_2));

    expect(mapImage(root)).toBeDefined();
  });

  it("AC-25: stays ready (no fall back to loading) while the next image loads", async () => {
    const hass = hassForMap();
    const { card, root, update } = await mountCard(hass);
    mapImage(root)?.dispatchEvent(new Event("load"));
    await card.updateComplete;

    await update(withMapState(hass, MAP_STATE_2));

    expect(mapArea(root)?.getAttribute("data-state")).toBe("ready");
    expect(mapArea(root)?.hasAttribute("aria-busy")).toBe(false);
  });

  it("AC-25: points the same <img> at the new URL on a follow-up image", async () => {
    const hass = hassForMap();
    const { card, root, update } = await mountCard(hass);
    const before = mapImage(root);
    const firstSrc = before?.getAttribute("src");
    before?.dispatchEvent(new Event("load"));
    await card.updateComplete;

    await update(withMapState(hass, MAP_STATE_2));

    expect(mapImage(root)).toBe(before);
    expect(mapImage(root)?.getAttribute("src")).not.toBe(firstSrc);
  });

  it("AC-25: shows the unavailable state when the image entity becomes unavailable, and the image again afterwards", async () => {
    const hass = hassForMap();
    const { root, update } = await mountCard(hass);

    await update(withMapState(hass, "unavailable"));
    expect(mapArea(root)?.getAttribute("data-state")).toBe("unavailable");

    await update(withMapState(hass, MAP_STATE_2));
    expect(mapImage(root)).toBeDefined();
  });
});

describe("map view: position (AC-24)", () => {
  it("AC-24: the map is the first element inside the first region of .view (reading order equals visual order)", async () => {
    const { root } = await mountCard(hassForMap());

    const view = queryAllDeep(root, ".view")[0];
    const firstRegion = view?.firstElementChild;
    expect(firstRegion?.classList.contains("region-map")).toBe(true);
    expect(firstRegion?.querySelector(".map")).not.toBeNull();
    const firstContent = Array.from(firstRegion?.children ?? []).find(
      (c) => !c.classList.contains("visually-hidden"),
    );
    expect(firstContent?.classList.contains("map")).toBe(true);
  });
});

describe("map view: not interactive (AC-24, accessibility)", () => {
  it("AC-24: the ready map has no focus target (no tabindex, link or button)", async () => {
    const { card, root } = await mountCard(hassForMap());
    mapImage(root)?.dispatchEvent(new Event("load"));
    await card.updateComplete;

    const area = mapArea(root) as Element;
    expect(area).toBeDefined();
    expect(queryAllDeep(area, "[tabindex], a, button, input")).toHaveLength(0);
  });

  it("AC-27: the empty state exposes its icon only decoratively (aria-hidden)", async () => {
    const { root } = await mountCard(hassForMap({ map_state: null }));

    const icons = queryAllDeep(mapArea(root) as Element, "svg");
    expect(icons.length).toBeGreaterThan(0);
    expect(icons.every((i) => i.getAttribute("aria-hidden") === "true")).toBe(true);
  });
});

describe("map view: no own position polling (AC-32)", () => {
  it("AC-32: takes the position from the image only and makes no service, websocket or fetch calls over time", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    const hass = hassForMap({ vacuum_state: "cleaning" });
    const extra = {
      callWS: vi.fn(),
      callApi: vi.fn(),
      fetchWithAuth: vi.fn(),
    };
    const spied = Object.assign(hass, extra);
    const { root, update } = await mountCard(spied);
    expect(mapImage(root)?.getAttribute("src")).toContain(MAP_IMAGE_ID);

    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    await update(withMapState(spied, MAP_STATE_2));
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);

    expect(hass.callService).not.toHaveBeenCalled();
    // Since increment 14 the run controller reads the state history once per vacuum (ADR 0006):
    // exactly that one-off read, no repetition over time.
    expect(extra.callWS.mock.calls.map(([message]) => (message as { type?: string }).type)).toEqual(
      ["history/history_during_period"],
    );
    expect(extra.callApi).not.toHaveBeenCalled();
    expect(extra.fetchWithAuth).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
