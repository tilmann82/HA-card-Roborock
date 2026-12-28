import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hassForControls } from "./controls-fixtures";
import { hassForDock } from "./dock-fixtures";
import "./index";
import { hassForMap } from "./map-fixtures";
import { HISTORY_DOCKED, hassForRunCard, LIVE_DOCKED } from "./run-card-fixtures";
import { deepText, groupName, type Mounted, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Increment 18d (v0.4.2; ADR 0008 Z-3, Z-8; AC-265, AC-268, AC-269).
 * DOM contract (docs/design/roborock-card-v0.4.2-editor-regionen-vorgabe.md, section 18d):
 * - Banner (AC-265): `.error-banner` exactly once per copy; with Karte it is the last child of the region
 *   Karte (behind header and track); without Karte but with Bedienung it is the first child of the region
 *   Bedienung, directly before `.controls`; without both it is not rendered. "Not available" without Karte is a
 *   `.notice` (title "Nicht verfügbar" + hint) at the same place instead of the banner.
 * - Empty state (AC-268): if no visible area has content, exactly one `.notice.info` with role="status"
 *   replaces the areas: title "<names>: nichts anzuzeigen" (en "<names>: nothing to show"), hint per table
 *   (keys empty_title, empty_hint, empty_hint_dock, empty_hint_job). Known vacuum with Karte/Bedienung never
 *   yields an empty state (an unknown vacuum shows the existing config_error_* notice instead).
 * - Loading (AC-269): only skeleton parts of visible areas: `.skeleton.map-block`, `.status-header` and
 *   `.skeleton.track` (Karte), `.job-skeleton` (Auftrag), `.skeleton.controls-block` (Bedienung). One
 *   role="status" "Lädt"; regions stay the same when the vacuum becomes ready (no layout jump).
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

type AreaName = "map" | "job" | "controls" | "dock";
const ALL: AreaName[] = ["map", "job", "controls", "dock"];
const only = (...shown: AreaName[]) => ({
  areas: Object.fromEntries(ALL.map((area) => [area, shown.includes(area)])),
});

const NAMES = { map: "Karte", job: "Auftrag", controls: "Bedienung", dock: "Dock" } as const;
const NO_DOCK = {
  dock_mop_drying: null,
  dock_mop_washing: null,
  dock_dust_emptying: null,
  dock_child_lock: null,
} as const;

/** A docked vacuum with an empty run history: the area Auftrag has nothing to show. */
const idleHass = () => hassForRunCard(LIVE_DOCKED, HISTORY_DOCKED);

const regionsOf = (root: ParentNode): HTMLElement[] =>
  (queryAllDeep(root, "section[aria-labelledby]") as HTMLElement[]).filter((section) =>
    (Object.values(NAMES) as string[]).includes(groupName(section)),
  );
const regionNames = (root: ParentNode): string[] => regionsOf(root).map(groupName);
const count = (root: ParentNode, selector: string): number => queryAllDeep(root, selector).length;

async function flush(mounted: Mounted): Promise<Mounted> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(mounted.card);
  return mounted;
}

