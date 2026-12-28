import { expect, type HaFixtures, test } from "@factory/ha-e2e";

// v0.4.2 (increment 18f; AC-258, AC-260, AC-263, AC-278, AC-279, AC-281, AC-285, AC-286, AC-287;
// ADR 0008 Z-5, Z-6): height of the map frame in the real HA frontend (Chromium).
// Same setup as layout-templates-v042.spec.ts: mock integration `roborock_mock` (vacuum.ruby), real `hass`,
// a host element whose width is the container width. The map image is replaced by a generated SVG of a
// known content ratio (route on /api/image_proxy), so portrait, landscape and square are exact.
// Written in the red phase; not run there (test instance not reachable).
// Coverage = min((B/H) / r, r / (B/H)) with B, H = size of the frame, r = ratio of the content (spec, AC-261).

test.use({ locale: "de-DE" });

const VACUUM = "vacuum.ruby";
const WIDTH = 1000;
const PADDING = 24;
const COLUMN_GAP = 16;
const ROW = 56;
const ROW_GAP = 8;

const BASE_OPTIONS = {
  entity: VACUUM,
  job_helper: "input_text.robert_auftrag",
  entities: {
    selected_map: "select.robert_kartenwahl",
    cleaning_mode: "select.ruby_reinigungsmodus",
    mop_intensity: "select.ruby_wisch_intensitat",
    map_image: "image.robert_karte",
  },
};

type Fixtures = Pick<HaFixtures, "haPage" | "openView" | "cardConfig">;

/** Content ratios r = width / height; the content is opaque, the rest of the SVG transparent. */
const SHAPES = {
  portrait: 1 / 2,
  tall: 1 / 3,
  landscape: 3 / 2,
  wide: 2,
  square: 1,
} as const;
type Shape = keyof typeof SHAPES;

/** SVG of 600 x 600 with a centered opaque content of ratio `r` and a transparent margin. */
function svgFor(r: number): string {
  const long = 480;
  const w = r >= 1 ? long : long * r;
  const h = r >= 1 ? long / r : long;
  const x = (600 - w) / 2;
  const y = (600 - h) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#444"/></svg>`;
}

/**
 * Ratio of the cropped content: the card crops the content with a 2 % margin per side (ADR 0007), i.e.
 * 12 px on each side of the 600 px SVG, so r = (w + 24) / (h + 24).
 */
function cropRatio(r: number): number {
  const long = 480;
  const w = r >= 1 ? long : long * r;
  const h = r >= 1 ? long / r : long;
  return (w + 24) / (h + 24);
}

