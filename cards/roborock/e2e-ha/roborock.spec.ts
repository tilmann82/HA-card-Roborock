import {
  analyzeContrast,
  assertNoContrastViolations,
  COLOR_SCHEMES,
  expect,
  test,
} from "@factory/ha-e2e";
import { hideSecondaryCards } from "./second-card";

// Roborock checks against the real HA test instance (`pnpm test:ha`). The instance provides the
// template vacuum `vacuum.robert` and template sensors (dev/homeassistant/config/configuration.yaml);
// the dashboard card in ha-e2e.config.json overrides the roles with those sensors, because template
// entities are not on the roborock platform. Selectors of the HA editor follow HA 2026.12.

// The assertions expect German texts ("Zum Dock", "Lädt"); the HA frontend takes the language
// from the browser.
test.use({ locale: "de-DE" });

const STATE_SELECT = "input_select.robert_zustand";
const VACUUM = "vacuum.robert";

type Page = Parameters<typeof analyzeContrast>[0];
type Ha = Parameters<Parameters<typeof test>[2]>[0]["ha"];

async function setRobert(ha: Ha, option: string): Promise<void> {
  await ha.rest("POST", "/api/services/input_select/select_option", {
    entity_id: STATE_SELECT,
    option,
  });
}

async function vacuumState(ha: Ha): Promise<string> {
  return ((await ha.rest("GET", `/api/states/${VACUUM}`)).body as { state: string }).state;
}

test.afterEach(async ({ ha }) => {
  await setRobert(ha, "docked");
});

test("AC-9 status: the card shows status, battery and progress of the overridden sensors", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");

  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();
  await expect(haPage.locator("hui-error-card")).toHaveCount(0);
  await expect(card).toContainText("80 %");
  await expect(card).toContainText("40 %");
  await expect(card).toContainText(/docked/i);
});

test("AC-11 controls: the template vacuum offers start, pause, stop and return to dock", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();

  // The one start button says "Alle Räume reinigen" without a room selection (AC-182).
  for (const name of ["Alle Räume reinigen", "Pause", "Stop", "Zum Dock"]) {
    await expect(card.getByRole("button", { name })).toBeVisible();
  }
});

test("AC-14 start: pressing Start makes the vacuum clean and the card shows the new status", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();

  await card.getByRole("button", { name: "Alle Räume reinigen" }).click();

  await expect.poll(() => vacuumState(ha)).toBe("cleaning");
  await expect(card).toContainText(/cleaning/i);
});

test("AC-15 return to dock: pressing Zum Dock while cleaning sends the vacuum back", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setRobert(ha, "cleaning");
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toContainText(/cleaning/i);

  await card.getByRole("button", { name: "Zum Dock" }).click();

  await expect.poll(() => vacuumState(ha)).toBe("returning");
});

test("AC-10 error: an error of the error sensor is shown as alert, none shows no alert", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();
  await expect(card.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);

  await setRobert(ha, "error");

  await expect(card.getByRole("alert").filter({ hasText: "Hauptbürste blockiert" })).toBeVisible();
});

test("AC-16 disabled action: Pause is disabled while the vacuum is docked", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();

  await expect(card.getByRole("button", { name: "Pause" })).toBeDisabled();
});

test("AC-17 unavailable: the vacuum becoming unavailable shows the unavailable state", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();

  // Like HA itself, an unavailable entity keeps its supported_features; the original state is
  // written back afterwards because the template vacuum does not recalculate on its own.
  const original = (await ha.rest("GET", `/api/states/${VACUUM}`)).body as {
    state: string;
    attributes: Record<string, unknown>;
  };
  await ha.rest("POST", `/api/states/${VACUUM}`, {
    state: "unavailable",
    attributes: original.attributes,
  });

  try {
    await expect(card).toContainText("Nicht verfügbar");
    for (const name of ["Alle Räume reinigen", "Pause", "Stop", "Zum Dock"]) {
      await expect(card.getByRole("button", { name })).toBeDisabled();
    }
  } finally {
    await ha.rest("POST", `/api/states/${VACUUM}`, original);
  }
});

// AC-20 / AC-21: the container classes are measured on the real card (container queries are
// not available in the unit layer).

interface CardMeasure {
  width: number;
  height: number;
  overflowsX: boolean;
  overflowsY: boolean;
  columns: number;
}