describe("banner place per area set (AC-265)", () => {
  const errorHass = () =>
    hassForMap({ vacuum_state: "error", error: "main_brush_jammed", localized: true });
  const banners = (root: ParentNode) => queryAllDeep(root, ".error-banner");
  const follows = (a: Node, b: Node) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it("AC-265: shows the banner exactly once with all areas", async () => {
    const { root } = await flush(await mountCard(errorHass()));

    expect(banners(root)).toHaveLength(1);
  });

  it("AC-265: with Karte the banner follows the status header", async () => {
    const { root } = await flush(await mountCard(errorHass(), only("map", "controls")));
    const [banner] = banners(root);
    const header = queryAllDeep(root, ".status-header")[0];

    expect(banner && header && follows(header, banner)).toBe(true);
  });

  it("AC-265: with Karte the banner comes before the controls", async () => {
    const { root } = await flush(await mountCard(errorHass(), only("map", "controls")));
    const [banner] = banners(root);
    const controls = queryAllDeep(root, ".controls")[0];

    expect(banner && controls && follows(banner, controls)).toBe(true);
  });

  it("AC-265: without Karte the banner appears exactly once", async () => {
    const { root } = await flush(await mountCard(errorHass(), only("job", "controls", "dock")));

    expect(banners(root)).toHaveLength(1);
  });

  it("AC-265: without Karte the banner comes directly before the controls", async () => {
    const { root } = await flush(await mountCard(errorHass(), only("controls")));
    const [banner] = banners(root);
    const controls = queryAllDeep(root, ".controls")[0];

    expect(banner && controls && follows(banner, controls)).toBe(true);
  });

  it("AC-265: without Karte the banner is not part of the area Auftrag", async () => {
    const { root } = await flush(await mountCard(errorHass(), only("job", "controls")));
    const job = regionsOf(root).find((region) => groupName(region) === NAMES.job);

    expect(job ? queryAllDeep(job, ".error-banner") : []).toHaveLength(0);
  });

  it("AC-265: with Karte the banner is the last child of the region Karte", async () => {
    const { root } = await flush(await mountCard(errorHass(), only("map", "controls")));
    const map = regionsOf(root).find((region) => groupName(region) === NAMES.map);

    expect(map?.lastElementChild?.classList.contains("error-banner")).toBe(true);
  });

  it("AC-265: without Karte the banner is the first child of the region Bedienung", async () => {
    const { root } = await flush(await mountCard(errorHass(), only("job", "controls")));
    const controls = regionsOf(root).find((region) => groupName(region) === NAMES.controls);
    const children = Array.from(controls?.children ?? []).filter(
      (child) => !/^h[1-6]$/i.test(child.tagName),
    );

    expect(children[0]?.classList.contains("error-banner")).toBe(true);
  });

  it("AC-265: without Karte the banner is an alert", async () => {
    const { root } = await flush(await mountCard(errorHass(), only("controls")));

    expect(banners(root)[0]?.getAttribute("role")).toBe("alert");
  });

  it("AC-265: without Karte the banner keeps the readable error text", async () => {
    const { root } = await flush(await mountCard(errorHass(), only("controls")));

    expect(banners(root).map((el) => deepText(el))[0]).toMatch(/Hauptbürste blockiert/);
  });

  it.each([["job"], ["dock"], ["job", "dock"]] as const)(
    "AC-265: without Karte and Bedienung (%s) there is no banner",
    async (...shown) => {
      const hass = hassForDock({ vacuum_state: "error", error: "main_brush_jammed" });
      const { root } = await flush(await mountCard(hass, only(...shown)));

      expect(banners(root)).toHaveLength(0);
    },
  );

  it("AC-265: shows the unavailable message exactly once with Karte", async () => {
    const hass = hassForMap({ vacuum_state: "unavailable" });
    const { root } = await flush(await mountCard(hass, only("map", "controls")));

    expect(deepText(root).match(/Der Roboter antwortet nicht/g)).toHaveLength(1);
  });

  it("AC-265: shows the unavailable message exactly once above the controls without Karte", async () => {
    const hass = hassForMap({ vacuum_state: "unavailable" });
    const { root } = await flush(await mountCard(hass, only("controls")));

    expect(deepText(root).match(/Der Roboter antwortet nicht/g)).toHaveLength(1);
  });

  it("AC-265: without Karte the unavailable message is a notice first in the region Bedienung", async () => {
    const hass = hassForMap({ vacuum_state: "unavailable" });
    const { root } = await flush(await mountCard(hass, only("controls")));
    const controls = regionsOf(root).find((region) => groupName(region) === NAMES.controls);
    const first = Array.from(controls?.children ?? []).find(
      (child) => !/^h[1-6]$/i.test(child.tagName),
    );

    expect(first?.classList.contains("notice")).toBe(true);
    expect(first && deepText(first)).toMatch(/Nicht verfügbar/);
  });

  it("AC-265: without Karte the unavailable message is not a banner", async () => {
    const hass = hassForMap({ vacuum_state: "unavailable" });
    const { root } = await flush(await mountCard(hass, only("controls")));

    expect(banners(root)).toHaveLength(0);
  });

  it("AC-265: shows no unavailable message without Karte and Bedienung", async () => {
    const hass = hassForDock({ vacuum_state: "unavailable" });
    const { root } = await flush(await mountCard(hass, only("job", "dock")));

    expect(deepText(root)).not.toMatch(/Der Roboter antwortet nicht/);
  });
});

