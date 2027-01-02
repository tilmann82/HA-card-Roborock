import { describe, expect, it } from "vitest";
import type { Job } from "./job-codec";
import type { RunMode } from "./run-mode";
import {
  createRunState,
  type RunEvent,
  type RunState,
  type RunView,
  reduce,
  selectRunView,
  type VacuumState,
} from "./run-reducer";

/*
 * v0.4.3, increment 20c (ADR 0009 decision 1, option A; AC-292 to AC-294, AC-299, AC-295 core): the run
 * mode. The event `mode` carries one part (`mode`, `fan`, `mop_mode`, `mop_intensity`) with its raw value.
 * The reducer holds the latest value of each part; at the run start (`docked`/`idle` -> `cleaning`,
 * `MODE_SETTLE_SECONDS` = 0) the run takes a snapshot, later events never change it. `RunView.mode` is
 * the snapshot (`RunMode`, each part null when unknown), null in `none` and `starting`.
 */
const T = 100_000;
const ROOMS = [
  { id: 22, name: "Kitchen" },
  { id: 19, name: "Hallway" },
];

type Part = keyof RunMode;

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const status = (at: number, value: string): RunEvent => ({ type: "status", at, status: value });
const mode = (at: number, part: Part, value: string | null): RunEvent => ({
  type: "mode",
  at,
  part,
  value,
});
const jobOf = (overrides: Partial<Job> = {}): Job => ({
  map_flag: 0,
  started_at: T - 5,
  repeat: 1,
  segments: [22, 19],
  ...overrides,
});
const plan = (): RunEvent => ({
  type: "plan",
  at: T - 4,
  job: jobOf(),
  map_flag: 0,
  rooms: ROOMS,
});

const MOP: RunMode = {
  mode: "mop",
  fan: "balanced",
  mop_mode: "deep",
  mop_intensity: "intense",
};
const NONE: RunMode = { mode: null, fan: null, mop_mode: null, mop_intensity: null };

/** All four parts reported at `at`. */
const allParts = (at: number, values: RunMode = MOP): RunEvent[] => [
  mode(at, "mode", values.mode),
  mode(at + 0.1, "fan", values.fan),
  mode(at + 0.2, "mop_mode", values.mop_mode),
  mode(at + 0.3, "mop_intensity", values.mop_intensity),
];

/** Docked robot, mode set, plan written, run starts at T. */
const started = (values: RunMode = MOP): RunEvent[] => [
  vac(T - 100, "docked"),
  ...allParts(T - 50, values),
  plan(),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
];

/** Both rooms visited, regular drive home over `returning_home`, docked at T + 160: a completed run. */
const finished = (): RunEvent[] => [
  room(T + 5, "Kitchen"),
  room(T + 50, "Hallway"),
  vac(T + 100, "returning"),
  status(T + 100, "returning_home"),
  vac(T + 160, "docked"),
];

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));

describe("run mode snapshot at the run start (AC-292, AC-295)", () => {
  it("AC-292: the run shows the values reported before the run start", () => {
    expect(view(started()).mode).toEqual(MOP);
  });

  it("AC-292: the latest value of a part before the start counts", () => {
    const events = [
      vac(T - 100, "docked"),
      mode(T - 60, "fan", "turbo"),
      mode(T - 50, "fan", "balanced"),
      vac(T, "cleaning"),
    ];

    expect(view(events).mode?.fan).toBe("balanced");
  });

  it("AC-292: a value reported in the same second as the run start, before the vacuum, counts", () => {
    const events = [vac(T - 100, "docked"), mode(T, "fan", "quiet"), vac(T, "cleaning")];

    expect(view(events).mode?.fan).toBe("quiet");
  });

  it("AC-292: the start from idle takes the snapshot as well", () => {
    const events = [vac(T - 100, "idle"), mode(T - 10, "mode", "vacuum"), vac(T, "cleaning")];

    expect(view(events).mode?.mode).toBe("vacuum");
  });

  it("AC-295: a run without plan (started from outside) shows the device values at the start", () => {
    const events = [vac(T - 100, "docked"), ...allParts(T - 50), vac(T, "cleaning")];

    const v = view(events);

    expect(v.has_plan).toBe(false);
    expect(v.mode).toEqual(MOP);
  });

  it("AC-295: a whole home run takes the snapshot too", () => {
    const events = [
      vac(T - 100, "docked"),
      ...allParts(T - 50),
      {
        type: "plan",
        at: T - 4,
        job: jobOf({ whole_home: true, segments: [22, 19] }),
        map_flag: 0,
        rooms: ROOMS,
      } satisfies RunEvent,
      vac(T, "cleaning"),
    ];

    expect(view(events).mode).toEqual(MOP);
  });

  it("AC-292: a run whose start saw no mode events has all parts unknown, not null", () => {
    expect(view([vac(T - 100, "docked"), vac(T, "cleaning")]).mode).toEqual(NONE);
  });
});

