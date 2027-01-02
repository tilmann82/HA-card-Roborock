import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { HISTORY_DONE, LIVE_DONE } from "./launch-fixtures";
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
  type Row,
  type RunHass,
  sourcesOf,
  T,
  W,
  withLive,
} from "./run-fixtures";

/*
 * RunController after increment 14k (ADR 0006 addendum v0.3.2, V-3; AC-155, AC-154, AC-67, AC-71,
 * AC-81): the history window starts 60 s before the plan time of the job helper (no upper limit), so a
 * finished run with a plan is rebuilt after a reload; a replayed result without a plan is hidden
 * (view stays `none`); the 6 h widening only applies while the vacuum is active.
 *
 * The fake `history/history_during_period` answers like HA: rows from the requested start on, plus the
 * state before the start dated at the start (include_start_time_state). `everything` ignores the start
 * and answers all rows (used where the replay rule, not the window, is under test).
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

async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(0);
}

const DAY = 86_400;

/** The card opened while get_maps is still running. */
const LOADING = { maps: null, maps_loading: true };

function windowed(history: History): (message: Record<string, unknown>) => Promise<unknown> {
  return async (message) => {
    const start = Date.parse(String(message.start_time)) / 1000;
    const cut: Record<string, Row[]> = {};
    for (const [role, rows] of Object.entries(history)) {
      const inside = rows.filter((row) => row[1] >= start);
      const before = rows.filter((row) => row[1] < start).at(-1);
      cut[role] = before ? [[before[0], start], ...inside] : [...inside];
    }
    return historyAnswer(cut);
  };
}

const everything = (history: History) => async (): Promise<unknown> => historyAnswer(history);

interface Setup {
  now: number;
  live?: Live;
  answer?: (message: Record<string, unknown>) => Promise<unknown>;
  history?: History;
  sources?: Parameters<typeof sourcesOf>[0];
}

async function start({ now, live = LIVE_DONE, history = HISTORY_DONE, answer, sources }: Setup) {
  vi.setSystemTime(now * 1000);
  const hass = hassOf(live, answer ?? windowed(history));
  const controller = new RunController(makeHost());
  controller.hostConnected();
  const src = sourcesOf(sources);
  controller.sync(hass, src);
  await flush();
  return { controller, hass, src };
}

const rowsOf = (controller: RunController): string[] =>
  controller.view.rows.map((row) => `${row.name}:${row.status}`);

const startOf = (hass: RunHass, index = 0): number =>
  Date.parse(String(historyMessages(hass)[index]?.start_time)) / 1000;

/** The run of LIVE_DONE/HISTORY_DONE moved `offset` seconds into the past (plan, rows and states). */
function shifted(offset: number): { live: Live; history: History } {
  const live: Live = {
    vacuum: ["docked", T + 330 - offset],
    room: ["Dining room", T + 200 - offset],
    status: ["charging", T + 331 - offset],
    error: ["none", W - offset],
    select: ["Map 0", T - 3600 - offset],
    helper: [jobText({ started_at: T - 2 - offset }), T - 2 - offset],
  };
  const history: History = Object.fromEntries(
    Object.entries(HISTORY_DONE).map(([role, rows]) => [
      role,
      rows.map(([state, at]): Row => [state, at - offset]),
    ]),
  );
  return { live, history };
}

/** A later run without plan (started in the vacuum app): Bathroom, ended regularly at T + 1330. */
const FOREIGN: History = {
  vacuum: [
    ...(HISTORY_DONE.vacuum ?? []),
    ["cleaning", T + 1000],
    ["returning", T + 1300],
    ["docked", T + 1330],
  ],
  room: [...(HISTORY_DONE.room ?? []), ["Bathroom", T + 1100]],
  status: [...(HISTORY_DONE.status ?? []), ["segment_cleaning", T + 1001], ["charging", T + 1331]],
  error: HISTORY_DONE.error ?? [],
};
const LIVE_FOREIGN: Live = {
  ...LIVE_DONE,
  vacuum: ["docked", T + 1330],
  room: ["Bathroom", T + 1100],
  status: ["charging", T + 1331],
};

