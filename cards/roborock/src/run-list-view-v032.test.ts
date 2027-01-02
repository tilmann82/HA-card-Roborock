import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import "./index";
import { JOB_ID } from "./job-fixtures";
import { HISTORY_HALLWAY, hassForRunCard, LIVE_HALLWAY, withRunLive } from "./run-card-fixtures";
import { HISTORY_RUNNING, type History, LIVE_RUNNING, type Live, T, W } from "./run-fixtures";
import { byRole, deepText, mountCard, queryAllDeep, settle } from "./test-dom";
import stylesSource from "./ui/styles?raw";

/*
 * Job area after increment 14m (ADR 0006 addendum v0.3.2; AC-85, AC-147, AC-152, AC-153, AC-161):
 * - Waiting state (phase starting / no real room report yet): the hint "Roboter startet …" (en "Robot is
 *   starting …"), every planned room "offen", "0 von n erledigt", no "läuft", no "unterwegs", no old
 *   result, nothing in the live region; without plan "Auftrag nicht bekannt" and no room list.
 * - Result without plan after `returning` -> `docked`: neutral pill "Lauf beendet" (en "Run ended"),
 *   never "Abgeschlossen"; a stop stays "Abgebrochen"; with plan "Abgeschlossen" stays.
 * - DOM order of the rows equals the visible order (running, open, done), rows are keyed (the same
 *   element moves), exactly one polite live region.
 * Hooks as in run-list-view.test.ts: region "Reinigungsauftrag", items "<Raum>, <Status>", pills are
 * `.job-pill`, hints are `.job-hint`. Not testable in happy-dom: container queries, contrast, motion
 * (the style tests below read the source).
 * Superseded existing tests (list only, not weakened): none of run-list-view*.test.ts asserts the
 * old behaviour of the phase "ended" (three-state pill); roborock-card-launch.test.ts has a note
 * that the end time line did not exist yet (now covered by roborock-card-endtime.test.ts).
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];
type Ctx = Awaited<ReturnType<typeof mountRun>>;

const setNow = (seconds: number): void => {
  vi.setSystemTime(new Date(seconds * 1000));
};

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

interface RunOptions {
  live?: Live;
  history?: History;
  now?: number;
  config?: Record<string, unknown>;
  language?: string;
}

async function mountRun(options: RunOptions = {}) {
  const { live = LIVE_RUNNING, history = HISTORY_RUNNING, now = T + 210 } = options;
  setNow(now);
  const base = hassForRunCard(live, history);
  const hass = (options.language ? { ...base, language: options.language } : base) as ControlsHass;
  const mounted = await mountCard(hass, options.config ?? { job_helper: JOB_ID });
  await flush(mounted.card);
  return { ...mounted, hass };
}

async function pushLive(ctx: Ctx, live: Live, at: number): Promise<void> {
  setNow(at + 1);
  ctx.hass = withRunLive(ctx.hass, live);
  await ctx.update(ctx.hass);
  await flush(ctx.card);
}

const region = (root: ParentNode): Element | undefined =>
  byRole(root, "region").find((r) =>
    /Reinigungsauftrag|Cleaning job/i.test(r.getAttribute("aria-label") ?? ""),
  );
const regionText = (root: ParentNode): string =>
  deepText(region(root) ?? document.createElement("i"));
const inRegion = (root: ParentNode, selector: string): Element[] => {
  const area = region(root);
  return area ? queryAllDeep(area, selector) : [];
};
const rows = (root: ParentNode): string[] =>
  inRegion(root, "li").map((li) =>
    (li.getAttribute("aria-label") ?? "").split(", ").slice(0, 2).join(", "),
  );
const pills = (root: ParentNode): string[] => inRegion(root, ".job-pill").map((p) => deepText(p));

/** Run just started: the vacuum cleans since T, the room sensor still shows the value of before. */
const LIVE_WAIT: Live = { ...LIVE_RUNNING, room: ["Kitchen", W] };
const HISTORY_WAIT: History = { ...HISTORY_RUNNING, room: [["Kitchen", W]] };
const WAIT = { live: LIVE_WAIT, history: HISTORY_WAIT, now: T + 10 };

