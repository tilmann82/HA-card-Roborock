import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { deferred } from "./controls-fixtures";
import { RunController } from "./run-controller";
import {
  HISTORY_RUNNING,
  type History,
  hassOf,
  historyAnswer,
  historyMessages,
  IDS,
  jobText,
  LIVE_RUNNING,
  type Live,
  MAPS,
  type RunHass,
  sourcesOf,
  T,
  W,
  withLive,
  withoutCallWS,
  withStates,
} from "./run-fixtures";

/*
 * RunController (increment 13, ADR 0006 decision 3, follow-ups F-7, F-9).
 *
 * Interface fixed by these tests (see run-controller.ts):
 *   new RunController(host); controller.sync(hass, sources) on every update (sources: RunSources);
 *   controller.view (RunView of the reducer), .history ("loading" | "ready" | "unavailable"),
 *   .stale (AC-83); hostConnected/hostDisconnected as ReactiveController.
 *
 * Time: events carry the HA server clock (history `lc ?? lu`, live `last_changed`), never the browser
 * clock. Only the "now" of a `tick` comes from the browser clock; the tests keep both in step with
 * vi.setSystemTime / fake timers. History request form: see fixed expectations in the first tests
 * (one place in production code: src/ha/history.ts).
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

type Host = ReactiveControllerHost & { requestUpdate: Mock };

function makeHost(): Host {
  return {
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  } as unknown as Host;
}

type HistoryInput = History | "fail" | (() => Promise<unknown>);

function answerFor(history: HistoryInput): () => Promise<unknown> {
  if (history === "fail") return () => Promise.reject(new Error("history not available"));
  if (typeof history === "function") return history;
  return () => Promise.resolve(historyAnswer(history));
}

interface Setup {
  now: number;
  live: Live;
  history: HistoryInput;
  sources?: Parameters<typeof sourcesOf>[0];
}

/** Controller connected and synced once at `now` (server seconds), history flushed. */
async function start({ now, live, history, sources }: Setup) {
  vi.setSystemTime(now * 1000);
  const hass = hassOf(live, answerFor(history));
  const host = makeHost();
  const controller = new RunController(host);
  controller.hostConnected();
  const src = sourcesOf(sources);
  controller.sync(hass, src);
  await flush();
  return { controller, host, hass, src };
}

async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(0);
}

/** Moves the fake clock (and fires due timers) to the server second `seconds`. */
async function advanceTo(seconds: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(Math.max(0, seconds * 1000 - Date.now()));
}

const rowsOf = (controller: RunController): string[] =>
  controller.view.rows.map((row) => `${row.name}:${row.status}`);

const NOW_RUNNING = T + 230;

const runningScenario = (overrides: Partial<Setup> = {}) =>
  start({ now: NOW_RUNNING, live: LIVE_RUNNING, history: HISTORY_RUNNING, ...overrides });

/** Kitchen runs from the start, Dining room is reported since T + 20 (not next: a passage for 60 s). */
const LIVE_PASSING: Live = { ...LIVE_RUNNING, room: ["Dining room", T + 20] };
const HISTORY_PASSING: History = {
  ...HISTORY_RUNNING,
  room: [
    ["Kitchen", W],
    ["Dining room", T + 20],
  ],
};
const NOW_PASSING = T + 25;

const passingScenario = (overrides: Partial<Setup> = {}) =>
  start({ now: NOW_PASSING, live: LIVE_PASSING, history: HISTORY_PASSING, ...overrides });

