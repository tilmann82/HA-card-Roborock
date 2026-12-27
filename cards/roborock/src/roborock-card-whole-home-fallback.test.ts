import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "./controls-fixtures";
import "./index";
import { JOB_ID, setValueCalls, writtenValue } from "./job-fixtures";
import { callsOf, vacuumStartCalls } from "./mode-fixtures";
import { keyedResponse } from "./rooms-fixtures";
import {
  DOCKED_AT,
  HISTORY_DOCKED,
  HISTORY_HALLWAY,
  hassForRunCard,
  LIVE_DOCKED,
  LIVE_HALLWAY,
  withRunLive,
} from "./run-card-fixtures";
import { jobText, T } from "./run-fixtures";
import {
  byRole,
  deepText,
  filledAlerts,
  mountCard,
  queryAllDeep,
  settle,
  startButton,
} from "./test-dom";

/*
 * Card after increment 14r (ADR 0006 addendum v0.3.3, W-3 step 6; AC-168, AC-170, AC-172, AC-175,
 * AC-64, AC-66, AC-119): "Start" without a room selection when the whole home job cannot be shared
 * or is not known.
 * - No job helper (AC-168) or a helper that is too short (AC-175, AC-64): vacuum.start runs exactly
 *   once, the waiting state shows every room as "offen" on this device; the too-short hint appears
 *   only for a configured helper, never without one.
 * - Room list not loaded or empty (AC-172): vacuum.start once, nothing written, the fallback "Auftrag
 *   nicht bekannt" without rows, no alert.
 * - After a stopped whole home run no stop dialog opens (AC-119: only after a room run); Start starts
 *   directly (AC-170).
 * - After an entity change during the helper write the start buttons are released again (14q review).
 * Rooms are those of run-card-fixtures (ids 16, 17, 18, 19, 22) unless stated.
 */

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date((DOCKED_AT + 60) * 1000));
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];
type Mounted = Awaited<ReturnType<typeof mountWith>>;

const ALL_OPEN = [
  "Bathroom, offen",
  "Dining room, offen",
  "Guest room, offen",
  "Hallway, offen",
  "Kitchen, offen",
];
const TOO_SHORT = /Helfer zu kurz|helper too short/i;
const NOT_SHARED = /Auftrag konnte nicht geteilt werden|Job could not be shared/i;
const NOT_KNOWN = /Auftrag nicht bekannt/;

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

interface Setup {
  options?: Parameters<typeof hassForRunCard>[2];
  /** `null` leaves the job helper out of the configuration. */
  jobHelper?: string | null;
}

async function mountWith({ options = {}, jobHelper = JOB_ID }: Setup = {}) {
  const hass = hassForRunCard(LIVE_DOCKED, HISTORY_DOCKED, options);
  const config = jobHelper === null ? {} : { job_helper: jobHelper };
  const mounted = await mountCard(hass, config);
  await flush(mounted.card);
  return { hass, ...mounted };
}

const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
// v0.4.0 (AC-183): "Start" is now the one start button; without a selection it says "Alle Räume reinigen".
const controlStart = (root: ParentNode): HTMLElement | undefined => startButton(root);

async function pressStart(m: Mounted): Promise<void> {
  controlStart(m.root)?.click();
  await flush(m.card);
}

const region = (root: ParentNode): Element | undefined =>
  byRole(root, "region").find((r) =>
    /Reinigungsauftrag|Cleaning job/i.test(r.getAttribute("aria-label") ?? ""),
  );
const rowLabels = (root: ParentNode): string[] => {
  const area = region(root);
  return area
    ? queryAllDeep(area, "li")
        .map((li) => (li.getAttribute("aria-label") ?? "").split(", ").slice(0, 2).join(", "))
        .sort()
    : [];
};
const regionText = (root: ParentNode): string =>
  deepText(region(root) ?? document.createElement("i"));
const controlsText = (root: ParentNode): string =>
  deepText(queryAllDeep(root, ".controls")[0] ?? root);
const controlsAlerts = (root: ParentNode): string =>
  filledAlerts(queryAllDeep(root, ".controls")[0] ?? root)
    .map((a) => deepText(a))
    .join(" ");
const dialogOf = (root: ParentNode): HTMLDialogElement | undefined =>
  (queryAllDeep(root, "dialog") as HTMLDialogElement[]).find((d) => d.open);

