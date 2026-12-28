import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import { hassForDock } from "./dock-fixtures";
import "./index";
import { JOB_ID } from "./job-fixtures";
import { hassForMap, withMapState } from "./map-fixtures";
import { HELPER_ID } from "./mode-fixtures";
import { getMapsCalls } from "./rooms-fixtures";
import {
  HISTORY_DOCKED,
  HISTORY_HALLWAY,
  hassForRunCard,
  LIVE_DOCKED,
  LIVE_HALLWAY,
  withRunLive,
} from "./run-card-fixtures";
import { HISTORY_RUNNING, jobText, LIVE_RUNNING, T } from "./run-fixtures";
import {
  deepText,
  groupName,
  type Mounted,
  mountCard,
  queryAllDeep,
  settle,
  startButton,
} from "./test-dom";

/*
 * Increment 18c (v0.4.2; ADR 0008 Z-3, Z-8; AC-243 to AC-245, AC-266, AC-267, AC-270, AC-271, AC-273).
 * DOM contract assumed by these tests (the ui-designer confirms heading levels and texts):
 * - Every visible area is a `section[aria-labelledby]` whose accessible name is "Karte", "Auftrag",
 *   "Bedienung" or "Dock" (de) and whose first heading carries that text. The DOM order is Karte,
 *   Auftrag, Bedienung, Dock. For Karte, Auftrag and Bedienung the heading is `.visually-hidden`;
 *   the Dock region is the existing `section.dock` with its visible heading.
 * - Karte holds the status header, the map image (`.map`) and the progress; Auftrag holds `section.job`;
 *   Bedienung holds `.controls`, `section.rooms` and the settings toggle; Dock holds the dock tiles.
 * - In "Standard" the regions Karte and Bedienung are `display: contents` direct children of
 *   `section.view` (their children stay cells of the flat grid, as in v0.4.1).
 * - A hidden area leaves no DOM: no region, no content, no heading. Without Karte there is no <img>;
 *   without Auftrag and Bedienung there is no roborock.get_maps call; without Bedienung there is no
 *   stop dialog, also not when the area is switched off while the dialog is open.
 * Layout itself (sizes, positions) is not measurable in happy-dom: see e2e-ha/layout-baseline-v041.spec.ts.
 */

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date((T + 210) * 1000));
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];
type AreaName = "map" | "job" | "controls" | "dock";

const ONLY = (area: AreaName) => ({
  map: area === "map",
  job: area === "job",
  controls: area === "controls",
  dock: area === "dock",
});
const WITHOUT = (area: AreaName) => ({ [area]: false });

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

const runHass = (): ControlsHass => hassForRunCard(LIVE_RUNNING, HISTORY_RUNNING);

/** A hass in which the area shows content, and the extra card options that the area needs. */
const SCENARIOS: Record<AreaName, () => { hass: ControlsHass; config: Record<string, unknown> }> = {
  map: () => ({ hass: hassForMap(), config: {} }),
  job: () => ({ hass: runHass(), config: { job_helper: JOB_ID } }),
  controls: () => ({ hass: runHass(), config: { job_helper: JOB_ID } }),
  dock: () => ({ hass: hassForDock(), config: { cleaning_mode_helper: HELPER_ID } }),
};

async function mountArea(
  area: AreaName,
  extra: Record<string, unknown> = {},
): Promise<Mounted & { hass: ControlsHass }> {
  const { hass, config } = SCENARIOS[area]();
  const mounted = await mountCard(hass, { ...config, ...extra });
  await flush(mounted.card);
  return { ...mounted, hass };
}

const REGION_NAMES = {
  map: "Karte",
  job: "Auftrag",
  controls: "Bedienung",
  dock: "Dock",
} as const;
const ALL_NAMES = Object.values(REGION_NAMES) as string[];

/** The area regions (`section[aria-labelledby]` with one of the four names) in DOM order. */
const regionsOf = (root: ParentNode): HTMLElement[] =>
  (queryAllDeep(root, "section[aria-labelledby]") as HTMLElement[]).filter((section) =>
    ALL_NAMES.includes(groupName(section)),
  );
const regionNames = (root: ParentNode): string[] => regionsOf(root).map(groupName);
const regionOf = (root: ParentNode, area: AreaName): HTMLElement | undefined =>
  regionsOf(root).find((section) => groupName(section) === REGION_NAMES[area]);
const firstHeading = (region: Element): HTMLElement | null =>
  region.querySelector<HTMLElement>("h1, h2, h3, h4, h5, h6");
