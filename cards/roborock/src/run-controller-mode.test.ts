import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, jobText, T, W } from "./run-fixtures";
import {
  answerOf,
  BASE_WORLD,
  extend,
  liveTo,
  MODE_IDS,
  modeOf,
  openAt,
  playTo,
  rec,
  replace,
  requests,
  runMode,
  touch,
  type World,
} from "./run-mode-fixtures";
import { flush } from "./run-stream-fixtures";

/*
 * RunController after increment 20d (ADR 0009: controller and history for the run mode; AC-295, AC-296,
 * AC-297 normal case, AC-315; with the addendum G-5 (e), (f) and consequence 4). The three mode selects
 * (roles `cleaning_mode`, `mop_mode`, `mop_intensity`) join the history request; `fan_speed` comes from the
 * attribute of the vacuum rows in a second request sent in parallel (stamp last_updated). Live, the selects
 * are followed like the other roles and `fan_speed` only on a change of its value. The reducer is order
 * based: a mode event that reaches the controller live after the vacuum event of the same stamp counts for
 * the next run, the replay sorts mode before vacuum.
 *
 * Request form chosen here where the ADR leaves it open: the attribute request is only sent when at least
 * one mode role exists (AC-315: no request for roles that are not there); the state request carries the ids
 * of the existing mode roles.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const DAY = 86_400;

/** A run with a plan after the modes were set 30 s before it: mop, deep, mild; fan turbo -> balanced. */
const NORMAL: World = extend(BASE_WORLD, {
  [MODE_IDS.mode]: [rec("mop", T - 30)],
  [MODE_IDS.mop_mode]: [rec("deep", T - 30)],
  [MODE_IDS.mop_intensity]: [rec("mild", T - 30)],
  [IDS.vacuum]: [
    rec("cleaning", T, "balanced"),
    rec("returning", T + 600, "balanced"),
    rec("docked", T + 640, "balanced"),
  ],
  [IDS.room]: [rec("Kitchen", T + 100), rec("Hallway", T + 200), rec("Dining room", T + 300)],
});
const NORMAL_MODE = runMode("mop", "balanced", "deep", "mild");

describe("history requests of the run mode (ADR 0009, AC-296, AC-315)", () => {
  it("AC-296: the attribute request is sent in parallel to the state request", async () => {
    const session = await openAt(NORMAL, T + 100, { settle: false });

    expect(session.hass.callWS).toHaveBeenCalledTimes(2);
  });

  it("AC-296: the attribute request asks the vacuum only, with attributes and every row", async () => {
    const session = await openAt(NORMAL, T + 100);

    expect(requests(session, true)[0]).toMatchObject({
      type: "history/history_during_period",
      entity_ids: [IDS.vacuum],
      minimal_response: false,
      no_attributes: false,
      significant_changes_only: false,
    });
  });

  it("AC-296: both requests start at the same time", async () => {
    const session = await openAt(NORMAL, T + 100);

    expect(requests(session, true)[0]?.start_time).toBe(requests(session, false)[0]?.start_time);
  });

  it("AC-296: the state request carries the three mode selects without attributes", async () => {
    const session = await openAt(NORMAL, T + 100);

    const ids = [...((requests(session, false)[0]?.entity_ids ?? []) as string[])].sort();
    expect(ids).toEqual(
      [IDS.vacuum, IDS.room, IDS.status, IDS.error, ...Object.values(MODE_IDS)].sort(),
    );
  });

  it("AC-315: only the existing mode roles are asked", async () => {
    const session = await openAt(NORMAL, T + 100, {
      sources: { mop_mode: null, mop_intensity: null },
    });

    const ids = requests(session, false)[0]?.entity_ids as string[];
    expect(ids).toContain(MODE_IDS.mode);
    expect(ids).not.toContain(MODE_IDS.mop_mode);
    expect(ids).not.toContain(MODE_IDS.mop_intensity);
  });

  it("AC-315: without any mode role there is one request, as before v0.4.3", async () => {
    const session = await openAt(NORMAL, T + 100, {
      sources: { cleaning_mode: null, mop_mode: null, mop_intensity: null },
    });

    expect(session.hass.callWS).toHaveBeenCalledTimes(1);
  });

  it("AC-315: without any mode role the run is followed as usual", async () => {
    const session = await openAt(NORMAL, T + 100, {
      sources: { cleaning_mode: null, mop_mode: null, mop_intensity: null },
    });

    expect(session.controller.view.phase).toBe("running");
  });

  it("AC-334: a widened window repeats the state and the attribute request", async () => {
    const noPlan = replace(NORMAL, { [IDS.helper]: [rec("", W)] });
    const world = replace(noPlan, {
      [IDS.vacuum]: [
        rec("docked", W, "turbo"),
        rec("cleaning", T, "balanced"),
        rec("returning", T + 300, "balanced"),
        rec("docked", T + 330, "balanced"),
      ],
    });

    const session = await openAt(world, T + 430);

    expect([requests(session, true).length, requests(session, false).length]).toEqual([2, 2]);
  });
});