describe("job area: waiting state (AC-147, AC-85)", () => {
  it("AC-147: shows the hint 'Roboter startet …' before the first real room report", async () => {
    const { root } = await mountRun(WAIT);

    expect(regionText(root)).toMatch(/Roboter startet/);
  });

  it("AC-147: shows the hint in English as 'Robot is starting'", async () => {
    const { root } = await mountRun({ ...WAIT, language: "en" });

    expect(regionText(root)).toMatch(/Robot is starting/);
  });

  it("AC-147: lists all planned rooms as open", async () => {
    const { root } = await mountRun(WAIT);

    expect(rows(root)).toEqual(["Dining room, offen", "Hallway, offen", "Kitchen, offen"]);
  });

  it("AC-147: states '0 von 3 erledigt' with a plan", async () => {
    const { root } = await mountRun(WAIT);

    expect(regionText(root)).toMatch(/0 von 3 erledigt/);
  });

  it("AC-147: shows no running row and no 'unterwegs' hint of the prior value", async () => {
    const { root } = await mountRun(WAIT);

    expect(regionText(root)).not.toMatch(/läuft|unterwegs/);
  });

  it("AC-147: does not announce the waiting state in the live region", async () => {
    const { root } = await mountRun(WAIT);

    const live = inRegion(root, '[role="status"], [aria-live]');
    expect(live.map((el) => deepText(el))).toEqual([""]);
  });

  it("AC-147: without plan shows 'Auftrag nicht bekannt', no room list and no active room", async () => {
    const { root } = await mountRun({ ...WAIT, config: {} });

    expect([rows(root), regionText(root)]).toEqual([
      [],
      expect.stringMatching(
        /Roboter startet.*Auftrag nicht bekannt|Auftrag nicht bekannt.*Roboter startet/,
      ),
    ]);
    expect(regionText(root)).not.toContain("Kitchen");
  });

  it("AC-147: the first real room report ends the waiting state", async () => {
    const ctx = await mountRun(WAIT);

    await pushLive(ctx, { room: ["Hallway", T + 30] }, T + 30);

    expect(regionText(ctx.root)).not.toMatch(/Roboter startet/);
    expect(rows(ctx.root)).toContain("Hallway, läuft");
  });

  it("AC-147: a pause does not end the waiting state", async () => {
    const ctx = await mountRun(WAIT);

    await pushLive(ctx, { vacuum: ["paused", T + 30] }, T + 30);

    expect(regionText(ctx.root)).toMatch(/Roboter startet/);
  });

  it("AC-147: shows no hint once a room is really running", async () => {
    const { root } = await mountRun();

    expect(regionText(root)).not.toMatch(/Roboter startet|Robot is starting/);
  });

  it("AC-85: the waiting hint is not hidden in the smallest container sizes", () => {
    const small = containerBlocks(stylesSource, /max-width:\s*(239|319)px/);

    expect(small.filter((css) => hides(css, /\.job-hint/))).toEqual([]);
  });
});