describe("later changes do not touch the snapshot (AC-292)", () => {
  it.each<[Part, string]>([
    ["mode", "vacuum"],
    ["fan", "turbo"],
    ["mop_mode", "standard"],
    ["mop_intensity", "mild"],
  ])("AC-292: a change of %s during the run is ignored", (part, value) => {
    expect(view([...started(), mode(T + 30, part, value)]).mode).toEqual(MOP);
  });

  it("AC-292: a change one second after the run start is ignored", () => {
    expect(view([...started(), mode(T + 1, "fan", "max")]).mode?.fan).toBe("balanced");
  });

  it("AC-292: a value with the start stamp fed after the vacuum event is not in the snapshot", () => {
    // The reducer is order based; sorting equal stamps is the controller's job (RANK, increment 20d).
    const events = [vac(T - 100, "docked"), vac(T, "cleaning"), mode(T, "fan", "quiet")];

    expect(view(events).mode?.fan).toBeNull();
  });

  it("AC-294: a value with the start stamp fed after the vacuum event counts for the next run", () => {
    const events = [
      ...started(),
      mode(T, "fan", "max"),
      ...finished(),
      vac(T + 1000, "cleaning"),
      {
        type: "plan",
        at: T + 1001,
        job: jobOf({ started_at: T + 995 }),
        map_flag: 0,
        rooms: ROOMS,
      },
    ] satisfies RunEvent[];

    expect(view(events).mode).toEqual({ ...MOP, fan: "max" });
  });

  it("AC-299: unavailable during the run does not clear a part", () => {
    expect(view([...started(), mode(T + 30, "fan", "unavailable")]).mode).toEqual(MOP);
  });

  it("AC-292: a part unknown at the start stays unknown when a value arrives later", () => {
    const events = [
      vac(T - 100, "docked"),
      mode(T - 50, "mode", "mop"),
      vac(T, "cleaning"),
      mode(T + 5, "fan", "turbo"),
    ];

    expect(view(events).mode).toEqual({ ...NONE, mode: "mop" });
  });

  it("AC-292: the snapshot stays when the room plan is replaced by a late plan", () => {
    const events = [
      vac(T - 100, "docked"),
      ...allParts(T - 50),
      vac(T, "cleaning"),
      mode(T + 2, "mode", "vacuum"),
      plan(),
    ];

    expect(view(events).mode).toEqual(MOP);
  });

  it("AC-292: pause and error do not change the snapshot", () => {
    const events = [
      ...started(),
      vac(T + 20, "paused"),
      mode(T + 21, "fan", "quiet"),
      vac(T + 30, "error"),
      vac(T + 40, "cleaning"),
    ];

    expect(view(events).mode).toEqual(MOP);
  });
});

describe("parts that are not determinable (AC-291, AC-299)", () => {
  it.each(["unavailable", "unknown", "", null])(
    "AC-291: the value %j at the start gives null for this part only",
    (value) => {
      const events = [
        vac(T - 100, "docked"),
        ...allParts(T - 50),
        mode(T - 10, "mop_mode", value),
        vac(T, "cleaning"),
      ];

      expect(view(events).mode).toEqual({ ...MOP, mop_mode: null });
    },
  );

  it("AC-291: unavailable at the start is not replaced by the older value", () => {
    const events = [
      vac(T - 100, "docked"),
      mode(T - 60, "fan", "turbo"),
      mode(T - 10, "fan", "unavailable"),
      vac(T, "cleaning"),
    ];

    expect(view(events).mode?.fan).toBeNull();
  });

  it("AC-291: all four parts unknown gives four nulls", () => {
    const events = [
      vac(T - 100, "docked"),
      mode(T - 50, "mode", "unknown"),
      mode(T - 50, "fan", "unavailable"),
      mode(T - 50, "mop_mode", ""),
      mode(T - 50, "mop_intensity", null),
      vac(T, "cleaning"),
    ];

    expect(view(events).mode).toEqual(NONE);
  });

  it("AC-291: a part that reports a value again before the start counts", () => {
    const events = [
      vac(T - 100, "docked"),
      mode(T - 60, "fan", "unavailable"),
      mode(T - 20, "fan", "max"),
      vac(T, "cleaning"),
    ];

    expect(view(events).mode?.fan).toBe("max");
  });
});