/**
 * `count` live vacuum changes, one per sync, dated just after the history. The first one is dated inside
 * the replayed run: a replay sorts it there, so the run ends as completed; the live view is `running`.
 */
function floodVacuum(
  controller: RunController,
  hass: RunHass,
  src: ReturnType<typeof sourcesOf>,
  count: number,
): RunHass {
  let current = hass;
  for (let i = 0; i < count; i += 1) {
    const state = i % 2 === 0 ? "cleaning" : "returning";
    const at = i === 0 ? T + 100 : T + DAY + i;
    current = withLive(current, { vacuum: [state, at] });
    controller.sync(current, src);
  }
  return current;
}

describe("RunController: window from the plan start (AC-67, AC-155)", () => {
  it("AC-67: the window starts 60 s before the plan time of a finished run, however long ago", async () => {
    const { live, history } = shifted(5 * DAY);
    const { hass } = await start({ now: T + 1000, live, history });

    expect(startOf(hass)).toBe(W - 5 * DAY);
  });

  it("AC-67: the long window asks state changes only, in one request", async () => {
    const { live, history } = shifted(5 * DAY);
    const { hass } = await start({ now: T + 1000, live, history });

    expect([historyMessages(hass).length, historyMessages(hass)[0]]).toEqual([
      1,
      expect.objectContaining({
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      }),
    ]);
  });
});

