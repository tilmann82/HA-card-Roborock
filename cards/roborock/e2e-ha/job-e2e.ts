import { expect, type test } from "@factory/ha-e2e";

// Shared helpers of the v0.4.3 job specs (run-mode-v043.spec.ts, last-job-v043.spec.ts): mock instance
// setup, card mounting in a host of a given width, a test double for the history of the frontend,
// geometry and contrast measurements. Invented data only (mock integration `roborock_mock`).

export const VACUUM = "vacuum.ruby";
export const ROOM_SENSOR = "sensor.robert_raum";
export const JOB_HELPER = "input_text.robert_auftrag";
export const MAP_SOURCE = "input_select.robert_kartenauswahl";
export const ROOM_SOURCE = "input_select.robert_raum_auswahl";
export const END_HELPER = "input_text.robert_reinigungsende";
export const MODE_SELECT = "select.ruby_reinigungsmodus";
export const MOP_INTENSITY_SELECT = "select.ruby_wisch_intensitat";

export type Page = Parameters<Parameters<typeof test>[2]>[0]["haPage"];
export type Ha = Parameters<Parameters<typeof test>[2]>[0]["ha"];
export type Locator = ReturnType<Page["locator"]>;

export const HOST = "#rc-e2e-host";
const VIEWPORT = { width: 1200, height: 900 } as const;

export async function call(ha: Ha, service: string, data: Record<string, unknown>): Promise<void> {
  await ha.rest("POST", `/api/services/${service}`, data);
}

export async function stateOf(
  ha: Ha,
  id: string,
): Promise<{ state: string; attributes: Record<string, unknown> }> {
  return (await ha.rest("GET", `/api/states/${id}`)).body as {
    state: string;
    attributes: Record<string, unknown>;
  };
}

/** Sets a select option or the fan speed of the mock vacuum without counting a service call. */
export async function setMockValue(ha: Ha, entity_id: string, value: string): Promise<void> {
  await call(ha, "roborock_mock/set_value", { entity_id, value });
}

/** The mock vacuum and the entities of the card must exist (integration loaded, YAML read). */
export async function waitForMock(ha: Ha): Promise<void> {
  for (const id of [
    VACUUM,
    MODE_SELECT,
    MOP_INTENSITY_SELECT,
    "select.robert_kartenwahl",
    "image.robert_karte",
  ]) {
    await expect
      .poll(async () => (await ha.rest("GET", `/api/states/${id}`)).status, {
        message: `${id} is missing: is the roborock_mock integration loaded and configuration.yaml read (restart the test instance)?`,
      })
      .toBe(200);
  }
}

/** Recorded states of the entity in the last ten minutes (the recorder commits in batches). */
export async function recordedStates(ha: Ha, id: string): Promise<string[]> {
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { body } = await ha.rest(
    "GET",
    `/api/history/period/${since}?filter_entity_id=${id}&minimal_response&no_attributes`,
  );
  return ((body as { state: string }[][])[0] ?? []).map((row) => row.state);
}

/** Robot docked, no job, map "Erdgeschoss", mode values at their defaults. */
export async function resetMock(ha: Ha): Promise<void> {
  await call(ha, "recorder/purge_entities", {
    entity_id: [VACUUM, ROOM_SENSOR, MODE_SELECT, MOP_INTENSITY_SELECT],
    keep_days: 0,
  });
  await call(ha, "roborock_mock/set_state", { state: "idle" });
  await call(ha, "roborock_mock/reset", {});
  await call(ha, "input_text/set_value", { entity_id: JOB_HELPER, value: "" });
  await call(ha, "input_text/set_value", { entity_id: END_HELPER, value: "" });
  await call(ha, "input_select/select_option", { entity_id: MAP_SOURCE, option: "Erdgeschoss" });
  await call(ha, "input_select/select_option", { entity_id: ROOM_SOURCE, option: "Flur" });
  await call(ha, "input_select/select_option", { entity_id: ROOM_SOURCE, option: "unknown" });
}

/** One state of an entity and the second (HA server clock) it began. */
export interface MockRow {
  state: string;
  at: number;
}

