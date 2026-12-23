import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ControlsHass, deferred } from "./controls-fixtures";
import "./index";
import { JOB_ID } from "./job-fixtures";
import {
  callOrder,
  callsOf,
  HELPER_ID,
  vacuumStartCalls,
  withEntityState,
  withMode,
} from "./mode-fixtures";
import {
  HISTORY_DOCKED,
  HISTORY_HALLWAY,
  HISTORY_IDLE,
  hassForRunCard,
  LIVE_DOCKED,
  LIVE_HALLWAY,
  LIVE_IDLE,
  withRunLive,
} from "./run-card-fixtures";
import {
  HISTORY_RUNNING,
  type History,
  jobText,
  LIVE_RUNNING,
  type Live,
  T,
  W,
} from "./run-fixtures";
import { byRole, deepText, filledAlerts, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Behaviour contract assumed by these tests (increment 14; AC-67, AC-68, AC-71 to AC-73, AC-76 to
 * AC-87, AC-119; ADR 0006 F-8 and the supplements for increments 13 and 13a). The ui-designer may
 * refine the look, not this contract. Hooks (all semantic, no class names):
 * - Job area: `role="region"` with aria-label "Reinigungsauftrag" (en "Cleaning job"). It is absent or
 *   shows only "Kein Reinigungsauftrag aktiv" when no run is active and none was completed (AC-81).
 * - Plan: ONE ordered list (`<ol>`) of `<li>` in plan order; the aria-label of every item reads
 *   "<Raum>, <Status>, <Position> von <n>" with the status words offen / läuft / erledigt (AC-86).
 *   Without a plan (fallback) the item label starts with "<Raum>, <Status>" and ends with nothing
 *   or the visiting order; the exact tail is the designer's choice.
 * - Summary (outside the list, so that a very small card can hide the list only, AC-85): "x von n
 *   erledigt", the active room and "Nächster: <Raum>" (omitted when none is open or after abort).
 *   Labels: "Abgeschlossen" (AC-71), "Abgebrochen" (AC-76), hint "abweichend von der Reihenfolge"
 *   (AC-73), "unterwegs: <Raum>" (AC-74), "Reihenfolge nicht bekannt" (AC-77), the hint that done
 *   rooms cannot be determined (AC-80, /nicht ermittelt/), "nicht aktuell" for stale data (AC-83).
 * - Loading: the region carries aria-busy="true" while the history loads and a run is active (AC-82).
 * - Announcements (AC-87): one polite live region inside the job area (aria-live="polite" or
 *   role="status") that changes its text only when the active room changes.
 * - Dialog (AC-119): the Start button of the controls in state `idle` after a stopped room run opens
 *   a native `<dialog>` (open) that is labelled via aria-labelledby, holds the sentence of the spec and
 *   exactly two buttons "Ganze Reinigung starten" (vacuum.start with default mode) and "Zum Dock"
 *   (vacuum.return_to_base). Focus starts on "Zum Dock". Escape (cancel event or keydown) and a
 *   click on the dialog itself (backdrop) close it without any service call; focus returns to Start.
 * Not testable in happy-dom (left to the HA E2E layer): container queries (AC-84 wide layout,
 * AC-85 size), 44 px targets, the focus trap, contrast, reduced motion.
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
  /** Server time (seconds) at which the card is looked at. */
  now?: number;
  config?: Record<string, unknown>;
  hassOptions?: Parameters<typeof hassForRunCard>[2];
}

/** Mounts the card on a run; defaults: run in progress (Dining room running), looked at T + 210. */
async function mountRun(options: RunOptions = {}) {
  const { live = LIVE_RUNNING, history = HISTORY_RUNNING, now = T + 210 } = options;
  setNow(now);
  const hass = hassForRunCard(live, history, options.hassOptions);
  const config = options.config ?? { job_helper: JOB_ID };
  const mounted = await mountCard(hass, config);
  await flush(mounted.card);
  return { ...mounted, hass: hass as ControlsHass };
}