describe("RunController: loading the history (ADR 0006, F-7)", () => {
  it("AC-67: asks the history through callWS once, with the documented form for the four entities", async () => {
    const { hass } = await runningScenario();

    const [message, ...more] = historyMessages(hass);
    expect(more).toEqual([]);
    expect(message).toMatchObject({
      type: "history/history_during_period",
      minimal_response: true,
      no_attributes: true,
      significant_changes_only: false,
    });
    expect([...((message?.entity_ids ?? []) as string[])].sort()).toEqual(
      [IDS.vacuum, IDS.room, IDS.status, IDS.error].sort(),
    );
  });

  it("AC-67: starts the window 60 s before the earlier of the plan time and the last vacuum change", async () => {
    const { hass } = await runningScenario();

    const startTime = historyMessages(hass)[0]?.start_time;
    expect(Date.parse(String(startTime)) / 1000).toBe(W);
  });

  it("AC-67: starts the window 60 s before the last vacuum change when no helper is configured", async () => {
    const { hass } = await runningScenario({ sources: { job_helper: null } });

    expect(Date.parse(String(historyMessages(hass)[0]?.start_time)) / 1000).toBe(T - 60);
  });

  it("AC-120: leaves roles that do not exist out of the entity list", async () => {
    const { hass } = await runningScenario({ sources: { error: null } });

    const ids = historyMessages(hass)[0]?.entity_ids as string[];
    expect([...ids].sort()).toEqual([IDS.vacuum, IDS.room, IDS.status].sort());
  });

  it("AC-67: does not ask again when live updates arrive", async () => {
    const { controller, hass, src } = await runningScenario();

    controller.sync(withLive(hass, { room: ["Hallway", T + 210] }), src);
    controller.sync(withLive(hass, { room: ["Bathroom", T + 220] }), src);
    await flush();

    expect(historyMessages(hass)).toHaveLength(1);
  });

  it("AC-141: widens the window once by 6 h when it contains no run start", async () => {
    // The vacuum resumed from pause at T + 300: the first window shows paused -> cleaning, no start.
    const resumed: Live = {
      ...LIVE_RUNNING,
      vacuum: ["cleaning", T + 300],
      room: ["Kitchen", T + 10],
      helper: undefined,
    };
    const first: History = {
      vacuum: [
        ["paused", T + 240],
        ["cleaning", T + 300],
      ],
      room: [["Kitchen", T + 240]],
    };
    const earlier = T + 240 - 21_600;
    const second: History = {
      vacuum: [
        ["docked", earlier],
        ["cleaning", T],
        ["paused", T + 250],
        ["cleaning", T + 300],
      ],
      room: [["Kitchen", earlier]],
    };
    let call = 0;
    const answers = [first, second];
    const { hass } = await start({
      now: T + 310,
      live: resumed,
      history: () => Promise.resolve(historyAnswer(answers[Math.min(call++, 1)] ?? second)),
      sources: { job_helper: null },
    });

    const messages = historyMessages(hass);
    expect(messages).toHaveLength(2);
    expect(Date.parse(String(messages[1]?.start_time)) / 1000).toBe(earlier);
  });

  it("AC-141: the widened window yields the run start", async () => {
    const resumed: Live = {
      ...LIVE_RUNNING,
      vacuum: ["cleaning", T + 300],
      room: ["Kitchen", T + 10],
    };
    const earlier = T + 240 - 21_600;
    const answers: History[] = [
      {
        vacuum: [
          ["paused", T + 240],
          ["cleaning", T + 300],
        ],
        room: [["Kitchen", T + 240]],
      },
      {
        vacuum: [
          ["docked", earlier],
          ["cleaning", T],
          ["paused", T + 250],
          ["cleaning", T + 300],
        ],
        room: [["Kitchen", earlier]],
      },
    ];
    let call = 0;
    const { controller } = await start({
      now: T + 310,
      live: resumed,
      history: () => Promise.resolve(historyAnswer(answers[Math.min(call++, 1)] ?? {})),
      sources: { job_helper: null },
    });

    expect(controller.view.phase).toBe("running");
  });

  it("AC-82: reports `loading` while the history is pending and `ready` afterwards", async () => {
    const pending = deferred<unknown>();
    const { controller } = await runningScenario({ history: () => pending.promise });
    expect(controller.history).toBe("loading");

    pending.resolve(historyAnswer(HISTORY_RUNNING));
    await flush();

    expect(controller.history).toBe("ready");
  });

  it("AC-67: replays the history to the plan statuses of the run", async () => {
    const { controller } = await runningScenario();

    expect(rowsOf(controller)).toEqual(["Kitchen:done", "Hallway:done", "Dining room:running"]);
  });

  it("AC-69: a room reported before the run start counts as reported at the start (next planned room runs at once)", async () => {
    const { controller } = await runningScenario({
      now: T + 10,
      live: { ...LIVE_RUNNING, room: ["Kitchen", W] },
      history: { ...HISTORY_RUNNING, room: [["Kitchen", W]] },
    });

    expect(controller.view.current).toBe("Kitchen");
  });

  it("AC-69: the start-time room state of the window comes from the history (no room change in the window)", async () => {
    const { controller } = await runningScenario({
      now: T + 10,
      live: { ...LIVE_RUNNING, room: ["Kitchen", T - 5000] },
      history: { ...HISTORY_RUNNING, room: [["Kitchen", W, W]] },
    });

    expect(controller.view.current).toBe("Kitchen");
  });

  it("AC-73: feeds history events of all entities in time order (a room change before the start stays before it)", async () => {
    // Hallway is not the next room; reported since T - 20 but counted from the run start T. At T + 50 it is a passage.
    const { controller } = await runningScenario({
      now: T + 50,
      live: { ...LIVE_RUNNING, room: ["Hallway", T - 20] },
      history: {
        ...HISTORY_RUNNING,
        room: [
          ["unknown", W],
          ["Hallway", T - 20],
        ],
      },
    });

    expect(controller.view.passing).toBe("Hallway");
  });

  it("AC-73: time base is last_changed, not last_updated, of a history row", async () => {
    // Dining room changed at T + 100, an attribute update touched last_updated at T + 150.
    // By last_changed it has been reported for 70 s at T + 170 and runs; by last_updated only for 20 s.
    const { controller } = await runningScenario({
      now: T + 170,
      live: { ...LIVE_RUNNING, room: ["Dining room", T + 100] },
      history: {
        ...HISTORY_RUNNING,
        room: [
          ["unknown", W],
          ["Dining room", T + 100, T + 150],
        ],
      },
    });

    expect(controller.view.current).toBe("Dining room");
  });

  it("AC-142: unavailable between docked and cleaning does not hide the run start", async () => {
    const { controller } = await runningScenario({
      history: {
        ...HISTORY_RUNNING,
        vacuum: [
          ["docked", W],
          ["unavailable", T - 1],
          ["cleaning", T],
        ],
      },
    });

    expect(controller.view.phase).toBe("running");
  });

  it("AC-142: a history that ends in an unavailable vacuum keeps the run alive", async () => {
    const { controller } = await runningScenario({
      history: {
        ...HISTORY_RUNNING,
        vacuum: [
          ["docked", W],
          ["cleaning", T],
          ["unavailable", T + 220],
        ],
      },
      live: { ...LIVE_RUNNING, vacuum: ["unavailable", T + 220] },
    });

    expect(controller.view.phase).toBe("running");
  });
});

describe("RunController: same result on every device (AC-67)", () => {
  it("AC-67: a card opened mid-run shows the same view as a card that followed the run live", async () => {
    // Device A is open from before the run and receives only live updates.
    const quiet: Live = {
      vacuum: ["docked", T - 3000],
      room: ["Kitchen", T - 3000],
      status: ["charging", T - 3000],
      error: ["none", T - 3000],
      select: ["Map 0", T - 3600],
      helper: ["", T - 3000],
    };
    const before: History = {
      vacuum: [["docked", T - 3060]],
      room: [["Kitchen", T - 3060]],
      status: [["charging", T - 3060]],
      error: [["none", T - 3060]],
    };
    const a = await start({ now: T - 100, live: quiet, history: before });
    let hass: RunHass = a.hass;
    const steps: Array<[number, Live]> = [
      [T - 2, { helper: [jobText(), T - 2] }],
      [T, { vacuum: ["cleaning", T] }],
      [T + 1, { status: ["segment_cleaning", T + 1] }],
      [T + 100, { room: ["Hallway", T + 100] }],
      [T + 200, { room: ["Dining room", T + 200] }],
    ];
    for (const [at, update] of steps) {
      await advanceTo(at);
      hass = withLive(hass, update);
      a.controller.sync(hass, a.src);
      await flush();
    }
    await advanceTo(NOW_RUNNING);
    const live = a.controller.view;

    // Device B is opened at NOW_RUNNING and reads the history.
    const b = await runningScenario();

    expect(b.controller.view).toEqual(live);
  });
});

