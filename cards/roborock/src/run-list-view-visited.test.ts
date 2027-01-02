import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import "./index";
import { JOB_ID } from "./job-fixtures";
import { HISTORY_HALLWAY, hassForRunCard, LIVE_HALLWAY, withRunLive } from "./run-card-fixtures";
import { HISTORY_RUNNING, type History, LIVE_RUNNING, type Live, T, W } from "./run-fixtures";
import { byRole, deepText, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Job area after increment 14b (ADR 0006 addendum v0.3.1, AC-68, AC-71, AC-73 to AC-77, AC-80): the
 * RunView has no `next`, no row position and no out-of-order notice; the unknown-plan hint reads
 * "Auftrag nicht bekannt". This file only checks the mechanical contract of the view (texts and
 * accessible names); the design of the list (numbering, `<ol>`/`<ul>`) is increment 14d.
 * The rooms of the selected map are listed by segment id: Dining room (16), Hallway (19), Kitchen (22).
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
  history?: Parameters<typeof hassForRunCard>[1];
  now?: number;
  config?: Record<string, unknown>;
}

async function mountRun(options: RunOptions = {}) {
  const { live = LIVE_RUNNING, history = HISTORY_RUNNING, now = T + 210 } = options;
  setNow(now);
  const hass = hassForRunCard(live, history);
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
const regionText = (root: ParentNode): string =>
  deepText(region(root) ?? document.createElement("i"));
const itemNames = (root: ParentNode): string[] => {
  const area = region(root);
  return area ? queryAllDeep(area, "li").map((li) => li.getAttribute("aria-label") ?? "") : [];
};

describe("job list without order (AC-68, AC-72 entfallen, AC-73)", () => {
  it("AC-68: names every row '<Raum>, <Status>' without a position", async () => {
    const { root } = await mountRun();

    expect(itemNames(root)).toEqual([
      "Dining room, läuft",
      "Hallway, erledigt",
      "Kitchen, erledigt",
    ]);
  });

  it("AC-72: names no next room although a planned room is still open", async () => {
    const { root } = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });

    expect(itemNames(root)).toContain("Dining room, offen");
    expect(regionText(root)).not.toMatch(/Nächster/);
  });

  it("AC-73: a room that was reported for 35 s is 'läuft' without a hint about the order", async () => {
    const history: History = {
      ...HISTORY_RUNNING,
      room: [
        ["Kitchen", W],
        ["Dining room", T + 100],
      ],
    };
    const live: Live = { ...LIVE_RUNNING, room: ["Dining room", T + 100] };
    const { root } = await mountRun({ live, history, now: T + 135 });

    expect(itemNames(root)).toEqual(["Dining room, läuft", "Hallway, offen", "Kitchen, erledigt"]);
    expect(regionText(root)).not.toMatch(/abweichend|unterwegs/);
  });

  it("AC-73: shows no hint about the order in any state of the run", async () => {
    const ctx = await mountRun();

    await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);

    expect(regionText(ctx.root)).not.toMatch(/Reihenfolge|abweichend/);
  });

  it("AC-74: still shows 'unterwegs: <Raum>' for a room outside the plan", async () => {
    const history: History = {
      ...HISTORY_RUNNING,
      room: [
        ["Kitchen", W],
        ["Hallway", T + 100],
        ["Bathroom", T + 150],
      ],
    };
    const live: Live = { ...LIVE_RUNNING, room: ["Bathroom", T + 150] };
    const { root } = await mountRun({ live, history, now: T + 160 });

    expect(regionText(root)).toMatch(/unterwegs: Bathroom/);
    expect(itemNames(root)).toEqual(["Hallway, läuft", "Dining room, offen", "Kitchen, erledigt"]);
  });

  it("AC-75: a done room that is reported again is 'läuft' again", async () => {
    const history: History = {
      ...HISTORY_RUNNING,
      room: [
        ["Kitchen", W],
        ["Hallway", T + 100],
        ["Kitchen", T + 200],
      ],
    };
    const live: Live = { ...LIVE_RUNNING, room: ["Kitchen", T + 200] };
    const { root } = await mountRun({ live, history, now: T + 230 });

    expect(itemNames(root)).toEqual(["Kitchen, läuft", "Dining room, offen", "Hallway, erledigt"]);
    expect(regionText(root)).toMatch(/1 von 3 erledigt/);
  });
});