describe("job area: result pills (AC-153, AC-71, AC-76)", () => {
  /** The resume window (360 s after `docked`) expires: the timer fires 5 s later (AC-335), the result appears. */
  async function expireWindow(ctx: Ctx): Promise<void> {
    await vi.advanceTimersByTimeAsync(366_000);
    await flush(ctx.card);
  }

  async function endWithoutPlan(finalState: string, via: "returning" | "direct") {
    const ctx = await mountRun({ live: { ...LIVE_RUNNING, helper: ["", T - 2] } });
    if (via === "returning") await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);
    await pushLive(ctx, { vacuum: [finalState, T + 330] }, T + 330);
    if (finalState === "docked") await expireWindow(ctx);
    return ctx;
  }

  it("AC-153: a regular end without plan shows the pill 'Lauf beendet'", async () => {
    const { root } = await endWithoutPlan("docked", "returning");

    expect(pills(root)).toEqual(["Lauf beendet"]);
  });

  it("AC-153: the pill reads 'Run ended' in English", async () => {
    const setup = await mountRun({
      live: { ...LIVE_RUNNING, helper: ["", T - 2] },
      language: "en",
    });
    await pushLive(setup, { vacuum: ["returning", T + 300] }, T + 300);
    await pushLive(setup, { vacuum: ["docked", T + 330] }, T + 330);
    await expireWindow(setup);

    expect(pills(setup.root)).toEqual(["Run ended"]);
  });

  it("AC-153: a result without plan is never 'Abgeschlossen'", async () => {
    const { root } = await endWithoutPlan("docked", "returning");

    expect(regionText(root)).not.toMatch(/Abgeschlossen/);
  });

  it("AC-153: a result without plan says 'Auftrag nicht bekannt' and lists no rooms", async () => {
    const { root } = await endWithoutPlan("docked", "returning");

    expect([rows(root), regionText(root)]).toEqual([
      [],
      expect.stringContaining("Auftrag nicht bekannt"),
    ]);
  });

  it("AC-153: the pill is neutral, not styled like the completed pill", async () => {
    const ended = await endWithoutPlan("docked", "returning");
    const kind = inRegion(ended.root, ".job-pill")[0]?.getAttribute("data-kind");

    expect(["done", "aborted", "stale", null]).not.toContain(kind);
  });

  it("AC-153: the pill has its own symbol, not the check mark of 'Abgeschlossen'", async () => {
    const ended = await endWithoutPlan("docked", "returning");
    document.body.innerHTML = "";
    const done = await mountRun();
    await pushLive(done, { vacuum: ["returning", T + 300] }, T + 300);
    await pushLive(done, { vacuum: ["docked", T + 330] }, T + 330);
    await expireWindow(done);

    const symbolOf = (root: ParentNode): string | undefined =>
      inRegion(root, ".job-pill svg")[0]?.innerHTML;
    expect(symbolOf(ended.root)).not.toBe(symbolOf(done.root));
  });

  it("AC-153: a stop without plan stays 'Abgebrochen'", async () => {
    const { root } = await endWithoutPlan("idle", "direct");

    expect(pills(root)).toEqual(["Abgebrochen"]);
  });

  it("AC-71: a regular end with plan stays 'Abgeschlossen'", async () => {
    const ctx = await mountRun();
    await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);
    await pushLive(ctx, { vacuum: ["docked", T + 330] }, T + 330);
    await expireWindow(ctx);

    expect(pills(ctx.root)).toEqual(["Abgeschlossen"]);
  });

  it("AC-76: a stop with plan stays 'Abgebrochen'", async () => {
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });
    await pushLive(ctx, { vacuum: ["idle", T + 120] }, T + 120);

    expect(pills(ctx.root)).toEqual(["Abgebrochen"]);
  });
});