async function measureCard(page: Page, element: string): Promise<CardMeasure | null> {
  return page.evaluate((tag) => {
    const host = document.querySelector("home-assistant");
    const find = (root: Document | ShadowRoot | null | undefined): Element | null => {
      if (!root) return null;
      const hit = root.querySelector(tag);
      if (hit) return hit;
      for (const el of root.querySelectorAll("*")) {
        const inner = find(el.shadowRoot);
        if (inner) return inner;
      }
      return null;
    };
    const card = find(host?.shadowRoot)?.shadowRoot;
    const haCard = card?.querySelector("ha-card") as HTMLElement | null;
    const view = card?.querySelector(".view") as HTMLElement | null;
    if (!haCard || !view) return null;
    const box = haCard.getBoundingClientRect();
    return {
      width: box.width,
      height: box.height,
      overflowsX: haCard.scrollWidth > haCard.clientWidth,
      overflowsY: haCard.scrollHeight > haCard.clientHeight + 1,
      columns: getComputedStyle(view).gridTemplateColumns.split(" ").length,
    };
  }, element);
}

for (const viewport of [320, 400, 600, 1100, 1500]) {
  test(`AC-20 width (viewport ${viewport} px): no horizontal scrolling, two columns only from 800 px card width`, async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await haPage.setViewportSize({ width: viewport, height: 900 });
    await openView("breite");
    await expect(haPage.locator(cardConfig.element).first()).toBeVisible();

    const measured = await measureCard(haPage, cardConfig.element);

    expect(measured, "card with ha-card and .view not found").not.toBeNull();
    expect(measured?.overflowsX).toBe(false);
    if (viewport === 1500) {
      // The wide viewport must really produce a wide card, else the two-column layout is not tested.
      expect(measured?.width ?? 0).toBeGreaterThanOrEqual(800);
    }
    expect(measured?.columns).toBe((measured?.width ?? 0) >= 800 ? 2 : 1);
  });
}

test("AC-20 compact: below 320 px card width the buttons keep their accessible names", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  // At a 320 px viewport the card is exactly 320 px wide (not below the threshold), so go narrower.
  await haPage.setViewportSize({ width: 280, height: 900 });
  await openView("breite");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();

  const measured = await measureCard(haPage, cardConfig.element);
  expect(measured?.width ?? Number.POSITIVE_INFINITY).toBeLessThan(320);
  await expect(card.getByRole("button", { name: "Zum Dock" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Stop" })).toBeVisible();
});

test("AC-21 grid options: the sections view lays the card out without error, collapse or overflow", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();

  const options = await haPage.evaluate((element) => {
    const cls = customElements.get(element) as unknown as {
      getGridOptions?: () => Record<string, unknown>;
    };
    return cls?.getGridOptions?.();
  }, cardConfig.element);

  expect(options).toMatchObject({ columns: 12, min_columns: 6, min_rows: 2 });
  // U-2: the ADR wants rows "auto"; if HA 2026.12 rejects it, ADR 0006 says to omit `rows`.
  expect(options?.rows === "auto" || options?.rows === undefined).toBe(true);
  await expect(haPage.locator("hui-error-card")).toHaveCount(0);

  // With rows "auto" the section grid must size the card by its content: not collapsed, not clipped.
  const measured = await measureCard(haPage, cardConfig.element);
  expect(measured, "card with ha-card and .view not found").not.toBeNull();
  expect(measured?.height ?? 0).toBeGreaterThan(100);
  expect(measured?.overflowsY).toBe(false);
  expect(measured?.overflowsX).toBe(false);
});

// AC-23: theme contrast in both color schemes, also in states beyond the default (cleaning, error).

for (const scheme of COLOR_SCHEMES) {
  for (const option of ["cleaning", "error"]) {
    test.describe(`theme ${scheme}, vacuum ${option}`, () => {
      test.use({ colorScheme: scheme });

      test(`AC-23 contrast (${scheme}, ${option}): axe reports no color-contrast violation`, async ({
        ha,
        haPage,
        openView,
        cardConfig,
      }) => {
        await setRobert(ha, option);
        await openView("karten");
        await expect(haPage.locator(cardConfig.element).first()).toBeVisible();
        await expect(haPage.locator(cardConfig.element).first()).toContainText(
          new RegExp(option, "i"),
        );
        await hideSecondaryCards(haPage, cardConfig.element);

        const results = await analyzeContrast(haPage, cardConfig.element);

        assertNoContrastViolations(results, `${scheme} scheme, ${option}`);
      });
    });
  }
}

// AC-22: keyboard.

for (const scheme of COLOR_SCHEMES) {
  test.describe(`keyboard in the ${scheme} scheme`, () => {
    test.use({ colorScheme: scheme });

    test(`AC-22 focus (${scheme}): Tab reaches Start with a visible focus indicator and a 44 px target`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      await openView("karten");
      const start = haPage.locator(cardConfig.element).first().getByRole("button", {
        name: "Alle Räume reinigen",
      });
      await expect(start).toBeVisible();

      for (let i = 0; i < 40; i += 1) {
        await haPage.keyboard.press("Tab");
        if (await start.evaluate((el) => el.matches(":focus"))) break;
      }

      await expect(start).toBeFocused();
      expect(await start.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
      const ring = await start.evaluate((el) => {
        const style = getComputedStyle(el);
        return { outline: style.outlineStyle, shadow: style.boxShadow };
      });
      expect(ring.outline !== "none" || ring.shadow !== "none").toBe(true);
      const box = await start.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    });
  });
}

// U-6: editor preview with the real ha-form (expandable section, helper texts, clearing a field).

test("AC-7 editor: the visual editor shows an expandable override section with helper texts", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten", { edit: true });
  await haPage.locator(cardConfig.element).first().click({ force: true });
  const editor = haPage.locator("hui-dialog-edit-card");

  await expect(editor.locator("ha-form").first()).toBeVisible();
  await expect(editor.getByText("Entitäten überschreiben")).toBeVisible();
  await editor.getByText("Entitäten überschreiben").click();
  await expect(editor.getByText(/Leer lassen = automatisch erkannt/).first()).toBeVisible();
  await expect(editor.locator("label").filter({ hasText: "Akkustand" })).toBeVisible();
});