/** A hass update at server time `at` (live state changes, like HA pushing a state change). */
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
/** Elements inside the job area; none while the area does not exist. */
const inRegion = (root: ParentNode, selector: string): Element[] => {
  const area = region(root);
  return area ? queryAllDeep(area, selector) : [];
};
const regionAlerts = (root: ParentNode): Element[] => {
  const area = region(root);
  return area ? filledAlerts(area) : [];
};
const items = (root: ParentNode): Element[] => inRegion(root, "li");
const itemNames = (root: ParentNode): string[] =>
  region(root) === undefined ? [] : items(root).map((li) => li.getAttribute("aria-label") ?? "");
/** "<Raum>, <Status>" of every item (the position tail is not fixed in the fallback). */
const roomAndStatus = (root: ParentNode): string[] =>
  itemNames(root).map((name) => name.split(", ").slice(0, 2).join(", "));

const controlStart = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, ".controls button").find((b) =>
    /^(start|fortsetzen|resume)/i.test(b.getAttribute("aria-label") ?? b.textContent?.trim() ?? ""),
  ) as HTMLElement | undefined;

const NEXT = /Nächster:?\s*/;
const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";

describe("job list: plan rows (AC-67, AC-68, AC-84, AC-86)", () => {
  it("AC-68: lists all planned rooms in room list order with status and position as accessible name", async () => {
    const { root } = await mountRun();

    expect(itemNames(root)).toEqual([
      "Dining room, läuft, 1 von 3",
      "Hallway, erledigt, 2 von 3",
      "Kitchen, erledigt, 3 von 3",
    ]);
  });

  it("AC-68: summarises the progress as 'x von n erledigt'", async () => {
    const { root } = await mountRun();

    expect(regionText(root)).toMatch(/2 von 3 erledigt/);
  });

  it("AC-84: shows the plan as one numbered (ordered) list", async () => {
    const { root } = await mountRun();

    const lists = inRegion(root, "ol");
    expect(lists.map((ol) => ol.querySelectorAll(":scope > li").length)).toEqual([3]);
  });

  it("AC-86: tells the status apart from the color by text or a symbol in every row", async () => {
    const { root } = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });

    const words = ["erledigt", "läuft", "offen"];
    const marked = items(root).map(
      (li) => words.some((w) => deepText(li).includes(w)) || li.querySelector("svg") !== null,
    );
    expect(marked).toEqual([true, true, true]);
  });

  it("AC-67: two cards opened on the same run show the same plan and states", async () => {
    const first = await mountRun();
    const second = await mountCard(first.hass, { job_helper: JOB_ID });
    await flush(second.card);

    expect(itemNames(second.root)).toEqual(itemNames(first.root));
    expect(itemNames(second.root)).toHaveLength(3);
  });
});

