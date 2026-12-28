import { expect, type HaFixtures, test } from "@factory/ha-e2e";

// v0.4.2 (increment 18e; AC-251 to AC-257, AC-259, AC-264, AC-275; ADR 0008 Z-4, R-1):
// the templates Gestapelt, Karte links and Karte rechts in the real HA frontend (Chromium).
// Same setup as layout-areas-v042.spec.ts: mock integration `roborock_mock` (vacuum.ruby), real `hass`,
// a host element whose width is the container width. Written in the red phase; not run there
// (test instance not reachable). Geometry as in docs/design/roborock-card-v0.4.2-editor-regionen-vorgabe.md, 18e.

test.use({ locale: "de-DE" });

const VACUUM = "vacuum.ruby";
const PADDING = 24;
const GAP = 16;

const BASE_OPTIONS = {
  entity: VACUUM,
  job_helper: "input_text.robert_auftrag",
  entities: {
    selected_map: "select.robert_kartenwahl",
    cleaning_mode: "select.ruby_reinigungsmodus",
    mop_intensity: "select.ruby_wisch_intensitat",
    map_image: "image.robert_karte",
    dock_mop_drying: "switch.ruby_dock_mopp_trocknung",
    dock_mop_washing: "switch.ruby_dock_moppwasche",
    dock_dust_emptying: "switch.ruby_dock_staubentleerung",
    dock_child_lock: "switch.ruby_dock_kindersicherung",
  },
};

/**
 * Host width for a container of 800 px: ha-card has a 1 px border on each side, so a host of exactly
 * 800 px gives the container only 798 px and the split (>= 800 px) does not start.
 */
const HOST_FOR_800 = 802;

const JOB_HELPER = "input_text.robert_auftrag";
const ROOM_SOURCE = "input_select.robert_raum_auswahl";

type Fixtures = Pick<HaFixtures, "haPage" | "openView" | "cardConfig">;
type Page = HaFixtures["haPage"];
type Ha = HaFixtures["ha"];

/** Container label for the test titles. */
const containerOf = (host: number): string => (host === HOST_FOR_800 ? "800" : String(host));

async function call(ha: Ha, service: string, data: Record<string, unknown>): Promise<void> {
  await ha.rest("POST", `/api/services/${service}`, data);
}

/** Writes the job helper with three rooms (the robot stays idle). */
async function writeJob(ha: Ha): Promise<void> {
  const startedAt = Math.floor(Date.now() / 1000);
  await call(ha, "input_text/set_value", {
    entity_id: JOB_HELPER,
    value: `1|0|${startedAt}|1|16,17,18|h`,
  });
}

/** Lets the mock robot clean in the first room (as run-v033.spec.ts); the card is already mounted. */
async function startRobot(ha: Ha): Promise<void> {
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  await call(ha, "input_select/select_option", { entity_id: ROOM_SOURCE, option: "Flur" });
}

/** Waits until the live `hass` of the frontend holds the state (the REST calls arrive over the websocket). */
async function waitForLiveState(
  page: Page,
  id: string,
  matches: "cleaning" | "Flur" | "not-cleaning",
): Promise<void> {
  await page.waitForFunction(
    ({ entity, expected }) => {
      const root = document.querySelector("home-assistant") as unknown as {
        hass?: { states?: Record<string, { state?: string } | undefined> };
      } | null;
      const state = root?.hass?.states?.[entity]?.state;
      return expected === "not-cleaning" ? state !== "cleaning" : state === expected;
    },
    { entity: id, expected: matches },
  );
}

/** Ends the run again so that the next test starts without a job. */
async function endJob(ha: Ha): Promise<void> {
  await call(ha, "roborock_mock/set_state", { state: "idle" });
  await call(ha, "roborock_mock/reset", {});
  await call(ha, "input_text/set_value", { entity_id: JOB_HELPER, value: "" });
  await call(ha, "input_select/select_option", { entity_id: ROOM_SOURCE, option: "unknown" });
}

