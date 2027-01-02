import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import "./index";
import type { RunMode } from "./core/run-mode";
import { JOB_ID } from "./job-fixtures";
import { MODE_ID } from "./mode-fixtures";
import { HISTORY_DOCKED, hassForRunCard, LIVE_DOCKED, type RunCardHass } from "./run-card-fixtures";
import {
  HISTORY_RUNNING,
  type History,
  historyAnswer,
  IDS,
  LIVE_RUNNING,
  T,
  W,
} from "./run-fixtures";
import { mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Increment 20e: wiring of the mode line in the card (ADR 0009 "Festlegungen aus 20d" item 4; AC-288, AC-289,
 * AC-298, AC-303, AC-304, AC-309, AC-311, AC-315). The card hands the three mode roles to the RunController
 * and turns `view.mode` into the line with `runModeLine` (language of hass, mode label of the mode picker).
 * Scenario: run start T, the modes were set at T - 30 (history of the selects), the fan speed is the attribute
 * of the vacuum row at T.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

const MOP_MODE_ID = "select.robert_mop_mode";
const MOP_INTENSITY_ID = "select.robert_mop_intensity";

type CardRef = Parameters<typeof settle>[0];

const setNow = (seconds: number): void => {
  vi.setSystemTime(new Date(seconds * 1000));
};

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

const LABELS: Record<string, Record<string, string>> = {
  de: {
    vacuum: "Nur Saugen",
    vac_and_mop: "Saugen und Wischen",
    mop: "Nur Wischen",
  },
  en: { vacuum: "Vacuum only", vac_and_mop: "Vacuum and mop", mop: "Mop only" },
};

interface RunModes {
  mode: string;
  fan: string;
  mop_mode: string;
  mop_intensity: string;
}

const VACUUM_ONLY: RunModes = {
  mode: "vacuum",
  fan: "turbo",
  mop_mode: "standard",
  mop_intensity: "intense",
};
const MOP_ONLY: RunModes = { mode: "mop", fan: "off", mop_mode: "deep", mop_intensity: "mild" };
const BOTH: RunModes = {
  mode: "vac_and_mop",
  fan: "balanced",
  mop_mode: "standard",
  mop_intensity: "intense",
};

/** hass of a running run with the mode selects, the fan speed and a history that knows them. */
function hassWithModes(modes: RunModes, language: string): RunCardHass {
  const base = hassForRunCard(LIVE_RUNNING, HISTORY_RUNNING);
  const states = { ...base.states };
  const entities = { ...base.entities };
  const select = (id: string, state: string, translation_key: string): void => {
    states[id] = { entity_id: id, state, attributes: { options: [state] } };
    entities[id] = {
      entity_id: id,
      platform: "roborock",
      device_id: "dev_robert",
      translation_key,
    };
  };
  select(MODE_ID, modes.mode, "cleaning_mode");
  select(MOP_MODE_ID, modes.mop_mode, "mop_mode");
  select(MOP_INTENSITY_ID, modes.mop_intensity, "mop_intensity");
  const vacuum = states[IDS.vacuum];
  if (vacuum) {
    states[IDS.vacuum] = { ...vacuum, attributes: { ...vacuum.attributes, fan_speed: modes.fan } };
  }
  const answerFor = async (message: Record<string, unknown>): Promise<unknown> => {
    if (message.no_attributes === false) {
      return {
        [IDS.vacuum]: [
          { s: "docked", lu: W, a: { fan_speed: modes.fan } },
          { s: "cleaning", lu: T, a: { fan_speed: modes.fan } },
        ],
      };
    }
    const modeRows = {
      [MODE_ID]: [{ s: modes.mode, lu: T - 30 }],
      [MOP_MODE_ID]: [{ s: modes.mop_mode, lu: T - 30 }],
      [MOP_INTENSITY_ID]: [{ s: modes.mop_intensity, lu: T - 30 }],
    };
    return { ...historyAnswer(HISTORY_RUNNING), ...modeRows };
  };
  const callWS = vi.fn(answerFor) as RunCardHass["callWS"];
  const labels = LABELS[language] ?? {};
  const baseFormat = base.formatEntityState;
  return {
    ...base,
    language,
    states,
    entities,
    callWS,
    formatEntityState: (obj, state) =>
      obj.entity_id === MODE_ID
        ? (labels[state ?? obj.state] ?? state ?? obj.state)
        : (baseFormat?.(obj, state) ?? state ?? obj.state),
  };
}

const CONFIG = { job_helper: JOB_ID, show_job_mode: true };

async function mountModes(
  modes: RunModes,
  {
    language = "de",
    config = CONFIG,
  }: { language?: string; config?: Record<string, unknown> } = {},
) {
  setNow(T + 210);
  const mounted = await mountCard(hassWithModes(modes, language), config);
  await flush(mounted.card);
  return mounted;
}

const modeLines = (root: ParentNode): Element[] => queryAllDeep(root, ".job-mode");
const visible = (root: ParentNode): string | undefined =>
  modeLines(root)[0]?.querySelector('span[aria-hidden="true"]')?.textContent?.trim();
const spoken = (root: ParentNode): string | undefined =>
  modeLines(root)[0]?.querySelector(".visually-hidden")?.textContent?.trim();

describe("mode values reach the run controller (AC-315, ADR 0009 20d item 4)", () => {
  it("AC-315: the controller view carries the values of the three mode roles and the fan speed", async () => {
    const { card } = await mountModes(VACUUM_ONLY);

    const { view } = (card as unknown as { runController: { view: { mode: RunMode | null } } })
      .runController;

    expect(view.mode).toEqual({
      mode: "vacuum",
      fan: "turbo",
      mop_mode: "standard",
      mop_intensity: "intense",
    });
  });

  it("AC-315: a mop run shows the mop values in the controller view", async () => {
    const { card } = await mountModes(MOP_ONLY);

    const { view } = (card as unknown as { runController: { view: { mode: RunMode | null } } })
      .runController;

    expect(view.mode).toMatchObject({ mode: "mop", mop_mode: "deep", mop_intensity: "mild" });
  });
});

describe("text of the mode line in the card (AC-288, AC-289, AC-304)", () => {
  it("AC-289: vacuum only shows mode and suction", async () => {
    const { root } = await mountModes(VACUUM_ONLY);

    expect(visible(root)).toBe("Nur Saugen · Saugstärke Turbo");
  });

  it("AC-289: mop only shows mode, mop mode and intensity", async () => {
    const { root } = await mountModes(MOP_ONLY);

    expect(visible(root)).toBe("Nur Wischen · Wischen Tief, Mild");
  });

  it("AC-288: vacuum and mop shows all three groups in order", async () => {
    const { root } = await mountModes(BOTH);

    expect(visible(root)).toBe(
      "Saugen und Wischen · Saugstärke Ausgewogen · Wischen Standard, Intensiv",
    );
  });

  it("AC-303: the spoken text spells the labels out", async () => {
    const { root } = await mountModes(BOTH);

    expect(spoken(root)).toBe(
      "Reinigungsmodus: Saugen und Wischen, Saugstärke: Ausgewogen, Wisch-Modus: Standard, Wisch-Intensität: Intensiv",
    );
  });

  it("AC-304: English shows the English line", async () => {
    const { root } = await mountModes(VACUUM_ONLY, { language: "en" });

    expect(visible(root)).toBe("Vacuum only · Suction Turbo");
  });

  it("AC-304: English spells the spoken text out in English", async () => {
    const { root } = await mountModes(MOP_ONLY, { language: "en" });

    expect(spoken(root)).toBe("Cleaning mode: Mop only, Mop mode: Deep, Mop intensity: Mild");
  });

  it("AC-288: the line sits in the job area between head and summary", async () => {
    const { root } = await mountModes(BOTH);
    const mode = modeLines(root)[0];

    expect([
      mode?.previousElementSibling?.classList.contains("job-head"),
      mode?.nextElementSibling?.classList.contains("job-summary"),
    ]).toEqual([true, true]);
  });

  it("AC-303: the line is not inside a live region", async () => {
    const { root } = await mountModes(BOTH);

    expect(modeLines(root)[0]?.closest('[role="status"], [aria-live]')).toBeNull();
  });
});

describe("option show_job_mode in the card (AC-309, AC-311, AC-298)", () => {
  it("AC-309: a configuration without the option shows no line", async () => {
    const { root } = await mountModes(BOTH, { config: { job_helper: JOB_ID } });

    expect(modeLines(root)).toHaveLength(0);
  });

  it("AC-309: show_job_mode false shows no line", async () => {
    const { root } = await mountModes(BOTH, {
      config: { job_helper: JOB_ID, show_job_mode: false },
    });

    expect(modeLines(root)).toHaveLength(0);
  });

  it("AC-311: switching the option on shows the line without a reload", async () => {
    const { card, root } = await mountModes(BOTH, {
      config: { job_helper: JOB_ID, show_job_mode: false },
    });

    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert", ...CONFIG });
    await flush(card);

    expect(modeLines(root)).toHaveLength(1);
  });

  it("AC-311: switching the option off removes the line without a reload", async () => {
    const { card, root } = await mountModes(BOTH);

    card.setConfig({
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      job_helper: JOB_ID,
      show_job_mode: false,
    });
    await flush(card);

    expect(modeLines(root)).toHaveLength(0);
  });

  it("AC-298: the hidden area Auftrag shows no line anywhere in the card", async () => {
    const { root } = await mountModes(BOTH, {
      config: { ...CONFIG, areas: { map: true, job: false, controls: true, dock: true } },
    });

    expect(modeLines(root)).toHaveLength(0);
  });

  it("AC-298: an idle robot without a run shows no line", async () => {
    setNow(T - 300);
    const { card, root } = await mountCard(
      hassForRunCard(LIVE_DOCKED, HISTORY_DOCKED) as ControlsHass,
      CONFIG,
    );
    await flush(card);

    expect(modeLines(root)).toHaveLength(0);
  });
});

describe("reserved skeleton line while the history loads (AC-301, AC-309)", () => {
  async function mountLoading(config: Record<string, unknown>) {
    setNow(T + 210);
    const pending = new Promise<History>(() => {});
    const hass = hassForRunCard(LIVE_RUNNING, pending);
    const mounted = await mountCard(hass, config);
    await flush(mounted.card);
    return mounted;
  }

  it("AC-301: loading with the option on and a mode role reserves one skeleton line", async () => {
    const { root } = await mountLoading(CONFIG);

    expect(queryAllDeep(root, ".job-skeleton-mode")).toHaveLength(1);
  });

  it("AC-309: loading with the option off reserves no skeleton line", async () => {
    const { root } = await mountLoading({ job_helper: JOB_ID, show_job_mode: false });

    expect(queryAllDeep(root, ".job-skeleton-mode")).toHaveLength(0);
  });

  it("AC-309: loading without the option reserves no skeleton line", async () => {
    const { root } = await mountLoading({ job_helper: JOB_ID });

    expect(queryAllDeep(root, ".job-skeleton-mode")).toHaveLength(0);
  });
});