describe("job list: next room, notices and end of a run (AC-71 to AC-77)", () => {
  it("AC-72: names the first open room in plan order as next", async () => {
    const { root } = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });

    expect(regionText(root)).toMatch(/Nächster:?\s*Dining room/);
  });

  it("AC-72: names no next room when no room is open", async () => {
    const { root } = await mountRun();

    expect(regionText(root)).not.toMatch(NEXT);
  });

  it("AC-73: marks a room that was reported for 60 s out of order with the hint 'abweichend von der Reihenfolge'", async () => {
    const history: History = {
      ...HISTORY_HALLWAY,
      room: [
        ["Kitchen", T - 62],
        ["Dining room", T + 100],
      ],
    };
    const live: Live = { ...LIVE_RUNNING, room: ["Dining room", T + 100] };
    const { root } = await mountRun({ live, history, now: T + 170 });

    expect(regionText(root)).toMatch(/abweichend von der Reihenfolge/);
  });

  it("AC-71: marks a regularly ended run as 'Abgeschlossen' and keeps the rooms visible", async () => {
    const ctx = await mountRun();

    await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);
    await pushLive(ctx, { vacuum: ["docked", T + 330] }, T + 330);

    expect(regionText(ctx.root)).toMatch(/Abgeschlossen/);
    expect(roomAndStatus(ctx.root)).toEqual([
      "Dining room, erledigt",
      "Hallway, erledigt",
      "Kitchen, erledigt",
    ]);
  });

  it("AC-76: marks a stopped run as 'Abgebrochen'", async () => {
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });

    await pushLive(ctx, { vacuum: ["idle", T + 120] }, T + 120);

    expect(regionText(ctx.root)).toMatch(/Abgebrochen/);
  });

  it("AC-76: names no next room after an abort", async () => {
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });

    await pushLive(ctx, { vacuum: ["idle", T + 120] }, T + 120);

    expect(regionText(ctx.root)).not.toMatch(NEXT);
  });

  it("AC-77: without a job helper shows the visited rooms and 'Reihenfolge nicht bekannt'", async () => {
    const { root } = await mountRun({ config: {} });

    expect(roomAndStatus(root)).toEqual([
      "Kitchen, erledigt",
      "Hallway, erledigt",
      "Dining room, läuft",
    ]);
    expect(regionText(root)).toMatch(/Reihenfolge nicht bekannt/);
  });

  it("AC-77: shows no next room in the fallback", async () => {
    const { root } = await mountRun({ config: {} });

    expect(regionText(root)).not.toMatch(NEXT);
  });

  it("AC-78: a helper plan that belongs to an earlier run is not shown", async () => {
    const stale: Live = { ...LIVE_RUNNING, helper: [jobText({ started_at: T - 5000 }), T - 5000] };
    const { root } = await mountRun({ live: stale });

    expect(itemNames(root).join("|")).not.toMatch(/von 3/);
    expect(regionText(root)).toMatch(/Reihenfolge nicht bekannt/);
  });

  it("AC-79: a helper with foreign content falls back without crashing", async () => {
    const foreign: Live = { ...LIVE_RUNNING, helper: ["{not: a job}", T - 2] };
    const { root } = await mountRun({ live: foreign });

    expect(regionText(root)).toMatch(/Reihenfolge nicht bekannt/);
    expect(regionAlerts(root)).toEqual([]);
  });

  it("AC-80: without a readable history shows the active room and says that done rooms are unknown", async () => {
    const { root } = await mountRun({ history: "unavailable" });

    expect(regionText(root)).toContain("Dining room");
    expect(regionText(root)).toMatch(/nicht ermittelt/i);
    expect(regionText(root)).not.toMatch(NEXT);
  });
});