describe("job area: row order and stability (AC-152, AC-150)", () => {
  it("AC-152: the DOM order is running, open, done", async () => {
    const { root } = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });

    expect(rows(root)).toEqual(["Hallway, läuft", "Dining room, offen", "Kitchen, erledigt"]);
  });

  it("AC-152: after a status change the DOM order follows the new visible order", async () => {
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });

    await pushLive(ctx, { room: ["Dining room", T + 200] }, T + 200);

    expect(rows(ctx.root)).toEqual([
      "Dining room, läuft",
      "Hallway, erledigt",
      "Kitchen, erledigt",
    ]);
  });

  it("AC-152: a row keeps its element when it moves (no rebuild of the list)", async () => {
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });
    const kitchenBefore = inRegion(ctx.root, "li").find((li) =>
      (li.getAttribute("aria-label") ?? "").startsWith("Kitchen"),
    );

    await pushLive(ctx, { room: ["Dining room", T + 200] }, T + 200);

    const kitchenAfter = inRegion(ctx.root, "li").find((li) =>
      (li.getAttribute("aria-label") ?? "").startsWith("Kitchen"),
    );
    expect(kitchenAfter).toBe(kitchenBefore);
  });

  it("AC-152: the list has exactly one polite live region", async () => {
    const { root } = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });

    expect(inRegion(root, '[role="status"], [aria-live]')).toHaveLength(1);
  });

  it("AC-152: no row carries its own live region (status changes are not announced one by one)", async () => {
    const { root } = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });

    expect(
      inRegion(root, 'li [aria-live], li[aria-live], li [role="status"], li [role="alert"]'),
    ).toEqual([]);
  });

  it("AC-152: a reorder without change of the active room leaves the announcement unchanged", async () => {
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });
    const announced = (): string => deepText(inRegion(ctx.root, '[role="status"]')[0] ?? ctx.root);
    const before = announced();

    await pushLive(ctx, { status: ["segment_cleaning", T + 111] }, T + 111);

    expect(announced()).toBe(before);
  });
});

describe("job area: animation of the reorder (AC-152)", () => {
  const original = {
    animate: Object.getOwnPropertyDescriptor(Element.prototype, "animate"),
    rect: Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect"),
    media: Object.getOwnPropertyDescriptor(window, "matchMedia"),
  };
  let animate: ReturnType<typeof vi.fn>;
  let jitter: WeakMap<Element, number> | null;

  const restore = (target: object, key: string, saved: PropertyDescriptor | undefined): void => {
    if (saved) Object.defineProperty(target, key, saved);
    else Reflect.deleteProperty(target, key);
  };

  /** matchMedia answers the two prefers-reduced-motion queries; everything else does not match. */
  function stubMotion(reduce: boolean): void {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        media: query,
        matches: /no-preference/.test(query) ? !reduce : /reduce/.test(query) ? reduce : false,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
      }),
    });
  }

  beforeEach(() => {
    animate = vi.fn();
    jitter = null;
    Object.defineProperty(Element.prototype, "animate", {
      configurable: true,
      writable: true,
      value: animate,
    });
    // Rows are 40 px high and stand one below the other in DOM order; with `jitter` set the
    // first measurement of an element is exact, every later one is 0.4 px lower (sub-pixel noise).
    Object.defineProperty(Element.prototype, "getBoundingClientRect", {
      configurable: true,
      writable: true,
      value(this: Element) {
        const index = this.classList.contains("job-row")
          ? [...(this.parentElement?.children ?? [])].indexOf(this)
          : 0;
        const calls = jitter?.get(this) ?? 0;
        jitter?.set(this, calls + 1);
        const top = index * 40 + (jitter !== null && calls > 0 ? 0.4 : 0);
        return { top, bottom: top + 40, left: 0, right: 100, width: 100, height: 40, x: 0, y: top };
      },
    });
  });

  afterEach(() => {
    restore(Element.prototype, "animate", original.animate);
    restore(Element.prototype, "getBoundingClientRect", original.rect);
    restore(window, "matchMedia", original.media);
  });

  async function reorder(reduce: boolean): Promise<Ctx> {
    stubMotion(reduce);
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });
    animate.mockClear();
    await pushLive(ctx, { room: ["Dining room", T + 200] }, T + 200);
    return ctx;
  }

  it("AC-152: with prefers-reduced-motion: reduce a reorder starts no animation", async () => {
    await reorder(true);

    expect(animate).not.toHaveBeenCalled();
  });

  it("AC-152: with no preference a reorder animates the rows that changed position", async () => {
    await reorder(false);

    expect(animate.mock.calls.length).toBeGreaterThan(0);
  });

  it("AC-152: the reorder animation lasts at most 300 ms", async () => {
    await reorder(false);

    const durations = animate.mock.calls.map(
      ([, options]) => (options as { duration?: number } | undefined)?.duration ?? Infinity,
    );
    expect(Math.max(...durations)).toBeLessThanOrEqual(300);
  });

  it("AC-152: the reorder animation only moves rows vertically (translateY)", async () => {
    await reorder(false);

    const transforms = animate.mock.calls.flatMap(([frames]) =>
      (frames as Array<Record<string, unknown>>).flatMap((frame) => Object.keys(frame)),
    );
    const values = animate.mock.calls.flatMap(([frames]) =>
      (frames as Array<{ transform?: string }>).map((frame) => frame.transform ?? ""),
    );
    expect([
      new Set(transforms),
      values.every((v) => /^translateY\(-?[\d.]+(px)?\)$/.test(v)),
    ]).toEqual([new Set(["transform"]), true]);
  });

  it("AC-152: without Element.animate the reorder still renders the new order, no error", async () => {
    stubMotion(false);
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });
    Reflect.deleteProperty(Element.prototype, "animate");

    await pushLive(ctx, { room: ["Dining room", T + 200] }, T + 200);

    expect(rows(ctx.root)).toEqual([
      "Dining room, läuft",
      "Hallway, erledigt",
      "Kitchen, erledigt",
    ]);
  });

  it("AC-152: a sub-pixel position change (< 1 px) starts no animation", async () => {
    stubMotion(false);
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });
    animate.mockClear();
    jitter = new WeakMap();

    await pushLive(ctx, { status: ["segment_cleaning", T + 111] }, T + 111);

    expect(animate).not.toHaveBeenCalled();
  });
});

