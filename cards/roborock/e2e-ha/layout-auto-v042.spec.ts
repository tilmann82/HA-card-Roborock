import { expect, type HaFixtures, test } from "@factory/ha-e2e";

// v0.4.2 (increment 18g; AC-282, AC-283; ADR 0008 Z-7): column ratio "Automatisch" in the real HA frontend (Chromium).
// Same setup as layout-frame-v042.spec.ts: mock integration `roborock_mock` (vacuum.ruby), real `hass`, a host element
// whose width is the container width, the map image replaced by a generated SVG of a known content ratio.
// Written in the red phase; not run there (test instance not reachable).
// Coverage = min((B/H) / r, r / (B/H)) with B, H = size of the frame, r = ratio of the content (spec, AC-261).

test.use({ locale: "de-DE" });

const VACUUM = "vacuum.ruby";
const PADDING = 24;
const COLUMN_GAP = 16;
const ROW = 56;
const ROW_GAP = 8;
const MIN_NEIGHBOUR = 320;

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

/** Content ratios r = width / height. */
const SHAPES = { portrait: 3 / 5, landscape: 3 / 2, square: 1 } as const;
type Shape = keyof typeof SHAPES;

function svgFor(r: number): string {
  const long = 480;
  const w = r >= 1 ? long : long * r;
  const h = r >= 1 ? long / r : long;
  const x = (600 - w) / 2;
  const y = (600 - h) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#444"/></svg>`;
}

/** Mounts the card in a host of `width` px; `rows` fixes the grid height (56 n + 8 (n - 1) px). */
async function mountCard(
  { haPage, openView, cardConfig }: Fixtures,
  options: Record<string, unknown>,
  { shape = "square", width = 1400, rows }: { shape?: Shape; width?: number; rows?: number } = {},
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
  await haPage.setViewportSize({ width: Math.max(width + 200, 1200), height: 1000 });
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
      config: { ...BASE_OPTIONS, layout: "map_left", column_ratio: "auto", ...options },
      hostWidth: width,
      fixedRows: rows ?? null,
      rowHeight: ROW,
      rowGap: ROW_GAP,
    },
  );
  const card = haPage.locator(`#rc-e2e-host ${cardConfig.element}`);
  await expect(card.locator(".map img")).toBeVisible();
  // The split only appears after ResizeObserver and requestAnimationFrame.
  await expect(card.locator(".view")).toHaveAttribute("data-layout", "split");
  await expect
    .poll(() => card.locator(".map").evaluate((el) => el.hasAttribute("data-crop")))
    .toBe(true);
  // The measurement follows the first crop in the next animation frames; wait until the view is marked.
  await expect(card.locator(".view")).toHaveAttribute("data-measured", "");
  return card;
}

type Card = Awaited<ReturnType<typeof mountCard>>;

async function box(card: Card, selector: string) {
  const found = await card.locator(selector).first().boundingBox();
  if (!found) throw new Error(`${selector} not found`);
  return found;
}

/**
 * Ratio of the cropped content: the card crops with a 2 % margin per side (ADR 0007), i.e. 12 px on
 * each side of the 600 px SVG, so r = (w + 24) / (h + 24).
 */
function cropRatio(r: number): number {
  const long = 480;
  const w = r >= 1 ? long : long * r;
  const h = r >= 1 ? long / r : long;
  return (w + 24) / (h + 24);
}

const coverage = (frame: { width: number; height: number }, r: number): number =>
  Math.min(frame.width / frame.height / r, r / (frame.width / frame.height));

/** Width of both columns without the gap (card width - 2 x padding - gap). */
const totalOf = (cardWidth: number): number => cardWidth - 2 * PADDING - COLUMN_GAP;

/** Whether r x H lies inside the limits of AC-282 (1/3 ... 2/3, neighbour >= 320 px). */
function insideLimits(r: number, height: number, total: number): boolean {
  const lower = total / 3;
  const upper = Math.max(lower, Math.min((2 * total) / 3, total - MIN_NEIGHBOUR));
  return r * height >= lower && r * height <= upper;
}

