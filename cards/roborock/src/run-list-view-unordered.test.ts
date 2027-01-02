import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import i18nSource from "./i18n?raw";
import "./index";
import { JOB_ID } from "./job-fixtures";
import { HISTORY_HALLWAY, hassForRunCard, LIVE_HALLWAY, withRunLive } from "./run-card-fixtures";
import { HISTORY_RUNNING, LIVE_RUNNING, T } from "./run-fixtures";
import { byRole, deepText, mountCard, queryAllDeep, settle } from "./test-dom";
import stylesSource from "./ui/styles?raw";

/*
 * Job area design after increment 14d (ADR 0006 addendum v0.3.1; AC-68, AC-84, AC-86, AC-144):
 * the plan is a vertical list WITHOUT numbers (no `<ol>`, no CSS counter); rows keep the order of the
 * room list; no text, accessible name or live region speaks of an order or a "next" room; the i18n
 * texts and the styles carry no leftovers of the order display.
 * Not testable in happy-dom (left to the ui-designer inspection): container queries, indentation,
 * smallest size, contrast.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

const ORDER_WORDS =
  /Reihenfolge|Nächster|abweichend|nach vorn|nach hinten|Position|\border\b|\bnext\b|out of order/i;

type CardRef = Parameters<typeof settle>[0];
type Ctx = Awaited<ReturnType<typeof mountRun>>;
type Live = Parameters<typeof withRunLive>[1];

const setNow = (seconds: number): void => {
  vi.setSystemTime(new Date(seconds * 1000));
};

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function mountRun(
  options: {
    live?: Live;
    history?: Parameters<typeof hassForRunCard>[1];
    now?: number;
    config?: Record<string, unknown>;
    language?: string;
  } = {},
) {
  const { live = LIVE_RUNNING, history = HISTORY_RUNNING, now = T + 210 } = options;
  setNow(now);
  const hass = hassForRunCard(live, history);
  if (options.language) Object.assign(hass, { language: options.language });
  const mounted = await mountCard(hass, options.config ?? { job_helper: JOB_ID });
  await flush(mounted.card);
  return { ...mounted, hass: hass as ControlsHass };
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
const inRegion = (root: ParentNode, selector: string): Element[] => {
  const area = region(root);
  return area ? queryAllDeep(area, selector) : [];
};

describe("job list is a list without numbers (AC-68, AC-84)", () => {
  it("AC-84: shows the plan as one list that is not an ordered list", async () => {
    const { root } = await mountRun();

    expect(inRegion(root, "ol")).toEqual([]);
    const lists = inRegion(root, "ul");
    expect(lists.map((ul) => ul.querySelectorAll(":scope > li").length)).toEqual([3]);
  });

  it("AC-84: the styles number no row (no CSS counter)", () => {
    expect(stylesSource).not.toMatch(/counter-increment|counter-reset|counter\(/);
  });

  it("AC-68: the rows are sorted running, open, done (AC-150) while the state changes", async () => {
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });
    const before = inRegion(ctx.root, "li").map((li) => li.getAttribute("aria-label"));

    await pushLive(ctx, { room: ["Dining room", T + 120] }, T + 120);

    const after = inRegion(ctx.root, "li").map((li) => li.getAttribute("aria-label"));
    expect(before).toEqual(["Hallway, läuft", "Dining room, offen", "Kitchen, erledigt"]);
    expect(after.map((name) => name?.split(", ")[0])).toEqual([
      "Dining room",
      "Hallway",
      "Kitchen",
    ]);
  });
});

describe("job list names no order in any state (AC-144)", () => {
  const states: Array<[string, (language: string) => Promise<Ctx>]> = [
    ["running", (language) => mountRun({ language })],
    ["fallback without plan", (language) => mountRun({ config: {}, language })],
    ["history unavailable", (language) => mountRun({ history: "unavailable", language })],
    [
      "completed",
      async (language) => {
        const ctx = await mountRun({ language });
        await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);
        await pushLive(ctx, { vacuum: ["docked", T + 330] }, T + 330);
        await vi.advanceTimersByTimeAsync(360_000); // the resume window (360 s, ADR 0010) expires
        await flush(ctx.card);
        return ctx;
      },
    ],
    [
      "aborted",
      async (language) => {
        const ctx = await mountRun({
          live: LIVE_HALLWAY,
          history: HISTORY_HALLWAY,
          now: T + 110,
          language,
        });
        await pushLive(ctx, { vacuum: ["idle", T + 120] }, T + 120);
        return ctx;
      },
    ],
  ];

  for (const language of ["de", "en"]) {
    for (const [label, mount] of states) {
      it(`AC-144: has no text, accessible name or live region about an order (${label}, ${language})`, async () => {
        const { root } = await mount(language);

        const area = region(root);
        expect(area).toBeDefined();
        const texts = [
          deepText(area ?? document.createElement("i")),
          ...inRegion(root, "[aria-label]").map((el) => el.getAttribute("aria-label") ?? ""),
          ...inRegion(root, '[role="status"], [aria-live]').map((el) => deepText(el)),
        ];
        expect(texts.filter((text) => ORDER_WORDS.test(text))).toEqual([]);
      });
    }
  }

  it("AC-144: renders no 'next' block in the job area", async () => {
    const { root } = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });

    expect(inRegion(root, '[class*="job-next"], [class*="job-order"]')).toEqual([]);
  });
});

describe("no leftovers of the order display (AC-144)", () => {
  const entries = [...i18nSource.matchAll(/^\s*(job_[a-z_]+):\s*"([^"]*)"/gm)].map(
    (m) => [m[1] ?? "", m[2] ?? ""] as const,
  );

  it("AC-144: the job texts exist in de and en", () => {
    expect(entries.length).toBeGreaterThanOrEqual(20);
  });

  it("AC-144: no job text key is about next, order or position", () => {
    expect(entries.map(([key]) => key).filter((key) => /next|order|position/.test(key))).toEqual(
      [],
    );
  });

  it("AC-144: no job text speaks of an order or a position", () => {
    expect(entries.filter(([, value]) => ORDER_WORDS.test(value))).toEqual([]);
  });

  it("AC-144: the styles keep no classes of the 'next' block", () => {
    expect(stylesSource).not.toMatch(/\.job-next/);
  });
});
