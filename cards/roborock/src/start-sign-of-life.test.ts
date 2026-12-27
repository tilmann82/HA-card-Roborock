import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "./controls-fixtures";
import "./index";
import { callsOf, vacuumStartCalls } from "./mode-fixtures";
import { sendCommandCalls } from "./rooms-fixtures";
import {
  HISTORY_DOCKED,
  hassForRunCard,
  LIVE_DOCKED,
  type RunCardHass,
  withRunLive,
} from "./run-card-fixtures";
import { type History, type Live, T } from "./run-fixtures";
import {
  byRole,
  deepText,
  describedBy,
  mountCard,
  queryAllDeep,
  settle,
  startButton,
  startMessages,
} from "./test-dom";

/*
 * v0.4.1, increment 17c (ADR 0006 Y-1; AC-224 to AC-227, AC-242): the card passes the status sensor
 * value read at the tap to `launch` (status_before), releases the waiting start button at the first
 * sign of life (status `washing_the_mop` or `emptying_the_bin` after the tap), shows the sign in the
 * job area instead of "Roboter startet ...", unlocks Pause and Stop while the robot is still docked,
 * and locks the start button with the hint "Start bereits ausgeloest" (en "Start already triggered")
 * as long as the run is expected (aria-disabled, focusable, linked by aria-describedby, no spinner,
 * label by the current selection). The vacuum stays `docked` throughout, so nothing but the status
 * sensor tells the card the start is under way.
 * Scenario: robot docked, status "charging", the user starts at T (server time = browser time).
 */

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(T * 1000));
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];
const nowSeconds = (): number => Math.floor(Date.now() / 1000);

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function advance(card: CardRef, seconds: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(seconds * 1000);
  await settle(card);
}

const text = (el: Element | undefined): string =>
  (el?.textContent ?? "").replace(/\s+/g, " ").trim();

async function mountDocked(
  options: { status?: string; language?: string; sendCommand?: () => Promise<unknown> } = {},
) {
  const { status = "charging", language, sendCommand } = options;
  const live: Live = { ...LIVE_DOCKED, status: [status, T - 600] };
  const history: History = { ...HISTORY_DOCKED, status: [[status, T - 600]] };
  const hass = hassForRunCard(live, history, {
    sendCommand,
    ...(language === undefined ? {} : { language }),
  });
  // No job helper: the start shares no job, so no read-back hint competes with the start hints.
  const m = await mountCard(hass);
  await flush(m.card);
  return { ...m, hass, current: hass as RunCardHass };
}
type Ctx = Awaited<ReturnType<typeof mountDocked>>;

/** The status sensor changes to `value` now (server time = browser time). */
async function setStatus(ctx: Ctx, value: string): Promise<void> {
  ctx.current = withRunLive(ctx.current, { status: [value, nowSeconds()] }) as RunCardHass;
  await ctx.update(ctx.current);
  await flush(ctx.card);
}

const region = (root: ParentNode): Element | undefined =>
  byRole(root, "region").find((r) =>
    /Reinigungsauftrag|Cleaning job/i.test(r.getAttribute("aria-label") ?? ""),
  );
const jobText = (root: ParentNode): string => deepText(region(root) ?? document.createElement("i"));

const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-chip").find(
    (c) => text(c.querySelector(".room-chip-name") ?? undefined) === name,
  ) as HTMLElement | undefined;

async function startWholeHome(ctx: Ctx): Promise<void> {
  startButton(ctx.root)?.click();
  await flush(ctx.card);
}

async function startKitchen(ctx: Ctx): Promise<void> {
  chip(ctx.root, "Kitchen")?.click();
  await flush(ctx.card);
  startButton(ctx.root)?.click();
  await flush(ctx.card);
}

const STARTING = /Roboter startet|Robot is starting/;
const hint = (root: ParentNode): string =>
  describedBy(startButton(root))
    .map((el) => deepText(el))
    .join(" | ");