describe("mode of a replayed run (AC-296, AC-297)", () => {
  it("AC-296: a reload during the run shows the modes set before the run start", async () => {
    const session = await openAt(NORMAL, T + 300);

    expect(modeOf(session)).toEqual(NORMAL_MODE);
  });

  it("AC-296: the suction value of the run is the one of the cleaning row itself (G-5 e)", async () => {
    const session = await openAt(NORMAL, T + 300);

    expect(modeOf(session)?.fan).toBe("balanced");
  });

  it("AC-292: a select change after the run start does not change the replayed mode", async () => {
    const world = extend(NORMAL, { [MODE_IDS.mode]: [rec("vacuum", T + 100)] });

    const session = await openAt(world, T + 300);

    expect(modeOf(session)?.mode).toBe("mop");
  });

  it("AC-292: a fan change after the run start is dated by last_updated, not by last_changed", async () => {
    const world = extend(NORMAL, { [IDS.vacuum]: [touch("cleaning", T, T + 20, "max")] });

    const session = await openAt(world, T + 300);

    expect(modeOf(session)?.fan).toBe("balanced");
  });

  it("AC-296: a fan change before the run start without state change counts (last_updated)", async () => {
    const world = replace(NORMAL, {
      [IDS.vacuum]: [
        rec("docked", W, "turbo"),
        touch("docked", W, T - 20, "max"),
        rec("cleaning", T, "max"),
      ],
    });

    const session = await openAt(world, T + 300);

    expect(modeOf(session)?.fan).toBe("max");
  });

  it.each([
    ["T + 300, during the run", T + 300],
    ["T + 620, returning", T + 620],
    ["T + 660, in the suspension", T + 660],
    ["T + 1200, result", T + 1200],
    ["the next day", T + DAY],
  ])("AC-296: a copy that follows the run live and a reload agree, %s", async (_name, until) => {
    const live = await liveTo(NORMAL, T - 10, until);
    const replay = await openAt(NORMAL, until);

    expect([modeOf(live), modeOf(replay)]).toEqual([NORMAL_MODE, NORMAL_MODE]);
  });

  it("AC-297: the modes jumping back at the end do not change the replayed result", async () => {
    const world = extend(NORMAL, {
      [MODE_IDS.mode]: [rec("vac_and_mop", T + 600)],
      [MODE_IDS.mop_intensity]: [rec("intense", T + 600)],
      [IDS.vacuum]: [touch("returning", T + 600, T + 600.5, "turbo")],
    });

    const session = await openAt(world, T + DAY);

    expect(modeOf(session)).toEqual(NORMAL_MODE);
  });
});

describe("live events of the run mode (AC-292, AC-296)", () => {
  it("AC-296: selects changed before the run start give the modes of the run, live", async () => {
    const session = await liveTo(NORMAL, T - 10, T + 100);

    expect(modeOf(session)).toEqual(NORMAL_MODE);
  });

  it("AC-292: a select change during the run leaves the live mode alone", async () => {
    const world = extend(NORMAL, { [MODE_IDS.mop_mode]: [rec("standard", T + 100)] });

    const session = await liveTo(world, T - 10, T + 200);

    expect(modeOf(session)?.mop_mode).toBe("deep");
  });

  it("AC-292: a fan change during the run leaves the live mode alone", async () => {
    const world = extend(NORMAL, { [IDS.vacuum]: [touch("cleaning", T, T + 100, "max")] });

    const session = await liveTo(world, T - 10, T + 200);

    expect(modeOf(session)?.fan).toBe("balanced");
  });

  it("AC-296: a fan change before the run start without state change is followed live", async () => {
    const world = replace(NORMAL, {
      [IDS.vacuum]: [
        rec("docked", W, "turbo"),
        touch("docked", W, T - 20, "max"),
        rec("cleaning", T, "max"),
      ],
    });

    const session = await liveTo(world, T - 30, T + 100);

    expect(modeOf(session)?.fan).toBe("max");
  });
});