describe("RunController: fallback (AC-77 to AC-80)", () => {
  it("AC-77: without a helper the visited rooms count as done only after 60 s, the active room runs", async () => {
    // Kitchen 90 s (done), Bathroom 20 s (a passage, not listed), Hallway now (running).
    const { controller } = await start({
      now: T + 150,
      live: { ...LIVE_RUNNING, room: ["Hallway", T + 110], helper: undefined },
      history: {
        vacuum: [
          ["docked", T - 60],
          ["cleaning", T],
        ],
        room: [
          ["unknown", T - 60],
          ["Kitchen", T],
          ["Bathroom", T + 90],
          ["Hallway", T + 110],
        ],
        status: [["segment_cleaning", T + 1]],
        error: [["none", T - 60]],
      },
      sources: { job_helper: null },
    });

    expect(rowsOf(controller)).toEqual(["Kitchen:done", "Hallway:running"]);
  });

  it("AC-77: the fallback shows the hint that the order is unknown", async () => {
    const { controller } = await runningScenario({ sources: { job_helper: null } });

    expect(controller.view).toMatchObject({ has_plan: false, notice: "order_unknown" });
  });

  it("AC-78: an empty helper gives the fallback without plan", async () => {
    const { controller } = await runningScenario({
      live: { ...LIVE_RUNNING, helper: ["", T - 3000] },
    });

    expect(controller.view.has_plan).toBe(false);
  });

  it("AC-78: a helper entity that does not exist gives the fallback without plan", async () => {
    const { controller } = await runningScenario({ live: { ...LIVE_RUNNING, helper: undefined } });

    expect(controller.view.has_plan).toBe(false);
  });

  it("AC-78: a plan written 200 s before the run start is not assigned", async () => {
    const { controller } = await runningScenario({
      live: { ...LIVE_RUNNING, helper: [jobText({ started_at: T - 200 }), T - 200] },
    });

    expect(controller.view.has_plan).toBe(false);
  });

  it("AC-78: a plan of another map than the selected one is not assigned", async () => {
    const { controller } = await runningScenario({
      live: { ...LIVE_RUNNING, helper: [jobText({ map_flag: 1 }), T - 2] },
    });

    expect(controller.view.has_plan).toBe(false);
  });

  it("AC-79: foreign text in the helper gives the fallback without a crash", async () => {
    const { controller } = await runningScenario({
      live: { ...LIVE_RUNNING, helper: ["remember the milk", T - 2] },
    });

    expect(controller.view).toMatchObject({ has_plan: false, phase: "running" });
  });

  it("AC-80: without a readable history no plan is assigned although the helper fits", async () => {
    const { controller } = await runningScenario({ history: "fail" });

    expect(controller.view.has_plan).toBe(false);
  });

  it("AC-80: without a readable history only the active room is shown", async () => {
    // The controller needs no history to show the room: it takes it from the live states.
    const { controller } = await runningScenario({ history: "fail" });

    expect(rowsOf(controller)).toEqual(["Dining room:running"]);
  });

  it("AC-80: without a readable history the fallback is flagged as such", async () => {
    const { controller } = await runningScenario({ history: "fail" });

    expect(controller.history).toBe("unavailable");
  });

  it("AC-80: the fallback without history still says the order is unknown", async () => {
    const { controller } = await runningScenario({ history: "fail" });

    expect(controller.view.notice).toBe("order_unknown");
  });

  it("AC-80: hass without callWS gives the unavailable history without a crash", async () => {
    vi.setSystemTime(NOW_RUNNING * 1000);
    const hass = withoutCallWS(hassOf(LIVE_RUNNING, answerFor(HISTORY_RUNNING)));
    const controller = new RunController(makeHost());
    controller.hostConnected();

    controller.sync(hass, sourcesOf());
    await flush();

    expect(controller.history).toBe("unavailable");
  });

  it("AC-80: without hass nothing is requested and nothing throws", async () => {
    const controller = new RunController(makeHost());
    controller.hostConnected();

    expect(() => controller.sync(undefined, sourcesOf())).not.toThrow();
    expect(controller.view.phase).toBe("none");
  });
});

describe("RunController: plan from the helper (AC-67, AC-140, AC-141)", () => {
  const TWO_MAPS = [
    {
      flag: 0,
      name: "Erdgeschoss",
      rooms: [
        { id: 22, name: "Kitchen" },
        { id: 19, name: "Hallway" },
      ],
    },
    {
      flag: 1,
      name: "Obergeschoss",
      rooms: [
        { id: 22, name: "Attic" },
        { id: 19, name: "Landing" },
      ],
    },
  ];

  it("AC-67: takes names and map flag from the rooms of the selected map", async () => {
    const { controller } = await start({
      now: T + 10,
      live: {
        ...LIVE_RUNNING,
        select: ["Obergeschoss", T - 3600],
        room: ["Attic", W],
        helper: [jobText({ map_flag: 1, segments: [22, 19] }), T - 2],
      },
      history: { ...HISTORY_RUNNING, room: [["Attic", W]] },
      sources: { maps: TWO_MAPS },
    });

    expect(rowsOf(controller)).toEqual(["Attic:running", "Landing:open"]);
  });

  it("AC-78: a plan for map 1 is not assigned while the select shows map 0", async () => {
    const { controller } = await start({
      now: T + 10,
      live: {
        ...LIVE_RUNNING,
        select: ["Erdgeschoss", T - 3600],
        room: ["Attic", W],
        helper: [jobText({ map_flag: 1, segments: [22, 19] }), T - 2],
      },
      history: { ...HISTORY_RUNNING, room: [["Attic", W]] },
      sources: { maps: TWO_MAPS },
    });

    expect(controller.view.has_plan).toBe(false);
  });

  it("AC-140: rooms with the same name are assigned in plan order", async () => {
    const sameName = [
      {
        flag: 0,
        name: "",
        rooms: [
          { id: 16, name: "Bath" },
          { id: 18, name: "Hall" },
          { id: 17, name: "Bath" },
        ],
      },
    ];
    const { controller } = await start({
      now: T + 230,
      live: {
        ...LIVE_RUNNING,
        room: ["Bath", T + 200],
        helper: [jobText({ segments: [16, 18, 17] }), T - 2],
      },
      history: {
        ...HISTORY_RUNNING,
        room: [
          ["Bath", W],
          ["Hall", T + 100],
          ["Bath", T + 200],
        ],
      },
      sources: { maps: sameName },
    });

    expect(controller.view.rows.map((row) => `${row.segment_id}:${row.status}`)).toEqual([
      "16:done",
      "18:done",
      "17:running",
    ]);
  });

  it("AC-141: a plan that arrives late (rooms loaded after the run start) is replayed with the history", async () => {
    const { controller, hass, src } = await runningScenario({ sources: { maps: null } });
    expect(controller.view.has_plan).toBe(false);

    controller.sync(hass, { ...src, maps: MAPS });
    await flush();

    expect(rowsOf(controller)).toEqual(["Kitchen:done", "Hallway:done", "Dining room:running"]);
  });

  it("AC-141: a helper written by another device during the run is adopted and replayed", async () => {
    const { controller, hass, src } = await runningScenario({
      live: { ...LIVE_RUNNING, helper: ["", T - 3000] },
    });
    expect(controller.view.has_plan).toBe(false);

    controller.sync(withLive(hass, { helper: [jobText(), T + 205] }), src);
    await flush();

    expect(rowsOf(controller)).toEqual(["Kitchen:done", "Hallway:done", "Dining room:running"]);
  });

  it("AC-141: a late plan that does not belong to the run is not adopted", async () => {
    const { controller, hass, src } = await runningScenario({
      live: { ...LIVE_RUNNING, helper: ["", T - 3000] },
    });

    controller.sync(withLive(hass, { helper: [jobText({ started_at: T - 500 }), T + 205] }), src);
    await flush();

    expect(controller.view.has_plan).toBe(false);
  });
});