/** Mounts the card with the given options in a host of `width` px; `rows` fixes the grid height. */
async function mountCard(
  { haPage, openView, cardConfig }: Fixtures,
  options: Record<string, unknown>,
  {
    shape = "square",
    width = WIDTH,
    rows,
    viewportHeight = 900,
  }: { shape?: Shape; width?: number; rows?: number; viewportHeight?: number } = {},
) {
  await haPage.route("**/api/image_proxy/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/svg+xml", body: svgFor(SHAPES[shape]) }),
  );
  await openView("breite");
  await haPage.waitForFunction((id) => {
    const root = document.querySelector("home-assistant") as unknown as {
      hass?: { states?: Record<string, unknown> };
    } | null;
    return Boolean(root?.hass?.states?.[id]);
  }, VACUUM);
  await haPage.setViewportSize({ width: Math.max(width + 200, 1200), height: viewportHeight });
  await haPage.evaluate(
    ({ tag, config, hostWidth, fixedRows, rowHeight, rowGap }) => {
      document.querySelector("#rc-e2e-host")?.remove();
      const root = document.querySelector("home-assistant") as unknown as { hass: unknown };
      const host = document.createElement("div");
      host.id = "rc-e2e-host";
      Object.assign(host.style, {
        position: "absolute",
        top: "0",
        left: "0",
        boxSizing: "content-box",
        width: `${hostWidth}px`,
        zIndex: "99999",
        background: "var(--primary-background-color)",
      });
      // A fixed grid height is what HA's section grid gives the card: 56 n + 8 (n - 1) px (AC-287).
      if (fixedRows !== null) {
        host.style.height = `${rowHeight * fixedRows + rowGap * (fixedRows - 1)}px`;
      }
      const card = document.createElement(tag) as HTMLElement & {
        setConfig(config: unknown): void;
        hass?: unknown;
        layout?: string;
      };
      card.setConfig({
        type: `custom:${tag}`,
        ...config,
        ...(fixedRows !== null ? { grid_options: { rows: fixedRows } } : {}),
      });
      if (fixedRows !== null) card.layout = "grid";
      card.hass = root.hass;
      host.append(card);
      document.body.append(host);
    },
    {
      tag: cardConfig.element,
      config: { ...BASE_OPTIONS, ...options },
      hostWidth: width,
      fixedRows: rows ?? null,
      rowHeight: ROW,
      rowGap: ROW_GAP,
    },
  );
  const card = haPage.locator(`#rc-e2e-host ${cardConfig.element}`);
  await expect(card.locator(".map img")).toBeVisible();
  // The split only appears after ResizeObserver and requestAnimationFrame.
  // (Only with all areas: with fewer areas the plan may not be a split.)
  if ((options.layout === "map_left" || options.layout === "map_right") && !options.areas) {
    await expect(card.locator(".view")).toHaveAttribute("data-layout", "split");
  }
  await expect
    .poll(() => card.locator(".map").evaluate((el) => el.hasAttribute("data-crop")))
    .toBe(true);
  return card;
}

type Card = Awaited<ReturnType<typeof mountCard>>;

async function frameBox(card: Card) {
  const box = await card.locator(".map").boundingBox();
  if (!box) throw new Error("map frame not found");
  return box;
}

/** Coverage of the frame by a content of ratio `r` that is fitted with contain. */
const coverage = (box: { width: number; height: number }, r: number): number =>
  Math.min(box.width / box.height / r, r / (box.width / box.height));

/** Share of the content (fitted) that is inside the frame on the limiting axis. */
async function contentFits(card: Card, r: number) {
  return card.locator(".map").evaluate((frame, ratio) => {
    const box = frame.getBoundingClientRect();
    const img = frame.querySelector("img")?.getBoundingClientRect();
    if (!img) return null;
    // The SVG is 600 x 600 and its content is 480 on the long side (see svgFor).
    const long = 480 / 600;
    const content = {
      width: img.width * (ratio >= 1 ? long : long * ratio),
      height: img.height * (ratio >= 1 ? long / ratio : long),
    };
    return {
      insideX: content.width <= box.width + 1.5,
      insideY: content.height <= box.height + 1.5,
      aspect: content.width / content.height,
    };
  }, r);
}

test.describe("AC-259: clamped mode is the v0.4.1 frame by default", () => {
  test("AC-259: Gestapelt at 1000 px caps a portrait map at 60 % of the window height", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { layout: "stacked" },
      { shape: "portrait" },
    );
    const box = await frameBox(card);

    expect(box.height).toBeLessThanOrEqual(0.6 * 900 + 1);
  });
});

test.describe("AC-261, AC-262: automatic height without follow mode, landscape and square", () => {
  const cases: Array<[string, string, Record<string, unknown>, Shape, number]> = [
    ["AC-261", "Gestapelt 1000 px, r = 2/1", { layout: "stacked" }, "wide", WIDTH],
    [
      "AC-261",
      "Karte links 2:1 1000 px, r = 3/2",
      { layout: "map_left", column_ratio: "2-1" },
      "landscape",
      WIDTH,
    ],
    [
      "AC-262",
      "Karte links 1:1 1000 px, r = 1",
      { layout: "map_left", column_ratio: "1-1" },
      "square",
      WIDTH,
    ],
    ["AC-262", "Standard 600 px, r = 1", {}, "square", 600],
  ];
  for (const [ac, name, options, shape, width] of cases) {
    test(`${ac}: ${name} has a coverage >= 90 % at a window height of 900 px`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await mountCard({ haPage, openView, cardConfig }, options, {
        shape,
        width,
        viewportHeight: 900,
      });
      const box = await frameBox(card);

      expect(coverage(box, cropRatio(SHAPES[shape]))).toBeGreaterThanOrEqual(0.9);
    });
  }
});