describe("the result keeps the mode (AC-293)", () => {
  it("AC-293: the result of a completed run shows the mode of the run after the jump back", () => {
    const events = [
      ...started(),
      ...finished().slice(0, 4),
      // The device jumps back at the same moment as `returning` (G-5).
      ...allParts(T + 100, {
        mode: "vac_and_mop",
        fan: "turbo",
        mop_mode: null,
        mop_intensity: null,
      }),
      vac(T + 160, "docked"),
    ];

    const v = view(events);

    expect(v.phase).toBe("completed");
    expect(v.mode).toEqual(MOP);
  });

  it("AC-293: the result after the window end shows the mode of the run", () => {
    const events = [
      ...started(),
      room(T + 5, "Kitchen"),
      vac(T + 200, "docked"),
      mode(T + 210, "mode", "vac_and_mop"),
      { type: "clock", at: T + 200 + 360 } satisfies RunEvent,
    ];

    const v = view(events);

    expect(v.phase).toBe("aborted");
    expect(v.mode).toEqual(MOP);
  });

  it("AC-293: the result after idle shows the mode of the run", () => {
    const v = view([...started(), vac(T + 50, "idle"), mode(T + 60, "mode", "vacuum")]);

    expect(v.mode).toEqual(MOP);
  });

  it("AC-293: a resumed run keeps the mode from before the interruption", () => {
    const events = [
      ...started(),
      vac(T + 100, "returning"),
      vac(T + 130, "docked"),
      ...allParts(T + 131, { ...NONE, mode: "vac_and_mop", fan: "turbo" }),
      vac(T + 300, "cleaning"),
    ];

    const v = view(events);

    expect(v.phase).not.toBe("aborted");
    expect(v.mode).toEqual(MOP);
  });

  it("AC-293: a resumed run ends with the mode from before the interruption", () => {
    const events = [
      ...started(),
      vac(T + 100, "returning"),
      vac(T + 130, "docked"),
      mode(T + 131, "mode", "vac_and_mop"),
      vac(T + 300, "cleaning"),
      room(T + 310, "Kitchen"),
      room(T + 320, "Hallway"),
      vac(T + 400, "returning"),
      status(T + 400, "returning_home"),
      vac(T + 460, "docked"),
    ];

    expect(view(events).mode).toEqual(MOP);
  });

  it("AC-293: the held result of a home end keeps its mode while a later run has no plan", () => {
    const events = [
      ...started(),
      ...finished(),
      mode(T + 170, "mode", "vacuum"),
      mode(T + 170, "fan", "quiet"),
      vac(T + 900, "cleaning"),
    ];

    const v = view(events);

    expect(v.phase).toBe("completed");
    expect(v.mode).toEqual(MOP);
  });
});