// Choosing another entity for a role (AC-7 core) is covered by the unit tests in
// editor-schema.test.ts / config.test.ts: the picker is limited to the roborock integration, which
// the template entities of the test instance do not belong to, so no other entity can be picked here.

test("AC-7 editor: clearing an override field empties it, keeps the others and the preview, saves nothing on cancel", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const before = await ha.callWs({
    type: "lovelace/config",
    url_path: cardConfig.dashboard.urlPath,
  });
  await openView("karten", { edit: true });
  await haPage.locator(cardConfig.element).first().click({ force: true });
  const editor = haPage.locator("hui-dialog-edit-card");
  await editor.getByText("Entitäten überschreiben").click();

  const overrides = () =>
    editor
      .locator("ha-form")
      .first()
      .evaluate((el) => (el as unknown as { data: { entities?: Record<string, string> } }).data);
  expect((await overrides()).entities?.battery).toBe("sensor.robert_akku");

  await editor
    .locator("ha-entity-picker")
    .filter({ has: haPage.locator("label", { hasText: "Akkustand" }) })
    .getByRole("button", { name: /Löschen|Clear/i })
    .click();

  await expect.poll(async () => (await overrides()).entities?.battery).toBeUndefined();
  expect((await overrides()).entities?.status).toBe("sensor.robert_status");
  await expect(editor.locator(cardConfig.element)).toBeVisible();
  await expect(editor.locator("hui-error-card")).toHaveCount(0);
  await editor.getByRole("button", { name: /Abbrechen|Cancel/i }).click();
  const after = await ha.callWs({
    type: "lovelace/config",
    url_path: cardConfig.dashboard.urlPath,
  });
  expect(after).toEqual(before);
});

// AC-24 to AC-27, AC-32: map image. The template image `image.robert_karte` (configuration.yaml)
// follows the state of the template vacuum; the card gets it as `map_image` override.

const MAP_IMAGE = "image.robert_karte";

type ImageState = { state: string; attributes: Record<string, unknown> };

async function imageState(ha: Ha): Promise<ImageState> {
  return (await ha.rest("GET", `/api/states/${MAP_IMAGE}`)).body as ImageState;
}

