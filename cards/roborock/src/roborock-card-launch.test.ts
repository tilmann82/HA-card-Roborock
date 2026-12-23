import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "./controls-fixtures";
import "./index";
import { JOB_ID } from "./job-fixtures";
import { AFTER_RUN } from "./launch-fixtures";
import { hassForRunCard, withRunLive } from "./run-card-fixtures";
import { HISTORY_RUNNING, LIVE_RUNNING, T } from "./run-fixtures";
import { byRole, deepText, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Card after increment 14j (ADR 0006 addendum v0.3.2, V-1; AC-166, AC-161 waiting state): after the
 * own room start call returned successfully the card tells the run controller (`launch`); the job
 * area then shows the started rooms, all "offen", instead of the old result (no pill "Abgeschlossen",
 * no old rows). A rejected start call changes nothing. After 90 s without run start the old result
 * is back. Hooks as in run-list-view.test.ts (region "Reinigungsauftrag", items "<Raum>, <Status>").
 * Scenario: the old run (Kitchen, Hallway, Dining room) ended at T + 330; the user starts the
 * Kitchen at T + 400. The end time line (AC-161) does not exist yet (increment 14m).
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

const setNow = (seconds: number): void => {
  vi.setSystemTime(new Date(seconds * 1000));
};

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function advance(card: CardRef, seconds: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(seconds * 1000);
  await settle(card);
}

async function mountDone(
  sendCommand?: () => Promise<unknown>,
  config: Record<string, unknown> = { job_helper: JOB_ID },
) {
  // Like a user who watched the run: the card is open during the run and sees it end live (a result
  // replayed from the history without a plan stays hidden, AC-154).
  setNow(T + 210);
  const hass = hassForRunCard(LIVE_RUNNING, HISTORY_RUNNING, { sendCommand });
  const mounted = await mountCard(hass, config);
  await flush(mounted.card);
  let current = hass;
  for (const [at, live] of [
    [T + 300, { vacuum: ["returning", T + 300] }],
    [T + 330, { vacuum: ["docked", T + 330] }],
  ] as const) {
    setNow(at + 1);
    current = withRunLive(current, live);
    await mounted.update(current);
    await flush(mounted.card);
  }
  setNow(AFTER_RUN);
  return { ...mounted, hass: current };
}
type Ctx = Awaited<ReturnType<typeof mountDone>>;

const region = (root: ParentNode): Element | undefined =>
  byRole(root, "region").find((r) =>
    /Reinigungsauftrag|Cleaning job/i.test(r.getAttribute("aria-label") ?? ""),
  );
const regionText = (root: ParentNode): string =>
  deepText(region(root) ?? document.createElement("i"));
const rowLabels = (root: ParentNode): string[] => {
  const area = region(root);
  return area
    ? queryAllDeep(area, "li")
        .map((li) => (li.getAttribute("aria-label") ?? "").split(", ").slice(0, 2).join(", "))
        .sort()
    : [];
};

const OLD_ROWS = ["Dining room, erledigt", "Hallway, erledigt", "Kitchen, erledigt"];
const NEW_ROWS = ["Kitchen, offen"];

const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
const roomStart = (root: ParentNode): HTMLElement | undefined =>
  byRole(root, "button").find((b) => /Räume reinigen|Clean rooms/i.test(nameOf(b))) as
    | HTMLElement
    | undefined;

async function startKitchen(m: Ctx): Promise<void> {
  const chip = queryAllDeep(m.root, ".rooms .room-chip").find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === "Kitchen",
  ) as HTMLElement | undefined;
  chip?.click();
  await flush(m.card);
  roomStart(m.root)?.click();
  await flush(m.card);
}

describe("card: the old result before the own start (setup of AC-166)", () => {
  it("AC-166: the old result shows its rooms as done", async () => {
    const m = await mountDone();

    expect(rowLabels(m.root)).toEqual(OLD_ROWS);
  });
});