describe("RunController: result of a finished run after reloading (AC-155, AC-71, AC-154)", () => {
  const NEXT_DAY = T + DAY;

  it("AC-155: the next day a completed run with plan is shown as completed", async () => {
    const { controller } = await start({ now: NEXT_DAY });

    expect(controller.view.phase).toBe("completed");
  });

  it("AC-155: the rebuilt result has the plan rows, all done", async () => {
    const { controller } = await start({ now: NEXT_DAY });

    expect(rowsOf(controller)).toEqual(["Kitchen:done", "Hallway:done", "Dining room:done"]);
  });

  it("AC-155: the rebuilt result keeps the run start for the end time basis (AC-158)", async () => {
    const { controller } = await start({ now: NEXT_DAY });

    expect(controller.view.started_at).toBe(T);
  });

  it("AC-155: the rebuilt result is the same as the view of a card that followed the run live", async () => {
    // The resume window (360 s after `docked` at T + 330, ADR 0010) has expired in both cases.
    const live = await start({ now: T + 330 + 360 + 10 });
    const reloaded = await start({ now: NEXT_DAY });

    expect(reloaded.controller.view).toEqual(live.controller.view);
  });

  it("AC-155: a run with an unvisited planned room is shown as aborted after the reload", async () => {
    const { controller } = await start({
      now: NEXT_DAY,
      history: { ...HISTORY_DONE, room: [["Kitchen", W]] },
    });

    expect(controller.view.phase).toBe("aborted");
  });

  it("AC-155: a plan 5 days old gives the same result", async () => {
    const { live, history } = shifted(5 * DAY);

    const { controller } = await start({ now: T + 1000, live, history });

    expect([controller.view.phase, rowsOf(controller)]).toEqual([
      "completed",
      ["Kitchen:done", "Hallway:done", "Dining room:done"],
    ]);
  });

  it("AC-154: later hass updates (idle, charging, new status) keep the rebuilt result", async () => {
    const { controller, hass, src } = await start({ now: NEXT_DAY });

    controller.sync(
      withLive(hass, {
        vacuum: ["idle", NEXT_DAY + 5],
        status: ["charging", NEXT_DAY + 5],
      }),
      src,
    );

    expect(controller.view.phase).toBe("completed");
  });

  it("AC-155: maps that load after the replay (get_maps is slower than the history) still give the result", async () => {
    const { controller, hass, src } = await start({ now: NEXT_DAY, sources: LOADING });

    controller.sync(hass, { ...src, maps: MAPS, maps_loading: false });

    expect([controller.view.phase, rowsOf(controller)]).toEqual([
      "completed",
      ["Kitchen:done", "Hallway:done", "Dining room:done"],
    ]);
  });

  it("AC-155: maps that never arrive do not hold back a live run", async () => {
    const { controller, hass, src } = await start({ now: NEXT_DAY, sources: LOADING });

    controller.sync(withLive(hass, { vacuum: ["cleaning", NEXT_DAY + 5] }), src);

    expect(controller.view.phase).toBe("running");
  });

  it("AC-155: live events while the maps load arrive once, in order, after the maps came", async () => {
    const { controller, hass, src } = await start({ now: NEXT_DAY, sources: LOADING });
    const running = withLive(hass, { vacuum: ["cleaning", NEXT_DAY + 5] });
    controller.sync(running, src);
    const before = controller.view;

    controller.sync(running, { ...src, maps: MAPS, maps_loading: false });

    expect([controller.view.phase, controller.view.started_at]).toEqual([
      "running",
      before.started_at,
    ]);
  });

  it("AC-155: 300 live events while the maps load are all kept, so the replay still happens", async () => {
    const { controller, hass, src } = await start({ now: NEXT_DAY, sources: LOADING });
    const last = floodVacuum(controller, hass, src, 300);

    const live = controller.view.phase;
    controller.sync(last, { ...src, maps: MAPS, maps_loading: false });

    expect([live, controller.view.phase]).toEqual(["running", "completed"]);
  });

  it("AC-155: more than 500 live events while the maps load give up the replay, the live view stays", async () => {
    // Plan older than 600 s at the live run start (AC-318): only the absence of replay rows is under test.
    const live: Live = { ...LIVE_DONE, helper: [jobText({ started_at: T - 1000 }), T - 1000] };
    const { controller, hass, src } = await start({ now: NEXT_DAY, live, sources: LOADING });
    const last = floodVacuum(controller, hass, src, 501);
    const phase = controller.view.phase;

    controller.sync(last, { ...src, maps: MAPS, maps_loading: false });

    expect([phase, controller.view.phase, rowsOf(controller)]).toEqual(["running", "running", []]);
  });

  it("AC-155: an own launch while the maps load stays after the replay", async () => {
    const { controller, hass, src } = await start({ now: NEXT_DAY, sources: LOADING });
    controller.launch(null, [], null);

    controller.sync(hass, { ...src, maps: MAPS, maps_loading: false });

    expect(controller.view.waiting).toBe(true);
  });

  it("AC-155: disconnecting while the maps load clears the state", async () => {
    const { controller, hass, src } = await start({ now: NEXT_DAY, sources: LOADING });

    controller.hostDisconnected();
    controller.hostConnected();
    controller.sync(hass, { ...src, maps: MAPS, maps_loading: false });
    await flush();

    expect(controller.history).toBe("ready");
  });

  it("AC-155: after reconnecting, maps do not replay the history of the disconnected session", async () => {
    let requests = 0;
    const answer = async (message: Record<string, unknown>): Promise<unknown> => {
      requests += 1;
      if (requests > 1) throw new Error("history not readable");
      return windowed(HISTORY_DONE)(message);
    };
    const { controller, hass, src } = await start({ now: NEXT_DAY, answer, sources: LOADING });
    controller.hostDisconnected();
    controller.hostConnected();
    controller.sync(hass, src);
    await flush();
    const unavailable = controller.view;

    controller.sync(hass, { ...src, maps: MAPS, maps_loading: false });

    expect([controller.history, controller.view.phase, controller.view.rows]).toEqual([
      "unavailable",
      unavailable.phase,
      [],
    ]);
  });

  it("AC-155: a failed maps load ends the waiting, later maps do not replay", async () => {
    const { controller, hass, src } = await start({ now: NEXT_DAY, sources: LOADING });
    controller.sync(hass, { ...src, maps_loading: false });

    controller.sync(hass, { ...src, maps: MAPS, maps_loading: false });

    expect(controller.view.phase).toBe("none");
  });

  it("AC-155: without a job helper nothing waits for the maps", async () => {
    const { controller, hass, src } = await start({
      now: NEXT_DAY,
      sources: { ...LOADING, job_helper: null },
    });

    controller.sync(hass, { ...src, maps: MAPS, maps_loading: false });

    expect(controller.view.phase).toBe("none");
  });

  it("AC-155: without a job helper a live event of the loading time is not replayed in history order", async () => {
    const { controller, hass, src } = await start({
      now: NEXT_DAY,
      sources: { ...LOADING, job_helper: null },
    });
    // dated inside the replayed run: a replay would sort it there and end the run as docked
    const running = withLive(hass, { vacuum: ["cleaning", T + 100] });
    controller.sync(running, src);

    controller.sync(running, { ...src, maps: MAPS, maps_loading: false });

    expect(controller.view.phase).toBe("running");
  });

  it("AC-155: while the history loads no result appears", async () => {
    const pending = new Promise<unknown>(() => undefined);

    const { controller } = await start({ now: NEXT_DAY, answer: () => pending });

    expect([controller.history, controller.view.phase]).toEqual(["loading", "none"]);
  });
});