test.describe("AC-278, AC-281: follow mode", () => {
  for (const [shape, minCoverage] of [
    ["portrait", 0.99],
    ["landscape", 0.99],
    ["square", 0.99],
    ["tall", 0.99],
  ] as const) {
    test(`AC-278: ${shape} content fills the frame at 1000 px (coverage >= ${minCoverage * 100} %)`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await mountCard(
        { haPage, openView, cardConfig },
        { layout: "map_left", column_ratio: "1-1", map_height_follows_width: true },
        { shape },
      );
      const box = await frameBox(card);

      expect(coverage(box, cropRatio(SHAPES[shape]))).toBeGreaterThanOrEqual(minCoverage);
    });
  }

  test("AC-281: a portrait map is twice as high as wide, higher than 60 % of the window", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { layout: "map_left", column_ratio: "1-1", map_height_follows_width: true },
      { shape: "portrait" },
    );
    const box = await frameBox(card);

    expect([Math.abs(box.height / box.width - 2) < 0.1, box.height > 0.6 * 900]).toEqual([
      true,
      true,
    ]);
  });

  test("AC-281: the page scrolls to the bottom of a tall card", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { layout: "map_left", column_ratio: "1-1", map_height_follows_width: true },
      { shape: "portrait" },
    );
    const bottom = await card.locator(".map").evaluate((el) => {
      el.scrollIntoView({ block: "end" });
      return el.getBoundingClientRect().bottom <= window.innerHeight + 1;
    });

    expect(bottom).toBe(true);
  });

  test("AC-278: follow in Standard at 1000 px ignores the 360 px cap", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { map_height_follows_width: true },
      { shape: "portrait" },
    );
    const box = await frameBox(card);

    expect(box.height).toBeGreaterThan(360);
  });

  test("AC-279: a maximum height of 400 px caps the frame and keeps the full width", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      {
        layout: "map_left",
        column_ratio: "1-1",
        map_height_follows_width: true,
        map_max_height: 400,
      },
      { shape: "portrait" },
    );
    const box = await frameBox(card);
    const column = await card.locator(".view > .layout-column").first().boundingBox();

    expect([
      Math.abs(box.height - 400) <= 1,
      Math.abs(box.width - (column?.width ?? 0)) <= 1,
    ]).toEqual([true, true]);
  });

  test("AC-279: the capped content is fitted without crop-off", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      {
        layout: "map_left",
        column_ratio: "1-1",
        map_height_follows_width: true,
        map_max_height: 400,
      },
      { shape: "portrait" },
    );
    const fit = await contentFits(card, SHAPES.portrait);

    expect(fit).toMatchObject({ insideX: true, insideY: true });
  });

  test("AC-281: a 1/3 crop is not clamped to 1/2 in follow mode", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { layout: "stacked", map_height_follows_width: true },
      { shape: "tall" },
    );
    const box = await frameBox(card);

    // A 1/3 crop is not clamped to 1/2 in follow mode (width 952 px, so the frame is ~2856 px high).
    expect(box.height / box.width).toBeGreaterThan(2.5);
  });
});