describe("same stamp as the run start: live order against replay (ADR 0009, RANK)", () => {
  const SAME_STAMP: World = extend(BASE_WORLD, {
    [MODE_IDS.mode]: [rec("mop", T)],
    [IDS.vacuum]: [
      rec("cleaning", T, "balanced"),
      rec("returning", T + 200, "balanced"),
      rec("docked", T + 230, "balanced"),
      rec("cleaning", T + 1000, "balanced"),
    ],
  });

  it("documents: a mode that reaches the controller after the vacuum of the same stamp is not in this run", async () => {
    const session = await liveTo(SAME_STAMP, T - 5, T + 100, { vacuumFirst: true });

    expect(modeOf(session)?.mode).toBe("vac_and_mop");
  });

  it("documents: the replay sorts mode before the vacuum of the same stamp, the mode is in the run", async () => {
    const session = await openAt(SAME_STAMP, T + 100);

    expect(modeOf(session)?.mode).toBe("mop");
  });

  it("documents: the late mode counts for the next run", async () => {
    const session = await liveTo(SAME_STAMP, T - 5, T + 1100, { vacuumFirst: true });

    expect(modeOf(session)?.mode).toBe("mop");
  });

  it("the vacuum and its own fan_speed of one update are delivered together: the fan is in the run", async () => {
    const session = await liveTo(SAME_STAMP, T - 5, T + 100, { vacuumFirst: true });

    expect(modeOf(session)?.fan).toBe("balanced");
  });
});

/*
 * Structure of the user export (G-5, anonymised, relative times). Run 1 (start from the card, job written at
 * T): within 30 ms after the helper the cleaning mode select goes vac_and_mop -> vacuum and the suction
 * turbo -> balanced; `cleaning` at T + 32; at the end (`returning`, T + 2897) select and suction jump back
 * in the same moment. Run 2: the values stood before the start (suction set by the user 35 s before), no
 * change in the whole run, two drives to wash the mop.
 */
describe("runs of the user export (G-5, AC-296, AC-293)", () => {
  const helper = rec(jobText({ started_at: T, repeat: 3 }), T);
  const RUN_1: World = replace(BASE_WORLD, {
    [IDS.helper]: [helper],
    [IDS.vacuum]: [
      rec("docked", W, "turbo"),
      touch("docked", W, T + 0.03, "balanced"),
      rec("cleaning", T + 32, "balanced"),
      rec("returning", T + 2897, "turbo"),
      rec("docked", T + 2950, "turbo"),
    ],
    [MODE_IDS.mode]: [rec("vac_and_mop", W), rec("vacuum", T + 0.03), rec("vac_and_mop", T + 2897)],
    [MODE_IDS.mop_intensity]: [rec("off", W)],
  });
  const RUN_1_MODE = runMode("vacuum", "balanced", "standard", "off");

  const RUN_2: World = replace(BASE_WORLD, {
    [IDS.helper]: [helper],
    [IDS.vacuum]: [
      rec("docked", W, "turbo"),
      touch("docked", W, T - 35, "balanced"),
      rec("cleaning", T + 32, "balanced"),
      rec("returning", T + 600, "balanced"),
      rec("docked", T + 640, "balanced"),
      rec("cleaning", T + 900, "balanced"),
      rec("returning", T + 2000, "balanced"),
      rec("docked", T + 2050, "balanced"),
    ],
  });
  const RUN_2_MODE = runMode("vac_and_mop", "balanced", "standard", "intense");

  it.each([
    ["T + 1000, cleaning", T + 1000],
    ["T + 2900, just after the jump back", T + 2900],
    ["T + 3000, in the suspension", T + 3000],
    ["T + 4000, result", T + 4000],
    ["the next day", T + DAY],
  ])("AC-293: run 1 shows the values of the run, live and reloaded, %s", async (_name, until) => {
    const live = await liveTo(RUN_1, T, until);
    const replay = await openAt(RUN_1, until);

    expect([modeOf(live), modeOf(replay)]).toEqual([RUN_1_MODE, RUN_1_MODE]);
  });

  it.each([
    ["T + 500, cleaning", T + 500],
    ["T + 620, suspension", T + 620],
    ["T + 1500, after the resume", T + 1500],
    ["T + 3000, result", T + 3000],
    ["the next day", T + DAY],
  ])(
    "AC-296: run 2 (no change in the run) is the same live and reloaded, %s",
    async (_name, until) => {
      const live = await liveTo(RUN_2, T, until);
      const replay = await openAt(RUN_2, until);

      expect([modeOf(live), modeOf(replay)]).toEqual([RUN_2_MODE, RUN_2_MODE]);
    },
  );
});

