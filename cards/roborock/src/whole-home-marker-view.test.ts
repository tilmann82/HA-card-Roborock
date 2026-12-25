import { render } from "lit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FEATURES, withVacuumState } from "./controls-fixtures";
import { buildControls } from "./core/actions";
import type { RunView } from "./core/run-reducer";
import "./index";
import { translator } from "./i18n";
import { JOB_ID } from "./job-fixtures";
import {
  DOCKED_AT,
  HISTORY_DOCKED,
  HISTORY_HALLWAY,
  hassForRunCard,
  LIVE_DOCKED,
  LIVE_HALLWAY,
} from "./run-card-fixtures";
import { jobText, T } from "./run-fixtures";
import { byRole, deepText, filledAlerts, mountCard, queryAllDeep, settle } from "./test-dom";
import { type ControlsState, renderControls } from "./ui/controls-view";
import { type RunListState, renderRunList } from "./ui/run-list-view";

/*
 * Increment 14s (design brief v0.3.3 "Ganzes Haus"; AC-168, AC-169, AC-173, AC-174, AC-66):
 * - Marker: a neutral pill `.job-pill[data-kind="scope"]`, FIRST child of `.job-pills`, with the text
 *   "Ganzes Haus" / "Whole home", only when `view.whole_home`, in every phase; none for a room plan or
 *   without a plan; no text about an order. Not rendered in the loading state.
 * - Region name: "Reinigungsauftrag, Ganzes Haus" / "Cleaning job, Whole home".
 * - Hint "job not shared": `ControlsState.hint` (translated text or null) renders in `.controls` as
 *   `.notice.info` inside a polite `role="status"` live region (always in the DOM), never as alert;
 *   real errors (`modeError`, failed, timedOut) stay `role="alert"`.
 * - i18n: keys `job_whole_home` and `job_title_whole_home` in de and en.
 * Not testable in happy-dom: contrast, wrapping, forced-colors (visual check).
 */

const de = translator("de") as (key: string) => string;
const en = translator("en") as (key: string) => string;

const BASE_VIEW: RunView = {
  phase: "running",
  has_plan: true,
  rows: [
    { segment_id: 16, name: "Dining room", status: "running" },
    { segment_id: 17, name: "Hallway", status: "open" },
  ],
  done_count: 0,
  total: 2,
  current: "Dining room",
  passing: null,
  notice: null,
  error: null,
  waiting: false,
  started_at: T,
  whole_home: false,
};

const listState = (view: Partial<RunView>, rest: Partial<RunListState> = {}): RunListState => ({
  view: { ...BASE_VIEW, ...view },
  history: "ready",
  stale: false,
  active: true,
  announcement: "",
  end_text: null,
  ...rest,
});

function renderList(state: RunListState, language = "de"): HTMLElement {
  const host = document.createElement("div");
  render(renderRunList(state, translator(language)), host);
  return host;
}

const pillsOf = (host: ParentNode): Element[] => [
  ...(host.querySelector(".job-pills")?.children ?? []),
];
const scopePill = (host: ParentNode): Element | undefined =>
  pillsOf(host).find((p) => p.getAttribute("data-kind") === "scope");

afterEach(() => {
  document.body.innerHTML = "";
});