describe("job list: empty, loading and stale states (AC-81 to AC-83)", () => {
  it("AC-81: shows no rooms and no error while docked without a run", async () => {
    const { root } = await mountRun({ live: LIVE_DOCKED, history: HISTORY_DOCKED, now: T });

    expect(items(root)).toEqual([]);
    expect(regionAlerts(root)).toEqual([]);
  });

  it("AC-81: is hidden or says 'Kein Reinigungsauftrag aktiv' while docked without a run", async () => {
    const { root } = await mountRun({ live: LIVE_DOCKED, history: HISTORY_DOCKED, now: T });

    expect(["", "Kein Reinigungsauftrag aktiv"]).toContain(regionText(root));
  });

  it("AC-81: stays quiet without an error when the history is not available either", async () => {
    const { root } = await mountRun({ live: LIVE_DOCKED, history: "unavailable", now: T });

    expect(["", "Kein Reinigungsauftrag aktiv"]).toContain(regionText(root));
    expect(regionAlerts(root)).toEqual([]);
  });

  it("AC-82: marks the job area busy and reserves it while the history loads during a run", async () => {
    const gate = deferred<History>();
    const { root } = await mountRun({ history: gate.promise });

    expect(region(root)?.getAttribute("aria-busy")).toBe("true");
    expect(items(root)).toEqual([]);
  });

  it("AC-82: replaces the loading state by the plan when the history arrives", async () => {
    const gate = deferred<History>();
    const { root, card } = await mountRun({ history: gate.promise });

    gate.resolve(HISTORY_RUNNING);
    await flush(card);

    expect(region(root)?.getAttribute("aria-busy")).not.toBe("true");
    expect(itemNames(root)).toHaveLength(3);
  });

  it("AC-83: marks the last known plan as 'nicht aktuell' when the room sensor is unavailable", async () => {
    const ctx = await mountRun();

    await pushLive(ctx, { room: ["unavailable", T + 300] }, T + 300);

    expect(regionText(ctx.root)).toMatch(/nicht aktuell/i);
    expect(itemNames(ctx.root)).toHaveLength(3);
  });

  it("AC-83: marks the plan as 'nicht aktuell' when the job helper is unavailable", async () => {
    const ctx = await mountRun();

    await pushLive(ctx, { helper: ["unavailable", T + 300] }, T + 300);

    expect(regionText(ctx.root)).toMatch(/nicht aktuell/i);
    expect(itemNames(ctx.root)).toHaveLength(3);
  });

  it("AC-83: keeps the controls usable while the data is stale", async () => {
    const ctx = await mountRun();

    await pushLive(ctx, { room: ["unavailable", T + 300] }, T + 300);

    const usable = queryAllDeep(ctx.root, ".controls button").filter(
      (b) => b.getAttribute("aria-disabled") !== "true" && !(b as HTMLButtonElement).disabled,
    );
    expect(usable.length).toBeGreaterThan(0);
  });
});

describe("job list: small card and announcements (AC-85, AC-87)", () => {
  it("AC-85: keeps active room, 'x von n erledigt' and next room outside the list so the list can be hidden", async () => {
    // Plan rows follow the room list (Dining room, Hallway, Kitchen): Dining room done, Hallway running.
    const history: History = {
      ...HISTORY_HALLWAY,
      room: [
        ["Dining room", T - 62],
        ["Hallway", T + 100],
      ],
    };
    const { root } = await mountRun({ live: LIVE_HALLWAY, history, now: T + 110 });
    const list = inRegion(root, "ol")[0];
    expect(list).toBeDefined();

    const outside = inRegion(root, "*")
      .filter((el) => list && !list.contains(el) && !el.contains(list))
      .map((el) => deepText(el))
      .join(" | ");

    expect(outside).toContain("Hallway");
    expect(outside).toMatch(/1 von 3 erledigt/);
    expect(outside).toMatch(/Nächster:?\s*Kitchen/);
  });

  const liveRegions = (root: ParentNode): Element[] =>
    inRegion(root, '[aria-live="polite"], [role="status"]');

  it("AC-87: announces the new active room politely when the room changes", async () => {
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });
    expect(
      liveRegions(ctx.root)
        .map((el) => deepText(el))
        .join(" "),
    ).not.toContain("Dining room");

    await pushLive(ctx, { room: ["Dining room", T + 120] }, T + 120);

    expect(
      liveRegions(ctx.root)
        .map((el) => deepText(el))
        .join(" "),
    ).toContain("Dining room");
  });

  it("AC-87: does not touch the announcement when only the progress changes", async () => {
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });
    const regions = liveRegions(ctx.root);
    expect(regions.length).toBeGreaterThan(0);
    const records: unknown[] = [];
    const observer = new MutationObserver((list) => records.push(...list));
    for (const el of regions) {
      observer.observe(el, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
    }

    ctx.hass = withEntityState(ctx.hass, "sensor.robert_cleaning_progress", "47");
    await ctx.update(ctx.hass);
    await flush(ctx.card);
    records.push(...observer.takeRecords());
    observer.disconnect();

    expect(records).toEqual([]);
  });
});