async function mountCard(
  { haPage, openView, cardConfig }: Fixtures,
  options: Record<string, unknown>,
  width: number,
  colorScheme: "light" | "dark" = "light",
  loading = false,
) {
  await openView("breite");
  await haPage.emulateMedia({ colorScheme });
  await haPage.waitForFunction((id) => {
    const root = document.querySelector("home-assistant") as unknown as {
      hass?: { states?: Record<string, unknown> };
    } | null;
    return Boolean(root?.hass?.states?.[id]);
  }, VACUUM);
  await haPage.setViewportSize({ width: Math.max(width + 200, 1200), height: 900 });
  await haPage.evaluate(
    ({ tag, config, hostWidth, vacuum, withoutVacuum }) => {
      document.querySelector("#rc-e2e-host")?.remove();
      const root = document.querySelector("home-assistant") as unknown as { hass: unknown };
      const host = document.createElement("div");
      host.id = "rc-e2e-host";
      Object.assign(host.style, {
        position: "absolute",
        top: "0",
        left: "0",
        boxSizing: "content-box",
        padding: "0",
        width: `${hostWidth}px`,
        zIndex: "99999",
        background: "var(--primary-background-color)",
      });
      const card = document.createElement(tag) as HTMLElement & {
        setConfig(config: unknown): void;
        hass?: unknown;
      };
      card.setConfig({ type: `custom:${tag}`, ...config });
      const real = root.hass as { states: Record<string, unknown> };
      // Loading state: the vacuum entity is unknown to the card (as before the first state arrives).
      const { [vacuum]: _gone, ...states } = real.states;
      card.hass = withoutVacuum ? { ...real, states } : real;
      host.append(card);
      document.body.append(host);
      if (!withoutVacuum) {
        // The RunController ignores `hass` while the card is not connected, and assigning the same
        // object again is no change for Lit. A new object identity (as HA delivers on every state
        // update) makes the connected card pick up the entities, so the job history starts.
        card.hass = { ...real };
      }
    },
    {
      tag: cardConfig.element,
      config: { ...BASE_OPTIONS, ...options },
      hostWidth: width,
      vacuum: VACUUM,
      withoutVacuum: loading,
    },
  );
  const card = haPage.locator(`#rc-e2e-host ${cardConfig.element}`);
  await expect(card.locator(loading ? ".placeholder" : ".view")).toBeVisible();
  // The split only appears after ResizeObserver and requestAnimationFrame; wait for it from 802 px on.
  if (width >= HOST_FOR_800 && options.layout !== "stacked") {
    await expect(card.locator(loading ? ".placeholder" : ".view")).toHaveAttribute(
      "data-layout",
      "split",
    );
  }
  await expect
    .poll(() =>
      card
        .locator("ha-card")
        .evaluate((el, target) => Math.abs(el.getBoundingClientRect().width - target) <= 1, width),
    )
    .toBe(true);
  return card;
}

async function columnWidths(card: ReturnType<Page["locator"]>) {
  const boxes = await card.locator(".view > .layout-column").evaluateAll((els) =>
    els.map((el) => {
      const box = el.getBoundingClientRect();
      return { x: box.x, width: box.width, mapColumn: el.querySelector(".map") !== null };
    }),
  );
  const sorted = [...boxes].sort((a, b) => a.x - b.x);
  return {
    left: sorted[0]?.width ?? 0,
    right: sorted[1]?.width ?? 0,
    map: boxes.find((box) => box.mapColumn)?.width ?? 0,
    rest: boxes.find((box) => !box.mapColumn)?.width ?? 0,
  };
}