describe("no job helper configured (AC-168)", () => {
  it("AC-168: calls vacuum.start exactly once", async () => {
    const m = await mountWith({ jobHelper: null });

    await pressStart(m);

    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("AC-168: writes nothing", async () => {
    const m = await mountWith({ jobHelper: null });

    await pressStart(m);

    expect(setValueCalls(m.hass)).toHaveLength(0);
  });

  it("AC-168: shows the waiting state with all rooms on this device", async () => {
    const m = await mountWith({ jobHelper: null });

    await pressStart(m);

    expect(rowLabels(m.root)).toEqual(ALL_OPEN);
  });

  it("AC-168: shows no 'helper too short' or 'not shared' hint without a configured helper", async () => {
    const m = await mountWith({ jobHelper: null });

    await pressStart(m);

    expect(controlsText(m.root)).not.toMatch(
      new RegExp(`${TOO_SHORT.source}|${NOT_SHARED.source}`, "i"),
    );
  });
});

describe("helper too short for the whole home job (AC-175, AC-64)", () => {
  /** 30 rooms (ids 16 to 45): the whole home job is about 108 characters long. */
  const manyRooms = Object.fromEntries(
    Array.from({ length: 30 }, (_, i) => [String(16 + i), `Room ${16 + i}`]),
  );
  const getMaps = () => Promise.resolve(keyedResponse([{ flag: 0, name: "", rooms: manyRooms }]));

  it("AC-175: writes the job when the helper has max 255", async () => {
    const m = await mountWith({ options: { getMaps, jobAttributes: { max: 255 } } });

    await pressStart(m);

    expect((writtenValue(m.hass) ?? "").length).toBeGreaterThan(100);
  });

  it("AC-175: shows no 'helper too short' hint when the helper has max 255", async () => {
    const m = await mountWith({ options: { getMaps, jobAttributes: { max: 255 } } });

    await pressStart(m);

    expect(controlsText(m.root)).not.toMatch(TOO_SHORT);
  });

  it("AC-175: writes nothing when the helper has no max attribute (100 applies)", async () => {
    const m = await mountWith({ options: { getMaps, jobAttributes: {} } });

    await pressStart(m);

    expect(setValueCalls(m.hass)).toHaveLength(0);
  });

  it("AC-64: still calls vacuum.start once when the helper is too short", async () => {
    const m = await mountWith({ options: { getMaps, jobAttributes: {} } });

    await pressStart(m);

    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("AC-64: tells in the controls that the helper is too short", async () => {
    const m = await mountWith({ options: { getMaps, jobAttributes: {} } });

    await pressStart(m);

    expect(controlsText(m.root)).toMatch(TOO_SHORT);
  });

  it("AC-175: shows the waiting state with all 30 rooms on this device when the helper is too short", async () => {
    const m = await mountWith({ options: { getMaps, jobAttributes: {} } });

    await pressStart(m);

    expect(rowLabels(m.root)).toHaveLength(30);
  });

  it("AC-175: a helper with max above 255 still counts as 255", async () => {
    const m = await mountWith({ options: { getMaps, jobAttributes: { max: 1000 } } });

    await pressStart(m);

    expect(setValueCalls(m.hass)).toHaveLength(1);
  });
});

describe("helper unavailable or missing (ADR 0006 W-3 step 3, AC-66)", () => {
  const variants = [
    ["unavailable", { job: "unavailable" }],
    ["missing entity", { job: null }],
  ] as const;

  it.each(variants)(
    "AC-66: calls vacuum.start once without writing when the helper is %s",
    async (_name, options) => {
      const m = await mountWith({ options });

      await pressStart(m);

      expect([setValueCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([0, 1]);
    },
  );

  it.each(variants)(
    "AC-66: tells that the job was not shared when the helper is %s",
    async (_name, options) => {
      const m = await mountWith({ options });

      await pressStart(m);

      expect(controlsText(m.root)).toMatch(NOT_SHARED);
    },
  );

  it.each(variants)(
    "AC-168: shows the waiting state with all rooms when the helper is %s",
    async (_name, options) => {
      const m = await mountWith({ options });

      await pressStart(m);

      expect(rowLabels(m.root)).toEqual(ALL_OPEN);
    },
  );
});

describe("room list not loaded (AC-172)", () => {
  const failing = { getMaps: () => Promise.reject(new Error("no maps")) };
  const empty = { getMaps: () => Promise.resolve(keyedResponse([])) };
  /** The room list is still loading: the promise never settles during the test. */
  const loading = { getMaps: () => deferred<ReturnType<typeof keyedResponse>>().promise };
  const cases = [
    ["failed", failing],
    ["empty", empty],
    ["still loading", loading],
  ] as const;

  it.each(cases)(
    "AC-172: calls vacuum.start once when the room list is %s",
    async (_name, options) => {
      const m = await mountWith({ options });

      await pressStart(m);

      expect(vacuumStartCalls(m.hass)).toHaveLength(1);
    },
  );

  it.each(cases)("AC-172: writes no job when the room list is %s", async (_name, options) => {
    const m = await mountWith({ options });

    await pressStart(m);

    expect(setValueCalls(m.hass)).toHaveLength(0);
  });

  it.each(cases)(
    "AC-172: shows the fallback 'Auftrag nicht bekannt' without rows when the room list is %s",
    async (_name, options) => {
      const m = await mountWith({ options });

      await pressStart(m);

      expect([regionText(m.root).match(NOT_KNOWN) !== null, rowLabels(m.root)]).toEqual([true, []]);
    },
  );

  it("AC-172: shows no extra alert in the controls", async () => {
    const m = await mountWith({ options: failing });

    await pressStart(m);

    expect(controlsAlerts(m.root)).toBe("");
  });
});

describe("stopped whole home run opens no dialog (AC-119, AC-170)", () => {
  const WHOLE_HOME = jobText({ segments: [16, 17, 18, 19, 22], whole_home: true });

  /** A whole home run that was stopped (vacuum idle) and the Start button pressed. */
  async function stoppedWholeHomeThenStart() {
    vi.setSystemTime(new Date((T + 110) * 1000));
    const base = hassForRunCard({ ...LIVE_HALLWAY, helper: [WHOLE_HOME, T - 2] }, HISTORY_HALLWAY);
    const mounted = await mountCard(base, { job_helper: JOB_ID });
    await flush(mounted.card);
    vi.setSystemTime(new Date((T + 121) * 1000));
    await mounted.update(
      withRunLive(base, { vacuum: ["idle", T + 120], status: ["idle", T + 120] }),
    );
    await flush(mounted.card);
    expect(rowLabels(mounted.root).length).toBeGreaterThan(0);
    controlStart(mounted.root)?.click();
    await flush(mounted.card);
    return { ...mounted, hass: base };
  }

  it("AC-119: shows no stop dialog after a stopped whole home run", async () => {
    const ctx = await stoppedWholeHomeThenStart();

    expect(dialogOf(ctx.root)).toBeUndefined();
  });

  it("AC-170: Start after a stopped whole home run calls vacuum.start once", async () => {
    const ctx = await stoppedWholeHomeThenStart();

    expect(callsOf(ctx.hass, "vacuum", "start")).toHaveLength(1);
  });

  it("AC-170: Start after a stopped whole home run writes a new whole home job", async () => {
    const ctx = await stoppedWholeHomeThenStart();

    expect((writtenValue(ctx.hass) ?? "").split("|").at(-1)).toBe("h");
  });
});

describe("the stop dialog starts the whole home like the Start button (AC-170)", () => {
  /** 30 rooms (ids 16 to 45) and a helper without max: the whole home job does not fit (AC-175). */
  const manyRooms = Object.fromEntries(
    Array.from({ length: 30 }, (_, i) => [String(16 + i), `Room ${16 + i}`]),
  );

  /** A stopped room run, Start pressed (dialog opens), then "Ganze Reinigung starten". */
  async function dialogStartWithShortHelper() {
    vi.setSystemTime(new Date((T + 110) * 1000));
    const hass = hassForRunCard(LIVE_HALLWAY, HISTORY_HALLWAY, {
      jobAttributes: {},
      getMaps: () => Promise.resolve(keyedResponse([{ flag: 0, name: "", rooms: manyRooms }])),
    });
    const mounted = await mountCard(hass, { job_helper: JOB_ID });
    await flush(mounted.card);
    vi.setSystemTime(new Date((T + 121) * 1000));
    await mounted.update(
      withRunLive(hass, { vacuum: ["idle", T + 120], status: ["idle", T + 120] }),
    );
    await flush(mounted.card);
    controlStart(mounted.root)?.click();
    await flush(mounted.card);
    expect(dialogOf(mounted.root)).toBeDefined();
    const start = queryAllDeep(dialogOf(mounted.root) ?? mounted.root, "button").find(
      (b) => nameOf(b) === "Ganze Reinigung starten",
    ) as HTMLElement | undefined;
    start?.click();
    await flush(mounted.card);
    return { ...mounted, hass };
  }

  it("AC-170: starts once and tells 'helper too short' when the job does not fit", async () => {
    const ctx = await dialogStartWithShortHelper();

    expect([vacuumStartCalls(ctx.hass).length, TOO_SHORT.test(controlsText(ctx.root))]).toEqual([
      1,
      true,
    ]);
  });

  it("AC-170: shows the waiting state with all rooms when the job does not fit", async () => {
    const ctx = await dialogStartWithShortHelper();

    expect(rowLabels(ctx.root)).toHaveLength(30);
  });
});

describe("an entity change during the helper write releases the start buttons (14q review, AC-113)", () => {
  const isAriaDisabled = (el: Element | undefined): boolean =>
    el?.getAttribute("aria-disabled") === "true";

  it("AC-113: Start is usable again after the entity changed during the helper write", async () => {
    const write = deferred();
    const m = await mountWith({ options: { setValue: () => write.promise } });
    const other = { ...m.hass.states["vacuum.robert"], entity_id: "vacuum.other" };
    await pressStart(m);
    await m.update({ ...m.hass, states: { ...m.hass.states, "vacuum.other": other } } as never);

    m.card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other", job_helper: JOB_ID });
    write.resolve({ context: {} });
    await flush(m.card);

    expect(isAriaDisabled(controlStart(m.root))).toBe(false);
  });
});