describe("RunController: no plan, no result of a replayed run (AC-155, AC-81)", () => {
  const NEXT_DAY = T + DAY;

  it("AC-155: an empty helper shows no result for a finished run in the history", async () => {
    const { controller } = await start({
      now: NEXT_DAY,
      live: { ...LIVE_DONE, helper: ["", T - 2] },
      answer: everything(HISTORY_DONE),
    });

    expect(controller.view.phase).toBe("none");
  });

  it("AC-155: no helper configured shows no result for a finished run in the history", async () => {
    const { controller } = await start({
      now: NEXT_DAY,
      answer: everything(HISTORY_DONE),
      sources: { job_helper: null },
    });

    expect(controller.view.phase).toBe("none");
  });

  it("AC-155: an invalid helper text shows no result", async () => {
    const { controller } = await start({
      now: NEXT_DAY,
      live: { ...LIVE_DONE, helper: ["not a job", T - 2] },
      answer: everything(HISTORY_DONE),
    });

    expect(controller.view.phase).toBe("none");
  });

  it("AC-155: a replayed run that was stopped without plan is hidden as well", async () => {
    const stopped: History = {
      ...HISTORY_DONE,
      vacuum: [
        ["docked", W],
        ["cleaning", T],
        ["idle", T + 100],
      ],
    };

    const { controller } = await start({
      now: NEXT_DAY,
      live: { ...LIVE_DONE, helper: ["", T - 2], vacuum: ["idle", T + 100] },
      answer: everything(stopped),
    });

    expect(controller.view.phase).toBe("none");
  });

  it("AC-155: a foreign start after the planned run shows no job display (not Run ended)", async () => {
    const { controller } = await start({
      now: T + 5000,
      live: LIVE_FOREIGN,
      answer: everything(FOREIGN),
    });

    expect(controller.view.phase).toBe("none");
  });

  it("AC-155: a foreign start after the planned run shows no result of the older run either", async () => {
    const { controller } = await start({
      now: T + 5000,
      live: LIVE_FOREIGN,
      answer: everything(FOREIGN),
    });

    expect(rowsOf(controller)).toEqual([]);
  });

  it("AC-155: hiding the result of the replayed run is no error, the history stays ready", async () => {
    const { controller } = await start({
      now: T + 5000,
      live: LIVE_FOREIGN,
      answer: everything(FOREIGN),
    });

    expect([controller.history, controller.stale]).toEqual(["ready", false]);
  });

  it("AC-154: a result without plan that was followed live stays visible", async () => {
    const { controller, hass, src } = await start({
      now: T + 230,
      live: { ...LIVE_RUNNING, helper: ["", T - 2] },
      history: HISTORY_RUNNING,
    });
    vi.setSystemTime((T + 300) * 1000);
    controller.sync(withLive(hass, { vacuum: ["returning", T + 300] }), src);
    vi.setSystemTime((T + 330) * 1000);

    controller.sync(
      withLive(hass, {
        vacuum: ["docked", T + 330],
        status: ["charging", T + 331],
      }),
      src,
    );
    await vi.advanceTimersByTimeAsync(400_000); // the resume window (360 s, ADR 0010) expires

    expect(controller.view.phase).toBe("ended");
  });

  it("AC-154: a live result without plan stays after later updates until a new run begins", async () => {
    const { controller, hass, src } = await start({
      now: T + 230,
      live: { ...LIVE_RUNNING, helper: ["", T - 2] },
      history: HISTORY_RUNNING,
    });
    vi.setSystemTime((T + 300) * 1000);
    controller.sync(withLive(hass, { vacuum: ["returning", T + 300] }), src);
    vi.setSystemTime((T + 340) * 1000);
    const docked = withLive(hass, { vacuum: ["docked", T + 330], status: ["charging", T + 331] });
    controller.sync(docked, src);
    await vi.advanceTimersByTimeAsync(400_000); // the resume window (360 s, ADR 0010) expires

    controller.sync(withLive(docked, { status: ["idle", T + 339] }), src);

    expect(controller.view.phase).toBe("ended");
  });
});