test.describe("map image", () => {
  test.beforeEach(async ({ ha }) => {
    // The template configuration is loaded through the HA API (the container keeps running).
    await ha.rest("POST", "/api/services/template/reload", {});
    await expect
      .poll(async () => (await ha.rest("GET", `/api/states/${MAP_IMAGE}`)).status)
      .toBe(200);
  });

  test("AC-24 image: the card shows the map image with a descriptive alt text", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("karten");
    const card = haPage.locator(cardConfig.element).first();
    const image = card.locator(".map img");

    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute("alt", /Karte/);
    await expect(image).toHaveAttribute("src", /\/api\/image_proxy\/image\.robert_karte/);
    expect(
      await image.evaluate((img) => (img as HTMLImageElement).naturalWidth),
      "the image must really have loaded",
    ).toBeGreaterThan(0);
  });

  test("AC-25 live update: a new image state changes the shown image without reloading the page", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("karten");
    const image = haPage.locator(cardConfig.element).first().locator(".map img");
    await expect(image).toBeVisible();
    const before = await image.getAttribute("src");
    const stateBefore = (await imageState(ha)).state;
    await haPage.evaluate(() => {
      (window as unknown as { __noReload: boolean }).__noReload = true;
    });

    await setRobert(ha, "cleaning");

    await expect.poll(async () => (await imageState(ha)).state).not.toBe(stateBefore);
    await expect(image).not.toHaveAttribute("src", before ?? "");
    expect(
      await haPage.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload),
    ).toBe(true);
  });

  test("AC-27 unavailable: an unavailable image entity shows an empty state and keeps Start usable", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("karten");
    const card = haPage.locator(cardConfig.element).first();
    await expect(card.locator(".map img")).toBeVisible();
    const original = await imageState(ha);

    await ha.rest("POST", `/api/states/${MAP_IMAGE}`, {
      state: "unavailable",
      attributes: original.attributes,
    });

    try {
      await expect(card.locator(".map")).toContainText(/nicht verfügbar/i);
      await expect(card.locator(".map img")).toHaveCount(0);
      await expect(card.getByRole("button", { name: "Alle Räume reinigen" })).toBeEnabled();
    } finally {
      await ha.rest("POST", "/api/services/template/reload", {});
    }
  });

  test("AC-32 no polling: the card does not call services or websocket commands for the position", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    // `haPage` does not navigate by itself: the first `goto` happens in `openView`, so the listener
    // registered here sees the websocket of the page (also asserted below via recorded frames).
    const sentTypes: string[] = [];
    haPage.on("websocket", (socket) => {
      socket.on("framesent", (frame) => {
        const type = (JSON.parse(String(frame.payload)) as { type?: string }).type;
        sentTypes.push(type ?? "unknown");
      });
    });
    await openView("karten");
    await expect(haPage.locator(cardConfig.element).first().locator(".map img")).toBeVisible();
    // Proof that the capture is not empty: HA's frontend itself has sent frames while loading.
    expect(sentTypes).toContain("subscribe_events");
    sentTypes.length = 0;

    // A fixed observation window is unavoidable to prove the absence of periodic requests; a
    // state change in the middle shows that the card follows pushed updates without own requests.
    await haPage.waitForTimeout(2000);
    await setRobert(ha, "cleaning");
    await haPage.waitForTimeout(3000);

    const own = sentTypes.filter(
      (type) =>
        type === "call_service" ||
        type === "execute_script" ||
        type === "render_template" ||
        type.startsWith("get_") ||
        type.endsWith("/get"),
    );
    expect(own).toEqual([]);
  });
});

// AC-28 to AC-30: map select and current room. The template select `select.robert_kartenwahl`
// (mirrors input_select.robert_kartenauswahl) and the template sensor `sensor.robert_raum` are given
// to the card as overrides. Template entities belong to no device, so the image per map (AC-31) cannot
// be exercised here; it is covered by the component tests (map-select-view.test.ts).

const MAP_SELECT = "select.robert_kartenwahl";
const ROOM_SENSOR = "sensor.robert_raum";
const MAP_SOURCE = "input_select.robert_kartenauswahl";
const ROOM_SOURCE = "input_select.robert_raum_auswahl";

async function entityState(ha: Ha, id: string): Promise<string> {
  return ((await ha.rest("GET", `/api/states/${id}`)).body as { state: string }).state;
}

async function chooseSource(ha: Ha, entity_id: string, option: string): Promise<void> {
  await ha.rest("POST", "/api/services/input_select/select_option", { entity_id, option });
}