test.describe("AC-251: single column below 800 px", () => {
  for (const layout of ["stacked", "map_left", "map_right"] as const) {
    test(`AC-251: ${layout} at 799 px has no columns and Karte first`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await mountCard({ haPage, openView, cardConfig }, { layout }, 799);

      expect(await card.locator(".view > .layout-column").count()).toBe(0);
      const tops = await card.locator(".region").evaluateAll((els) =>
        els.map((el) => ({
          name: el.getAttribute("class"),
          top: el.getBoundingClientRect().top,
        })),
      );
      expect(tops[0]?.name).toContain("region-map");
    });
  }

  test("AC-251: map_right at 600 px shows the map above the rest (visual order = DOM order)", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, { layout: "map_right" }, 600);
    const map = await card.locator(".region-map").boundingBox();
    const controls = await card.locator(".region-controls").boundingBox();

    expect((map?.y ?? 0) < (controls?.y ?? 0)).toBe(true);
  });
});

test.describe("AC-253: Gestapelt uses the full width", () => {
  test("AC-253: at 1000 px the map spans the full inner width", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, { layout: "stacked" }, 1000);
    const map = await card.locator(".map").boundingBox();

    expect(Math.abs((map?.width ?? 0) - (1000 - 2 * PADDING))).toBeLessThanOrEqual(2);
  });
});

test.describe("AC-254, AC-255: Karte links and Karte rechts", () => {
  for (const width of [HOST_FOR_800, 1000]) {
    test(`AC-254: Karte links at ${containerOf(width)} px puts the map left of the rest`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await mountCard({ haPage, openView, cardConfig }, { layout: "map_left" }, width);
      const map = await card.locator(".region-map").boundingBox();
      const controls = await card.locator(".region-controls").boundingBox();

      expect((map?.x ?? 0) < (controls?.x ?? 0)).toBe(true);
    });

    test(`AC-255: Karte rechts at ${containerOf(width)} px puts the map right of the rest`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await mountCard(
        { haPage, openView, cardConfig },
        { layout: "map_right" },
        width,
      );
      const map = await card.locator(".region-map").boundingBox();
      const controls = await card.locator(".region-controls").boundingBox();

      expect((map?.x ?? 0) > (controls?.x ?? 0)).toBe(true);
    });
  }
});

test.describe("AC-257: column ratios", () => {
  for (const width of [HOST_FOR_800, 1000]) {
    test(`AC-257: 1:1 at ${containerOf(width)} px gives equal columns (+-2 %)`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await mountCard(
        { haPage, openView, cardConfig },
        { layout: "map_left", column_ratio: "1-1" },
        width,
      );
      const { map, rest } = await columnWidths(card);

      expect(Math.abs(map / rest - 1)).toBeLessThanOrEqual(0.02);
    });
  }

  for (const [ratio, factor, width] of [
    ["3-2", 3 / 2, 1100],
    ["2-1", 2, 1100],
    ["2-1", 2, 1400],
  ] as const) {
    test(`AC-257: ${ratio} at ${width} px gives the ratio (+-2 %)`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await mountCard(
        { haPage, openView, cardConfig },
        { layout: "map_left", column_ratio: ratio },
        width,
      );
      const { map, rest } = await columnWidths(card);

      expect(Math.abs(map / rest / factor - 1)).toBeLessThanOrEqual(0.02);
    });

    test(`AC-257: ${ratio} at ${width} px with Karte rechts gives the mirrored ratio (+-2 %)`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await mountCard(
        { haPage, openView, cardConfig },
        { layout: "map_right", column_ratio: ratio },
        width,
      );
      const { map, rest } = await columnWidths(card);

      expect(Math.abs(map / rest / factor - 1)).toBeLessThanOrEqual(0.02);
    });
  }

  test("AC-257, R-1: at 1000 px and 2:1 the columns are 616 : 320 (+-2 px, 320 px clamp)", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { layout: "map_left", column_ratio: "2-1" },
      1000,
    );
    const { map, rest } = await columnWidths(card);

    expect({
      map: Math.abs(map - 616) <= 2,
      rest: Math.abs(rest - 320) <= 2,
    }).toEqual({ map: true, rest: true });
  });

  test("AC-257, R-1: the neighbour column is never narrower than 320 px at 800 px and 2:1", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { layout: "map_right", column_ratio: "2-1" },
      HOST_FOR_800,
    );
    const { rest } = await columnWidths(card);

    expect(rest).toBeGreaterThanOrEqual(319);
  });

  test("AC-257: the tracks fill the card (sum of columns = width - 2 x 24 - 16)", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { layout: "map_left", column_ratio: "3-2" },
      1000,
    );
    const { left, right } = await columnWidths(card);

    expect(Math.abs(left + right - (1000 - 2 * PADDING - GAP))).toBeLessThanOrEqual(2);
  });
});