describe("whole home marker pill (AC-173, AC-169)", () => {
  it("AC-173: shows the neutral pill 'Ganzes Haus' for a whole home plan", () => {
    const host = renderList(listState({ whole_home: true }));

    expect(scopePill(host)?.textContent?.trim()).toBe("Ganzes Haus");
  });

  it("AC-173: shows the pill as 'Whole home' in English", () => {
    const host = renderList(listState({ whole_home: true }), "en");

    expect(scopePill(host)?.textContent?.trim()).toBe("Whole home");
  });

  it("AC-173: the pill is a job pill", () => {
    const host = renderList(listState({ whole_home: true }));

    expect(scopePill(host)?.classList.contains("job-pill")).toBe(true);
  });

  it("AC-173: the pill is the first child of the pills, before the result pill", () => {
    const host = renderList(listState({ whole_home: true, phase: "completed" }));

    expect(pillsOf(host)[0]?.getAttribute("data-kind")).toBe("scope");
  });

  it("AC-173: the pill precedes the 'not up to date' pill", () => {
    const host = renderList(listState({ whole_home: true }, { stale: true }));

    expect(pillsOf(host).map((p) => p.getAttribute("data-kind"))).toEqual(["scope", "stale"]);
  });

  it.each([
    ["starting", true],
    ["running", false],
    ["paused", false],
    ["completed", false],
    ["aborted", false],
    ["ended", false],
  ] as const)("AC-169: shows the pill in phase %s", (phase, waiting) => {
    const host = renderList(listState({ whole_home: true, phase, waiting }));

    expect(scopePill(host)).toBeDefined();
  });

  it("AC-169: shows the pill in the waiting state with all rooms open", () => {
    const host = renderList(
      listState({
        whole_home: true,
        phase: "starting",
        waiting: true,
        current: null,
        rows: [
          { segment_id: 16, name: "Dining room", status: "open" },
          { segment_id: 17, name: "Hallway", status: "open" },
        ],
      }),
    );

    expect(scopePill(host)?.textContent?.trim()).toBe("Ganzes Haus");
  });

  it("AC-173: shows no pill for a room plan", () => {
    const host = renderList(listState({ whole_home: false }));

    expect(scopePill(host)).toBeUndefined();
  });

  it("AC-173: shows no pill without a plan (fallback)", () => {
    const host = renderList(
      listState({ whole_home: false, has_plan: false, rows: [], total: 0, notice: "plan_unknown" }),
    );

    expect(scopePill(host)).toBeUndefined();
  });

  it("AC-173: renders no pill in the loading state", () => {
    const host = renderList(listState({ whole_home: true }, { history: "loading" }));

    expect(host.querySelector('.job-pill[data-kind="scope"]')).toBeNull();
  });

  it("AC-174: the pill text says nothing about an order", () => {
    const text = scopePill(renderList(listState({ whole_home: true })))?.textContent ?? "";

    expect(text).not.toMatch(/nächst|zuerst|danach|nacheinander|next|first|then|order|\d/i);
  });

  it("AC-174: the rows carry no numbers or order words with a whole home plan", () => {
    const host = renderList(listState({ whole_home: true }));

    const labels = queryAllDeep(host, "li").map((li) => li.getAttribute("aria-label") ?? "");
    expect(labels).toEqual(["Dining room, läuft", "Hallway, offen"]);
  });
});

describe("region name carries the whole home marking (AC-173)", () => {
  it("AC-173: the region is named 'Reinigungsauftrag, Ganzes Haus'", () => {
    const host = renderList(listState({ whole_home: true }));

    expect(host.querySelector('[role="region"]')?.getAttribute("aria-label")).toBe(
      "Reinigungsauftrag, Ganzes Haus",
    );
  });

  it("AC-173: the region is named 'Cleaning job, Whole home' in English", () => {
    const host = renderList(listState({ whole_home: true }), "en");

    expect(host.querySelector('[role="region"]')?.getAttribute("aria-label")).toBe(
      "Cleaning job, Whole home",
    );
  });

  it("AC-173: the region of a room plan stays 'Reinigungsauftrag'", () => {
    const host = renderList(listState({ whole_home: false }));

    expect(host.querySelector('[role="region"]')?.getAttribute("aria-label")).toBe(
      "Reinigungsauftrag",
    );
  });

  it("AC-173: the visible title stays 'Reinigungsauftrag' (marking is in the pill)", () => {
    const host = renderList(listState({ whole_home: true }));

    expect(host.querySelector(".job-title")?.textContent?.trim()).toBe("Reinigungsauftrag");
  });
});

describe("i18n of the whole home texts (AC-173)", () => {
  it("AC-173: has the pill text in German", () => {
    expect(de("job_whole_home")).toBe("Ganzes Haus");
  });

  it("AC-173: has the pill text in English", () => {
    expect(en("job_whole_home")).toBe("Whole home");
  });

  it("AC-173: has the region title with a scope placeholder in German", () => {
    expect(de("job_title_whole_home")).toBe("{title}, {scope}");
  });

  it("AC-173: has the region title with a scope placeholder in English", () => {
    expect(en("job_title_whole_home")).toBe("{title}, {scope}");
  });
});