test.describe("map select and current room", () => {
  test.beforeEach(async ({ ha }) => {
    // The template reload recreates the template entities (the REST service call returns after the
    // reload). Only afterwards are the sources reset, and the poll waits for a state that holds
    // only once the recreated template entities have rendered the reset sources.
    // input_select.reload makes the sources exist even in an instance started before they were added.
    await ha.rest("POST", "/api/services/input_select/reload", {});
    await ha.rest("POST", "/api/services/template/reload", {});
    await chooseSource(ha, MAP_SOURCE, "Erdgeschoss");
    await chooseSource(ha, ROOM_SOURCE, "Küche");
    await expect.poll(() => entityState(ha, MAP_SELECT)).toBe("Erdgeschoss");
    await expect.poll(() => entityState(ha, ROOM_SENSOR)).toBe("Küche");
  });

  test("AC-28 choose map: choosing another map sets the select option and the card shows it", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("karten");
    const card = haPage.locator(cardConfig.element).first();
    const picker = card.getByRole("combobox", { name: /Karte/ });
    await expect(picker).toHaveValue("Erdgeschoss");

    await picker.selectOption("Obergeschoss");

    await expect.poll(() => entityState(ha, MAP_SELECT)).toBe("Obergeschoss");
    await expect(picker).toHaveValue("Obergeschoss");
    // The shown map image is not asserted here: the template entities belong to no device, so there
    // is no second image per map and the name rule for the image (AC-31) does not apply. AC-31 is
    // covered by the component tests.
  });

  test("AC-29 lock: while cleaning the map select is disabled and a hint explains why", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("karten");
    const card = haPage.locator(cardConfig.element).first();
    const picker = card.getByRole("combobox", { name: /Karte/ });
    await expect(picker).toBeEnabled();

    await setRobert(ha, "cleaning");

    await expect(picker).toBeDisabled();
    await expect(card).toContainText(/Reinigung/);
    await setRobert(ha, "docked");
    await expect(picker).toBeEnabled();
  });

  test("AC-30 current room: the card shows the room name and hides the area when it is unknown", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("karten");
    const card = haPage.locator(cardConfig.element).first();
    await expect(card).toContainText(/Aktueller Raum/);
    await expect(card).toContainText("Küche");

    await chooseSource(ha, ROOM_SOURCE, "Wohnzimmer");
    await expect(card).toContainText("Wohnzimmer");

    await chooseSource(ha, ROOM_SOURCE, "unknown");
    await expect(card).not.toContainText(/Aktueller Raum/);
  });
});

// AC-92 to AC-95, AC-100: map crop. The second card of the dashboard shows `image.robert_karte_rand`
// (www/robert-map-margin.svg, 400x800): opaque core of 120x400 at (140, 200), the rest transparent,
// plus two thin spurs (right: 15x2 at (260, 400); down: 1x40 at (200, 600)) that the crop must ignore
// (AC-102 to AC-109). CONTENT below is therefore the core, not the bounding box with the spurs.
// The crop stretches the img inside `.map`, so the content rectangle is derived from the img bounding
// box with these known fractions and compared with the frame (`.map`) bounding box.

const MARGIN_IMAGE = "image.robert_karte_rand";
const MARGIN_SRC = /\/api\/image_proxy\/image\.robert_karte_rand/;
const CONTENT = { x: 140 / 400, y: 200 / 800, w: 120 / 400, h: 400 / 800 };
const MOBILE_HEIGHT = 844;

type Box = { x: number; y: number; width: number; height: number };

interface CropMeasure {
  frame: Box;
  img: Box;
  content: Box;
  fill: number;
}

function marginCard(page: Page, element: string) {
  return page.locator(element).nth(1);
}

async function measureCrop(page: Page, element: string): Promise<CropMeasure | null> {
  const card = marginCard(page, element);
  const frame = await card.locator(".map").boundingBox();
  const img = await card.locator(".map img").boundingBox();
  if (!frame || !img) return null;
  const content = {
    x: img.x + img.width * CONTENT.x,
    y: img.y + img.height * CONTENT.y,
    width: img.width * CONTENT.w,
    height: img.height * CONTENT.h,
  };
  return {
    frame,
    img,
    content,
    fill: Math.max(content.width / frame.width, content.height / frame.height),
  };
}