/**
 * Test double for the state history of the frontend. With `rows`, the listed entities get this history
 * (oldest row first) and their last row becomes their current state in the `hass` handed to the card;
 * entities that do not exist on the instance (e.g. a status sensor) are added. Without `rows` the
 * request goes to the instance after the gate. `hold` keeps the answer back until
 * `releaseHistory()` (measures the loading state).
 */
export interface MockHistory {
  rows?: Record<string, MockRow[]>;
  hold?: boolean;
}

export interface MountOptions {
  config: Record<string, unknown>;
  width: number;
  history?: MockHistory;
  /** The vacuum is unknown to the card, as before the first state arrives (skeleton of the card). */
  loading?: boolean;
}

/**
 * ha-card has a 1 px border on each side, and container queries measure the content box: the
 * container of the card is 2 px narrower than the host. Thresholds of the card (e.g. 320 px, AC-307)
 * refer to the container, so a test of such a threshold mounts the host 2 px wider.
 */
export const BORDER_PX = 2;

/** Host width that gives the card the given container width. */
export const hostFor = (container: number): number => container + BORDER_PX;

interface HassLike {
  states: Record<string, Record<string, unknown> | undefined>;
  entities?: Record<string, Record<string, unknown> | undefined>;
  callWS?: (message: Record<string, unknown>) => Promise<unknown>;
  [key: string]: unknown;
}

/**
 * Puts a card with the real `hass` of the HA frontend (optionally with the history double) on top of
 * the opened view, in a host whose width is the container width. Every `hass` the frontend sets is
 * forwarded. Calling it again replaces the card.
 */
export async function mountCard(page: Page, element: string, options: MountOptions) {
  await page.waitForFunction((id) => {
    const root = document.querySelector("home-assistant") as unknown as {
      hass?: { states?: Record<string, unknown> };
    } | null;
    return Boolean(root?.hass?.states?.[id]);
  }, VACUUM);
  await page.setViewportSize(VIEWPORT);
  await page.evaluate(
    ({ tag, config, width, history, loading, vacuum }) => {
      document.querySelector("#rc-e2e-host")?.remove();
      const root = document.querySelector("home-assistant") as unknown as { hass: HassLike };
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
      const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
      let release: () => void = () => undefined;
      const gate = history?.hold
        ? new Promise<void>((resolve) => {
            release = resolve;
          })
        : Promise.resolve();
      (window as unknown as { __rcReleaseHistory: () => void }).__rcReleaseHistory = () =>
        release();

      const adapt = (real: HassLike): HassLike => {
        if (!history && !loading) return real;
        const states = { ...real.states };
        // The card accepts an entity override only for an entity of the registry (`hass.entities`), so an
        // entity that exists only in the double needs a registry entry as well.
        const entities = { ...real.entities };
        const rows = history?.rows;
        for (const [id, list] of Object.entries(rows ?? {})) {
          const last = list.at(-1);
          if (!last) continue;
          if (!entities[id]) {
            entities[id] = {
              entity_id: id,
              name: null,
              device_id: null,
              platform: "e2e_double",
              translation_key: null,
            };
          }
          states[id] = {
            entity_id: id,
            attributes: {},
            context: { id: "", parent_id: null, user_id: null },
            ...states[id],
            state: last.state,
            last_changed: iso(last.at),
            last_updated: iso(last.at),
          };
        }
        if (loading) delete states[vacuum];
        const callWS = history
          ? async (message: Record<string, unknown>): Promise<unknown> => {
              if (message.type !== "history/history_during_period") return real.callWS?.(message);
              await gate;
              if (!rows) return real.callWS?.(message);
              const start = Date.parse(String(message.start_time)) / 1000;
              const answer: Record<string, unknown[]> = {};
              for (const id of message.entity_ids as string[]) {
                const list = rows[id] ?? [];
                const before = list.filter((row) => row.at < start).at(-1);
                const kept = list
                  .filter((row) => row.at >= start)
                  .map((row) => ({ state: row.state, at: row.at }));
                if (before) kept.unshift({ state: before.state, at: start });
                answer[id] = kept.map((row) =>
                  message.minimal_response
                    ? { s: row.state, lu: row.at }
                    : { s: row.state, a: states[id]?.attributes ?? {}, lu: row.at },
                );
              }
              return answer;
            }
          : real.callWS;
        return { ...real, states, entities, callWS };
      };

      const card = document.createElement(tag) as HTMLElement & {
        setConfig(config: unknown): void;
        hass?: unknown;
      };
      card.setConfig({ type: `custom:${tag}`, ...config });
      card.hass = adapt(root.hass);
      host.append(card);
      document.body.append(host);
      // Forward every `hass` the frontend sets (no polling: two quick state changes must both arrive).
      let proto: object | null = Object.getPrototypeOf(root);
      let accessor: PropertyDescriptor | undefined;
      while (proto && !accessor) {
        accessor = Object.getOwnPropertyDescriptor(proto, "hass");
        proto = Object.getPrototypeOf(proto);
      }
      const { get, set } = accessor ?? {};
      if (!get || !set) throw new Error("home-assistant has no hass accessor to follow");
      Object.defineProperty(root, "hass", {
        configurable: true,
        get() {
          return get.call(this);
        },
        set(value: unknown) {
          set.call(this, value);
          card.hass = adapt(value as HassLike);
        },
      });
    },
    {
      tag: element,
      config: options.config,
      width: options.width,
      history: options.history ?? null,
      loading: options.loading === true,
      vacuum: VACUUM,
    },
  );
  const card = page.locator(`${HOST} ${element}`);
  await waitForCardWidth(card, options.width);
  return card;
}

