import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ControlsHass, deferred } from "./controls-fixtures";
import "./index";
import { callsOf, HELPER_ID, hassForMode, type ModeHassOptions, withHelper } from "./mode-fixtures";
import { deepText, groupName, mountCard, openSettings, queryAllDeep, settle } from "./test-dom";

/*
 * Review round 1 of increment 16e (fan speed in the card; AC-212, AC-215, AC-220; ADR 0006 X-4).
 * Same fixtures and DOM contract as settings-fan-speed.test.ts.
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

const FAN_LIST = ["quiet", "balanced", "turbo", "max", "max_plus", "off", "smart_mode", "custom"];
const FAN_ID = "vacuum.robert";
const OTHER_ID = "vacuum.other";

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function tick(card: CardRef, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settle(card);
}

function withVacuumAttributes(hass: ControlsHass, patch: Record<string, unknown>): ControlsHass {
  const vacuum = hass.states[FAN_ID];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  return {
    ...hass,
    states: {
      ...hass.states,
      [FAN_ID]: { ...vacuum, attributes: { ...vacuum.attributes, ...patch } },
    },
  };
}

const withVacuum = (hass: ControlsHass, state: string): ControlsHass => {
  const vacuum = hass.states[FAN_ID];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  return { ...hass, states: { ...hass.states, [FAN_ID]: { ...vacuum, state } } };
};

/** Adds a second vacuum with its own fan_speed to the states. */
function withOtherVacuum(hass: ControlsHass, fan_speed: string): ControlsHass {
  const vacuum = hass.states[FAN_ID];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  return {
    ...hass,
    states: {
      ...hass.states,
      [OTHER_ID]: {
        ...vacuum,
        entity_id: OTHER_ID,
        attributes: { ...vacuum.attributes, fan_speed },
      },
    },
  };
}

interface FanOptions extends ModeHassOptions {
  setFanSpeed?: () => Promise<unknown>;
}

async function mountFan(options: FanOptions = {}) {
  const { setFanSpeed, ...rest } = options;
  const base = hassForMode({ helper: "vac_and_mop", ...rest });
  const original = base.callService.getMockImplementation();
  base.callService.mockImplementation((...args: unknown[]) =>
    args[0] === "vacuum" && args[1] === "set_fan_speed" && setFanSpeed
      ? setFanSpeed()
      : (original?.(...args) ?? Promise.resolve({ context: {} })),
  );
  const hass = withVacuumAttributes(base, { fan_speed: "balanced", fan_speed_list: FAN_LIST });
  const mounted = await mountCard(hass, { cleaning_mode_helper: HELPER_ID });
  await flush(mounted.card);
  return { ...mounted, hass };
}

const fanArea = (root: ParentNode) =>
  queryAllDeep(root, ".settings-fan")[0] as HTMLElement | undefined;
const fanGroup = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, '[role="radiogroup"]').find((g) =>
    /Saugstärke|Suction power/i.test(groupName(g)),
  ) as HTMLElement | undefined;
const fanRadios = (root: ParentNode): HTMLElement[] => {
  const group = fanGroup(root);
  return group ? (queryAllDeep(group, '[role="radio"]') as HTMLElement[]) : [];
};
const checkedLabel = (root: ParentNode): string | null =>
  fanRadios(root)
    .find((r) => r.getAttribute("aria-checked") === "true")
    ?.textContent?.trim() ?? null;
const errorText = (root: ParentNode): string | null => {
  const area = fanArea(root);
  const el = area ? queryAllDeep(area, ".strength-error")[0] : undefined;
  return el ? deepText(el) : null;
};
const fanCalls = (hass: ControlsHass) => callsOf(hass, "vacuum", "set_fan_speed");

function click(el: HTMLElement | undefined): void {
  if (!el) throw new Error("test: element to click not found");
  el.click();
}