describe("stop dialog (AC-119)", () => {
  const SENTENCE =
    "Der Roboter setzt die Raumreinigung nicht fort. Ein Start beginnt eine Reinigung der ganzen Wohnung.";

  const dialogOf = (root: ParentNode): HTMLDialogElement | undefined =>
    (queryAllDeep(root, "dialog") as HTMLDialogElement[]).find((d) => d.open);
  const dialogButton = (root: ParentNode, label: string): HTMLElement | undefined =>
    queryAllDeep(dialogOf(root) ?? document.createElement("i"), "button").find(
      (b) => nameOf(b) === label,
    ) as HTMLElement | undefined;
  const activeElement = (ctx: Ctx): Element | null => ctx.card.shadowRoot?.activeElement ?? null;

  /** A room run that was stopped (vacuum idle, "Abgebrochen") and the Start button pressed. */
  async function stoppedThenStart(options: RunOptions = {}) {
    const ctx = await mountRun({
      live: LIVE_HALLWAY,
      history: HISTORY_HALLWAY,
      now: T + 110,
      ...options,
    });
    await pushLive(ctx, { vacuum: ["idle", T + 120], status: ["idle", T + 120] }, T + 120);
    const start = controlStart(ctx.root);
    expect(start).toBeDefined();
    start?.focus();
    start?.click();
    await flush(ctx.card);
    return ctx;
  }

  it("AC-119: opens a modal dialog and sends no command when Start is pressed after a stop", async () => {
    const ctx = await stoppedThenStart();

    expect(dialogOf(ctx.root)).toBeDefined();
    expect(callOrder(ctx.hass)).toEqual([]);
  });

  it("AC-119: explains that the robot does not continue the room cleaning", async () => {
    const ctx = await stoppedThenStart();

    expect(deepText(dialogOf(ctx.root) ?? ctx.root)).toContain(SENTENCE);
  });

  it("AC-119: offers exactly the two actions 'Ganze Reinigung starten' and 'Zum Dock'", async () => {
    const ctx = await stoppedThenStart();
    const buttons = queryAllDeep(dialogOf(ctx.root) ?? document.createElement("i"), "button");

    expect(buttons.map(nameOf).sort()).toEqual(["Ganze Reinigung starten", "Zum Dock"]);
  });

  it("AC-119: labels the dialog through aria-labelledby with a non-empty text", async () => {
    const ctx = await stoppedThenStart();
    const dialog = dialogOf(ctx.root);
    const id = dialog?.getAttribute("aria-labelledby") ?? "";
    const scope = dialog?.getRootNode() as ParentNode | undefined;
    const label = id === "" ? undefined : scope?.querySelector(`#${id}`);

    expect(deepText(label ?? document.createElement("i"))).not.toBe("");
  });

  it("AC-119: puts the focus on 'Zum Dock' when the dialog opens", async () => {
    const ctx = await stoppedThenStart();

    expect(dialogOf(ctx.root)).toBeDefined();
    expect(activeElement(ctx)).toBe(dialogButton(ctx.root, "Zum Dock"));
  });

  it("AC-119: 'Ganze Reinigung starten' sends vacuum.start once", async () => {
    const ctx = await stoppedThenStart();
    expect(dialogOf(ctx.root)).toBeDefined();

    dialogButton(ctx.root, "Ganze Reinigung starten")?.click();
    await flush(ctx.card);

    expect(vacuumStartCalls(ctx.hass)).toHaveLength(1);
    expect(vacuumStartCalls(ctx.hass)[0]?.[2]).toEqual({ entity_id: "vacuum.robert" });
    expect(callsOf(ctx.hass, "vacuum", "return_to_base")).toEqual([]);
  });

  it("AC-119: 'Ganze Reinigung starten' closes the dialog", async () => {
    const ctx = await stoppedThenStart();
    expect(dialogOf(ctx.root)).toBeDefined();

    dialogButton(ctx.root, "Ganze Reinigung starten")?.click();
    await flush(ctx.card);

    expect(dialogOf(ctx.root)).toBeUndefined();
  });

  it("AC-119: 'Ganze Reinigung starten' first sets the default cleaning mode (AC-116)", async () => {
    const ctx = await stoppedThenStart({
      config: { job_helper: JOB_ID, cleaning_mode_helper: HELPER_ID },
    });
    expect(dialogOf(ctx.root)).toBeDefined();

    dialogButton(ctx.root, "Ganze Reinigung starten")?.click();
    await flush(ctx.card);
    ctx.hass = withMode(ctx.hass, "mop");
    await ctx.update(ctx.hass);
    await flush(ctx.card);

    expect(callOrder(ctx.hass)).toEqual(["select.select_option", "vacuum.start"]);
  });

  it("AC-119: 'Zum Dock' sends vacuum.return_to_base once and no start", async () => {
    const ctx = await stoppedThenStart();
    expect(dialogOf(ctx.root)).toBeDefined();

    dialogButton(ctx.root, "Zum Dock")?.click();
    await flush(ctx.card);

    expect(callsOf(ctx.hass, "vacuum", "return_to_base")).toHaveLength(1);
    expect(vacuumStartCalls(ctx.hass)).toEqual([]);
  });

  it("AC-119: Escape closes the dialog without any command", async () => {
    const ctx = await stoppedThenStart();
    const dialog = dialogOf(ctx.root);
    expect(dialog).toBeDefined();

    activeElement(ctx)?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }),
    );
    dialog?.dispatchEvent(new Event("cancel", { cancelable: true }));
    await flush(ctx.card);

    expect(dialogOf(ctx.root)).toBeUndefined();
    expect(callOrder(ctx.hass)).toEqual([]);
  });

  it("AC-119: returns the focus to the Start button when the dialog is closed", async () => {
    const ctx = await stoppedThenStart();
    const dialog = dialogOf(ctx.root);
    expect(dialog).toBeDefined();

    activeElement(ctx)?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }),
    );
    dialog?.dispatchEvent(new Event("cancel", { cancelable: true }));
    await flush(ctx.card);

    expect(activeElement(ctx)).toBe(controlStart(ctx.root));
  });

  it("AC-119: a tap outside the dialog sends no command", async () => {
    const ctx = await stoppedThenStart();
    const dialog = dialogOf(ctx.root);
    expect(dialog).toBeDefined();

    dialog?.click();
    await flush(ctx.card);

    expect(callOrder(ctx.hass)).toEqual([]);
  });

  it("AC-119: the run after 'Ganze Reinigung starten' shows the fallback without the old plan", async () => {
    const ctx = await stoppedThenStart();
    expect(dialogOf(ctx.root)).toBeDefined();
    dialogButton(ctx.root, "Ganze Reinigung starten")?.click();
    await flush(ctx.card);

    await pushLive(
      ctx,
      {
        vacuum: ["cleaning", T + 300],
        status: ["cleaning", T + 301],
        room: ["Kitchen", T + 301],
      },
      T + 301,
    );

    expect(itemNames(ctx.root).join("|")).not.toMatch(/von 3/);
    expect(regionText(ctx.root)).toMatch(/Reihenfolge nicht bekannt/);
  });

  it("AC-119: Start while docked sends vacuum.start without a dialog", async () => {
    const ctx = await mountRun({ live: LIVE_DOCKED, history: HISTORY_DOCKED, now: T });

    controlStart(ctx.root)?.click();
    await flush(ctx.card);

    expect(dialogOf(ctx.root)).toBeUndefined();
    expect(vacuumStartCalls(ctx.hass)).toHaveLength(1);
  });

  it("AC-119: Start while idle without an earlier room run sends vacuum.start without a dialog", async () => {
    const ctx = await mountRun({ live: LIVE_IDLE, history: HISTORY_IDLE, now: T });

    controlStart(ctx.root)?.click();
    await flush(ctx.card);

    expect(dialogOf(ctx.root)).toBeUndefined();
    expect(vacuumStartCalls(ctx.hass)).toHaveLength(1);
  });

  it("AC-119: Start after a stopped whole-home cleaning (no plan) sends vacuum.start without a dialog", async () => {
    const ctx = await stoppedThenStart({ config: {} });

    expect(dialogOf(ctx.root)).toBeUndefined();
    expect(vacuumStartCalls(ctx.hass)).toHaveLength(1);
  });

  it("AC-119: the dialog closes by itself when the vacuum starts cleaning", async () => {
    const ctx = await stoppedThenStart();
    expect(dialogOf(ctx.root)).toBeDefined();

    await pushLive(ctx, { vacuum: ["cleaning", T + 130], status: ["cleaning", T + 130] }, T + 130);

    expect(dialogOf(ctx.root)).toBeUndefined();
  });

  it("AC-119: the dialog closes by itself when the vacuum is docked", async () => {
    const ctx = await stoppedThenStart();
    expect(dialogOf(ctx.root)).toBeDefined();

    await pushLive(ctx, { vacuum: ["docked", T + 130], status: ["charging", T + 130] }, T + 130);

    expect(dialogOf(ctx.root)).toBeUndefined();
  });

  it("AC-119: the focus stays inside the controls when the dialog closes by itself", async () => {
    const ctx = await stoppedThenStart();
    expect(dialogOf(ctx.root)).toBeDefined();

    await pushLive(ctx, { vacuum: ["docked", T + 130], status: ["charging", T + 130] }, T + 130);

    expect(activeElement(ctx)?.closest(".controls")).not.toBeNull();
  });
});