test.describe("AC-258: every mode fits the content completely and undistorted", () => {
  const modes: Array<[string, Record<string, unknown>, number | undefined]> = [
    ["clamped", { layout: "stacked" }, undefined],
    ["follow", { layout: "stacked", map_height_follows_width: true }, undefined],
    ["fill", { layout: "stacked" }, 8],
  ];
  for (const [mode, options, rows] of modes) {
    for (const shape of ["portrait", "landscape", "square"] as const) {
      test(`AC-258: ${mode} / ${shape} shows the whole content inside the frame`, async ({
        haPage,
        openView,
        cardConfig,
      }) => {
        const card = await mountCard({ haPage, openView, cardConfig }, options, { shape, rows });
        const fit = await contentFits(card, SHAPES[shape]);

        expect(fit).toMatchObject({ insideX: true, insideY: true });
      });
    }
  }
});

test.describe("AC-287: fixed grid height", () => {
  for (const n of [4, 8, 12]) {
    test(`AC-287: ${n} rows give a card of ${ROW * n + ROW_GAP * (n - 1)} px`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await mountCard(
        { haPage, openView, cardConfig },
        { layout: "stacked" },
        { rows: n },
      );
      const box = await card.locator("ha-card").boundingBox();

      expect(Math.abs((box?.height ?? 0) - (ROW * n + ROW_GAP * (n - 1)))).toBeLessThanOrEqual(1);
    });
  }

  test("AC-287: with automatic height the card grows with its content", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, { layout: "stacked" });
    const box = await card.locator("ha-card").boundingBox();

    expect(box?.height ?? 0).toBeGreaterThan(ROW * 8 + ROW_GAP * 7);
  });
});

test.describe("AC-260, AC-263: fill mode at a fixed height", () => {
  test("AC-260: Gestapelt with 8 rows fills the rest of the column, frame height >= 120 px", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { layout: "stacked" },
      { rows: 8 },
    );
    const box = await frameBox(card);

    expect(box.height).toBeGreaterThanOrEqual(120 - 0.5);
  });

  test("AC-260: Karte links with 12 rows gives the frame the whole column height beyond header and track", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      {
        layout: "map_left",
        column_ratio: "1-1",
        areas: { map: true, job: false, controls: false, dock: false },
      },
      { rows: 12 },
    );
    const box = await frameBox(card);
    const cardBox = await card.locator("ha-card").boundingBox();

    // Header and track stay natural; 2 x 24 px padding and 2 x 16 px gaps at most take 120 px.
    expect(box.height).toBeGreaterThan((cardBox?.height ?? 0) - 2 * PADDING - 2 * COLUMN_GAP - 200);
  });

  test("AC-260: the maximum height does not apply at a fixed height", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      {
        layout: "map_left",
        column_ratio: "1-1",
        map_height_follows_width: true,
        map_max_height: 120,
        areas: { map: true, job: false, controls: false, dock: false },
      },
      { rows: 12, shape: "portrait" },
    );
    const box = await frameBox(card);

    expect(box.height).toBeGreaterThan(121);
  });

  test("AC-263: a portrait 1/2 map at 480 px fits a 900 px frame with coverage >= 90 %", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    // 900 px frame: rows chosen so that the frame is about 900 px high (card height ~ 900 + header and track).
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { areas: { map: true, job: false, controls: false, dock: false } },
      { shape: "portrait", width: 480, rows: 17 },
    );
    const box = await frameBox(card);

    expect(coverage(box, SHAPES.portrait)).toBeGreaterThanOrEqual(0.9);
  });

  test("AC-263: a tall 1/3 map keeps a coverage >= 90 % at a taller frame (no ratio limit)", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { areas: { map: true, job: false, controls: false, dock: false } },
      { shape: "tall", width: 480, rows: 25 },
    );
    const box = await frameBox(card);

    expect(coverage(box, SHAPES.tall)).toBeGreaterThanOrEqual(0.9);
  });
});