describe("a run started from outside (AC-295)", () => {
  const EXTERNAL: World = replace(BASE_WORLD, {
    [IDS.helper]: [rec("", W)],
    [IDS.vacuum]: [
      rec("docked", W, "turbo"),
      rec("cleaning", T, "max"),
      rec("returning", T + 1000, "max"),
    ],
    [IDS.status]: [rec("charging", W), rec("segment_cleaning", T + 1), rec("returning", T + 1000)],
    [IDS.room]: [rec("Guest room", W), rec("Kitchen", T + 100)],
    [MODE_IDS.mode]: [rec("vac_and_mop", W), rec("mop", T - 5)],
    [MODE_IDS.mop_mode]: [rec("standard", W), rec("deep", T - 5)],
    [MODE_IDS.mop_intensity]: [rec("intense", W), rec("mild", T - 5)],
  });
  const EXTERNAL_MODE = runMode("mop", "max", "deep", "mild");

  it("AC-295: a run without plan shows the device values at the run start, followed live", async () => {
    const session = await liveTo(EXTERNAL, T - 10, T + 200);

    expect(modeOf(session)).toEqual(EXTERNAL_MODE);
  });

  it("AC-295: a reload during a run without plan shows the same", async () => {
    const session = await openAt(EXTERNAL, T + 200);

    expect(modeOf(session)).toEqual(EXTERNAL_MODE);
  });

  it("AC-295: a reload long after the run start (window widened) shows the same", async () => {
    const session = await openAt(EXTERNAL, T + 1100);

    expect(modeOf(session)).toEqual(EXTERNAL_MODE);
  });
});

describe("history not readable: the run mode from the live values (AC-80, AC-291, G-5 consequence 4)", () => {
  const BOTH_FAIL = { states: true, attributes: true };

  it("AC-291: outside cleaning nothing is determinable", async () => {
    // Run start synthesized from `returning` at T + 2897; select and fan reported 0.5 s later. Without a
    // readable history a value before the synthetic start cannot be told from one changed mid-run, so
    // the live values only count while the vacuum is `cleaning`: "not determinable" beats a wrong value.
    const world = replace(BASE_WORLD, {
      [IDS.vacuum]: [rec("docked", W, "turbo"), touch("returning", T + 2897, T + 2897.5, "turbo")],
      [MODE_IDS.mode]: [rec("vac_and_mop", T + 2897.5)],
      [MODE_IDS.mop_intensity]: [rec("off", W)],
    });

    const session = await openAt(world, T + 2900, { fail: BOTH_FAIL });

    expect(modeOf(session)).toEqual(runMode(null, null, null, null));
  });

  it("AC-80: the fallback is in place (history unavailable)", async () => {
    const session = await openAt(NORMAL, T + 300, { fail: BOTH_FAIL });

    expect(session.controller.history).toBe("unavailable");
  });

  it("AC-291: live values older than the synthesized run start count", async () => {
    const world = replace(NORMAL, {
      [IDS.vacuum]: [rec("docked", W, "turbo"), rec("cleaning", T, "balanced")],
    });

    const session = await openAt(world, T + 300, { fail: BOTH_FAIL });

    expect(modeOf(session)).toEqual(NORMAL_MODE);
  });

  it("AC-291: after the run (robot docked) nothing is shown, the mode stays empty", async () => {
    const world = replace(BASE_WORLD, {
      [IDS.vacuum]: [rec("docked", W, "turbo"), rec("docked", T + 2950, "turbo")],
      [MODE_IDS.mode]: [rec("vac_and_mop", T + 2897)],
    });

    const session = await openAt(world, T + 3000, { fail: BOTH_FAIL });

    expect(session.controller.view.mode).toBeNull();
  });

  it("AC-291: a failing attribute request alone does not drop the history", async () => {
    const world = extend(NORMAL, { [IDS.vacuum]: [touch("cleaning", T, T + 500, "max")] });

    const session = await openAt(world, T + 600, { fail: { attributes: true } });

    expect(session.controller.history).toBe("ready");
  });

  it("AC-291: a failing attribute request leaves only the suction part empty", async () => {
    const world = extend(NORMAL, { [IDS.vacuum]: [touch("cleaning", T, T + 500, "max")] });

    const session = await openAt(world, T + 600, { fail: { attributes: true } });

    expect(modeOf(session)).toEqual(runMode("mop", null, "deep", "mild"));
  });
});