const inRegion = (root: ParentNode, area: AreaName, selector: string): number =>
  regionOf(root, area) ? queryAllDeep(regionOf(root, area) as Element, selector).length : 0;

describe("regions with a name and a first heading (AC-273)", () => {
  it.each(["map", "job", "controls", "dock"] as const)(
    "AC-273: shows the area %s as a region with its name",
    async (area) => {
      const { root } = await mountArea(area);

      expect(regionNames(root)).toContain(REGION_NAMES[area]);
    },
  );

  it.each(["map", "job", "controls", "dock"] as const)(
    "AC-273: the region of the area %s starts with a heading carrying its name",
    async (area) => {
      const { root } = await mountArea(area);
      const region = regionOf(root, area);
      const heading = region ? firstHeading(region) : null;

      expect(heading ? deepText(heading) : null).toBe(REGION_NAMES[area]);
    },
  );

  it.each(["map", "job", "controls", "dock"] as const)(
    "AC-273: the region name of the area %s comes from its heading (aria-labelledby)",
    async (area) => {
      const { root } = await mountArea(area);
      const region = regionOf(root, area);
      const heading = region ? firstHeading(region) : null;

      expect(region?.getAttribute("aria-labelledby")?.split(/\s+/)).toContain(heading?.id);
    },
  );

  it.each(["map", "job", "controls"] as const)(
    "AC-273: the heading of the area %s is only for screen readers (AC-243: no visual change)",
    async (area) => {
      const { root } = await mountArea(area);
      const region = regionOf(root, area);

      expect(region ? firstHeading(region)?.classList.contains("visually-hidden") : null).toBe(
        true,
      );
    },
  );

  it("AC-273: the heading of the Dock region stays visible", async () => {
    const { root } = await mountArea("dock");
    const region = regionOf(root, "dock");

    expect(region ? firstHeading(region)?.classList.contains("visually-hidden") : null).toBe(false);
  });

  it("AC-273: lists the regions in the order Karte, Auftrag, Bedienung", async () => {
    const { root } = await mountArea("controls");

    expect(regionNames(root)).toEqual(["Karte", "Auftrag", "Bedienung"]);
  });
});

describe("the content belongs to fixed areas (AC-245)", () => {
  it("AC-245: the status header belongs to Karte", async () => {
    const { root } = await mountArea("map");

    expect(inRegion(root, "map", ".status-header")).toBe(1);
  });

  it("AC-245: the map image belongs to Karte", async () => {
    const { root } = await mountArea("map");

    expect(inRegion(root, "map", ".map img")).toBe(1);
  });

  it("AC-245: the job list belongs to Auftrag", async () => {
    const { root } = await mountArea("job");

    expect(inRegion(root, "job", "section.job")).toBe(1);
  });

  it.each([[".controls"], ["section.rooms"], [".rooms-settings-toggle"]])(
    "AC-245: %s belongs to Bedienung",
    async (selector) => {
      const { root } = await mountArea("controls");

      expect(inRegion(root, "controls", selector)).toBe(1);
    },
  );

  it("AC-245: the dock tiles belong to Dock", async () => {
    const { root } = await mountArea("dock");

    expect(inRegion(root, "dock", "button.dock-tile")).toBe(4);
  });

  it("AC-245: the job list is not part of Bedienung", async () => {
    const { root } = await mountArea("controls");

    expect(inRegion(root, "controls", "section.job")).toBe(0);
  });
});

describe("hidden areas leave no DOM (AC-244)", () => {
  /** What an area shows: the selector of its content. */
  const CONTENT: Record<AreaName, string> = {
    map: ".map, .status-header",
    job: "section.job",
    controls: ".controls, section.rooms, .rooms-settings-toggle",
    dock: "section.dock",
  };

  it.each(["map", "job", "controls", "dock"] as const)(
    "AC-244: without the area %s there are neither its region nor its content",
    async (area) => {
      const { root } = await mountArea(area, { areas: WITHOUT(area) });
      expect({
        region: regionNames(root).includes(REGION_NAMES[area]),
        content: queryAllDeep(root, CONTENT[area]).length,
      }).toEqual({ region: false, content: 0 });
    },
  );

  it("AC-244: without the area Dock no heading Dock remains", async () => {
    const { root } = await mountArea("dock", { areas: WITHOUT("dock") });

    const headings = queryAllDeep(root, "h1, h2, h3, h4").map((heading) => deepText(heading));

    expect(headings).not.toContain("Dock");
  });

  it("AC-244: the other areas stay when one is hidden", async () => {
    const { root } = await mountArea("controls", { areas: WITHOUT("map") });

    expect(regionNames(root)).toEqual(["Auftrag", "Bedienung"]);
  });

  it("AC-244: leaves no empty element for a hidden region (no section without content)", async () => {
    const { root } = await mountArea("controls", { areas: ONLY("controls") });

    expect(regionNames(root)).toEqual(["Bedienung"]);
  });
});