describe("RunController: live updates (AC-69 to AC-76, AC-83)", () => {
  const dockedLive: Live = {
    vacuum: ["docked", T - 560],
    room: ["Kitchen", T - 560],
    status: ["charging", T - 560],
    error: ["none", T - 560],
    select: ["Map 0", T - 3600],
    helper: [jobText(), T - 2],
  };
  const dockedHistory: History = {
    vacuum: [["docked", T - 560]],
    room: [["Kitchen", T - 560]],
    status: [["charging", T - 560]],
    error: [["none", T - 560]],
  };

  it("AC-69: a run that starts live gets the plan and runs the room reported before the start", async () => {
    const { controller, hass, src } = await start({
      now: T - 1,
      live: dockedLive,
      history: dockedHistory,
    });
    expect(controller.view.phase).toBe("none");

    await advanceTo(T + 3);
    controller.sync(withLive(hass, { vacuum: ["cleaning", T] }), src);
    await flush();

    expect(controller.view).toMatchObject({ phase: "running", has_plan: true, current: "Kitchen" });
  });

  it("AC-70: a live room change to the next planned room completes the room before", async () => {
    const { controller, hass, src } = await runningScenario({
      now: T + 10,
      live: { ...LIVE_RUNNING, room: ["Kitchen", W] },
      history: { ...HISTORY_RUNNING, room: [["Kitchen", W]] },
    });

    await advanceTo(T + 100);
    controller.sync(withLive(hass, { room: ["Hallway", T + 100] }), src);
    await flush();

    expect(rowsOf(controller)).toEqual(["Kitchen:done", "Hallway:running", "Dining room:open"]);
  });

  it("AC-76: a live return to the dock completes the run", async () => {
    const { controller, hass, src } = await runningScenario({
      now: T + 300,
      live: { ...LIVE_RUNNING, room: ["Dining room", T + 200] },
    });

    let next = withLive(hass, { vacuum: ["returning", T + 301] });
    controller.sync(next, src);
    await advanceTo(T + 330);
    next = withLive(next, { vacuum: ["docked", T + 330] });
    controller.sync(next, src);
    await flush();

    expect(controller.view.phase).toBe("completed");
  });

  it("AC-142: a live unavailable vacuum does not end the run", async () => {
    const { controller, hass, src } = await runningScenario();

    controller.sync(withLive(hass, { vacuum: ["unavailable", T + 240] }), src);
    await flush();

    expect(controller.view.phase).toBe("running");
  });

  it("AC-83: an unavailable room sensor keeps the statuses of the rooms", async () => {
    const { controller, hass, src } = await runningScenario();

    controller.sync(withLive(hass, { room: ["unavailable", T + 240] }), src);
    await flush();

    expect(rowsOf(controller)).toEqual(["Kitchen:done", "Hallway:done", "Dining room:running"]);
  });

  it("AC-83: an unavailable room sensor is flagged as stale", async () => {
    const { controller } = await runningScenario({
      live: { ...LIVE_RUNNING, room: ["unavailable", T + 210] },
    });

    expect(controller.stale).toBe(true);
  });

  it("AC-83: an unavailable helper is flagged as stale", async () => {
    const { controller } = await runningScenario({
      live: { ...LIVE_RUNNING, helper: ["unavailable", T + 210] },
    });

    expect(controller.stale).toBe(true);
  });

  it("AC-83: an unavailable helper keeps the plan of the run", async () => {
    // The helper is not part of the history, so the plan can only be known from a readable state
    // seen before the helper became unavailable.
    const { controller, hass, src } = await runningScenario();

    controller.sync(withLive(hass, { helper: ["unavailable", T + 210] }), src);
    await flush();

    expect(controller.view.has_plan).toBe(true);
  });

  it("AC-83: nothing is flagged as stale while all sources answer", async () => {
    const { controller } = await runningScenario();

    expect(controller.stale).toBe(false);
  });
});

describe("RunController: change detection and updates", () => {
  it("does not request an update when hass changes but no state of the run sources did", async () => {
    const { controller, host, hass, src } = await runningScenario();
    host.requestUpdate.mockClear();

    controller.sync({ ...hass, states: { ...hass.states } }, src);
    controller.sync(withLive(hass, {}), src);
    await flush();

    expect(host.requestUpdate).not.toHaveBeenCalled();
  });

  it("does not request an update when a state arrives again with the same last_changed", async () => {
    const { controller, host, hass, src } = await runningScenario();
    host.requestUpdate.mockClear();

    controller.sync(withLive(hass, { room: ["Dining room", T + 200] }), src);
    await flush();

    expect(host.requestUpdate).not.toHaveBeenCalled();
  });

  it("requests an update when a live room change changes the view", async () => {
    const { controller, host, hass, src } = await runningScenario({
      now: T + 10,
      live: { ...LIVE_RUNNING, room: ["Kitchen", W] },
      history: { ...HISTORY_RUNNING, room: [["Kitchen", W]] },
    });
    host.requestUpdate.mockClear();

    await advanceTo(T + 100);
    controller.sync(withLive(hass, { room: ["Hallway", T + 100] }), src);
    await flush();

    expect(host.requestUpdate).toHaveBeenCalled();
  });

  it("requests an update when the history arrives", async () => {
    const pending = deferred<unknown>();
    const { host } = await runningScenario({ history: () => pending.promise });
    host.requestUpdate.mockClear();

    pending.resolve(historyAnswer(HISTORY_RUNNING));
    await flush();

    expect(host.requestUpdate).toHaveBeenCalled();
  });

  it("has an empty view before anything was loaded", () => {
    const controller = new RunController(makeHost());

    expect(controller.view).toMatchObject({ phase: "none", rows: [], has_plan: false });
  });
});