const isDisabled = (el: Element | undefined): boolean =>
  el !== undefined && (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true");
const action = (root: ParentNode, name: RegExp): HTMLElement | undefined =>
  byRole(root, "button").find((b) =>
    name.test(b.getAttribute("aria-label") ?? b.textContent?.trim() ?? ""),
  ) as HTMLElement | undefined;

describe("status_before is read at the tap (AC-227)", () => {
  it("AC-227: whole home start with washing_the_mop standing at the tap shows 'Roboter startet' until 89 s", async () => {
    const ctx = await mountDocked({ status: "washing_the_mop" });
    await startWholeHome(ctx);

    await advance(ctx.card, 89);

    expect(jobText(ctx.root)).toMatch(STARTING);
  });

  it("AC-227: whole home start with washing_the_mop standing at the tap falls back at 90 s", async () => {
    const ctx = await mountDocked({ status: "washing_the_mop" });
    await startWholeHome(ctx);

    await advance(ctx.card, 90);

    expect(jobText(ctx.root)).not.toMatch(STARTING);
  });

  it("AC-227: room start with emptying_the_bin standing at the tap falls back at 90 s", async () => {
    const ctx = await mountDocked({ status: "emptying_the_bin" });
    await startKitchen(ctx);

    await advance(ctx.card, 90);

    expect(jobText(ctx.root)).not.toMatch(STARTING);
  });

  it("AC-227: a status that stood at the tap does not release the waiting start button", async () => {
    const ctx = await mountDocked({ status: "washing_the_mop" });
    await startWholeHome(ctx);

    expect(startButton(ctx.root)?.getAttribute("aria-busy")).toBe("true");
  });

  it("AC-224: a change to washing_the_mop while the call is still open counts (status read at the tap)", async () => {
    const slow = deferred();
    const ctx = await mountDocked({ sendCommand: () => slow.promise });
    chip(ctx.root, "Kitchen")?.click();
    await flush(ctx.card);
    startButton(ctx.root)?.click();
    await flush(ctx.card);
    await setStatus(ctx, "washing_the_mop");

    slow.resolve({ context: {} });
    await flush(ctx.card);

    expect(jobText(ctx.root)).toMatch(/Moppwäsche/);
  });
});

describe("the sign of life is shown in the job area (AC-225)", () => {
  it("AC-225: washing_the_mop after a whole home start shows 'Moppwäsche' instead of 'Roboter startet'", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await advance(ctx.card, 5);

    await setStatus(ctx, "washing_the_mop");

    expect([/Moppwäsche/.test(jobText(ctx.root)), STARTING.test(jobText(ctx.root))]).toEqual([
      true,
      false,
    ]);
  });

  it("AC-225: emptying_the_bin after a room start shows 'Staubentleerung'", async () => {
    const ctx = await mountDocked();
    await startKitchen(ctx);

    await setStatus(ctx, "emptying_the_bin");

    expect(jobText(ctx.root)).toMatch(/Staubentleerung/);
  });

  it("AC-225: the English wording is 'Washing the mop'", async () => {
    const ctx = await mountDocked({ language: "en" });
    await startWholeHome(ctx);

    await setStatus(ctx, "washing_the_mop");

    expect(jobText(ctx.root)).toMatch(/Washing the mop/);
  });

  it("AC-225: the English wording is 'Emptying the bin'", async () => {
    const ctx = await mountDocked({ language: "en" });
    await startWholeHome(ctx);

    await setStatus(ctx, "emptying_the_bin");

    expect(jobText(ctx.root)).toMatch(/Emptying the bin/);
  });

  it("AC-225: after the sign ended the text is 'Roboter startet' again", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");
    await advance(ctx.card, 30);

    await setStatus(ctx, "charging");

    expect(jobText(ctx.root)).toMatch(STARTING);
  });

  it("AC-226: washing_the_mop that stays for 599 s keeps the waiting state", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");

    await advance(ctx.card, 599);

    expect(jobText(ctx.root)).toMatch(/Moppwäsche/);
  });

  it("AC-226: washing_the_mop that stays for 600 s ends the waiting state", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");

    await advance(ctx.card, 600);

    expect(jobText(ctx.root)).not.toMatch(/Moppwäsche|Roboter startet/);
  });

  it("AC-226: a sign that ended at 120 s ends the waiting state at 210 s, not before", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");
    await advance(ctx.card, 120);
    await setStatus(ctx, "charging");

    await advance(ctx.card, 89);
    const before = STARTING.test(jobText(ctx.root));
    await advance(ctx.card, 1);

    expect([before, STARTING.test(jobText(ctx.root))]).toEqual([true, false]);
  });
});