describe("RunController: plan survives hiding a replayed result (AC-67, AC-155)", () => {
  it("AC-67: a plan written after a planless run is shown as rows when the next run starts live", async () => {
    // Device A wrote the plan at T + 400 (robot still docked); device B reloads at T + 405.
    const helper = jobText({ started_at: T + 400, segments: [22, 19] });
    const { controller, hass, src } = await start({
      now: T + 405,
      live: { ...LIVE_DONE, helper: [helper, T + 400] },
      answer: everything(HISTORY_DONE),
    });
    vi.setSystemTime((T + 416) * 1000);

    controller.sync(
      withLive(hass, {
        vacuum: ["cleaning", T + 410],
        status: ["segment_cleaning", T + 411],
        room: ["Kitchen", T + 415],
      }),
      src,
    );

    expect(rowsOf(controller)).toEqual(["Kitchen:running", "Hallway:open"]);
  });

  it.each(["unavailable", "unknown"])(
    "AC-145: a robot that was %s after the hidden planless run starts a new run when it cleans live",
    async (unreadable) => {
      const history: History = {
        ...HISTORY_DONE,
        vacuum: [...(HISTORY_DONE.vacuum ?? []), [unreadable, T + 500]],
      };
      const { controller, hass, src } = await start({
        now: T + 600,
        live: { ...LIVE_DONE, helper: ["", T - 2], vacuum: [unreadable, T + 500] },
        answer: everything(history),
      });
      vi.setSystemTime((T + 611) * 1000);

      controller.sync(
        withLive(hass, {
          vacuum: ["cleaning", T + 610],
          status: ["segment_cleaning", T + 611],
        }),
        src,
      );

      expect(controller.view.phase).toBe("running");
    },
  );

  it("AC-155: the plan of another map gives no result for the replayed run", async () => {
    const { controller } = await start({
      now: T + DAY,
      live: { ...LIVE_DONE, helper: [jobText({ map_flag: 1 }), T - 2] },
      answer: everything(HISTORY_DONE),
    });

    expect(controller.view.phase).toBe("none");
  });

  it("AC-166: after an own start during loading the replayed planless end is not hidden", async () => {
    let release!: (value: unknown) => void;
    const pending = new Promise<unknown>((resolve) => {
      release = resolve;
    });
    const { controller } = await start({
      now: T + 400,
      live: { ...LIVE_DONE, helper: ["", T - 2] },
      answer: () => pending,
    });
    controller.launch(null, MAPS[0]?.rooms ?? [], null);

    release(historyAnswer(HISTORY_DONE));
    await flush();
    await vi.advanceTimersByTimeAsync(90_000);

    expect(controller.view.phase).toBe("ended");
  });
});