describe("job area styles: smallest size (AC-162, AC-85)", () => {
  const small = containerBlocks(stylesSource, /max-width:\s*(239|319)px/);
  const bodiesOf = (css: string, selector: RegExp): string[] =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => selector.test(m[1] ?? ""))
      .map((m) => m[2] ?? "");
  const textLines = /\.job-end\b|\.job-hint\b/;

  it("AC-162: .job-end and .job-hint are not hidden in the small container ranges", () => {
    expect(small.filter((css) => hides(css, textLines))).toEqual([]);
  });

  it("AC-162: .job-end and .job-hint never forbid wrapping (no nowrap) in any range", () => {
    const bodies = [stylesSource, ...small].flatMap((css) => bodiesOf(css, textLines));

    expect(bodies.filter((body) => /white-space:\s*(nowrap|pre)\b/.test(body))).toEqual([]);
  });

  it("AC-162: .job-end and .job-hint produce no horizontal scrolling", () => {
    const bodies = [stylesSource, ...small].flatMap((css) => bodiesOf(css, textLines));

    expect(bodies.filter((body) => /overflow(-x)?:\s*(scroll|auto)\b/.test(body))).toEqual([]);
  });

  it("AC-162: .job-end wraps at word boundaries (break-word), not in the middle of words (anywhere)", () => {
    const bodies = bodiesOf(stylesSource, /\.job-end\b/).join("\n");

    expect([
      /overflow-wrap:\s*anywhere/.test(bodies),
      /overflow-wrap:\s*break-word/.test(bodies),
    ]).toEqual([false, true]);
  });
});

/** Bodies of the at-rules whose header matches `header` (brace matching, no nesting inside). */
function containerBlocks(source: string, header: RegExp, kind = "@container"): string[] {
  const blocks: string[] = [];
  let from = 0;
  for (;;) {
    const at = source.indexOf(kind, from);
    if (at === -1) return blocks;
    const open = source.indexOf("{", at);
    let depth = 1;
    let i = open + 1;
    while (depth > 0 && i < source.length) {
      if (source[i] === "{") depth++;
      if (source[i] === "}") depth--;
      i++;
    }
    if (header.test(source.slice(at, open))) blocks.push(source.slice(open + 1, i - 1));
    from = i;
  }
}

/** True when a rule of `css` with a selector matching `selector` sets `display: none`. */
function hides(css: string, selector: RegExp): boolean {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some(
    (m) => selector.test(m[1] ?? "") && /display:\s*none/.test(m[2] ?? ""),
  );
}