describe('layout "Standard" keeps the v0.4.1 structure (AC-243)', () => {
  it.each(["map", "controls"] as const)(
    "AC-243: the region of the area %s is a direct child of section.view",
    async (area) => {
      const { root } = await mountArea(area);

      expect(regionOf(root, area)?.parentElement?.matches("section.view")).toBe(true);
    },
  );

  it.each(["map", "controls"] as const)(
    "AC-243: the region of the area %s is display: contents in Standard",
    async (area) => {
      const { root } = await mountArea(area);
      const region = regionOf(root, area);

      expect(region ? getComputedStyle(region).display : null).toBe("contents");
    },
  );
});

describe("no map image without the area Karte (AC-267)", () => {
  it("AC-267: renders no <img> without Karte", async () => {
    const { root } = await mountArea("map", { areas: WITHOUT("map") });

    expect(queryAllDeep(root, "img")).toHaveLength(0);
  });

  it("AC-267: renders no <img> when the map image changes in HA without Karte", async () => {
    const mounted = await mountArea("map", { areas: WITHOUT("map") });

    await mounted.update(withMapState(mounted.hass, "2026-12-21T10:00:05+00:00", "tok2"));
    await flush(mounted.card);

    expect(queryAllDeep(mounted.root, "img")).toHaveLength(0);
  });

  it("AC-267: renders no <img> with only Dock visible", async () => {
    const { root } = await mountArea("map", { areas: ONLY("dock") });

    expect(queryAllDeep(root, "img")).toHaveLength(0);
  });
});

describe("rooms are loaded only for Auftrag or Bedienung (roborock.get_maps)", () => {
  const withAreas = async (area: AreaName) => {
    const hass = runHass();
    const mounted = await mountCard(hass, { job_helper: JOB_ID, areas: ONLY(area) });
    await flush(mounted.card);
    return hass;
  };

  it("AC-244: a copy with only Karte does not call get_maps", async () => {
    expect(getMapsCalls(await withAreas("map"))).toHaveLength(0);
  });

  it("AC-244: a copy with only Dock does not call get_maps", async () => {
    expect(getMapsCalls(await withAreas("dock"))).toHaveLength(0);
  });

  it("AC-271: a copy with only Auftrag calls get_maps (room names of the job)", async () => {
    expect(getMapsCalls(await withAreas("job")).length).toBeGreaterThan(0);
  });

  it("AC-244: a copy with only Bedienung calls get_maps (rooms)", async () => {
    expect(getMapsCalls(await withAreas("controls")).length).toBeGreaterThan(0);
  });
});

describe("no stop dialog without Bedienung (AC-266)", () => {
  const dialogs = (root: ParentNode): HTMLDialogElement[] =>
    queryAllDeep(root, "dialog") as HTMLDialogElement[];

  /** A stopped room run (robot idle after the Hallway) and Start pressed: the stop dialog opens. */
  async function withOpenDialog() {
    vi.setSystemTime(new Date((T + 110) * 1000));
    const hass = hassForRunCard(LIVE_HALLWAY, HISTORY_HALLWAY);
    const mounted = await mountCard(hass, { job_helper: JOB_ID });
    await flush(mounted.card);
    vi.setSystemTime(new Date((T + 121) * 1000));
    await mounted.update(
      withRunLive(hass, { vacuum: ["idle", T + 120], status: ["idle", T + 120] }),
    );
    await flush(mounted.card);
    startButton(mounted.root)?.click();
    await flush(mounted.card);
    return mounted;
  }

  it("AC-266: removes the open stop dialog when Bedienung is switched off", async () => {
    const mounted = await withOpenDialog();
    expect(dialogs(mounted.root)).toHaveLength(1);

    mounted.card.setConfig({
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      job_helper: JOB_ID,
      areas: WITHOUT("controls"),
    });
    await flush(mounted.card);

    expect(dialogs(mounted.root)).toHaveLength(0);
  });

  it("AC-266: a copy with Bedienung keeps the stop dialog open on an unrelated change", async () => {
    const mounted = await withOpenDialog();

    mounted.card.setConfig({
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      job_helper: JOB_ID,
      areas: WITHOUT("dock"),
    });
    await flush(mounted.card);

    expect(dialogs(mounted.root)).toHaveLength(1);
  });
});

