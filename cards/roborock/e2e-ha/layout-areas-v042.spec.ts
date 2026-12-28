import { expect, test } from "@factory/ha-e2e";

// v0.4.2 (increment 18c, AC-244): layout "Standard" without the area Karte at 1000 px container width.
// The two-column grid of the wide layout needs the map; without it the controls start at the left edge
// (no empty column 1). Same setup as layout-baseline-v041.spec.ts: mock integration `roborock_mock`
// (vacuum.ruby), real `hass` of the HA frontend, host whose width is the container width.

test.use({ locale: "de-DE" });

const VACUUM = "vacuum.ruby";
const WIDTH = 1000;

const CARD_OPTIONS = {
  entity: VACUUM,
  job_helper: "input_text.robert_auftrag",
  areas: { map: false },
  entities: {
    selected_map: "select.robert_kartenwahl",
    cleaning_mode: "select.ruby_reinigungsmodus",
    mop_intensity: "select.ruby_wisch_intensitat",
  },
};

test("AC-244 geometry: Standard without Karte at 1000 px starts the controls at the left edge", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("breite");
  await haPage.waitForFunction((id) => {
    const root = document.querySelector("home-assistant") as unknown as {
      hass?: { states?: Record<string, unknown> };
    } | null;
    return Boolean(root?.hass?.states?.[id]);
  }, VACUUM);
  await haPage.setViewportSize({ width: 1200, height: 900 });
  await haPage.evaluate(
    ({ tag, config, width }) => {
      const root = document.querySelector("home-assistant") as unknown as { hass: unknown };
      const host = document.createElement("div");
      host.id = "rc-e2e-host";
      Object.assign(host.style, {
        position: "absolute",
        top: "0",
        left: "0",
        boxSizing: "content-box",
        padding: "0",
        width: `${width}px`,
        zIndex: "99999",
        background: "var(--primary-background-color)",
      });
      const card = document.createElement(tag) as HTMLElement & {
        setConfig(config: unknown): void;
        hass?: unknown;
      };
      card.setConfig({ type: `custom:${tag}`, ...config });
      card.hass = root.hass;
      host.append(card);
      document.body.append(host);
    },
    { tag: cardConfig.element, config: CARD_OPTIONS, width: WIDTH },
  );
  const card = haPage.locator(`#rc-e2e-host ${cardConfig.element}`);
  await expect(card.locator(".controls")).toBeVisible();
  await expect(card.locator(".map")).toHaveCount(0);
  await expect
    .poll(() =>
      card
        .locator("ha-card")
        .evaluate((el, target) => Math.abs(el.getBoundingClientRect().width - target) <= 1, WIDTH),
    )
    .toBe(true);

  const host = await haPage.locator("#rc-e2e-host").boundingBox();
  const cardBox = await card.locator("ha-card").boundingBox();
  const controls = await card.locator(".controls").boundingBox();
  if (!host || !cardBox || !controls) throw new Error("card, host or controls not measurable");

  expect({
    // controls.x <= 40 px from the card edge: view padding (24 px) plus the border, no empty column 1
    startsAtLeftEdge: controls.x - cardBox.x <= 40,
    // at least 80 % of the card width: a single column, not half of two columns
    widthShare: controls.width / cardBox.width >= 0.8,
  }).toEqual({ startsAtLeftEdge: true, widthShare: true });
});