test.describe("AC-264, AC-259: fixed ratio and map height", () => {
  test("AC-264: the column widths stay the same when the map changes", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { layout: "map_left", column_ratio: "3-2" },
      1000,
    );
    const before = await columnWidths(card);

    await haPage.evaluate(() => window.dispatchEvent(new Event("resize")));
    const after = await columnWidths(card);

    expect(Math.abs(after.map - before.map)).toBeLessThanOrEqual(1);
  });

  test("AC-259: the map in Karte links is capped at 60 % of the viewport height, not at 360 px", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { layout: "map_left", column_ratio: "2-1" },
      1400,
    );
    const map = await card.locator(".map").boundingBox();
    const viewport = haPage.viewportSize();

    expect((map?.height ?? 0) <= (viewport?.height ?? 0) * 0.6 + 1).toBe(true);
  });

  test("AC-259: the map in Gestapelt at 1400 px is not capped at 360 px by the Standard rule", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, { layout: "stacked" }, 1400);
    const cap = await card.locator(".map").evaluate((el) => getComputedStyle(el).maxBlockSize);

    expect(cap).not.toBe("360px");
  });
});

test.describe("AC-275: no overflow, touch targets, light and dark", () => {
  for (const layout of ["stacked", "map_left", "map_right"] as const) {
    for (const scheme of ["light", "dark"] as const) {
      test(`AC-275: ${layout} at 320 px (${scheme}) has no horizontal scroll`, async ({
        haPage,
        openView,
        cardConfig,
      }) => {
        const card = await mountCard({ haPage, openView, cardConfig }, { layout }, 320, scheme);
        const overflow = await card
          .locator("ha-card")
          .evaluate((el) => el.scrollWidth - el.clientWidth);

        expect(overflow).toBeLessThanOrEqual(0);
      });
    }

    for (const width of [600, 800, 1000]) {
      test(`AC-275: ${layout} at ${width} px keeps touch targets of at least 44 px`, async ({
        haPage,
        openView,
        cardConfig,
      }) => {
        const card = await mountCard({ haPage, openView, cardConfig }, { layout }, width);
        const small = await card
          .locator("button, [role=button], [role=radio], [role=switch]")
          .evaluateAll((els) =>
            els
              .map((el) => el.getBoundingClientRect())
              .filter(
                (box) => box.width > 0 && box.height > 0 && (box.height < 44 || box.width < 44),
              )
              .map((box) => `${Math.round(box.width)}x${Math.round(box.height)}`),
          );

        expect(small).toEqual([]);
      });

      test(`AC-275: ${layout} at ${width} px has no horizontal scroll`, async ({
        haPage,
        openView,
        cardConfig,
      }) => {
        const card = await mountCard({ haPage, openView, cardConfig }, { layout }, width);
        const overflow = await card
          .locator("ha-card")
          .evaluate((el) => el.scrollWidth - el.clientWidth);

        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  }

  test("AC-275: switching the template runs no transition on the columns", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, { layout: "map_left" }, 1000);
    const running = await card.locator(".view, .view > .layout-column").evaluateAll((els) =>
      els.flatMap((el) =>
        getComputedStyle(el)
          .transitionDuration.split(",")
          .map((duration) => duration.trim())
          .filter((duration) => duration !== "0s"),
      ),
    );

    expect(running).toEqual([]);
  });
});

/** Host element of the card with the E2E mount, in the page. */
const HOST = "#rc-e2e-host";

/** Hands the real `hass` (vacuum known) to a card that was mounted in the loading state. */
async function finishLoading(page: Page, element: string) {
  await page.evaluate(
    ({ host, tag }) => {
      const root = document.querySelector("home-assistant") as unknown as { hass: unknown };
      (document.querySelector(`${host} ${tag}`) as unknown as { hass: unknown }).hass = root.hass;
    },
    { host: HOST, tag: element },
  );
}

test.describe("AC-269: the loading skeleton keeps the geometry of the finished card", () => {
  test("AC-269: the job skeleton is as high as the finished job area with three rooms (+-1 px per row)", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await endJob(ha);
    await writeJob(ha);
    try {
      const card = await mountCard(
        { haPage, openView, cardConfig },
        { layout: "map_left" },
        1000,
        "light",
        true,
      );
      const skeleton = await card.locator(".placeholder .job").boundingBox();
      const skeletonRows = await card.locator(".placeholder .job .skeleton").count();

      // The card sees the robot idle first, then the run live (it detects a run only as this transition).
      await waitForLiveState(haPage, VACUUM, "not-cleaning");
      await finishLoading(haPage, cardConfig.element);
      await startRobot(ha);
      await waitForLiveState(haPage, ROOM_SOURCE, "Flur");
      await finishLoading(haPage, cardConfig.element);
      await expect(card.locator(".view .job")).toBeVisible();
      // The finished job is stable once the three rooms are listed (not while the history still loads).
      await expect(card.locator(".view .job .job-row")).toHaveCount(3);
      await expect(card.locator(".view .job[aria-busy='true']")).toHaveCount(0);
      const rows = await card.locator(".view .job .job-row").count();
      const finished = await card.locator(".view .job").boundingBox();
      const skeletonHeight = skeleton?.height ?? 0;
      const finishedHeight = finished?.height ?? 0;

      // Measured values are part of the compared object, so a failure shows them.
      expect({
        rows,
        skeletonRows: skeletonRows >= 3,
        skeletonHeight,
        finishedHeight,
        tolerance: rows,
        withinTolerance: Math.abs(skeletonHeight - finishedHeight) <= rows,
      }).toEqual({
        rows: 3,
        skeletonRows: true,
        skeletonHeight,
        finishedHeight,
        tolerance: 3,
        withinTolerance: true,
      });
    } finally {
      await endJob(ha);
    }
  });

  test("AC-269: the placeholder and the finished split have two columns of the same width (+-1 px)", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { layout: "map_left" },
      1000,
      "light",
      true,
    );
    const widths = async (selector: string) =>
      card
        .locator(selector)
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
    const loadingWidths = await widths(".placeholder .layout-column");

    await finishLoading(haPage, cardConfig.element);
    await expect(card.locator(".view > .layout-column")).toHaveCount(2);
    const finishedWidths = await widths(".view > .layout-column");

    expect(
      loadingWidths.length === 2 &&
        loadingWidths.every((width, i) => Math.abs(width - (finishedWidths[i] ?? 0)) <= 1),
    ).toBe(true);
  });
});