describe("exactly one region per area (AC-273)", () => {
  it.each(["map", "job", "dock"] as const)(
    "AC-273: the region of the area %s contains no further region",
    async (area) => {
      const { root } = await mountArea(area);
      const region = regionOf(root, area);
      const nested = region
        ? queryAllDeep(region, '[role="region"], section[aria-label], section[aria-labelledby]')
        : [];

      expect(region).toBeDefined();
      expect(nested.map(groupName)).toEqual([]);
    },
  );
});

describe("map frame restarts when Karte is shown again (ADR 0008 Z-8)", () => {
  const withMapArea = (map: boolean) => ({
    type: "custom:roborock-card",
    entity: "vacuum.robert",
    areas: { map, controls: true },
  });
  const mapBox = (root: ParentNode) => queryAllDeep(root, ".map")[0] as HTMLElement | undefined;

  it("AC-267: the map starts as a first image (loading, no old frame ratio or crop) after Karte is shown again", async () => {
    const mounted = await mountCard(hassForMap(), { areas: { map: true, controls: true } });
    await flush(mounted.card);
    const image = queryAllDeep(mounted.root, ".map img")[0] as HTMLImageElement;
    image.dispatchEvent(new Event("load"));
    await flush(mounted.card);
    expect(mapBox(mounted.root)?.dataset.state).toBe("ready");

    mounted.card.setConfig(withMapArea(false));
    await flush(mounted.card);
    mounted.card.setConfig(withMapArea(true));
    await flush(mounted.card);

    const box = mapBox(mounted.root);
    expect({
      state: box?.dataset.state,
      crop: box?.hasAttribute("data-crop"),
      ratio: box?.style.getPropertyValue("--rc-frame-ratio"),
    }).toEqual({ state: "loading", crop: false, ratio: "" });
  });
});

describe("two copies with Bedienung (AC-270)", () => {
  it("AC-270: a room selected in copy A is not selected in copy B", async () => {
    const hass = hassForRunCard(LIVE_DOCKED, HISTORY_DOCKED);
    const config = { job_helper: JOB_ID, areas: ONLY("controls") };
    const a = await mountCard(hass, config);
    const b = await mountCard(hass, config);
    await flush(a.card);
    await flush(b.card);
    (queryAllDeep(a.root, ".room-chip")[0] as HTMLElement | undefined)?.click();
    await flush(a.card);
    expect(queryAllDeep(a.root, '.room-chip[aria-pressed="true"]')).toHaveLength(1);

    expect(queryAllDeep(b.root, '.room-chip[aria-pressed="true"]')).toHaveLength(0);
  });
});

describe("a copy with only Auftrag shows the plan from the helper (AC-271)", () => {
  const rowNames = (root: ParentNode): string[] => {
    const job = queryAllDeep(root, "section.job")[0];
    return job
      ? queryAllDeep(job, "li")
          .map((li) => (li.getAttribute("aria-label") ?? "").split(", ")[0] ?? "")
          .sort()
      : [];
  };

  it("AC-271: shows the rooms of the plan in the helper once HA reports it, without reload", async () => {
    vi.setSystemTime(new Date((T - 5) * 1000));
    const hass = hassForRunCard(LIVE_DOCKED, HISTORY_DOCKED);
    const copyB = await mountCard(hass, { job_helper: JOB_ID, areas: ONLY("job") });
    await flush(copyB.card);

    vi.setSystemTime(new Date((T + 3) * 1000));
    await copyB.update(
      withRunLive(hass, {
        helper: [jobText(), T - 2],
        vacuum: ["cleaning", T],
        status: ["segment_cleaning", T + 1],
        room: ["Kitchen", T + 1],
      }),
    );
    await flush(copyB.card);

    expect(rowNames(copyB.root)).toEqual(["Dining room", "Hallway", "Kitchen"]);
  });

  it("AC-271: the copy with only Auftrag shows no controls", async () => {
    const mounted = await mountCard(runHass(), { job_helper: JOB_ID, areas: ONLY("job") });
    await flush(mounted.card);

    expect(queryAllDeep(mounted.root, ".controls, section.rooms")).toHaveLength(0);
  });
});