describe("entity change during a running call (review 16e, AC-215, AC-212)", () => {
  it("AC-215: shows the device value of the new entity, not the value of the old call", async () => {
    const slow = deferred();
    const { root, card, hass, update } = await mountFan({ setFanSpeed: () => slow.promise });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    card.setConfig({
      type: "custom:roborock-card",
      entity: OTHER_ID,
      cleaning_mode_helper: HELPER_ID,
    });
    await update(withOtherVacuum(hass, "max"));
    expect(checkedLabel(root)).toBe("Max");
  });

  it("AC-212: shows no error at the new entity when the call of the old one fails later", async () => {
    const slow = deferred();
    const { root, card, hass, update } = await mountFan({ setFanSpeed: () => slow.promise });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    card.setConfig({
      type: "custom:roborock-card",
      entity: OTHER_ID,
      cleaning_mode_helper: HELPER_ID,
    });
    await update(withOtherVacuum(hass, "max"));
    slow.reject(new Error("late"));
    await flush(card);
    expect([fanArea(root) !== undefined, errorText(root)]).toEqual([true, ""]);
  });
});

describe("entity change resets the choice input (review 16e nachreview, AC-215)", () => {
  it("AC-215: drops the options of the old entity in setConfig, before the next hass update", async () => {
    const { card } = await mountFan();
    const wired = card as unknown as { fanInput: unknown };
    const before = wired.fanInput;
    card.setConfig({
      type: "custom:roborock-card",
      entity: OTHER_ID,
      cleaning_mode_helper: HELPER_ID,
    });
    expect([before !== null && before !== undefined, wired.fanInput]).toEqual([true, null]);
  });
});

describe("only real options reach the sender (review 16e, AC-220)", () => {
  it.each(["off", "smart_mode", "custom"])(
    "AC-220: the sender wired to the card rejects %s",
    async (pseudo) => {
      const { card, hass } = await mountFan();
      const wired = card as unknown as { fanSender: { choose(value: string): void } };
      wired.fanSender.choose(pseudo);
      await tick(card, 5000);
      expect(fanCalls(hass)).toEqual([]);
    },
  );
});

describe("lost connection when the timer fires (review 16e, AC-215, X-4)", () => {
  it("AC-215: sends nothing when HA reports no connection after the delay", async () => {
    const { root, card, hass, update } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await flush(card);
    await update({ ...hass, connected: false } as ControlsHass);
    await tick(card, 1000);
    expect(fanCalls(hass)).toEqual([]);
  });

  it("AC-212: shows no error when the timer fires without connection", async () => {
    const { root, card, hass, update } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await flush(card);
    await update({ ...hass, connected: false } as ControlsHass);
    await tick(card, 1000);
    expect(errorText(root)).toBe("");
  });

  it("AC-215: falls back to the device value when the timer fires without connection", async () => {
    const { root, card, hass, update } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await flush(card);
    await update({ ...hass, connected: false } as ControlsHass);
    await tick(card, 1000);
    expect(checkedLabel(root)).toBe("Ausgewogen");
  });
});

describe("error and hint together (review 16e, AC-212, AC-199)", () => {
  it("AC-212: points aria-describedby to both the hint and the error", async () => {
    const slow = deferred();
    const { root, card, hass, update } = await mountFan({ setFanSpeed: () => slow.promise });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    await update(withVacuum(hass, "unavailable"));
    const group = fanGroup(root);
    const scope = group?.getRootNode() as ShadowRoot;
    const targets = (group?.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .map((id) => scope.getElementById(id)?.className);
    expect(targets.sort()).toEqual(["strength-error", "strength-hint"]);
  });
});

describe("no empty value text (review 16e, AC-194)", () => {
  it("AC-194: renders no .segmented-value element while a segment is chosen", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    const area = fanArea(root);
    expect([fanRadios(root).length, area ? queryAllDeep(area, ".segmented-value") : null]).toEqual([
      5,
      [],
    ]);
  });
});

describe("error does not survive hiding (review 16e, AC-212)", () => {
  it("AC-212: shows no old error when a call fails while the choice is hidden and it returns", async () => {
    const slow = deferred();
    const { root, card, hass, update } = await mountFan({ setFanSpeed: () => slow.promise });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    await update(withHelper(hass, "mop"));
    slow.reject(new Error("late"));
    await flush(card);
    await update(withHelper(hass, "vac_and_mop"));
    expect([fanRadios(root).length, errorText(root)]).toEqual([5, ""]);
  });
});