describe("whole home marker on the card (AC-173, AC-169)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  type Card = Parameters<typeof settle>[0];
  async function flush(card: Card): Promise<void> {
    await vi.advanceTimersByTimeAsync(0);
    await settle(card);
  }
  const region = (root: ParentNode): Element | undefined =>
    byRole(root, "region").find((r) =>
      /Reinigungsauftrag|Cleaning job/i.test(r.getAttribute("aria-label") ?? ""),
    );

  async function mountRunning(whole: boolean) {
    vi.setSystemTime(new Date((T + 110) * 1000));
    const job = jobText({ segments: [16, 17, 18, 19, 22], ...(whole ? { whole_home: true } : {}) });
    const hass = hassForRunCard({ ...LIVE_HALLWAY, helper: [job, T - 2] }, HISTORY_HALLWAY);
    const mounted = await mountCard(hass, { job_helper: JOB_ID });
    await flush(mounted.card);
    return mounted;
  }

  it("AC-173: a reloaded card with a whole home job shows the pill first", async () => {
    const { root } = await mountRunning(true);

    const first = queryAllDeep(region(root) ?? root, ".job-pills > *")[0];
    expect(first?.getAttribute("data-kind")).toBe("scope");
  });

  it("AC-173: a reloaded card with a whole home job names the region with the marking", async () => {
    const { root } = await mountRunning(true);

    expect(region(root)?.getAttribute("aria-label")).toBe("Reinigungsauftrag, Ganzes Haus");
  });

  it("AC-173: a reloaded card with a room job shows no scope pill", async () => {
    const { root } = await mountRunning(false);

    expect(queryAllDeep(region(root) ?? root, '.job-pill[data-kind="scope"]')).toEqual([]);
  });

  it("AC-169: Start without selection shows the pill in the waiting state", async () => {
    vi.setSystemTime(new Date((DOCKED_AT + 60) * 1000));
    const hass = hassForRunCard(LIVE_DOCKED, HISTORY_DOCKED);
    const m = await mountCard(hass, { job_helper: JOB_ID });
    await flush(m.card);

    const start = queryAllDeep(m.root, ".controls button").find((b) =>
      /^start/i.test(b.getAttribute("aria-label") ?? b.textContent?.trim() ?? ""),
    ) as HTMLElement | undefined;
    start?.click();
    await flush(m.card);

    expect(queryAllDeep(region(m.root) ?? m.root, '.job-pill[data-kind="scope"]')).toHaveLength(1);
  });
});

const CONTROLS_STATE: Omit<ControlsState, "hint"> = {
  pending: null,
  failed: null,
  timedOut: false,
  modeError: null,
  startLocked: false,
};
const HINT = "Auftrag konnte nicht geteilt werden";

function renderControlsWith(extra: Record<string, unknown>, language = "de"): HTMLElement {
  const host = document.createElement("div");
  const state = { ...CONTROLS_STATE, ...extra } as ControlsState;
  render(
    renderControls(
      buildControls({ supported_features: DEFAULT_FEATURES, state: "cleaning" }),
      state,
      translator(language),
      () => undefined,
    ),
    host,
  );
  return host;
}