describe("the sign of life releases the start (AC-224, AC-225)", () => {
  it("AC-225: the start button stops waiting (no aria-busy, no spinner)", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);

    await setStatus(ctx, "washing_the_mop");

    const button = startButton(ctx.root);
    expect([
      button?.getAttribute("aria-busy") === "true",
      button?.querySelector(".spinner"),
    ]).toEqual([false, null]);
  });

  it("AC-224: no 'Keine Rückmeldung' appears after 90 s although the vacuum stays docked", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");

    await advance(ctx.card, 100);

    expect(startMessages(ctx.root)).not.toMatch(/Keine Rückmeldung/);
  });

  it("AC-224: no 'Keine Rückmeldung' appears after a room start either", async () => {
    const ctx = await mountDocked();
    await startKitchen(ctx);
    await setStatus(ctx, "emptying_the_bin");

    await advance(ctx.card, 100);

    expect(startMessages(ctx.root)).not.toMatch(/Keine Rückmeldung/);
  });

  it("AC-225: Pause becomes operable while the vacuum still says docked", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    const before = isDisabled(action(ctx.root, /^pause/i));

    await setStatus(ctx, "washing_the_mop");

    expect([before, isDisabled(action(ctx.root, /^pause/i))]).toEqual([true, false]);
  });

  it("AC-225: Stop becomes operable while the vacuum still says docked", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);

    await setStatus(ctx, "washing_the_mop");

    expect(isDisabled(action(ctx.root, /^stop/i))).toBe(false);
  });

  it("AC-225: a click on Pause sends vacuum.pause while the vacuum still says docked", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");

    action(ctx.root, /^pause/i)?.click();
    await flush(ctx.card);

    expect(callsOf(ctx.hass, "vacuum", "pause")).toHaveLength(1);
  });

  it("AC-225: a click on Stop sends vacuum.stop while the vacuum still says docked", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "emptying_the_bin");

    action(ctx.root, /^stop/i)?.click();
    await flush(ctx.card);

    expect(callsOf(ctx.hass, "vacuum", "stop")).toHaveLength(1);
  });

  it("AC-225: Dock stays locked while the vacuum still says docked", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);

    await setStatus(ctx, "washing_the_mop");

    expect(isDisabled(action(ctx.root, /dock/i))).toBe(true);
  });

  it("AC-225: Pause and Stop are locked again when the expectation expires (sign ended 90 s ago)", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");
    await setStatus(ctx, "charging");

    await advance(ctx.card, 90);

    expect([
      isDisabled(action(ctx.root, /^pause/i)),
      isDisabled(action(ctx.root, /^stop/i)),
    ]).toEqual([true, true]);
  });

  it("AC-225: a click on Pause sends nothing once the expectation expired", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");
    await setStatus(ctx, "charging");
    await advance(ctx.card, 90);

    action(ctx.root, /^pause/i)?.click();
    await flush(ctx.card);

    expect(callsOf(ctx.hass, "vacuum", "pause")).toHaveLength(0);
  });

  it("AC-225: Pause works by the usual rules once the run began (cleaning)", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");
    const at = nowSeconds();
    ctx.current = withRunLive(ctx.current, {
      vacuum: ["cleaning", at],
      status: ["cleaning", at],
    }) as RunCardHass;
    await ctx.update(ctx.current);
    await flush(ctx.card);

    action(ctx.root, /^pause/i)?.click();
    await flush(ctx.card);

    expect(callsOf(ctx.hass, "vacuum", "pause")).toHaveLength(1);
  });

  it("AC-225: Pause is locked again when the robot is docked after the run, without a new start", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");
    const at = nowSeconds();
    ctx.current = withRunLive(ctx.current, {
      vacuum: ["cleaning", at],
      status: ["cleaning", at],
    }) as RunCardHass;
    await ctx.update(ctx.current);
    await flush(ctx.card);
    await advance(ctx.card, 60);
    const end = nowSeconds();
    ctx.current = withRunLive(ctx.current, {
      vacuum: ["docked", end],
      status: ["charging", end],
    }) as RunCardHass;
    await ctx.update(ctx.current);
    await flush(ctx.card);

    expect(isDisabled(action(ctx.root, /^pause/i))).toBe(true);
  });

  it("AC-225: the room chips are free again after a room start gave a sign", async () => {
    const ctx = await mountDocked();
    await startKitchen(ctx);

    await setStatus(ctx, "washing_the_mop");

    expect(chip(ctx.root, "Hallway")?.getAttribute("aria-disabled") === "true").toBe(false);
  });

  it("AC-225: a tap on a chip selects the room again after the sign", async () => {
    const ctx = await mountDocked();
    await startKitchen(ctx);
    await setStatus(ctx, "washing_the_mop");

    chip(ctx.root, "Hallway")?.click();
    await flush(ctx.card);

    expect(chip(ctx.root, "Hallway")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("AC-225: the room chips are free again after a whole home start gave a sign", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);

    await setStatus(ctx, "washing_the_mop");

    expect(chip(ctx.root, "Kitchen")?.getAttribute("aria-disabled") === "true").toBe(false);
  });
});