describe("hidden and standing results keep their parts (AC-155, AC-293)", () => {
  /** A run of another plan (map 1): replayed, it is hidden. The last value of each part stays. */
  const FOREIGN_PLAN: World = extend(
    replace(NORMAL, { [IDS.helper]: [rec(jobText({ map_flag: 1 }), T - 2)] }),
    {
      [MODE_IDS.mode]: [rec("vac_and_mop", T + 600)],
    },
  );
  const NEXT_RUN: World = extend(FOREIGN_PLAN, {
    [IDS.vacuum]: [rec("cleaning", T + 2010, "balanced")],
  });
  const LAST_VALUES = runMode("vac_and_mop", "balanced", "deep", "mild");

  it("AC-155: the replayed run of another plan is hidden", async () => {
    const session = await openAt(FOREIGN_PLAN, T + 2000);

    expect(session.controller.view.phase).toBe("none");
  });

  it("AC-155: the next run starts with the last value of every part, not only of one", async () => {
    const session = await openAt(NEXT_RUN, T + 2000);
    const { controller } = session;

    await playTo(session, T + 2020);

    expect([controller.view.phase, modeOf(session)]).toEqual(["running", LAST_VALUES]);
  });

  it("AC-293: a standing result keeps the modes of its run after the select jumped back", async () => {
    const world = extend(NORMAL, {
      [MODE_IDS.mode]: [rec("vac_and_mop", T + 600)],
      [MODE_IDS.mop_intensity]: [rec("intense", T + 600)],
    });

    const live = await liveTo(world, T - 10, T + 1200);

    expect([live.controller.view.phase, modeOf(live)]).toEqual(["completed", NORMAL_MODE]);
  });
});

describe("fallback: mode values count only while the robot is cleaning (AC-291, AC-292, ADR 0009 consequence 4)", () => {
  const BOTH_FAIL = { states: true, attributes: true };
  const NOTHING = runMode(null, null, null, null);
  const noMode = (mode: ReturnType<typeof modeOf>) => mode ?? NOTHING;

  it.each(["returning", "paused"])(
    "AC-291: a select changed in the middle of the run is not shown while the vacuum is %s",
    async (state) => {
      const world = replace(BASE_WORLD, {
        [IDS.vacuum]: [rec("docked", W, "turbo"), rec(state, T + 600, "turbo")],
        [MODE_IDS.mode]: [rec("vac_and_mop", W), rec("mop", T + 100)],
      });

      const session = await openAt(world, T + 700, { fail: BOTH_FAIL });

      expect(noMode(modeOf(session))).toEqual(NOTHING);
    },
  );

  it("AC-291: no value counts while the vacuum is in error", async () => {
    const world = replace(BASE_WORLD, {
      [IDS.vacuum]: [rec("docked", W, "turbo"), rec("error", T + 600, "turbo")],
      [MODE_IDS.mode]: [rec("vac_and_mop", W), rec("mop", T + 100)],
    });

    const session = await openAt(world, T + 700, { fail: BOTH_FAIL });

    expect(noMode(modeOf(session))).toEqual(NOTHING);
  });

  it("AC-291: counter-check, vacuum cleaning since T with selects before T shows the values", async () => {
    const world = replace(NORMAL, {
      [IDS.vacuum]: [rec("docked", W, "turbo"), rec("cleaning", T, "balanced")],
    });

    const session = await openAt(world, T + 300, { fail: BOTH_FAIL });

    expect(modeOf(session)).toEqual(NORMAL_MODE);
  });
});