describe("interruption banner (AC-120)", () => {
  const banner = (root: ParentNode): string =>
    queryAllDeep(root, ".error-banner")
      .map((el) => deepText(el))
      .join(" ");

  async function interrupted() {
    const ctx = await mountRun({ live: LIVE_HALLWAY, history: HISTORY_HALLWAY, now: T + 110 });
    await pushLive(
      ctx,
      { vacuum: ["error", T + 120], error: ["wheels_suspended", T + 120] },
      T + 120,
    );
    return ctx;
  }

  it("AC-120: shows the error text readable (not the raw code) while the vacuum reports an error", async () => {
    const ctx = await interrupted();

    expect(banner(ctx.root)).toMatch(/Wheels suspended/);
    expect(banner(ctx.root)).not.toMatch(/wheels_suspended/);
  });

  it("AC-120: keeps the readable error text with 'Unterbrochen' after error turns to paused", async () => {
    const ctx = await interrupted();

    await pushLive(ctx, { vacuum: ["paused", T + 130], error: ["none", T + 130] }, T + 130);

    expect(banner(ctx.root)).toMatch(/Unterbrochen/);
    expect(banner(ctx.root)).toMatch(/Wheels suspended/);
    expect(banner(ctx.root)).not.toMatch(/wheels_suspended/);
  });

  it("AC-120: removes the banner when the vacuum resumes cleaning", async () => {
    const ctx = await interrupted();
    await pushLive(ctx, { vacuum: ["paused", T + 130], error: ["none", T + 130] }, T + 130);

    await pushLive(ctx, { vacuum: ["cleaning", T + 140] }, T + 140);

    expect(banner(ctx.root)).toBe("");
  });

  it("AC-120: a card opened while paused shows 'Unterbrochen' and the readable error text from the history", async () => {
    const ctx = await mountRun({
      now: T + 100,
      live: {
        ...LIVE_RUNNING,
        vacuum: ["paused", T + 51],
        room: ["Kitchen", W],
        error: ["none", T + 51],
      },
      history: {
        vacuum: [
          ["docked", W],
          ["cleaning", T],
          ["error", T + 50],
          ["paused", T + 51],
        ],
        room: [["Kitchen", W]],
        status: [["segment_cleaning", T + 1]],
        error: [
          ["none", W],
          ["wheels_suspended", T + 50],
          ["none", T + 51],
        ],
      },
    });

    expect(banner(ctx.root)).toMatch(/Unterbrochen/);
    expect(banner(ctx.root)).toMatch(/Wheels suspended/);
    expect(banner(ctx.root)).not.toMatch(/wheels_suspended/);
  });
});