describe("a new run replaces the mode (AC-294)", () => {
  it("AC-294: a new run takes the latest values before its start, not the old mode", () => {
    const b: RunMode = { mode: "vacuum", fan: "turbo", mop_mode: null, mop_intensity: null };
    const events = [
      ...started(),
      ...finished(),
      ...allParts(T + 200, b),
      vac(T + 1000, "cleaning"),
      {
        type: "plan",
        at: T + 1001,
        job: jobOf({ started_at: T + 995 }),
        map_flag: 0,
        rooms: ROOMS,
      },
    ] satisfies RunEvent[];

    expect(view(events).mode).toEqual(b);
  });

  it("AC-294: values reported during the old run count for the next run when they are the latest", () => {
    const events = [
      ...started(),
      mode(T + 30, "fan", "max"),
      ...finished(),
      vac(T + 1000, "cleaning"),
      {
        type: "plan",
        at: T + 1001,
        job: jobOf({ started_at: T + 995 }),
        map_flag: 0,
        rooms: ROOMS,
      },
    ] satisfies RunEvent[];

    expect(view(events).mode).toEqual({ ...MOP, fan: "max" });
  });

  it("AC-294: the old mode never shows in the new run when its parts are unknown", () => {
    const events = [
      ...started(),
      ...finished(),
      mode(T + 200, "mode", "unavailable"),
      mode(T + 200, "fan", "unavailable"),
      mode(T + 200, "mop_mode", "unavailable"),
      mode(T + 200, "mop_intensity", "unavailable"),
      vac(T + 1000, "cleaning"),
      {
        type: "plan",
        at: T + 1001,
        job: jobOf({ started_at: T + 995 }),
        map_flag: 0,
        rooms: ROOMS,
      },
    ] satisfies RunEvent[];

    expect(view(events).mode).toEqual(NONE);
  });

  it("AC-294: a run without plan after a result ended by the window shows the new snapshot", () => {
    const b: RunMode = { mode: "vacuum", fan: "turbo", mop_mode: null, mop_intensity: null };
    const events: RunEvent[] = [
      ...started(),
      room(T + 5, "Kitchen"),
      vac(T + 200, "docked"),
      { type: "clock", at: T + 200 + 360 },
      ...allParts(T + 600, b),
      vac(T + 1000, "cleaning"),
    ];

    const v = view(events);

    expect(v.has_plan).toBe(false);
    expect(v.mode).toEqual(b);
  });

  it("AC-294: a run without plan after a result ended by idle shows the new snapshot", () => {
    const b: RunMode = { mode: "vacuum", fan: "quiet", mop_mode: null, mop_intensity: null };
    const events: RunEvent[] = [
      ...started(),
      vac(T + 50, "idle"),
      ...allParts(T + 60, b),
      vac(T + 1000, "cleaning"),
    ];

    const v = view(events);

    expect(v.has_plan).toBe(false);
    expect(v.mode).toEqual(b);
  });

  it("AC-294: the phase starting (own start) has no mode, also not that of the last result", () => {
    const events: RunEvent[] = [
      ...started(),
      ...finished(),
      { type: "launch", at: T + 500, job: jobOf({ started_at: T + 500 }), rooms: ROOMS },
    ];

    const v = view(events);

    expect(v.phase).toBe("starting");
    expect(v.mode).toBeNull();
  });

  it("AC-294: after the own start begins, the run shows the values at its start", () => {
    const b: RunMode = { mode: "vacuum", fan: "quiet", mop_mode: null, mop_intensity: null };
    const events: RunEvent[] = [
      ...started(),
      ...finished(),
      ...allParts(T + 490, b),
      { type: "launch", at: T + 500, job: jobOf({ started_at: T + 500 }), rooms: ROOMS },
      vac(T + 530, "cleaning"),
    ];

    expect(view(events).mode).toEqual(b);
  });

  it("AC-294: without a run the mode is null, also when mode events arrived", () => {
    const v = view([vac(T - 100, "docked"), ...allParts(T - 50)]);

    expect(v.phase).toBe("none");
    expect(v.mode).toBeNull();
  });

  it("AC-294: the initial state has no mode", () => {
    expect(selectRunView(createRunState()).mode).toBeNull();
  });
});

describe("live and replay give the same mode (AC-296)", () => {
  const events = [
    ...started(),
    mode(T + 30, "fan", "turbo"),
    ...finished(),
    ...allParts(T + 170, {
      mode: "vac_and_mop",
      fan: "turbo",
      mop_mode: null,
      mop_intensity: null,
    }),
  ];

  it("AC-296: a state restored between every event (serialized) gives the same mode", () => {
    const live = events.reduce<RunState>(
      (state, event) => structuredClone(reduce(state, event)),
      createRunState(),
    );

    expect(selectRunView(live).mode).toEqual(selectRunView(play(events)).mode);
  });

  it("AC-296: the mode of the whole stream equals the mode of the run start", () => {
    expect(view(events).mode).toEqual(MOP);
  });

  it("AC-296: reduce does not mutate the state on a mode event", () => {
    const before = play(started());
    const snapshot = structuredClone(before);

    reduce(before, mode(T + 30, "fan", "turbo"));

    expect(before).toEqual(snapshot);
  });
});