describe("hint 'job not shared' is a polite status, not an alert (AC-66, AC-168, AC-175)", () => {
  it("AC-66: shows the hint as an info notice", () => {
    const host = renderControlsWith({ hint: HINT });

    expect(host.querySelector(".notice.info")?.textContent?.trim()).toBe(HINT);
  });

  it("AC-66: the info notice sits inside a polite role=status region of the controls", () => {
    const host = renderControlsWith({ hint: HINT });

    const notice = host.querySelector(".controls .notice.info");
    expect(notice?.closest('[role="status"]')?.getAttribute("role")).toBe("status");
  });

  it("AC-66: the hint is not inside an alert", () => {
    const host = renderControlsWith({ hint: HINT });

    expect(host.querySelector('[role="alert"] .notice')).toBeNull();
  });

  it("AC-66: the hint raises no filled alert", () => {
    const host = renderControlsWith({ hint: HINT });

    expect(filledAlerts(host)).toEqual([]);
  });

  it("AC-66: the hint does not use the error style (no plain .notice without .info)", () => {
    const host = renderControlsWith({ hint: HINT });

    expect(host.querySelectorAll(".notice:not(.info)")).toHaveLength(0);
  });

  it("AC-66: the status region is always in the DOM, empty without hint", () => {
    const host = renderControlsWith({ hint: null });

    const regions = [...host.querySelectorAll('.controls [role="status"]')];
    expect(
      regions.some(
        (r) => r.querySelector(".notice") === null && !r.classList.contains("visually-hidden"),
      ),
    ).toBe(true);
  });

  it("AC-66: there is exactly one status region with hint and pending together", () => {
    const host = renderControlsWith({ hint: HINT, pending: "pause" });

    expect(host.querySelectorAll('.controls [role="status"]')).toHaveLength(1);
  });

  it("AC-66: hint and sending text are both inside the one status region", () => {
    const host = renderControlsWith({ hint: HINT, pending: "pause" });

    const text = host.querySelector('.controls [role="status"]')?.textContent ?? "";
    expect(text).toMatch(/Auftrag konnte nicht geteilt werden/);
    expect(text).toMatch(/send|sende/i);
  });

  it("AC-66: the status region itself is never visually hidden", () => {
    const host = renderControlsWith({ hint: HINT, pending: "pause" });

    expect(
      host.querySelector('.controls [role="status"]')?.classList.contains("visually-hidden"),
    ).toBe(false);
  });

  it("AC-66: the sending text alone stays visually hidden", () => {
    const host = renderControlsWith({ hint: null, pending: "pause" });

    const hidden = host.querySelector('.controls [role="status"] .visually-hidden');
    expect(hidden?.textContent).toMatch(/send|sende/i);
  });

  it("AC-66: the status region stays the same element from empty to hint", () => {
    const host = document.createElement("div");
    const draw = (extra: Record<string, unknown>) =>
      render(
        renderControls(
          buildControls({ supported_features: DEFAULT_FEATURES, state: "cleaning" }),
          { ...CONTROLS_STATE, ...extra } as ControlsState,
          translator("de"),
          () => undefined,
        ),
        host,
      );
    draw({ hint: null });
    const before = host.querySelector('[role="status"]');

    draw({ hint: HINT });

    expect(host.querySelector('[role="status"]')).toBe(before);
  });

  it("AC-66: the status region stays the same element through sending, empty and hint", () => {
    const host = document.createElement("div");
    const draw = (extra: Record<string, unknown>) =>
      render(
        renderControls(
          buildControls({ supported_features: DEFAULT_FEATURES, state: "cleaning" }),
          { ...CONTROLS_STATE, ...extra } as ControlsState,
          translator("de"),
          () => undefined,
        ),
        host,
      );
    draw({ hint: null, pending: "pause" });
    const first = host.querySelector('[role="status"]');
    const seen: (Element | null)[] = [];

    for (const extra of [
      { hint: null, pending: null },
      { hint: HINT, pending: null },
      { hint: HINT, pending: "pause" },
      { hint: null, pending: "pause" },
      { hint: null, pending: null },
    ]) {
      draw(extra);
      seen.push(host.querySelector('[role="status"]'));
    }

    expect(seen.every((el) => el === first)).toBe(true);
  });

  it("AC-66: shows the English hint text", () => {
    const host = renderControlsWith({ hint: "Job could not be shared" }, "en");

    expect(host.querySelector(".notice.info")?.textContent?.trim()).toBe("Job could not be shared");
  });

  it("AC-66: a mode error stays an alert", () => {
    const host = renderControlsWith({ modeError: "Start abgebrochen", hint: null });

    expect(filledAlerts(host).map((a) => deepText(a))).toEqual(["Start abgebrochen"]);
  });

  it("AC-66: a timeout stays an alert", () => {
    const host = renderControlsWith({ timedOut: true });

    expect(filledAlerts(host)).toHaveLength(1);
  });

  it("AC-66: error and hint can stand together, the error stays the only alert", () => {
    const host = renderControlsWith({ modeError: "Start abgebrochen", hint: HINT });

    expect(filledAlerts(host).map((a) => deepText(a))).toEqual(["Start abgebrochen"]);
    expect(host.querySelector(".notice.info")?.textContent?.trim()).toBe(HINT);
  });

  it("AC-66: the hint does not hide the buttons", () => {
    const host = renderControlsWith({ hint: HINT });

    expect(host.querySelectorAll(".controls button").length).toBeGreaterThan(0);
  });
});

describe("hint 'job not shared' on the card (AC-66)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date((DOCKED_AT + 60) * 1000));
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  async function startWithRejectedWrite() {
    const hass = hassForRunCard(LIVE_DOCKED, HISTORY_DOCKED, {
      setValue: () => Promise.reject(new Error("write failed")),
    });
    const m = await mountCard(hass, { job_helper: JOB_ID });
    await vi.advanceTimersByTimeAsync(0);
    await settle(m.card);
    const start = queryAllDeep(m.root, ".controls button").find((b) =>
      /^start/i.test(b.getAttribute("aria-label") ?? b.textContent?.trim() ?? ""),
    ) as HTMLElement | undefined;
    start?.click();
    await vi.advanceTimersByTimeAsync(0);
    await settle(m.card);
    await m.update(withVacuumState(hass, "cleaning"));
    await vi.advanceTimersByTimeAsync(0);
    await settle(m.card);
    return m;
  }

  it("AC-66: the card shows the hint as info notice in a status region", async () => {
    const m = await startWithRejectedWrite();

    const notice = queryAllDeep(m.root, ".controls .notice.info").find((n) =>
      /Auftrag konnte nicht geteilt werden/.test(n.textContent ?? ""),
    );
    expect(notice?.closest('[role="status"]')?.getAttribute("role")).toBe("status");
  });

  it("AC-66: the card raises no alert for the hint", async () => {
    const m = await startWithRejectedWrite();

    expect(filledAlerts(queryAllDeep(m.root, ".controls")[0] ?? m.root)).toEqual([]);
  });
});