export async function waitForCardWidth(card: Locator, width: number): Promise<void> {
  await expect
    .poll(() =>
      card
        .locator("ha-card")
        .evaluate((el, target) => Math.abs(el.getBoundingClientRect().width - target) <= 1, width),
    )
    .toBe(true);
}

/** Changes the container width of the mounted card (no reload). */
export async function setWidth(page: Page, card: Locator, width: number): Promise<void> {
  await page.evaluate((px) => {
    const host = document.getElementById("rc-e2e-host");
    if (host) host.style.width = `${px}px`;
  }, width);
  await waitForCardWidth(card, width);
}

/** Lets the held history answer through (see `MockHistory.hold`). */
export async function releaseHistory(page: Page): Promise<void> {
  await page.evaluate(() =>
    (window as unknown as { __rcReleaseHistory?: () => void }).__rcReleaseHistory?.(),
  );
}

/** Resume window of v0.4.3 (ADR 0010): a `docked` ends the run only this long afterwards (AC-321, AC-335). */
const RESUME_WINDOW_MS = 360_000;

const clocked = new WeakSet<Page>();

/**
 * Installs the fake browser clock once per page (time keeps running). Call it before the robot docks:
 * only timers created after the installation can be fast-forwarded.
 */
export async function installClock(card: Locator): Promise<void> {
  const page = card.page();
  if (clocked.has(page)) return;
  clocked.add(page);
  await page.clock.install();
}

/**
 * Lets the resume window of the run pass in the browser (a real instance cannot wait 360 s and the mock
 * has no status sensor for the fast end via `returning_home`, AC-342). Needs `installClock` before the
 * docking. Jumps ahead repeatedly until `ended` is visible: the first jump may come before the card has
 * seen the `docked` and set its timer, and the card corrects for a browser clock ahead of the server, so
 * the timer of the card lies one window after the jump.
 */