describe("job list: end of a run with a briefly reported room (AC-71, AC-76)", () => {
  const brief: History = {
    ...HISTORY_RUNNING,
    room: [
      ["unknown", W],
      ["Kitchen", T + 5],
      ["Dining room", T + 20],
      ["Hallway", T + 55],
    ],
  };
  const live: Live = { ...LIVE_RUNNING, room: ["Hallway", T + 55] };

  it("AC-71: is 'Abgeschlossen' with all rooms done after returning and docking", async () => {
    const ctx = await mountRun({ live, history: brief, now: T + 100 });

    await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);
    await pushLive(ctx, { vacuum: ["docked", T + 330] }, T + 330);
    await vi.advanceTimersByTimeAsync(366_000); // window (360 s) plus timer tolerance (5 s, AC-335)
    await flush(ctx.card);

    expect(regionText(ctx.root)).toMatch(/Abgeschlossen/);
    expect(itemNames(ctx.root)).toEqual([
      "Dining room, erledigt",
      "Hallway, erledigt",
      "Kitchen, erledigt",
    ]);
  });

  it("AC-76: is 'Abgebrochen' with the never reported room open after docking", async () => {
    const withoutDining: History = {
      ...brief,
      room: [
        ["unknown", W],
        ["Kitchen", T + 5],
        ["Hallway", T + 55],
      ],
    };
    const ctx = await mountRun({
      live: { ...LIVE_RUNNING, room: ["Hallway", T + 55] },
      history: withoutDining,
      now: T + 100,
    });

    await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);
    await pushLive(ctx, { vacuum: ["docked", T + 330] }, T + 330);
    await vi.advanceTimersByTimeAsync(366_000); // window (360 s) plus timer tolerance (5 s, AC-335)
    await flush(ctx.card);

    expect(regionText(ctx.root)).toMatch(/Abgebrochen/);
    expect(itemNames(ctx.root)).toEqual([
      "Dining room, offen",
      "Hallway, offen",
      "Kitchen, erledigt",
    ]);
  });
});

describe("job list: unknown plan hint (AC-77, AC-78, AC-79, AC-80)", () => {
  it("AC-77: without a job helper shows 'Auftrag nicht bekannt' and not the old order hint", async () => {
    const { root } = await mountRun({ config: {} });

    expect(regionText(root)).toMatch(/Auftrag nicht bekannt/);
    expect(regionText(root)).not.toMatch(/Reihenfolge nicht bekannt/);
  });

  it("AC-77: lists no room in the fallback but shows the active room", async () => {
    const history: History = {
      ...HISTORY_RUNNING,
      room: [
        ["Kitchen", T],
        ["Bathroom", T + 90],
        ["Hallway", T + 110],
      ],
    };
    const live: Live = { ...LIVE_RUNNING, room: ["Hallway", T + 110] };
    const { root } = await mountRun({ live, history, config: {}, now: T + 150 });

    expect(itemNames(root)).toEqual([]);
    expect(regionText(root)).toMatch(/Hallway/);
  });

  it("AC-78: a helper plan that belongs to an earlier run shows 'Auftrag nicht bekannt'", async () => {
    const stale: Live = {
      ...LIVE_RUNNING,
      helper: ["{not: a job}", T - 5000],
    };
    const { root } = await mountRun({ live: stale });

    expect(regionText(root)).toMatch(/Auftrag nicht bekannt/);
  });

  it("AC-80: without a readable history shows only the hint 'Auftrag nicht bekannt'", async () => {
    const { root } = await mountRun({ history: "unavailable" });

    expect(regionText(root)).toMatch(/Auftrag nicht bekannt/);
    expect(regionText(root)).not.toMatch(/nicht ermittelt/i);
  });
});