/** Waits until the crop is applied (the content fills the frame in the limiting axis) and returns it. */
async function cropped(page: Page, element: string): Promise<CropMeasure> {
  await expect
    .poll(async () => (await measureCrop(page, element))?.fill ?? 0, {
      message: "the crop must enlarge the content inside the frame",
    })
    .toBeGreaterThan(0.85);
  const measured = await measureCrop(page, element);
  if (!measured) throw new Error("map frame or image not found");
  return measured;
}

test.describe("map crop", () => {
  test.beforeEach(async ({ ha }) => {
    // The template configuration is loaded through the HA API (the container keeps running).
    await ha.rest("POST", "/api/services/template/reload", {});
    await expect
      .poll(async () => (await ha.rest("GET", `/api/states/${MARGIN_IMAGE}`)).status)
      .toBe(200);
  });

  test("AC-92/94 fill: the content fills the frame in the limiting axis, fully inside, undistorted and centered", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await haPage.setViewportSize({ width: 600, height: 900 });
    await openView("karten");
    await marginCard(haPage, cardConfig.element).scrollIntoViewIfNeeded();

    const { frame, img, content, fill } = await cropped(haPage, cardConfig.element);

    expect(fill).toBeGreaterThanOrEqual(0.85);
    const tolerance = 1.5;
    expect(content.x).toBeGreaterThanOrEqual(frame.x - tolerance);
    expect(content.y).toBeGreaterThanOrEqual(frame.y - tolerance);
    expect(content.x + content.width).toBeLessThanOrEqual(frame.x + frame.width + tolerance);
    expect(content.y + content.height).toBeLessThanOrEqual(frame.y + frame.height + tolerance);
    // Undistorted: the shown image keeps the ratio 400:800 of the file.
    expect(img.width / img.height).toBeCloseTo(0.5, 2);
    // Centered: the content center is the frame center.
    expect(content.x + content.width / 2).toBeCloseTo(frame.x + frame.width / 2, -0.5);
    expect(content.y + content.height / 2).toBeCloseTo(frame.y + frame.height / 2, -0.5);
  });

  test("AC-102/105/109 spurs: the crop ends at the core, both spurs lie outside the visible frame", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await haPage.setViewportSize({ width: 600, height: 900 });
    await openView("karten");
    await marginCard(haPage, cardConfig.element).scrollIntoViewIfNeeded();

    const { frame, img, content, fill } = await cropped(haPage, cardConfig.element);

    // Same fill, undistortion and centering as without spurs (core 120x400, not 135x440).
    expect(fill).toBeGreaterThanOrEqual(0.85);
    expect(img.width / img.height).toBeCloseTo(0.5, 2);
    expect(content.x + content.width / 2).toBeCloseTo(frame.x + frame.width / 2, -0.5);
    expect(content.y + content.height / 2).toBeCloseTo(frame.y + frame.height / 2, -0.5);

    // The core ratio 0.3 is below the lower limit 1/2 (AC-94): the frame is as wide as the card with
    // empty space left and right, so only the vertical axis separates core and content with spurs.
    // The bottom spur ends at y = 640 in the file; the frame ends at core bottom 600 + margin 16 = 616.
    const scale = img.width / 400;
    const bottomSpurEnd = img.y + 640 * scale;
    expect(bottomSpurEnd).toBeGreaterThan(frame.y + frame.height + 1);

    // The frame reaches beyond the core by less than the spur length (40 px down).
    const bottomGap = frame.y + frame.height - (content.y + content.height);
    expect(bottomGap).toBeLessThan(30 * scale);
  });

  test("AC-102/105 spurs: the frame height follows the core plus margin, not the content with spurs", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await haPage.setViewportSize({ width: 600, height: 900 });
    await openView("karten");
    await marginCard(haPage, cardConfig.element).scrollIntoViewIfNeeded();

    const { frame, img } = await cropped(haPage, cardConfig.element);

    // Frame height = core 400 + margin 2 x 16 = 432 file units; with the spur it would be 472.
    // (The width is not measured: the ratio limit 1/2 of AC-94 makes the frame as wide as the card.)
    const scale = img.width / 400;
    expect(frame.height / scale).toBeGreaterThanOrEqual(400);
    expect(frame.height / scale).toBeLessThan(440);
  });

  test("AC-93/100 same image: the img element and its src stay, there is exactly one image request", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    const requests: string[] = [];
    haPage.on("request", (request) => {
      if (MARGIN_SRC.test(request.url())) requests.push(request.url());
    });
    await openView("karten");
    const image = marginCard(haPage, cardConfig.element).locator(".map img");
    await expect(image).toHaveAttribute("src", MARGIN_SRC);
    const handle = await image.elementHandle();
    const srcBefore = await image.getAttribute("src");

    await cropped(haPage, cardConfig.element);

    expect(await handle?.evaluate((el) => el.isConnected)).toBe(true);
    expect(await image.getAttribute("src")).toBe(srcBefore);
    expect(srcBefore, "the card must not replace the source by a derived image").not.toMatch(
      /^(blob|data):/,
    );
    // The image is requested by the browser for the img; a canvas read must not fetch it again.
    expect(requests).toHaveLength(1);
  });

  test("AC-95 mobile: below 800 px the frame is at most 60 % of the viewport height and shows the whole content", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await haPage.setViewportSize({ width: 390, height: MOBILE_HEIGHT });
    await openView("karten");
    await marginCard(haPage, cardConfig.element).scrollIntoViewIfNeeded();

    const { frame, content } = await cropped(haPage, cardConfig.element);

    const limit = 0.6 * MOBILE_HEIGHT;
    expect(frame.height).toBeLessThanOrEqual(limit + 1);
    // The frame at ratio 1:2 would be far higher, so the limit must really be reached.
    expect(frame.height).toBeGreaterThanOrEqual(limit - 2);
    expect(content.y).toBeGreaterThanOrEqual(frame.y - 1.5);
    expect(content.y + content.height).toBeLessThanOrEqual(frame.y + frame.height + 1.5);
  });

  test("AC-95 wide: from 800 px card width the frame stays at most 360 px high", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await haPage.setViewportSize({ width: 1500, height: 900 });
    await openView("karten");
    await marginCard(haPage, cardConfig.element).scrollIntoViewIfNeeded();
    // The sections view caps its section at four columns (about 500 px) whatever the viewport, so the
    // grid item of the card is widened directly; the card then really sees a width above 800 px.
    await marginCard(haPage, cardConfig.element).evaluate((host) => {
      const item = host.closest("hui-card")?.parentElement;
      if (item) item.style.width = "900px";
    });
    await expect
      .poll(async () => (await marginCard(haPage, cardConfig.element).boundingBox())?.width ?? 0)
      .toBeGreaterThanOrEqual(800);

    const { frame, content } = await cropped(haPage, cardConfig.element);

    // The wide viewport must really produce a wide card, else the 360 px limit is not tested.
    expect(
      (await marginCard(haPage, cardConfig.element).locator("ha-card").boundingBox())?.width ?? 0,
    ).toBeGreaterThanOrEqual(800);
    expect(frame.height).toBeLessThanOrEqual(361);
    expect(frame.height).toBeGreaterThanOrEqual(359);
    expect(content.y).toBeGreaterThanOrEqual(frame.y - 1.5);
    expect(content.y + content.height).toBeLessThanOrEqual(frame.y + frame.height + 1.5);
  });
});

// AC-88 / review of increment 3: after a configuration error a valid configuration starts with the
// loading state, not directly with "Nicht verfügbar".

test("AC-88 loading reset: a valid configuration after a configuration error shows loading first", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  await expect(haPage.locator(cardConfig.element).first()).toBeVisible();

  const text = await haPage.evaluate(async (element) => {
    const root = document.querySelector("home-assistant") as unknown as {
      hass: { states: Record<string, unknown> };
    };
    const card = document.createElement(element) as HTMLElement & {
      setConfig(config: unknown): void;
      hass?: unknown;
      updateComplete: Promise<boolean>;
    };
    try {
      card.setConfig({ type: `custom:${element}` });
    } catch {
      // expected: entity is missing
    }
    card.setConfig({ type: `custom:${element}`, entity: "vacuum.robert" });
    card.hass = { ...root.hass, states: {} };
    document.body.append(card);
    await card.updateComplete;
    const content = card.shadowRoot?.textContent ?? "";
    card.remove();
    return content;
  }, cardConfig.element);

  expect(text).toContain("Lädt");
  expect(text).not.toContain("Nicht verfügbar");
});