export async function letResumeWindowPass(card: Locator, ended: Locator): Promise<void> {
  const page = card.page();
  await expect(async () => {
    await page.clock.fastForward(RESUME_WINDOW_MS + 10_000);
    await expect(ended).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
}

/** Reloads the page and mounts the card again (a second device or a reopened dashboard). */
export async function reloadAndMount(
  page: Page,
  element: string,
  options: MountOptions,
): Promise<Locator> {
  await page.reload();
  await page.locator("#ha-launch-screen").waitFor({ state: "hidden" });
  return mountCard(page, element, options);
}

/** Marks the card element so that a later check proves it was not replaced (no reload). */
export async function markCard(card: Locator): Promise<void> {
  await card.evaluate((el) => {
    (el as unknown as { __rcMarker: boolean }).__rcMarker = true;
  });
}

export async function isMarked(card: Locator): Promise<boolean> {
  return card.evaluate((el) => (el as unknown as { __rcMarker?: boolean }).__rcMarker === true);
}

/** Height of the element once two measurements 300 ms apart agree. */
export async function stableHeight(target: Locator): Promise<number> {
  let previous = Number.NaN;
  let current = Number.NaN;
  await expect
    .poll(
      async () => {
        previous = current;
        current = (await target.boundingBox())?.height ?? Number.NaN;
        return Number.isFinite(current) && current === previous;
      },
      { timeout: 15_000, intervals: [300] },
    )
    .toBe(true);
  return current;
}

export async function overflowsX(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const host = document.getElementById("rc-e2e-host");
    return host ? host.scrollWidth > host.clientWidth : true;
  });
}

/** Prints a measurement to the test log and keeps it in the report (annotation and attachment). */
export async function report(
  info: ReturnType<typeof test.info>,
  name: string,
  lines: string[],
): Promise<void> {
  const text = lines.join("\n");
  console.log(`[measurement] ${name}\n${text}`);
  info.annotations.push({ type: "measurement", description: `${name}: ${lines.join("; ")}` });
  await info.attach(name, { body: text, contentType: "text/plain" });
}

/** WCAG contrast ratio of the text color of the element against its composited background. */
export async function contrastOf(target: Locator): Promise<number> {
  return target.evaluate((el) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("no canvas context");
    type Rgba = [number, number, number, number];
    const parse = (css: string): Rgba => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = "#000000";
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const layers: Rgba[] = [];
    let node: Element | null = el;
    while (node) {
      const background = parse(getComputedStyle(node).backgroundColor);
      if (background[3] > 0) layers.push(background);
      if (background[3] >= 1) break;
      const root = node.getRootNode();
      node = node.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
    }
    let base: [number, number, number] = [255, 255, 255];
    for (const [r, g, b, a] of layers.reverse()) {
      base = [r * a + base[0] * (1 - a), g * a + base[1] * (1 - a), b * a + base[2] * (1 - a)];
    }
    const [fr, fg, fb, fa] = parse(getComputedStyle(el).color);
    const text: [number, number, number] = [
      fr * fa + base[0] * (1 - fa),
      fg * fa + base[1] * (1 - fa),
      fb * fa + base[2] * (1 - fa),
    ];
    const luminance = ([r, g, b]: [number, number, number]) => {
      const channel = (value: number) => {
        const s = value / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const [light, dark] = [luminance(text), luminance(base)].sort((a, b) => b - a);
    return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
  });
}

/** True when neither the element nor a descendant animates or transitions (prefers-reduced-motion). */
export async function hasNoMotion(target: Locator): Promise<boolean> {
  return target.evaluate((el) => {
    const seconds = (list: string) => list.split(",").map((part) => Number.parseFloat(part));
    return [el, ...el.querySelectorAll("*")].every((node) => {
      const style = getComputedStyle(node);
      const animated =
        style.animationName !== "none" && seconds(style.animationDuration).some((s) => s > 0.011);
      const transitioned = seconds(style.transitionDuration).some((s) => s > 0.011);
      return !animated && !transitioned;
    });
  });
}

// --- Geometry baseline of the v0.4.1 / v0.4.2 layout (same measurement as layout-baseline-v041.spec.ts) ---

export const BASELINE_WIDTHS = [320, 600, 1000] as const;
const TOLERANCE_PX = 1;

/** Main elements of the card, by classes that exist since v0.4.1. */
const ELEMENTS = {
  card: "ha-card",
  view: "section.view",
  map: ".map",
  mapImage: ".map img",
  header: ".status-header",
  progress: ".progress",
  banner: ".error-banner",
  job: "section.job",
  controls: ".controls",
  rooms: "section.rooms",
  settingsToggle: ".rooms-settings-toggle",
  dock: "section.dock",
} as const;
export type ElementName = keyof typeof ELEMENTS;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Measurement {
  boxes: Record<ElementName, Box | null>;
  order: ElementName[];
  overflowsX: boolean;
}
export type Baseline = Record<string, Measurement>;

const round = (value: number): number => Math.round(value);

export async function measure(page: Page, card: Locator): Promise<Measurement> {
  const host = await page.locator(HOST).boundingBox();
  if (!host) throw new Error("e2e host not found");
  const boxes = {} as Record<ElementName, Box | null>;
  for (const [name, selector] of Object.entries(ELEMENTS) as Array<[ElementName, string]>) {
    const target = card.locator(selector).first();
    const box = (await target.count()) > 0 ? await target.boundingBox() : null;
    boxes[name] = box
      ? {
          x: round(box.x - host.x),
          y: round(box.y - host.y),
          width: round(box.width),
          height: round(box.height),
        }
      : null;
  }
  const order = (Object.keys(boxes) as ElementName[])
    .filter((name) => boxes[name] !== null && name !== "card" && name !== "view")
    .sort((a, b) => {
      const [boxA, boxB] = [boxes[a], boxes[b]] as [Box, Box];
      return boxA.y - boxB.y || boxA.x - boxB.x;
    });
  return { boxes, order, overflowsX: await overflowsX(page) };
}

/** Waits until the layout no longer changes (image loaded, crop and frame ratio applied). */
export async function stableMeasurement(page: Page, card: Locator): Promise<Measurement> {
  let previous = JSON.stringify(await measure(page, card));
  let current = previous;
  await expect
    .poll(
      async () => {
        previous = current;
        current = JSON.stringify(await measure(page, card));
        return current === previous;
      },
      { timeout: 15_000, intervals: [400] },
    )
    .toBe(true);
  return JSON.parse(current) as Measurement;
}

/**
 * Measures the card at 320, 600 and 1000 px host width (the host is resized, no reload); `widths` are
 * host widths too (use `hostFor` for container widths) and the result is keyed by them.
 */
export async function measureAll(
  page: Page,
  card: Locator,
  widths: readonly number[] = BASELINE_WIDTHS,
): Promise<Baseline> {
  const result: Baseline = {};
  for (const width of widths) {
    await setWidth(page, card, width);
    const image = card.locator(".map img").first();
    if ((await image.count()) > 0) {
      await expect
        .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth), {
          timeout: 15_000,
        })
        .toBeGreaterThan(0);
    }
    result[String(width)] = await stableMeasurement(page, card);
  }
  return result;
}