describe("RunController: history not readable or without run (AC-155, AC-80, AC-81)", () => {
  const NEXT_DAY = T + DAY;

  it("AC-155: a failing history request gives the AC-80 fallback, no result", async () => {
    const { controller } = await start({
      now: NEXT_DAY,
      answer: () => Promise.reject(new Error("no history")),
    });

    expect([controller.history, controller.view.phase]).toEqual(["unavailable", "none"]);
  });

  it("AC-155: a recorder without rows for the room sensor gives the fallback, no result", async () => {
    const { controller } = await start({
      now: NEXT_DAY,
      history: { vacuum: HISTORY_DONE.vacuum ?? [], status: HISTORY_DONE.status ?? [] },
    });

    expect([controller.history, controller.view.phase]).toEqual(["unavailable", "none"]);
  });

  it("AC-155: the fallback assigns no plan, so no rows are shown", async () => {
    const { controller } = await start({
      now: NEXT_DAY,
      answer: () => Promise.reject(new Error("no history")),
    });

    expect(rowsOf(controller)).toEqual([]);
  });

  it("AC-155: a plan whose history shows no run start gives no display and no error", async () => {
    // Recorder keeps less than the plan age: only the state before the plan is delivered.
    const { controller } = await start({
      now: NEXT_DAY,
      history: {
        vacuum: [["docked", W]],
        room: [["Kitchen", W]],
        status: [["charging", W]],
        error: [["none", W]],
      },
    });

    expect([controller.history, controller.view.phase]).toEqual(["ready", "none"]);
  });
});

describe("RunController: 6 h widening only while active (AC-141, AC-155)", () => {
  const NEXT_DAY = T + DAY;

  it("AC-155: at rest the history is asked once even if it shows no run", async () => {
    const { hass } = await start({
      now: NEXT_DAY,
      history: {
        vacuum: [["docked", W]],
        room: [["Kitchen", W]],
        status: [["charging", W]],
        error: [["none", W]],
      },
    });

    expect(historyMessages(hass).length).toBe(1);
  });

  it("AC-155: at rest with a finished run in the history the history is asked once", async () => {
    const { hass } = await start({ now: NEXT_DAY });

    expect(historyMessages(hass).length).toBe(1);
  });

  it("AC-141: an active vacuum without visible run start widens once more by 6 h", async () => {
    // Paused run resumed: the window shows no `docked` -> `cleaning` start.
    const resumed: History = {
      ...HISTORY_RUNNING,
      vacuum: [
        ["paused", W],
        ["cleaning", T + 300],
      ],
    };
    const { hass } = await start({
      now: T + 310,
      live: { ...LIVE_RUNNING, vacuum: ["cleaning", T + 300], helper: ["", T - 5 * DAY] },
      answer: windowed(resumed),
    });

    expect(startOf(hass, 1) - startOf(hass, 0)).toBe(-6 * 3600);
  });
});

describe("RunController: entity ids of the long window (AC-67)", () => {
  it("AC-67: the long window asks the vacuum and the three sensors, not the helper", async () => {
    const { live, history } = shifted(5 * DAY);
    const { hass } = await start({ now: T + 1000, live, history });

    expect([...((historyMessages(hass)[0]?.entity_ids ?? []) as string[])].sort()).toEqual(
      [IDS.vacuum, IDS.room, IDS.status, IDS.error].sort(),
    );
  });
});
