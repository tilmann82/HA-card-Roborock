import { statSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import type { ColorScheme } from "./appearance-matrix";

// Layer helpers for the appearance checks AC-31 to AC-35 and AC-43 (ADR 0003, increment 8).
// The functions passed to `page.evaluate` (`read*`, `isLaunchScreenVisible`, `settleFocusedCard`)
// run in the browser and must not reference anything from this module. The rest is pure and is
// covered by harness/appearance.spec.ts.

export type { ColorScheme };
export type Rgb = [number, number, number];

export interface AxeResultLike {
  violations: { id: string; nodes: { target: unknown }[] }[];
  incomplete: { id: string; nodes: { target: unknown }[] }[];
  passes: { nodes: unknown[] }[];
}

export interface FocusState {
  focusVisible: boolean;
  insideClip: boolean;
  edge: { left: Rgb; right: Rgb; top: Rgb; bottom: Rgb };
  ring: Rgb;
  background: Rgb;
}

export interface CardLayout {
  hostOverflows: boolean;
  cardOverflows: boolean;
  valueOverflows: boolean;
  titleInside: boolean;
  valueInside: boolean;
  valueWidth: number;
}

interface FocusedCard {
  focusVisible: boolean;
  insideClip: boolean;
  ring: string;
  background: string;
  rect: { x: number; y: number; width: number; height: number };
}

export { CARD_WIDTHS, COLOR_SCHEMES } from "./appearance-matrix";

const MIN_RING_CONTRAST = 3;
const MIN_LUMINANCE_GAP = 0.2;
const WIDTH_TOLERANCE = 0.1;
const MIN_VIEWPORT = 100;
const MAX_CALIBRATION_STEPS = 6;
const MAX_TABS = 80;
const WIDE_VIEWPORT_START = 1000;
const VIEWPORT_HEIGHT = 800;
const LAUNCH_SCREEN_TIMEOUT_MS = 15_000;
const LAUNCH_SCREEN_POLL_MS = 200;
const FOCUS_SKIP_REASON = "Karte hat kein fokussierbares Element";

// Color helpers (WCAG 2.1)

function parseRgb(value: string): Rgb {
  const match = value.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
  if (!match) throw new Error(`Keine rgb-Farbe: ${value}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function parseAlpha(value: string): number {
  parseRgb(value);
  const match = value.match(/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*([\d.]+)\s*\)/);
  return match ? Number(match[1]) : 1;
}

function linearize(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]: Rgb): number {
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// Pure decision logic

/** AC-43: reason to skip the focus check, `undefined` when the card is marked as focusable. */
export function focusSkipReason(config: { focusable: boolean }): string | undefined {
  return config.focusable ? undefined : FOCUS_SKIP_REASON;
}

export function uniqueHostChains(chains: string[][], element: string): string[][] {
  const seen = new Set<string>();
  const unique: string[][] = [];
  for (const chain of chains) {
    const key = chain.join(" > ");
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(chain);
  }
  if (unique.length === 0) {
    throw new Error(`Auf der Seite gibt es keine ${element}, die Prüfung wäre leer.`);
  }
  return unique;
}

/** Axe scope for a chain of shadow hosts; a chain without a host is a plain selector. */
export function axeInclude(
  chain: string[],
): string | { fromShadowDom: [string, string, ...string[]] } {
  const [first, second, ...rest] = chain;
  if (first === undefined) throw new Error("Eine leere Host-Kette lässt sich nicht prüfen.");
  if (second === undefined) return first;
  return { fromShadowDom: [first, second, ...rest] };
}

export function assertNoContrastViolations(results: AxeResultLike, scope: string): void {
  if (results.violations.length > 0) {
    const lines = results.violations.map((v) => `${v.id} (${v.nodes.length} Knoten)`);
    throw new Error(`Kontrastverstoß (${scope}): ${lines.join(", ")}.`);
  }
  // `incomplete` = axe could not compute the contrast (background image, overlay): no evidence.
  const undecided = results.incomplete
    .filter((rule) => rule.id === "color-contrast")
    .flatMap((rule) => rule.nodes.map((node) => `${rule.id} ${JSON.stringify(node.target)}`));
  if (undecided.length > 0) {
    throw new Error(
      `Kontrast nicht entscheidbar (${scope}): axe meldet incomplete für ${undecided.join(", ")}.`,
    );
  }
  const checked = results.passes.reduce((sum, rule) => sum + rule.nodes.length, 0);
  if (checked === 0) {
    throw new Error(`Die Kontrastprüfung (${scope}) hat 0 Knoten geprüft: kein Nachweis.`);
  }
}

export function assertDarkerThan(dark: string, light: string): void {
  for (const [name, value] of [
    ["dunklen", dark],
    ["hellen", light],
  ] as const) {
    if (parseAlpha(value) < 1) {
      throw new Error(
        `Der Kartenhintergrund im ${name} Modus (${value}) ist nicht deckend (transparent, alpha < 1): der Luminanzvergleich wäre wertlos.`,
      );
    }
  }
  const darkLuminance = luminance(parseRgb(dark));
  const lightLuminance = luminance(parseRgb(light));
  if (darkLuminance >= lightLuminance) {
    throw new Error(
      `Der Kartenhintergrund im dunklen Modus (${dark}) ist nicht dunkler als im hellen (${light}): HA wendet das dunkle Theme nicht an.`,
    );
  }
  const gap = lightLuminance - darkLuminance;
  if (gap < MIN_LUMINANCE_GAP) {
    throw new Error(
      `Der Luminanz-Abstand der Kartenhintergründe (${dark} gegen ${light}) beträgt nur ${gap.toFixed(3)}, verlangt sind ${MIN_LUMINANCE_GAP}: kein echter Themenwechsel.`,
    );
  }
}

export async function pressTabUntil<T>(options: {
  press: () => Promise<void>;
  read: () => Promise<T>;
  isTarget: (value: T) => boolean;
  /** Names the last focused element in the error message; defaults to its JSON form. */
  describe?: (value: T) => string;
  max: number;
}): Promise<number> {
  const { press, read, isTarget, describe = (value) => JSON.stringify(value), max } = options;
  let last = await read();
  for (let presses = 0; presses < max; presses += 1) {
    if (isTarget(last)) return presses;
    await press();
    last = await read();
  }
  if (isTarget(last)) return max;
  throw new Error(
    `Nach ${max} Tab-Tasten hatte die Zielkarte den Fokus nicht (zuletzt: ${describe(last)}).`,
  );
}

export function assertFocusIndicator(state: FocusState): void {
  if (!state.focusVisible) {
    throw new Error(
      "Die Karte passt nicht auf :focus-visible, obwohl sie per Tastatur fokussiert wurde.",
    );
  }
  if (!state.insideClip) {
    throw new Error(
      "Ein übergeordnetes Element schneidet die Karte ab (clip): Fokusring nicht sichtbar.",
    );
  }
  for (const side of ["left", "right", "top", "bottom"] as const) {
    if (state.edge[side].join(",") !== state.ring.join(",")) {
      throw new Error(
        `Fokusring am Rand ${side} nicht gemalt: Pixel rgb(${state.edge[side].join(", ")}), erwartet rgb(${state.ring.join(", ")}).`,
      );
    }
  }
  const ratio = contrastRatio(state.ring, state.background);
  if (ratio < MIN_RING_CONTRAST) {
    throw new Error(
      `Fokusring hat ${ratio.toFixed(2)}:1 Kontrast zum Kartenhintergrund, verlangt sind 3:1.`,
    );
  }
}

export function assertCardFits(layout: CardLayout, label: string): void {
  const problems: string[] = [];
  for (const key of ["hostOverflows", "cardOverflows", "valueOverflows"] as const) {
    if (layout[key]) problems.push(key);
  }
  for (const key of ["titleInside", "valueInside"] as const) {
    if (!layout[key]) problems.push(`${key} ist false`);
  }
  if (!(layout.valueWidth > 0)) problems.push("der Wert (value) hat keine Breite");
  if (problems.length > 0) {
    throw new Error(`Layout bei ${label}: ${problems.join(", ")}.`);
  }
}

/** Finds the viewport width at which the card is about `target` px wide; `apply` returns the card width. */
export async function calibrateViewportWidth(options: {
  target: number;
  start: number;
  apply: (viewport: number) => Promise<number>;
}): Promise<{ viewport: number; cardWidth: number }> {
  const { target, apply } = options;
  const isClose = (width: number): boolean => Math.abs(width - target) <= target * WIDTH_TOLERANCE;
  let viewport = options.start;
  let cardWidth = await apply(viewport);
  for (let step = 0; step < MAX_CALIBRATION_STEPS && !isClose(cardWidth); step += 1) {
    viewport = Math.max(MIN_VIEWPORT, Math.round(viewport + (target - cardWidth)));
    cardWidth = await apply(viewport);
  }
  if (isClose(cardWidth)) return { viewport, cardWidth };
  throw new Error(
    `Die Kartenbreite ${target} px ließ sich nicht herstellen: zuletzt ${cardWidth} px bei Fensterbreite ${viewport} px.`,
  );
}

export function screenshotPath(scheme: ColorScheme, cardDir = process.env.HA_E2E_CARD_DIR): string {
  if (!cardDir) {
    throw new Error("Umgebungsvariable HA_E2E_CARD_DIR fehlt (Start über `pnpm test:ha`).");
  }
  const name = scheme === "light" ? "karten-hell.png" : "karten-dunkel.png";
  return join(cardDir, "ha-e2e-results", "screenshots", name);
}

/** Waits until `isVisible` returns false; otherwise throws naming `what` and the timeout. */
export async function waitUntilGone(options: {
  isVisible: () => Promise<boolean>;
  what: string;
  timeoutMs: number;
  intervalMs: number;
}): Promise<void> {
  const { isVisible, what, timeoutMs, intervalMs } = options;
  const deadline = Date.now() + timeoutMs;
  while (await isVisible()) {
    if (Date.now() >= deadline) throw new Error(`${what} ist nach ${timeoutMs} ms noch sichtbar.`);
    await new Promise<void>((resolve) => setTimeout(resolve, intervalMs));
  }
}

/** Shoots only after the overlay is gone and checks afterwards that it did not come back. */
export async function shootWithoutOverlay<T>(options: {
  isVisible: () => Promise<boolean>;
  shoot: () => Promise<T>;
  what: string;
  timeoutMs: number;
  intervalMs: number;
}): Promise<T> {
  const { isVisible, shoot, what } = options;
  await waitUntilGone(options);
  const result = await shoot();
  if (await isVisible()) {
    throw new Error(`${what} war beim Foto sichtbar: das Bild ist unbrauchbar.`);
  }
  return result;
}

// Browser functions for `page.evaluate`: self-contained, no references to this module.

/** Whether the HA loading overlay `#ha-launch-screen` (also in shadow DOM) is present and visible. */
function isLaunchScreenVisible(): boolean {
  type Root = {
    querySelector(selector: string): Element | null;
    querySelectorAll(selector: string): Iterable<Element>;
  };
  const roots: Root[] = [document];
  for (let root = roots.pop(); root; root = roots.pop()) {
    const found = root.querySelector("#ha-launch-screen");
    if (found?.isConnected) {
      const style = getComputedStyle(found);
      const box = found.getBoundingClientRect();
      const shown =
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0 &&
        box.width > 0 &&
        box.height > 0;
      if (shown) return true;
    }
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  return false;
}

/** Chain of shadow hosts (tag names, outside in) down to every card of `element`. */
function readCardHostChains(element: string): string[][] {
  const cards: Element[] = [];
  const roots: (Document | ShadowRoot)[] = [document];
  for (let root = roots.pop(); root; root = roots.pop()) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === element) cards.push(el);
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  return cards.map((card) => {
    const chain: string[] = [];
    for (
      let node: Element | undefined = card;
      node;
      node = (node.getRootNode() as ShadowRoot).host
    ) {
      chain.unshift(node.localName);
    }
    return chain;
  });
}

interface DeepActive {
  isCard: boolean;
  tag: string | null;
  label: string | null;
}

/** The deepest focused element: whether it is the `ha-card` of a card of `element`, its tag and label. */
function readDeepActive(element: string): DeepActive {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (!el) return { isCard: false, tag: null, label: null };
  const host = (el.getRootNode() as ShadowRoot).host;
  return {
    isCard: el.localName === "ha-card" && host?.localName === element,
    tag: el.localName,
    label: el.getAttribute("aria-label"),
  };
}

/** Waits until the transitions of the focused `ha-card` have finished (ring and shadow settle). */
async function settleFocusedCard(): Promise<void> {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (!el) throw new Error("Es ist kein Element fokussiert.");
  const target = el;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await Promise.all(
    target.getAnimations().map((animation) => animation.finished.catch(() => null)),
  );
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

/** State of the focused `ha-card`: focus, clipping by ancestors, colors, rectangle. */
function readFocusedCard(): FocusedCard {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (el?.localName !== "ha-card") throw new Error("Es ist keine ha-card fokussiert.");
  const rect = el.getBoundingClientRect();
  let left = 0;
  let top = 0;
  let right = window.innerWidth;
  let bottom = window.innerHeight;
  // Composed tree: slot assignment, else parent element, else host of the shadow root.
  const parentOf = (node: Element): Element | null =>
    node.assignedSlot ?? node.parentElement ?? (node.getRootNode() as ShadowRoot).host ?? null;
  for (let node = parentOf(el); node; node = parentOf(node)) {
    const style = getComputedStyle(node);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const box = node.getBoundingClientRect();
    if (style.overflowX !== "visible") {
      left = Math.max(left, box.left);
      right = Math.min(right, box.right);
    }
    if (style.overflowY !== "visible") {
      top = Math.max(top, box.top);
      bottom = Math.min(bottom, box.bottom);
    }
  }
  const slack = 0.5;
  const probe = document.createElement("span");
  probe.style.color = "var(--primary-text-color)";
  el.parentNode?.appendChild(probe);
  const ring = getComputedStyle(probe).color;
  probe.remove();
  return {
    focusVisible: el.matches(":focus-visible"),
    insideClip:
      rect.left >= left - slack &&
      rect.right <= right + slack &&
      rect.top >= top - slack &&
      rect.bottom <= bottom + slack,
    ring,
    background: getComputedStyle(el).backgroundColor,
    rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
  };
}

/** Computed background color of the first `ha-card` inside the card element. */
function readCardBackgroundInBrowser(element: string): string {
  const roots: (Document | ShadowRoot)[] = [document];
  for (let root = roots.pop(); root; root = roots.pop()) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === element) {
        const card = el.shadowRoot?.querySelector("ha-card");
        if (!card) throw new Error("Die Karte hat keine ha-card im Shadow-DOM.");
        return getComputedStyle(card).backgroundColor;
      }
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  throw new Error(`Auf der Seite gibt es keine ${element}.`);
}

/** Width in px of the `ha-card` of the first card, and its layout (overflow, position of title and value). */
function readCardLayout(element: string): { width: number; layout: CardLayout } {
  const roots: (Document | ShadowRoot)[] = [document];
  for (let root = roots.pop(); root; root = roots.pop()) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === element) {
        const host = el as HTMLElement;
        const card = host.shadowRoot?.querySelector<HTMLElement>("ha-card");
        const title = host.shadowRoot?.querySelector<HTMLElement>(".title");
        const value = host.shadowRoot?.querySelector<HTMLElement>(".value");
        if (!card || !title || !value) throw new Error("Karte ohne ha-card, Titel oder Wert.");
        const c = card.getBoundingClientRect();
        const t = title.getBoundingClientRect();
        const v = value.getBoundingClientRect();
        return {
          width: c.width,
          layout: {
            hostOverflows: host.scrollWidth > host.clientWidth,
            cardOverflows: card.scrollWidth > card.clientWidth,
            valueOverflows: value.scrollWidth > value.clientWidth,
            titleInside: t.left >= c.left && t.right <= c.right,
            valueInside: v.left >= c.left && v.right <= c.right,
            valueWidth: v.width,
          },
        };
      }
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  throw new Error(`Auf der Seite gibt es keine ${element}.`);
}

/** Reads pixels (RGB) from a PNG (Base64). */
async function readPixels(input: {
  base64: string;
  points: Record<string, number[]>;
}): Promise<Record<string, Rgb>> {
  const image = new Image();
  image.src = `data:image/png;base64,${input.base64}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Kein 2d-Kontext.");
  context.drawImage(image, 0, 0);
  const result: Record<string, Rgb> = {};
  for (const [name, [x = 0, y = 0]] of Object.entries(input.points)) {
    const [r, g, b] = context.getImageData(x, y, 1, 1).data;
    result[name] = [r ?? 0, g ?? 0, b ?? 0];
  }
  return result;
}

// Page-level helpers: they need a real browser and are covered by the standard spec in HA runs.

/** Runs axe (rule color-contrast) over all instances of the card element. */
export async function analyzeContrast(page: Page, element: string): Promise<AxeResultLike> {
  const chains = uniqueHostChains(await page.evaluate(readCardHostChains, element), element);
  // Loaded on demand: only the contrast check needs axe, listing and the other checks do not.
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  let axe = new AxeBuilder({ page }).withRules(["color-contrast"]);
  for (const chain of chains) axe = axe.include(axeInclude(chain));
  return axe.analyze();
}

/** Computed background color of the first `ha-card` inside the card element. */
export async function readCardBackground(page: Page, element: string): Promise<string> {
  return page.evaluate(readCardBackgroundInBrowser, element);
}

/** Tabs to the card, then measures focus-visible, clipping and the painted ring. */
export async function focusCardByKeyboard(page: Page, element: string): Promise<FocusState> {
  await pressTabUntil({
    press: () => page.keyboard.press("Tab"),
    read: () => page.evaluate(readDeepActive, element),
    isTarget: (value) => value.isCard,
    describe: (value) =>
      `<${value.tag ?? "kein Element"}> mit aria-label "${value.label ?? "(keins)"}"`,
    max: MAX_TABS,
  });
  await page.evaluate(settleFocusedCard);
  const focused = await page.evaluate(readFocusedCard);
  // The card box is fractional in HA: clip to whole pixels around it and probe relative to its edges.
  const { rect } = focused;
  const x = Math.floor(rect.x);
  const y = Math.floor(rect.y);
  const width = Math.ceil(rect.x + rect.width) - x;
  const height = Math.ceil(rect.y + rect.height) - y;
  const png = await page.screenshot({ clip: { x, y, width, height }, scale: "css" });
  // Middle of each side, 3 px inside the border box: inside the 4 px inset ring, below the 2 px outline.
  const midX = Math.floor(rect.x - x + rect.width / 2);
  const midY = Math.floor(rect.y - y + rect.height / 2);
  const pixels = await page.evaluate(readPixels, {
    base64: png.toString("base64"),
    points: {
      left: [Math.floor(rect.x - x + 3), midY],
      right: [Math.floor(rect.x - x + rect.width - 3), midY],
      top: [midX, Math.floor(rect.y - y + 3)],
      bottom: [midX, Math.floor(rect.y - y + rect.height - 3)],
    },
  });
  const missing: Rgb = [-1, -1, -1];
  return {
    focusVisible: focused.focusVisible,
    insideClip: focused.insideClip,
    edge: {
      left: pixels.left ?? missing,
      right: pixels.right ?? missing,
      top: pixels.top ?? missing,
      bottom: pixels.bottom ?? missing,
    },
    ring: parseRgb(focused.ring),
    background: parseRgb(focused.background),
  };
}

/** Calibrates the viewport so the card is about `target` px wide, then measures its layout. */
export async function measureCardLayout(
  page: Page,
  element: string,
  target: number,
): Promise<{ cardWidth: number; layout: CardLayout }> {
  const frames = () =>
    page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  const { cardWidth } = await calibrateViewportWidth({
    target,
    start: target + WIDE_VIEWPORT_START,
    apply: async (viewport) => {
      await page.setViewportSize({ width: viewport, height: VIEWPORT_HEIGHT });
      await frames();
      return (await page.evaluate(readCardLayout, element)).width;
    },
  });
  const { layout } = await page.evaluate(readCardLayout, element);
  return { cardWidth, layout };
}

/** Full-page screenshot of the current dashboard into the ignored results folder. */
export async function shootDashboard(
  page: Page,
  scheme: ColorScheme,
): Promise<{ path: string; bytes: number }> {
  const path = screenshotPath(scheme);
  await shootWithoutOverlay({
    isVisible: () => page.evaluate(isLaunchScreenVisible),
    shoot: () => page.screenshot({ path, fullPage: true }),
    what: "Das HA-Ladeoverlay (#ha-launch-screen)",
    timeoutMs: LAUNCH_SCREEN_TIMEOUT_MS,
    intervalMs: LAUNCH_SCREEN_POLL_MS,
  });
  return { path, bytes: statSync(path).size };
}