describe("live mode events in unusual updates (AC-292, AC-315)", () => {
  it("AC-292: several hass updates with the same fan_speed leave the live value of the run as it is", async () => {
    const world = replace(NORMAL, {
      [IDS.vacuum]: [
        rec("docked", W, "turbo"),
        touch("docked", W, T - 25, "max"),
        touch("docked", W, T - 20, "max"),
        touch("docked", W, T - 15, "max"),
        rec("cleaning", T, "max"),
        touch("cleaning", T, T + 150, "max"),
        touch("cleaning", T, T + 160, "max"),
      ],
    });

    const session = await liveTo(world, T - 30, T + 170);

    expect(modeOf(session)?.fan).toBe("max");
  });

  it("documents: a vacuum update without fan_speed leaves the older value standing", async () => {
    const world = extend(NORMAL, { [IDS.vacuum]: [rec("cleaning", T + 150)] });

    const session = await liveTo(world, T - 10, T + 200);

    expect(modeOf(session)?.fan).toBe("balanced");
  });

  it("documents: an unavailable vacuum adds no mode event, the older value stays", async () => {
    const world = extend(NORMAL, { [IDS.vacuum]: [rec("unavailable", T + 150)] });

    const session = await liveTo(world, T - 10, T + 200);

    expect(modeOf(session)).toEqual(NORMAL_MODE);
  });

  it("AC-296: a late attribute answer after a change of the roles is discarded", async () => {
    const stale = replace(NORMAL, {
      [IDS.vacuum]: [rec("docked", W, "turbo"), rec("cleaning", T, "stale")],
    });
    const fresh = answerOf(NORMAL, {});
    const late = answerOf(stale, {});
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first = true;
    const answer = async (message: Record<string, unknown>): Promise<unknown> => {
      if (message.no_attributes === false && first) {
        first = false;
        await gate;
        return late(message);
      }
      return fresh(message);
    };
    const session = await openAt(NORMAL, T + 300, { settle: false, answer });
    await flush();

    session.src = { ...session.src, mop_mode: "select.robert_other_mop_mode" };
    session.controller.sync(session.hass, session.src);
    await flush();
    release();
    await flush();

    expect(modeOf(session)?.fan).toBe("balanced");
  });
});

describe("hidden results keep the data of the other events (AC-155, AC-293)", () => {
  const foreign = replace(NORMAL, { [IDS.helper]: [rec(jobText({ map_flag: 1 }), T - 2)] });
  const withNext = (modeAt: number): World =>
    extend(foreign, {
      [MODE_IDS.mode]: [rec("vac_and_mop", modeAt)],
      [IDS.vacuum]: [rec("cleaning", T + 1100, "balanced")],
    });

  it("AC-155: a mode event after the last run event does not move the end of the hidden run", async () => {
    // Build the sessions one after the other and stop the first before the second starts: both share
    // the fake clock, so a live timer of one session would otherwise fire inside the other's playback.
    const late = await openAt(withNext(T + 900), T + 1050);
    await playTo(late, T + 1120);
    const lateView = late.controller.view;
    late.controller.hostDisconnected();
    const early = await openAt(withNext(T + 640), T + 1050);
    await playTo(early, T + 1120);

    expect(lateView).toEqual(early.controller.view);
  });
});

describe("roles missing or unreadable (AC-291, AC-315)", () => {
  it.each(["unavailable", "unknown"])(
    "AC-291: a select that is %s at the run start leaves only its part empty",
    async (state) => {
      const world = extend(NORMAL, { [MODE_IDS.mode]: [rec(state, T - 20)] });

      const session = await openAt(world, T + 300);

      expect(modeOf(session)).toEqual(runMode(null, "balanced", "deep", "mild"));
    },
  );

  it("AC-291: a configured role whose entity does not exist leaves only its part empty", async () => {
    const session = await openAt(NORMAL, T + 300, {
      sources: { mop_mode: "select.robert_absent" },
    });

    expect(modeOf(session)).toEqual(runMode("mop", "balanced", null, "mild"));
  });

  it("AC-315: with only the cleaning mode role the other parts stay empty", async () => {
    const session = await openAt(NORMAL, T + 300, {
      sources: { mop_mode: null, mop_intensity: null },
    });

    expect(modeOf(session)).toMatchObject({ mode: "mop", mop_mode: null, mop_intensity: null });
  });

  it("AC-315: the mode roles follow a change of the entity (new history)", async () => {
    const session = await openAt(NORMAL, T + 300);
    const before = session.hass.callWS.mock.calls.length;

    session.src = { ...session.src, mop_mode: "select.robert_other_mop_mode" };
    session.controller.sync(session.hass, session.src);
    await vi.advanceTimersByTimeAsync(0);

    expect(session.hass.callWS.mock.calls.length).toBeGreaterThan(before);
  });
});