describe("empty state per copy (AC-268)", () => {
  const emptyNotices = (root: ParentNode) => queryAllDeep(root, ".notice.info");
  const emptyText = (root: ParentNode) =>
    emptyNotices(root)
      .map((el) => deepText(el))
      .join(" ");
  const NOTHING = /nichts anzuzeigen/;

  it("AC-268: a copy with only Dock and no dock entity shows exactly one info notice", async () => {
    const hass = hassForDock({ dock: NO_DOCK });
    const { root } = await flush(await mountCard(hass, only("dock")));

    expect(emptyNotices(root)).toHaveLength(1);
  });

  it("AC-268: the empty state is announced politely as status, not as alert", async () => {
    const hass = hassForDock({ dock: NO_DOCK });
    const { root } = await flush(await mountCard(hass, only("dock")));
    const [notice] = emptyNotices(root);

    expect(notice?.getAttribute("role")).toBe("status");
  });

  it("AC-268: the empty state is not focusable", async () => {
    const hass = hassForDock({ dock: NO_DOCK });
    const { root } = await flush(await mountCard(hass, only("dock")));
    const [notice] = emptyNotices(root);

    expect(notice?.hasAttribute("tabindex")).toBe(false);
  });

  it("AC-268: only Dock shows the dock title and hint in German", async () => {
    const hass = hassForDock({ dock: NO_DOCK });
    const { root } = await flush(await mountCard(hass, only("dock")));

    expect(emptyText(root)).toContain("Dock: nichts anzuzeigen");
    expect(emptyText(root)).toContain("Keine Dock-Entität gefunden. Im Karteneditor prüfen.");
  });

  it("AC-268: only Auftrag shows the job title and hint in German", async () => {
    const { root } = await flush(await mountCard(idleHass(), only("job")));

    expect(emptyText(root)).toContain("Auftrag: nichts anzuzeigen");
    expect(emptyText(root)).toContain("Kein Auftrag verfügbar. Entitäten im Karteneditor prüfen.");
  });

  it("AC-268: several empty areas are joined with 'und' and share the generic hint", async () => {
    const hass = hassForDock({ dock: NO_DOCK });
    const { root } = await flush(await mountCard(hass, only("job", "dock")));

    expect(emptyText(root)).toContain("Auftrag und Dock: nichts anzuzeigen");
    expect(emptyText(root)).toContain("Entitäten im Karteneditor prüfen.");
  });

  it("AC-268: the empty state replaces the areas (no region remains)", async () => {
    const hass = hassForDock({ dock: NO_DOCK });
    const { root } = await flush(await mountCard(hass, only("dock")));

    expect(regionsOf(root)).toHaveLength(0);
  });

  it("AC-268: the empty state has no skeleton and no alert", async () => {
    const hass = hassForDock({ dock: NO_DOCK });
    const { root } = await flush(await mountCard(hass, only("dock")));

    expect(count(root, ".skeleton, .job-skeleton, [role='alert']")).toBe(0);
  });

  it("AC-268: shows the empty state in English with an English configuration language", async () => {
    const { root } = await flush(await mountCard({ ...idleHass(), language: "en" }, only("job")));

    expect(emptyText(root)).toContain("Job: nothing to show");
    expect(emptyText(root)).toContain("No job available. Check the entities in the card editor.");
  });

  it("AC-268: English dock hint", async () => {
    const hass = { ...hassForDock({ dock: NO_DOCK }), language: "en" };
    const { root } = await flush(await mountCard(hass, only("dock")));

    expect(emptyText(root)).toContain("Dock: nothing to show");
    expect(emptyText(root)).toContain("No dock entity found. Check the card editor.");
  });

  it("AC-268: English several areas are joined with 'and'", async () => {
    const hass = { ...hassForDock({ dock: NO_DOCK }), language: "en" };
    const { root } = await flush(await mountCard(hass, only("job", "dock")));

    expect(emptyText(root)).toContain("Job and Dock: nothing to show");
    expect(emptyText(root)).toContain("Check the entities in the card editor.");
  });

  it("AC-268: shows no empty state when at least one visible area has content", async () => {
    const hass = hassForMap({ vacuum_state: "docked" });
    const { root } = await flush(await mountCard(hass, only("map", "dock")));

    expect(deepText(root)).not.toMatch(NOTHING);
  });

  it("AC-268: shows no empty state with all areas and a known vacuum", async () => {
    const { root } = await flush(await mountCard(hassForMap()));

    expect(deepText(root)).not.toMatch(NOTHING);
  });

  it("AC-268: shows no empty state when only Bedienung is visible", async () => {
    const { root } = await flush(await mountCard(hassForControls(), only("controls")));

    expect(deepText(root)).not.toMatch(NOTHING);
  });
});