const closeTo = (actual: number, expected: number): boolean =>
  Math.abs(actual - expected) <= TOLERANCE_PX;

/** Differences of a measurement to the baseline, one line each (empty: the same geometry). */
export function differences(actual: Measurement, expected: Measurement): string[] {
  const found: string[] = [];
  if (actual.overflowsX) found.push("scrolls sideways");
  if (actual.order.join(",") !== expected.order.join(",")) {
    found.push(`order ${actual.order.join(",")} instead of ${expected.order.join(",")}`);
  }
  for (const name of Object.keys(ELEMENTS) as ElementName[]) {
    const [now, before] = [actual.boxes[name], expected.boxes[name]];
    if (before === null || now === null) {
      if (before !== now) found.push(`${name}: ${now ? "rendered" : "missing"} (baseline differs)`);
      continue;
    }
    for (const key of ["x", "y", "width", "height"] as const) {
      if (!closeTo(now[key], before[key])) {
        found.push(`${name}.${key}: ${now[key]} instead of ${before[key]}`);
      }
    }
  }
  return found;
}

/** Waits until the live `hass` of the frontend holds the vacuum in (or not in) the given states. */
export async function waitForVacuumState(
  page: Page,
  expected: { in?: string[]; notIn?: string[] },
): Promise<void> {
  await page.waitForFunction(
    ({ id, want }) => {
      const root = document.querySelector("home-assistant") as unknown as {
        hass?: { states?: Record<string, { state?: string } | undefined> };
      } | null;
      const state = root?.hass?.states?.[id]?.state;
      if (state === undefined) return false;
      return want.in ? want.in.includes(state) : !(want.notIn ?? []).includes(state);
    },
    { id: VACUUM, want: expected },
  );
}