test.describe("AC-260: scrolling stays inside the card", () => {
  const FULL = { layout: "stacked" };

  test("AC-260: ha-card scrolls when the content needs more room than the fixed height", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, FULL, { rows: 4 });
    const scroll = await card.locator("ha-card").evaluate((el) => ({
      scrollable: el.scrollHeight > el.clientHeight,
      overflow: getComputedStyle(el).overflowY,
    }));

    expect(scroll).toEqual({ scrollable: true, overflow: "auto" });
  });

  test("AC-260: the frame shrinks to 120 px and no other element scrolls", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, FULL, { rows: 4 });
    const box = await frameBox(card);
    const others = await card
      .locator(".view, section")
      .evaluateAll((els) =>
        els
          .map((el) => getComputedStyle(el).overflowY)
          .filter((value) => value === "auto" || value === "scroll"),
      );

    expect([Math.abs(box.height - 120) <= 1, others]).toEqual([true, []]);
  });

  test("AC-260: scroll chaining to the page is off", async ({ haPage, openView, cardConfig }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, FULL, { rows: 4 });
    const behavior = await card
      .locator("ha-card")
      .evaluate((el) => getComputedStyle(el).overscrollBehaviorY);

    expect(behavior).toBe("contain");
  });

  test("AC-260: every control stays reachable by scrolling the card", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, FULL, { rows: 4 });
    const button = card.getByRole("button", { name: /Alle Räume reinigen/ }).first();

    await button.scrollIntoViewIfNeeded();

    await expect(button).toBeInViewport();
  });

  test("AC-260: keyboard focus on a hidden button scrolls it into view inside the card", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard({ haPage, openView, cardConfig }, FULL, { rows: 4 });
    const button = card.locator("button:not([disabled])").last();

    await button.focus();

    const inside = await button.evaluate((el) => {
      const host = el.getRootNode() as ShadowRoot;
      const container = host.querySelector("ha-card")?.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return container ? box.top >= container.top - 1 && box.bottom <= container.bottom + 1 : false;
    });
    expect(inside).toBe(true);
  });

  test("AC-260: with only Karte visible ha-card is a focusable region named Karte", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      { areas: { map: true, job: false, controls: false, dock: false } },
      { rows: 4 },
    );
    const attributes = await card.locator("ha-card").evaluate((el) => ({
      tabindex: el.getAttribute("tabindex"),
      role: el.getAttribute("role"),
    }));

    expect(attributes).toEqual({ tabindex: "0", role: "region" });
    await expect(card.locator("ha-card")).toHaveAccessibleName("Karte");
  });
});

test.describe("AC-286: automatic height without a grid height", () => {
  test("AC-286: numeric rows without the property layout leave the frame in the clamped mode", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await haPage.route("**/api/image_proxy/**", (route) =>
      route.fulfill({ status: 200, contentType: "image/svg+xml", body: svgFor(SHAPES.portrait) }),
    );
    await openView("breite");
    await haPage.evaluate(
      ({ tag, config }) => {
        document.querySelector("#rc-e2e-host")?.remove();
        const root = document.querySelector("home-assistant") as unknown as { hass: unknown };
        const host = document.createElement("div");
        host.id = "rc-e2e-host";
        Object.assign(host.style, {
          position: "absolute",
          top: "0",
          left: "0",
          width: "1000px",
          zIndex: "99999",
        });
        const card = document.createElement(tag) as HTMLElement & {
          setConfig(config: unknown): void;
          hass?: unknown;
        };
        // Masonry: HA never sets the property `layout`, but a copied grid_options may be present.
        card.setConfig({ type: `custom:${tag}`, ...config, grid_options: { rows: 4 } });
        card.hass = root.hass;
        host.append(card);
        document.body.append(host);
      },
      { tag: cardConfig.element, config: { ...BASE_OPTIONS, layout: "stacked" } },
    );
    const card = haPage.locator(`#rc-e2e-host ${cardConfig.element}`);
    await expect(card.locator(".map img")).toBeVisible();

    const mode = await card.locator(".map").getAttribute("data-frame");
    const box = await frameBox(card);

    expect([mode, box.height >= 120]).toEqual(["clamped", true]);
  });
});