test.describe("AC-283: coverage of the map frame in Karte links with Automatisch", () => {
  for (const [shape, rows, width] of [
    ["portrait", 16, 1400],
    ["landscape", 10, 1400],
    ["square", 12, 1400],
  ] as const) {
    test(`AC-283: ${shape} content covers at least 95 % of the frame (fixed height, ${width} px)`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await mountCard({ haPage, openView, cardConfig }, {}, { shape, width, rows });
      const frame = await box(card, ".map");

      // Precondition of the AC: the value of AC-282 lies inside the limits.
      expect(insideLimits(cropRatio(SHAPES[shape]), frame.height, totalOf(width))).toBe(true);
      expect(coverage(frame, cropRatio(SHAPES[shape]))).toBeGreaterThanOrEqual(0.95);
    });
  }

  test("AC-282: the frame is as high as the reference and the column follows r x reference", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      {},
      { shape: "portrait", width: 1400, rows: 16 },
    );
    const frame = await box(card, ".map");
    const expected = cropRatio(SHAPES.portrait) * frame.height;

    expect(Math.abs(frame.width - expected)).toBeLessThanOrEqual(2);
  });

  test("AC-282: the neighbour column is at least 320 px wide at 1000 px", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      {},
      { shape: "landscape", width: 1000 },
    );
    const columns = card.locator(".view > .layout-column");
    const neighbour = await columns.nth(1).boundingBox();

    expect(neighbour?.width ?? 0).toBeGreaterThanOrEqual(MIN_NEIGHBOUR - 1);
  });

  test("AC-282: the map column is at most 2/3 of both columns", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      {},
      { shape: "landscape", width: 1400, rows: 6 },
    );
    const mapColumn = await card.locator(".view > .layout-column").first().boundingBox();

    expect(mapColumn?.width ?? 0).toBeLessThanOrEqual((2 * totalOf(1400)) / 3 + 1);
  });

  test("AC-282: the map column is at least 1/3 of both columns", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      {},
      { shape: "portrait", width: 1400, rows: 6 },
    );
    const mapColumn = await card.locator(".view > .layout-column").first().boundingBox();

    expect(mapColumn?.width ?? 0).toBeGreaterThanOrEqual(totalOf(1400) / 3 - 1);
  });
});

test.describe("AC-283: no jump when the content changes", () => {
  test("AC-283: opening and closing the settings does not change the map column width", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      {},
      { shape: "portrait", width: 1400 },
    );
    const before = await box(card, ".view > .layout-column");

    const toggle = card.locator(".rooms-settings-toggle");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const open = await box(card, ".view > .layout-column");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    const closed = await box(card, ".view > .layout-column");

    expect([open.width - before.width, closed.width - before.width]).toEqual([0, 0]);
  });

  test("AC-283: opening the settings does not change the height of the map frame", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      {},
      { shape: "portrait", width: 1400 },
    );
    const before = await box(card, ".map");

    await card.locator(".rooms-settings-toggle").click();
    // Let a few animation frames pass: a (forbidden) re-measurement would show up here.
    await haPage.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const after = await box(card, ".map");

    expect(after.height - before.height).toBe(0);
  });
});

test.describe("AC-283: a new width measures again", () => {
  test("AC-283: widening the card from 1000 to 1400 px changes the map column", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const card = await mountCard(
      { haPage, openView, cardConfig },
      {},
      { shape: "portrait", width: 1000, rows: 14 },
    );
    const narrow = await box(card, ".view > .layout-column");

    await haPage.evaluate(() => {
      const host = document.querySelector<HTMLElement>("#rc-e2e-host");
      if (host) host.style.width = "1400px";
    });
    await expect
      .poll(async () => (await box(card, ".view > .layout-column")).width)
      .not.toBe(narrow.width);
  });
});