describe("the start button while the run is expected (AC-242)", () => {
  it("AC-242: is aria-disabled, focusable and not natively disabled", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);

    await setStatus(ctx, "washing_the_mop");

    const button = startButton(ctx.root) as HTMLButtonElement;
    expect([button.getAttribute("aria-disabled"), button.disabled]).toEqual(["true", false]);
  });

  it("AC-242: carries the hint 'Start bereits ausgelöst' by aria-describedby", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);

    await setStatus(ctx, "washing_the_mop");

    expect(hint(ctx.root)).toMatch(/Start bereits ausgelöst/);
  });

  it("AC-242: the hint is the first element the button points to (order of the messages)", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);

    await setStatus(ctx, "washing_the_mop");

    expect(deepText(describedBy(startButton(ctx.root))[0] ?? document.createElement("i"))).toMatch(
      /Start bereits ausgelöst/,
    );
  });

  it("AC-242: the English hint is 'Start already triggered'", async () => {
    const ctx = await mountDocked({ language: "en" });
    await startWholeHome(ctx);

    await setStatus(ctx, "washing_the_mop");

    expect(hint(ctx.root)).toMatch(/Start already triggered/);
  });

  it("AC-242: shows no spinner and follows the current selection, not the frozen label", async () => {
    const ctx = await mountDocked();
    await startKitchen(ctx);

    await setStatus(ctx, "washing_the_mop");

    const button = startButton(ctx.root);
    expect([text(button), button?.querySelector(".spinner")]).toEqual([
      "Alle Räume reinigen",
      null,
    ]);
  });

  it("AC-242: a press sends no second whole home start", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");

    startButton(ctx.root)?.click();
    await flush(ctx.card);

    expect(vacuumStartCalls(ctx.hass)).toHaveLength(1);
  });

  it("AC-242: a press sends no second room start", async () => {
    const ctx = await mountDocked();
    await startKitchen(ctx);
    await setStatus(ctx, "washing_the_mop");
    chip(ctx.root, "Hallway")?.click();
    await flush(ctx.card);

    startButton(ctx.root)?.click();
    await flush(ctx.card);

    expect(sendCommandCalls(ctx.hass)).toHaveLength(1);
  });

  it("AC-242: the hint stays while the sign ended and the run is still expected", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");
    await advance(ctx.card, 30);

    await setStatus(ctx, "charging");

    expect(hint(ctx.root)).toMatch(/Start bereits ausgelöst/);
  });

  it("AC-242: the hint and the lock are gone when the expectation expires (sign ended 90 s ago)", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");
    await setStatus(ctx, "charging");

    await advance(ctx.card, 90);

    expect([hint(ctx.root).includes("Start bereits"), isDisabled(startButton(ctx.root))]).toEqual([
      false,
      false,
    ]);
  });

  it("AC-242: the hint is gone when the run begins", async () => {
    const ctx = await mountDocked();
    await startWholeHome(ctx);
    await setStatus(ctx, "washing_the_mop");
    const at = nowSeconds();
    ctx.current = withRunLive(ctx.current, {
      vacuum: ["cleaning", at],
      status: ["cleaning", at],
    }) as RunCardHass;

    await ctx.update(ctx.current);
    await flush(ctx.card);

    expect(hint(ctx.root)).not.toMatch(/Start bereits ausgelöst/);
  });

  it("AC-242: without a sign the button shows the waiting state, not the hint", async () => {
    const ctx = await mountDocked();

    await startWholeHome(ctx);

    expect([
      hint(ctx.root).includes("Start bereits"),
      startButton(ctx.root)?.getAttribute("aria-busy"),
    ]).toEqual([false, "true"]);
  });
});