describe("RunController: 60 s dwell timer (F-4)", () => {
  it("AC-73: a passage becomes the running room after 60 s without a new hass update", async () => {
    const { controller } = await passingScenario();
    expect(controller.view.passing).toBe("Dining room");

    await advanceTo(T + 81);

    expect(controller.view).toMatchObject({
      current: "Dining room",
      passing: null,
      notice: "out_of_order",
    });
  });

  it("AC-73: the passage is still a passage shortly before the 60 s are over", async () => {
    const { controller } = await passingScenario();

    await advanceTo(T + 79);

    expect(controller.view).toMatchObject({ current: "Kitchen", passing: "Dining room" });
  });

  it("AC-73: asks the host for an update when the timer changed the view", async () => {
    const { host } = await passingScenario();
    host.requestUpdate.mockClear();

    await advanceTo(T + 81);

    expect(host.requestUpdate).toHaveBeenCalled();
  });

  it("starts no timer while no passage is pending", async () => {
    await runningScenario();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts no timer for a docked robot", async () => {
    await start({
      now: T,
      live: { vacuum: ["docked", T - 100], room: ["Kitchen", T - 100], helper: ["", T - 100] },
      history: { vacuum: [["docked", T - 160]], room: [["Kitchen", T - 160]] },
    });

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-73: uses at most one timer for a pending passage", async () => {
    const { controller, hass, src } = await passingScenario();

    controller.sync(withLive(hass, { status: ["segment_cleaning", T + 1] }), src);
    controller.sync(withLive(hass, { status: ["segment_cleaning", T + 2] }), src);
    await flush();

    expect(vi.getTimerCount()).toBeLessThanOrEqual(1);
  });

  it("clears the timer when the host disconnects", async () => {
    const { controller } = await passingScenario();

    controller.hostDisconnected();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the timer when the vacuum entity changes", async () => {
    const { controller, hass } = await passingScenario();
    const other = withStates(hass, { "vacuum.other": ["docked", T - 100] });

    controller.sync(
      other,
      sourcesOf({
        vacuum: "vacuum.other",
        current_room: null,
        status: null,
        error: null,
        selected_map: null,
        job_helper: null,
        maps: null,
      }),
    );
    await flush();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts at most one timer after a reconnect", async () => {
    const { controller, hass, src } = await passingScenario();

    controller.hostDisconnected();
    controller.hostConnected();
    controller.sync(hass, src);
    await flush();

    expect(vi.getTimerCount()).toBeLessThanOrEqual(1);
  });

  it("AC-73: still turns a passage into the running room after a reconnect", async () => {
    const { controller, hass, src } = await passingScenario();

    controller.hostDisconnected();
    controller.hostConnected();
    controller.sync(hass, src);
    await flush();
    await advanceTo(T + 81);

    expect(controller.view.current).toBe("Dining room");
  });
});