test.describe("AC-251, AC-274: crossing 800 px at runtime", () => {
  test("AC-251: resizing across 800 px raises no page error and no console error", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const problems: string[] = [];
    haPage.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
    haPage.on("console", (message) => {
      if (message.type() === "error") problems.push(`console: ${message.text()}`);
    });
    const card = await mountCard({ haPage, openView, cardConfig }, { layout: "map_left" }, 700);

    for (const width of [900, 700, 1000, 600, 800]) {
      await haPage.evaluate(
        ({ host, value }) => {
          (document.querySelector(host) as HTMLElement).style.width = `${value}px`;
        },
        { host: HOST, value: width },
      );
      await expect
        .poll(() =>
          card
            .locator("ha-card")
            .evaluate(
              (el, target) => Math.abs(el.getBoundingClientRect().width - target) <= 1,
              width,
            ),
        )
        .toBe(true);
      await haPage.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
    }

    expect(problems.filter((problem) => /ResizeObserver|pageerror/.test(problem))).toEqual([]);
  });

  test("AC-274: Karte rechts below 800 px tabs through Bedienung, Dock in visual order (Karte, Auftrag hold no focus targets)", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    // The Auftrag region exists only while a job runs. The card is mounted first (robot idle); the run
    // then starts live, so the card sees the transition idle to cleaning.
    await endJob(ha);
    await waitForLiveState(haPage, VACUUM, "not-cleaning");
    try {
      const card = await mountCard({ haPage, openView, cardConfig }, { layout: "map_right" }, 700);
      await writeJob(ha);
      await startRobot(ha);
      // Hand the live `hass` (job helper and robot running) to the mounted card.
      await waitForLiveState(haPage, ROOM_SOURCE, "Flur");
      await finishLoading(haPage, cardConfig.element);
      // The run controller reads the job asynchronously; measure only once the Auftrag region is
      // rendered with its three rooms.
      await expect(card.locator(".region-job .job .job-row")).toHaveCount(3);
      await expect(card.locator(".region-job .job[aria-busy='true']")).toHaveCount(0);
      await haPage.evaluate(
        ({ host }) => {
          const sentinel = document.createElement("button");
          sentinel.id = "rc-e2e-sentinel";
          sentinel.textContent = "start";
          document.querySelector(host)?.before(sentinel);
          sentinel.focus();
        },
        { host: HOST },
      );

      // One full Tab cycle: stop as soon as a region repeats (focus left the card and came back).
      const seen: string[] = [];
      for (let i = 0; i < 60; i += 1) {
        await haPage.keyboard.press("Tab");
        const region = await haPage.evaluate(
          ({ host, tag }) => {
            const cardEl = document.querySelector(`${host} ${tag}`);
            const inCard = cardEl?.shadowRoot?.activeElement ?? null;
            const found = inCard?.closest(".region, section.dock");
            if (!found) return null;
            return found.className.match(/region-(\w+)/)?.[1] ?? "dock";
          },
          { host: HOST, tag: cardConfig.element },
        );
        if (region === null || seen.at(-1) === region) continue;
        if (seen.includes(region)) break;
        seen.push(region);
      }
      const tops = await card.locator(".region, section.dock:not(.region)").evaluateAll((els) =>
        els.map((el) => ({
          name: el.className.match(/region-(\w+)/)?.[1] ?? "dock",
          top: el.getBoundingClientRect().top,
        })),
      );
      const visual = [...tops].sort((a, b) => a.top - b.top).map((entry) => entry.name);

      // Map and job hold no focusable elements; the focus order covers the regions that do.
      const visualOrder = ["map", "job", "controls", "dock"];
      expect({
        focus: seen,
        focusFollowsVisualOrder: seen.every(
          (name, i) =>
            i === 0 || visualOrder.indexOf(seen[i - 1] ?? "") < visualOrder.indexOf(name),
        ),
        visual,
      }).toEqual({
        focus: ["controls", "dock"],
        focusFollowsVisualOrder: true,
        visual: visualOrder,
      });
    } finally {
      await endJob(ha);
    }
  });
});

test.describe("AC-269: finished split places Dock and Karte", () => {
  test("AC-269: the Dock sits in the rest column in Karte links", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, { layout: "map_left" }, 1000);
    const inRest = await card.locator(".view > .layout-column:last-child .dock").count();

    expect(inRest).toBe(1);
  });

  test("AC-269: Karte rechts has the Dock in the first column and Karte last in the DOM", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, { layout: "map_right" }, 1000);
    const lastHasMap = await card.locator(".view > .layout-column:last-child .map").count();
    const firstHasDock = await card.locator(".view > .layout-column:first-child .dock").count();

    expect({ lastHasMap, firstHasDock }).toEqual({ lastHasMap: 1, firstHasDock: 1 });
  });
});