describe("card: successful start call (AC-166, AC-161)", () => {
  it("AC-166: the old result is replaced by the started room, open", async () => {
    const m = await mountDone();

    await startKitchen(m);

    expect(rowLabels(m.root)).toEqual(NEW_ROWS);
  });

  it("AC-161: the waiting state shows no completed pill of the old result", async () => {
    const m = await mountDone();

    await startKitchen(m);

    expect(regionText(m.root)).not.toMatch(/Abgeschlossen|Completed/i);
  });

  it("AC-166: while the start call is still pending the old result stays", async () => {
    const slow = deferred();
    const m = await mountDone(() => slow.promise);

    await startKitchen(m);

    expect(rowLabels(m.root)).toEqual(OLD_ROWS);
  });

  it("AC-166: the waiting state appears when the pending start call returns", async () => {
    const slow = deferred();
    const m = await mountDone(() => slow.promise);
    await startKitchen(m);

    slow.resolve({ context: {} });
    await flush(m.card);

    expect(rowLabels(m.root)).toEqual(NEW_ROWS);
  });

  it("AC-166: after 90 s without run start the old result is shown again", async () => {
    const m = await mountDone();
    await startKitchen(m);

    await advance(m.card, 90);

    expect(rowLabels(m.root)).toEqual(OLD_ROWS);
  });

  it("AC-166: after 89 s the waiting state is still shown", async () => {
    const m = await mountDone();
    await startKitchen(m);

    await advance(m.card, 89);

    expect(rowLabels(m.root)).toEqual(NEW_ROWS);
  });
});

describe("card: failed start call changes nothing (AC-166)", () => {
  it("AC-166: a rejected start call leaves the old result unchanged", async () => {
    const m = await mountDone(() => Promise.reject(new Error("boom")));

    await startKitchen(m);

    expect(rowLabels(m.root)).toEqual(OLD_ROWS);
  });

  it("AC-166: a rejected start call leaves the old result after the grace period too", async () => {
    const m = await mountDone(() => Promise.reject(new Error("boom")));
    await startKitchen(m);

    await advance(m.card, 90);

    expect(rowLabels(m.root)).toEqual(OLD_ROWS);
  });
});

describe("card: other device and a run in progress (AC-145, AC-166)", () => {
  it("AC-145: a card that did not start keeps the old result until the run begins", async () => {
    const m = await mountDone();

    await advance(m.card, 30);

    expect(rowLabels(m.root)).toEqual(OLD_ROWS);
  });

  it("AC-145: after the own start the waiting state ends only with the run start, not before", async () => {
    const m = await mountDone();
    await startKitchen(m);
    await advance(m.card, 30);
    const waiting = rowLabels(m.root).includes("Kitchen, offen");
    const at = Math.floor(Date.now() / 1000);

    await m.update(
      withRunLive(m.hass, { vacuum: ["cleaning", at], status: ["segment_cleaning", at] }),
    );
    await flush(m.card);

    expect([waiting, rowLabels(m.root).includes("Kitchen, offen")]).toEqual([true, false]);
  });
});

describe("card: start without a shared job (AC-166)", () => {
  it("AC-166: with an unavailable job helper the waiting state has no rows", async () => {
    const m = await mountDone();
    const at = Math.floor(Date.now() / 1000);
    await m.update(withRunLive(m.hass, { helper: ["unavailable", at] }));

    await startKitchen(m);

    expect(rowLabels(m.root)).toEqual([]);
  });

  it("AC-166: with an unavailable job helper the waiting state says the job is unknown", async () => {
    const m = await mountDone();
    const at = Math.floor(Date.now() / 1000);
    await m.update(withRunLive(m.hass, { helper: ["unavailable", at] }));

    await startKitchen(m);

    expect(regionText(m.root)).toMatch(/Auftrag nicht bekannt|Job not known/i);
  });

  it("AC-166: without a configured job helper the waiting state has no rows", async () => {
    const m = await mountDone(undefined, {});

    await startKitchen(m);

    expect(rowLabels(m.root)).toEqual([]);
  });

  it("AC-166: without a configured job helper the waiting state says the job is unknown", async () => {
    const m = await mountDone(undefined, {});

    await startKitchen(m);

    expect(regionText(m.root)).toMatch(/Auftrag nicht bekannt|Job not known/i);
  });
});