describe("RunController: no periodic polling (F-4, review round 1)", () => {
  const countTimeouts = () => vi.spyOn(globalThis, "setTimeout");

  it("F-4: a lasting passage through a room outside the plan leaves no timer after the 60 s", async () => {
    // Bathroom is not in the plan (Kitchen, Hallway, Dining room); reported since T + 20.
    const { controller } = await passingScenario({
      live: { ...LIVE_PASSING, room: ["Bathroom", T + 20] },
      history: {
        ...HISTORY_PASSING,
        room: [
          ["Kitchen", W],
          ["Bathroom", T + 20],
        ],
      },
    });
    expect(controller.view.passing).toBe("Bathroom");

    await advanceTo(T + 81);
    await advanceTo(T + 300);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("F-4: a lasting passage through a room outside the plan does not schedule timers again and again", async () => {
    await passingScenario({
      live: { ...LIVE_PASSING, room: ["Bathroom", T + 20] },
      history: {
        ...HISTORY_PASSING,
        room: [
          ["Kitchen", W],
          ["Bathroom", T + 20],
        ],
      },
    });
    await advanceTo(T + 81);
    const spy = countTimeouts();

    await advanceTo(T + 300);

    expect(spy).not.toHaveBeenCalled();
  });

  it("F-4: a lasting passage through an already finished room leaves no timer after the 60 s", async () => {
    // Kitchen is done once Hallway runs (T + 60); the robot drives back through Kitchen at T + 150.
    const { controller } = await start({
      now: T + 155,
      live: { ...LIVE_RUNNING, room: ["Kitchen", T + 150] },
      history: {
        ...HISTORY_RUNNING,
        room: [
          ["Kitchen", W],
          ["Hallway", T + 60],
          ["Kitchen", T + 150],
        ],
      },
    });
    expect(rowsOf(controller)).toContain("Kitchen:done");

    await advanceTo(T + 211);
    await advanceTo(T + 400);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("F-4: a lasting passage through an already finished room does not schedule timers again and again", async () => {
    await start({
      now: T + 155,
      live: { ...LIVE_RUNNING, room: ["Kitchen", T + 150] },
      history: {
        ...HISTORY_RUNNING,
        room: [
          ["Kitchen", W],
          ["Hallway", T + 60],
          ["Kitchen", T + 150],
        ],
      },
    });
    await advanceTo(T + 211);
    const spy = countTimeouts();

    await advanceTo(T + 400);

    expect(spy).not.toHaveBeenCalled();
  });

  it("F-4: keeps exactly one timer while the deadline of a plan room passage is in the future", async () => {
    await passingScenario();

    await advanceTo(T + 60);

    expect(vi.getTimerCount()).toBe(1);
  });
});

describe("RunController: browser clock differs from the server clock (review round 1)", () => {
  /** Like `start`, but the browser clock runs `skew` seconds ahead of the server clock. */
  async function startSkewed(skew: number) {
    vi.setSystemTime((NOW_PASSING + skew) * 1000);
    const hass = hassOf(LIVE_PASSING, answerFor(HISTORY_PASSING));
    const controller = new RunController(makeHost());
    controller.hostConnected();
    controller.sync(hass, sourcesOf());
    await flush();
    return controller;
  }

  /** Moves the clocks by `seconds` (server and browser clock run at the same speed). */
  const elapse = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

  /**
   * Browser clock 90 s ahead: the card shows Kitchen, then the live change into Dining room
   * (server time T + 20) arrives with the browser clock at server time + 90 s.
   */
  async function startAhead() {
    vi.setSystemTime((T + 19 + 90) * 1000);
    const hass = hassOf(
      { ...LIVE_PASSING, room: ["Kitchen", W] },
      answerFor({ ...HISTORY_PASSING, room: [["Kitchen", W]] }),
    );
    const controller = new RunController(makeHost());
    controller.hostConnected();
    controller.sync(hass, sourcesOf());
    await flush();
    await elapse(1); // browser T + 110, server T + 20
    controller.sync(withLive(hass, { room: ["Dining room", T + 20] }), sourcesOf());
    await flush();
    return controller;
  }

  it("AC-73: a browser clock 90 s ahead does not turn a fresh passage into the running room", async () => {
    const controller = await startAhead();

    expect(controller.view).toMatchObject({ current: "Kitchen", passing: "Dining room" });
  });

  it("AC-73: a browser clock 90 s ahead still keeps the passage shortly before the 60 s (server time)", async () => {
    const controller = await startAhead();

    await elapse(50); // server T + 70

    expect(controller.view).toMatchObject({ current: "Kitchen", passing: "Dining room" });
  });

  it("AC-73: a browser clock 90 s ahead turns the passage into the running room after 60 s (server time)", async () => {
    const controller = await startAhead();

    await elapse(65); // server T + 85

    expect(controller.view).toMatchObject({ current: "Dining room", passing: null });
  });

  it("AC-73: a browser clock 90 s behind keeps the passage shortly before the 60 s (server time)", async () => {
    const controller = await startSkewed(-90);

    await elapse(50); // server T + 75

    expect(controller.view).toMatchObject({ current: "Kitchen", passing: "Dining room" });
  });

  it("AC-73: a browser clock 90 s behind turns the passage into the running room after 60 s (server time), not 90 s later", async () => {
    const controller = await startSkewed(-90);

    await elapse(65); // server T + 90

    expect(controller.view).toMatchObject({ current: "Dining room", passing: null });
  });

  describe("same clock, card opened long after the room change (review round 2)", () => {
    /** Dining room has been reported since T + 20; the card opens at T + 120 (age 100 s, no skew). */
    const openLate = () => start({ now: T + 120, live: LIVE_PASSING, history: HISTORY_PASSING });

    it("AC-73: a room reported for 100 s is the running room, not a passage, when the card opens", async () => {
      const { controller } = await openLate();

      expect(controller.view).toMatchObject({ current: "Dining room", passing: null });
    });

    it("AC-73: after the next room change the long-reported room stays current and the new room is the passage", async () => {
      const { controller, hass, src } = await openLate();

      await elapse(5);
      controller.sync(withLive(hass, { room: ["Bathroom", T + 125] }), src);
      await flush();

      expect(controller.view).toMatchObject({ current: "Dining room", passing: "Bathroom" });
    });

    it("AC-73: after a reconnect a room reported for 130 s is still the running room", async () => {
      const { controller, hass, src } = await openLate();

      controller.hostDisconnected();
      controller.hostConnected();
      await elapse(10);
      controller.sync(hass, src);
      await flush();

      expect(controller.view).toMatchObject({ current: "Dining room", passing: null });
    });

    it("AC-73: after a reconnect the next room change still shows the new room as the passage", async () => {
      const { controller, hass, src } = await openLate();

      controller.hostDisconnected();
      controller.hostConnected();
      await elapse(10);
      controller.sync(hass, src);
      await flush();
      await elapse(5);
      controller.sync(withLive(hass, { room: ["Bathroom", T + 135] }), src);
      await flush();

      expect(controller.view).toMatchObject({ current: "Dining room", passing: "Bathroom" });
    });
  });

  describe("gap in the update stream (increment 13a, limit a)", () => {
    const KITCHEN_ONLY: History = { ...HISTORY_PASSING, room: [["Kitchen", W]] };
    const LIVE_KITCHEN: Live = { ...LIVE_PASSING, room: ["Kitchen", W] };

    it("AC-73: a room change inside a long gap of the update stream does not count as a clock offset", async () => {
      // Same clock. The connection breaks at T + 20 (tab in the background); the room changes to
      // Dining room at T + 20 and the card wakes up 200 s later.
      const { controller, hass, src } = await start({
        now: T + 19,
        live: LIVE_KITCHEN,
        history: KITCHEN_ONLY,
      });
      await elapse(200); // browser and server T + 219, no sync meanwhile

      controller.sync(withLive(hass, { room: ["Dining room", T + 20] }), src);
      await flush();

      expect(controller.view).toMatchObject({ current: "Dining room", passing: null });
    });

    it("AC-73: after the gap the clock is still judged correctly (a later live change keeps its passage)", async () => {
      const { controller, hass, src } = await start({
        now: T + 19,
        live: LIVE_KITCHEN,
        history: KITCHEN_ONLY,
      });
      await elapse(200);
      const woken = withLive(hass, { room: ["Dining room", T + 20] });
      controller.sync(woken, src);
      await flush();

      await elapse(5); // T + 224
      controller.sync(withLive(woken, { room: ["Bathroom", T + 224] }), src);
      await flush();

      expect(controller.view).toMatchObject({ current: "Dining room", passing: "Bathroom" });
    });

    it("AC-73: a room change arriving with a later sync after the gap does not count as a clock offset (grace period)", async () => {
      // Same clock. After waking up the frontend reports in several syncs: first without news,
      // a few seconds later with the room change that happened during the gap (age ~ 200 s).
      const { controller, hass, src } = await start({
        now: T + 19,
        live: LIVE_KITCHEN,
        history: KITCHEN_ONLY,
      });
      await elapse(200);
      controller.sync(hass, src); // first sync after the gap, nothing new
      await flush();
      await elapse(3);
      controller.sync(hass, src); // continuous again, still nothing new
      await flush();
      await elapse(2); // browser and server T + 224

      controller.sync(withLive(hass, { room: ["Dining room", T + 20] }), src);
      await flush();

      expect(controller.view).toMatchObject({ current: "Dining room", passing: null });
    });

    it("AC-73: after the grace period a later live change keeps its passage on the same clock", async () => {
      const { controller, hass, src } = await start({
        now: T + 19,
        live: LIVE_KITCHEN,
        history: KITCHEN_ONLY,
      });
      await elapse(200);
      controller.sync(hass, src);
      await flush();
      await elapse(3);
      const woken = withLive(hass, { room: ["Dining room", T + 20] });
      controller.sync(woken, src);
      await flush();

      await elapse(5); // T + 228
      controller.sync(withLive(woken, { room: ["Bathroom", T + 228] }), src);
      await flush();

      expect(controller.view).toMatchObject({ current: "Dining room", passing: "Bathroom" });
    });

    it("AC-73: after the grace period a browser clock 90 s ahead is corrected again by a real live change", async () => {
      // Browser T + 109 = server T + 19. Gap of 200 s, then syncs every 10 s for 40 s (grace over).
      vi.setSystemTime((T + 19 + 90) * 1000);
      const hass = hassOf(LIVE_KITCHEN, answerFor(KITCHEN_ONLY));
      const controller = new RunController(makeHost());
      controller.hostConnected();
      controller.sync(hass, sourcesOf());
      await flush();
      await elapse(200);
      controller.sync(hass, sourcesOf()); // after the gap
      for (let i = 0; i < 4; i += 1) {
        await elapse(10);
        controller.sync(hass, sourcesOf());
      }
      await elapse(1); // server T + 260, browser T + 350: the change arrives with age 90 s
      controller.sync(withLive(hass, { room: ["Dining room", T + 260] }), sourcesOf());
      await flush();

      expect(controller.view).toMatchObject({ current: "Kitchen", passing: "Dining room" });
    });

    it("AC-73: a browser clock 90 s ahead is still corrected when the update stream is continuous", async () => {
      // Server T + 60 = browser T + 150; syncs at most 25 s apart; the room changes at server T + 100.
      vi.setSystemTime((T + 60 + 90) * 1000);
      const hass = hassOf(LIVE_KITCHEN, answerFor(KITCHEN_ONLY));
      const controller = new RunController(makeHost());
      controller.hostConnected();
      controller.sync(hass, sourcesOf());
      await flush();
      await elapse(25);
      controller.sync(hass, sourcesOf());
      await elapse(14);
      controller.sync(hass, sourcesOf());
      await elapse(1); // server T + 100, browser T + 190: the change arrives with age 90 s
      controller.sync(withLive(hass, { room: ["Dining room", T + 100] }), sourcesOf());
      await flush();

      expect(controller.view).toMatchObject({ current: "Kitchen", passing: "Dining room" });
    });
  });

  describe("live plan with a browser clock 40 s ahead, not corrected (increment 13a, limit b)", () => {
    /**
     * Browser 40 s ahead of the server; no plan yet. At server T + 100 the helper gets the plan,
     * at server T + 102 the room changes to Dining room (a passage: Hallway is next in the plan).
     */
    async function planThenRoomChange() {
      const live: Live = { ...LIVE_RUNNING, room: ["Kitchen", W], helper: ["", T - 3000] };
      vi.setSystemTime((T + 100 + 40) * 1000);
      const hass = hassOf(live, answerFor({ ...HISTORY_RUNNING, room: [["Kitchen", W]] }));
      const controller = new RunController(makeHost());
      controller.hostConnected();
      controller.sync(hass, sourcesOf());
      await flush();
      await elapse(1);
      const planned = withLive(hass, { helper: [jobText(), T + 101] });
      controller.sync(planned, sourcesOf());
      await flush();
      await elapse(1);
      controller.sync(withLive(planned, { room: ["Dining room", T + 102] }), sourcesOf());
      await flush();
      return controller;
    }

    it("AC-73: a room change after a live plan update is dated with its own timestamp (60 s rule)", async () => {
      const controller = await planThenRoomChange();

      await elapse(30); // server T + 132, browser T + 172; own stamp T + 102 + 60 is over, not T + 141 + 60

      expect(controller.view).toMatchObject({ current: "Dining room", passing: null });
    });

    it("AC-73: a room change after a live plan update is still a passage shortly after the change", async () => {
      const controller = await planThenRoomChange();

      await elapse(8); // server T + 110

      expect(controller.view).toMatchObject({ current: "Kitchen", passing: "Dining room" });
    });
  });
});

describe("RunController: history window (AC-67, review round 1)", () => {
  const startOf = (hass: RunHass): number =>
    Date.parse(String(historyMessages(hass)[0]?.start_time)) / 1000;

  it("AC-67: a plan time up to 120 s before the vacuum change still widens the window", async () => {
    const { hass } = await runningScenario({
      live: { ...LIVE_RUNNING, helper: [jobText({ started_at: T - 100 }), T - 100] },
    });

    expect(startOf(hass)).toBe(T - 160);
  });

  it("AC-67: a plan time more than 120 s before the vacuum change does not widen the window", async () => {
    const { hass } = await runningScenario({
      live: { ...LIVE_RUNNING, helper: [jobText({ started_at: T - 130 }), T - 130] },
    });

    expect(startOf(hass)).toBe(T - 60);
  });

  it("AC-67: a stale started_at of 5 days in the helper does not stretch the window", async () => {
    const fiveDays = 5 * 86_400;
    const { hass } = await runningScenario({
      live: { ...LIVE_RUNNING, helper: [jobText({ started_at: T - fiveDays }), T - fiveDays] },
    });

    expect(startOf(hass)).toBe(T - 60);
  });
});

describe("RunController: live buffer, stale flag, unavailable helper (review round 1)", () => {
  it("AC-67: an event in the live buffer and in the history (ms vs µs time) acts only once", async () => {
    const pending = deferred<unknown>();
    const quiet: Live = { ...LIVE_RUNNING, room: ["unknown", W] };
    const { controller, hass, src } = await start({
      now: T + 110,
      live: quiet,
      history: () => pending.promise,
    });

    // Live states carry millisecond times, the history microsecond times of the same changes.
    controller.sync(withLive(hass, { room: ["Hallway", T + 50.25] }), src);
    controller.sync(withLive(hass, { room: ["Dining room", T + 100.5] }), src);
    pending.resolve(
      historyAnswer({
        ...HISTORY_RUNNING,
        room: [
          ["Kitchen", W],
          ["Hallway", T + 50.250123],
          ["Dining room", T + 100.500123],
        ],
      }),
    );
    await flush();

    expect(rowsOf(controller)).toEqual(["Kitchen:done", "Hallway:done", "Dining room:running"]);
  });

  it("AC-83: a helper that becomes unavailable live is flagged as stale", async () => {
    const { controller, hass, src } = await runningScenario();
    expect(controller.stale).toBe(false);

    controller.sync(withLive(hass, { helper: ["unavailable", T + 210] }), src);
    await flush();

    expect(controller.stale).toBe(true);
  });

  it("AC-83: a helper that is unavailable when the card opens does not crash and gives the fallback", async () => {
    const { controller } = await runningScenario({
      live: { ...LIVE_RUNNING, helper: ["unavailable", T + 210] },
    });

    expect(controller).toMatchObject({ history: "ready" });
    expect(controller.view).toMatchObject({ phase: "running", has_plan: false });
  });
});

describe("RunController: error text (AC-120)", () => {
  const erroring = (overrides: Partial<Live> = {}): Setup => ({
    now: T + 40,
    live: { ...LIVE_RUNNING, room: ["Kitchen", W], ...overrides },
    history: {
      vacuum: [
        ["docked", W],
        ["cleaning", T],
      ],
      room: [["Kitchen", W]],
      status: [["segment_cleaning", T + 1]],
      error: [["none", W]],
    },
  });

  it("AC-120: remembers the error value of a live error until the vacuum leaves paused", async () => {
    const { controller, hass, src } = await start(erroring());

    await advanceTo(T + 50);
    let next = withLive(hass, { vacuum: ["error", T + 50], error: ["wheels_suspended", T + 50] });
    controller.sync(next, src);
    await advanceTo(T + 51);
    next = withLive(next, { vacuum: ["paused", T + 51], error: ["none", T + 51] });
    controller.sync(next, src);
    await flush();

    expect(controller.view).toMatchObject({ phase: "paused", error: "wheels_suspended" });
  });

  it("AC-120: clears the text when the vacuum resumes cleaning", async () => {
    const { controller, hass, src } = await start(erroring());

    await advanceTo(T + 50);
    let next = withLive(hass, { vacuum: ["error", T + 50], error: ["wheels_suspended", T + 50] });
    controller.sync(next, src);
    await advanceTo(T + 51);
    next = withLive(next, { vacuum: ["paused", T + 51], error: ["none", T + 51] });
    controller.sync(next, src);
    await advanceTo(T + 60);
    next = withLive(next, { vacuum: ["cleaning", T + 60] });
    controller.sync(next, src);
    await flush();

    expect(controller.view.error).toBeNull();
  });

  it("AC-120: a card opened while paused reads the error from the same history request", async () => {
    const { controller, hass } = await start({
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

    expect(controller.view).toMatchObject({ phase: "paused", error: "wheels_suspended" });
    expect(historyMessages(hass)).toHaveLength(1);
  });

  it("AC-120: without a readable history the paused card shows no error text and does not crash", async () => {
    const { controller } = await start({
      now: T + 100,
      live: { ...LIVE_RUNNING, vacuum: ["paused", T + 51], error: ["none", T + 51] },
      history: "fail",
    });

    expect(controller.view.error).toBeNull();
  });
});

describe("RunController: races", () => {
  it("applies live updates that arrive during loading after the history, in their order", async () => {
    const pending = deferred<unknown>();
    const quiet: Live = { ...LIVE_RUNNING, room: ["unknown", W] };
    const { controller, hass, src } = await start({
      now: T + 25,
      live: quiet,
      history: () => pending.promise,
    });

    controller.sync(withLive(hass, { room: ["Kitchen", T + 10] }), src);
    controller.sync(withLive(hass, { room: ["Hallway", T + 20] }), src);
    pending.resolve(
      historyAnswer({
        vacuum: [
          ["docked", W],
          ["cleaning", T],
        ],
        room: [["unknown", W]],
        status: [["segment_cleaning", T + 1]],
        error: [["none", W]],
      }),
    );
    await flush();

    expect(rowsOf(controller)).toEqual(["Kitchen:done", "Hallway:running", "Dining room:open"]);
  });

  it("discards a history answer that arrives after the vacuum entity changed", async () => {
    const stale = deferred<unknown>();
    const fresh = deferred<unknown>();
    const answers = [stale, fresh];
    let call = 0;
    const { controller, hass } = await runningScenario({
      history: () => (answers[call++] ?? fresh).promise,
    });

    controller.sync(
      withStates(hass, { "vacuum.other": ["docked", T - 100] }),
      sourcesOf({
        vacuum: "vacuum.other",
        current_room: null,
        status: null,
        error: null,
        selected_map: null,
        job_helper: null,
        maps: null,
      }),
    );
    fresh.resolve({ "vacuum.other": [{ s: "docked", lu: T - 160 }] });
    await flush();
    stale.resolve(historyAnswer(HISTORY_RUNNING));
    await flush();

    expect(controller.view.phase).toBe("none");
  });

  it("asks a new history for the new entities when the vacuum entity changes", async () => {
    const { controller, hass } = await runningScenario();

    controller.sync(
      withStates(hass, { "vacuum.other": ["docked", T - 100] }),
      sourcesOf({
        vacuum: "vacuum.other",
        current_room: null,
        status: null,
        error: null,
        selected_map: null,
        job_helper: null,
        maps: null,
      }),
    );
    await flush();

    expect(historyMessages(hass)[1]?.entity_ids).toEqual(["vacuum.other"]);
  });

  it("ignores a history answer that arrives after the host disconnected", async () => {
    const pending = deferred<unknown>();
    const { controller, host } = await runningScenario({ history: () => pending.promise });
    host.requestUpdate.mockClear();

    controller.hostDisconnected();
    pending.resolve(historyAnswer(HISTORY_RUNNING));
    await flush();

    expect(host.requestUpdate).not.toHaveBeenCalled();
    expect(controller.view.phase).toBe("none");
  });

  it("starts the history again after a reconnect", async () => {
    const { controller, hass, src } = await runningScenario();

    controller.hostDisconnected();
    controller.hostConnected();
    controller.sync(hass, src);
    await flush();

    expect(historyMessages(hass)).toHaveLength(2);
  });

  it("a rejected history after a newer request started does not mark the new one as unavailable", async () => {
    const stale = deferred<unknown>();
    const answers: Array<() => Promise<unknown>> = [
      () => stale.promise,
      () => Promise.resolve(historyAnswer(HISTORY_RUNNING)),
    ];
    let call = 0;
    const { controller, hass, src } = await runningScenario({
      history: () => (answers[call++] ?? answers[1])?.() ?? Promise.resolve({}),
    });

    controller.hostDisconnected();
    controller.hostConnected();
    controller.sync(hass, src);
    await flush();
    stale.reject(new Error("late failure"));
    await flush();

    expect(controller.history).toBe("ready");
  });
});