describe("skeleton per visible area while loading (AC-269)", () => {
  const loading = async (shown: AreaName[]) => flush(await mountCard(undefined, only(...shown)));

  it("AC-269: with all areas the skeleton is the one of v0.4.1", async () => {
    const { root } = await flush(await mountCard(undefined));

    expect({
      map: count(root, ".skeleton.map-block"),
      header: count(root, ".status-header"),
      track: count(root, ".skeleton.track"),
      controls: count(root, ".skeleton.controls-block"),
    }).toEqual({ map: 1, header: 1, track: 1, controls: 1 });
  });

  it("AC-269: with only Karte there is no skeleton of the controls", async () => {
    const { root } = await loading(["map"]);

    expect(count(root, ".skeleton.map-block")).toBe(1);
    expect(count(root, ".skeleton.controls-block")).toBe(0);
  });

  it("AC-269: with only Bedienung there is no skeleton of the map, header and track", async () => {
    const { root } = await loading(["controls"]);

    expect({
      map: count(root, ".skeleton.map-block"),
      header: count(root, ".status-header"),
      track: count(root, ".skeleton.track"),
      controls: count(root, ".skeleton.controls-block"),
    }).toEqual({ map: 0, header: 0, track: 0, controls: 1 });
  });

  it("AC-269: with only Bedienung no empty controls block is rendered", async () => {
    const { root } = await loading(["controls"]);

    expect(count(root, ".controls")).toBe(0);
  });

  it("AC-269: with only Auftrag the job skeleton is shown", async () => {
    const { root } = await loading(["job"]);

    expect(count(root, ".job-skeleton")).toBe(1);
  });

  it("AC-269: without Auftrag no job skeleton is shown", async () => {
    const { root } = await loading(["map", "controls"]);

    expect(count(root, ".job-skeleton")).toBe(0);
  });

  it.each([["map"], ["controls"], ["job"], ["map", "controls"]] as const)(
    "AC-269: loading with %s announces exactly one status 'Lädt'",
    async (...shown) => {
      const { root } = await loading([...shown]);
      const statuses = queryAllDeep(root, '[role="status"]').filter((el) =>
        /Lädt/.test(deepText(el)),
      );

      expect(statuses).toHaveLength(1);
    },
  );

  it.each([["job"], ["dock"]] as const)(
    "AC-269: with only %s no skeleton of map or controls appears",
    async (area) => {
      const { root } = await loading([area]);

      expect(count(root, ".skeleton.map-block, .skeleton.controls-block, .skeleton.track")).toBe(0);
    },
  );

  it("AC-269: the skeleton parts sit inside the regions of their areas", async () => {
    const { root } = await loading(["map", "controls"]);
    const byName = (name: string) => regionsOf(root).find((region) => groupName(region) === name);

    expect(count(byName(NAMES.map) ?? root, ".skeleton.map-block")).toBe(1);
    expect(count(byName(NAMES.controls) ?? root, ".skeleton.controls-block")).toBe(1);
  });

  it("AC-269: the regions stay the same when the vacuum becomes ready (no layout jump)", async () => {
    const mounted = await loading(["map", "controls"]);
    const before = regionNames(mounted.root);

    await mounted.update(hassForMap());

    expect(before).toEqual(["Karte", "Bedienung"]);
    expect(regionNames(mounted.root)).toEqual(before);
  });

  it("AC-269: while loading the busy state is announced once", async () => {
    const { root } = await loading(["controls"]);

    expect(count(root, '[aria-busy="true"]')).toBe(1);
  });

  it("AC-269: an unavailable vacuum shows no map block with only Bedienung", async () => {
    const hass = hassForMap({ vacuum_state: "unavailable" });
    const { root } = await flush(await mountCard(hass, only("controls")));

    expect(count(root, ".map, .status-header")).toBe(0);
  });
});
