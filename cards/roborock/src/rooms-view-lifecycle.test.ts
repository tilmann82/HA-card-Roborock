import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./index";
import { withSelectedMap } from "./map-select-fixtures";
import { getMapsCalls, hassForRooms, keyedResponse, SPIKE_MAPS } from "./rooms-fixtures";
import { byRole, deepText, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Review findings of increment 9 (AC-122, AC-123, AC-40 refined, AC-32, re-attach).
 * DOM contract: the room area is `.rooms` with heading `.rooms h3`; `.rooms-empty` is the
 * empty/error block; a persistent `[aria-live="polite"]` element inside `.rooms` announces a repeated
 * error after "Neu laden" (it exists before the click, so that the announcement is picked up).
 */

const TIMEOUT_MS = 20_000;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function advance(card: CardRef, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settle(card);
}

interface Deferred {
  promise: Promise<unknown>;
  resolve(value: unknown): void;
  reject(reason: unknown): void;
}

function deferred(): Deferred {
  let resolve: (value: unknown) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** getMaps whose n-th call (0-based) is answered by the n-th handler; later calls resolve to spike maps. */
function scripted(handlers: Array<() => Promise<unknown>>): () => Promise<unknown> {
  let call = 0;
  return () => (handlers[call++] ?? (() => Promise.resolve(keyedResponse(SPIKE_MAPS))))();
}

const chips = (root: ParentNode): string[] =>
  queryAllDeep(root, ".rooms .room-chip").map((c) => (c.textContent ?? "").trim());
const region = (root: ParentNode) => queryAllDeep(root, ".rooms")[0];
const emptyState = (root: ParentNode) => queryAllDeep(root, ".rooms-empty")[0];
const heading = (root: ParentNode) => queryAllDeep(root, ".rooms h3")[0] as HTMLElement | undefined;
const liveRegion = (root: ParentNode) => queryAllDeep(root, '.rooms [aria-live="polite"]')[0];
const reloadButton = (root: ParentNode): HTMLElement | undefined =>
  byRole(root, "button").find((b) => /neu laden|reload/i.test(deepText(b))) as
    | HTMLElement
    | undefined;
const busy = (root: ParentNode) => region(root)?.getAttribute("aria-busy");

const twoMaps = (alt = "Keller") =>
  keyedResponse([
    { flag: 0, name: "", rooms: { "16": "Esszimmer", "17": "Küche" } },
    { flag: 1, name: "", rooms: { "30": alt, "31": "Heizraum" } },
  ]);

describe("load time limit (AC-122)", () => {
  it("AC-122: still shows the loading state shortly before 20 seconds have passed", async () => {
    const hass = hassForRooms({ getMaps: () => new Promise(() => {}) });
    const { root, card } = await mountCard(hass);
    await advance(card, TIMEOUT_MS - 1);
    expect([busy(root), emptyState(root)]).toEqual(["true", undefined]);
  });

  it("AC-122: first load without an answer ends in the error state after 20 seconds", async () => {
    const hass = hassForRooms({ getMaps: () => new Promise(() => {}) });
    const { root, card } = await mountCard(hass);
    await advance(card, TIMEOUT_MS);
    expect([busy(root), emptyState(root) !== undefined]).toEqual(["false", true]);
  });

  it("AC-122: the error state after the time limit offers 'Neu laden'", async () => {
    const hass = hassForRooms({ getMaps: () => new Promise(() => {}) });
    const { root, card } = await mountCard(hass);
    await advance(card, TIMEOUT_MS);
    expect(reloadButton(root)).toBeDefined();
  });

  it("AC-122: a reload without an answer ends in the error state with an enabled button", async () => {
    const hass = hassForRooms({
      getMaps: scripted([() => Promise.reject(new Error("offline")), () => new Promise(() => {})]),
    });
    const { root, card } = await mountCard(hass);
    reloadButton(root)?.click();
    await flush(card);
    await advance(card, TIMEOUT_MS);
    expect([busy(root), reloadButton(root)?.getAttribute("aria-disabled")]).toEqual([
      "false",
      "false",
    ]);
  });

  it("AC-122: a map change without an answer ends in the error state without chips", async () => {
    const hass = hassForRooms({
      selected: "Map 0",
      options: ["Map 0", "Map 1"],
      getMaps: scripted([() => Promise.resolve(twoMaps()), () => new Promise(() => {})]),
    });
    const { root, card, update } = await mountCard(hass);
    await update(withSelectedMap(hass, "Map 1"));
    await advance(card, TIMEOUT_MS);
    expect([chips(root), emptyState(root) !== undefined]).toEqual([[], true]);
  });

  it("AC-122: an answer before the limit shows no error later", async () => {
    const answer = deferred();
    const hass = hassForRooms({ getMaps: () => answer.promise });
    const { root, card } = await mountCard(hass);
    await advance(card, TIMEOUT_MS - 1000);
    answer.resolve(keyedResponse(SPIKE_MAPS));
    await flush(card);
    await advance(card, 2 * TIMEOUT_MS);
    expect([emptyState(root), chips(root).length]).toEqual([undefined, 7]);
  });

  it("AC-122: a late answer after the limit does not change the room list", async () => {
    const answer = deferred();
    const hass = hassForRooms({ getMaps: () => answer.promise });
    const { root, card } = await mountCard(hass);
    await advance(card, TIMEOUT_MS);
    answer.resolve(keyedResponse(SPIKE_MAPS));
    await flush(card);
    expect([chips(root), emptyState(root) !== undefined]).toEqual([[], true]);
  });

  it("AC-122: a late failure after the limit does not end a newer, pending reload", async () => {
    const first = deferred();
    const hass = hassForRooms({
      getMaps: scripted([() => first.promise, () => new Promise(() => {})]),
    });
    const { root, card } = await mountCard(hass);
    await advance(card, TIMEOUT_MS);
    reloadButton(root)?.click();
    await flush(card);
    first.reject(new Error("late"));
    await flush(card);
    expect(busy(root)).toBe("true");
  });

  it("AC-122: a late answer of an older call does not replace a newer pending reload", async () => {
    const first = deferred();
    const hass = hassForRooms({
      getMaps: scripted([() => first.promise, () => new Promise(() => {})]),
    });
    const { root, card } = await mountCard(hass);
    await advance(card, TIMEOUT_MS);
    reloadButton(root)?.click();
    await flush(card);
    first.resolve(keyedResponse(SPIKE_MAPS));
    await flush(card);
    expect([busy(root), chips(root)]).toEqual(["true", []]);
  });
});

describe("races of get_maps answers (AC-40, AC-122)", () => {
  it("AC-40: a late answer of the previous map after a map change is discarded", async () => {
    const stale = deferred();
    const hass = hassForRooms({
      selected: "Map 0",
      options: ["Map 0", "Map 1"],
      getMaps: scripted([() => stale.promise, () => Promise.resolve(twoMaps())]),
    });
    const { root, card, update } = await mountCard(hass);
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    stale.resolve(twoMaps("Alt"));
    await flush(card);
    expect(chips(root)).toEqual(["Keller", "Heizraum"]);
  });

  it("AC-122: an answer that arrives after the card was removed changes nothing", async () => {
    const answer = deferred();
    const hass = hassForRooms({ getMaps: () => answer.promise });
    const { card } = await mountCard(hass);
    card.remove();
    const update = vi.spyOn(card, "requestUpdate");
    answer.resolve(keyedResponse(SPIKE_MAPS));
    await vi.advanceTimersByTimeAsync(0);
    expect(update).not.toHaveBeenCalled();
  });

  it("AC-122: the time limit of a removed card does not request an update", async () => {
    const hass = hassForRooms({ getMaps: () => new Promise(() => {}) });
    const { card } = await mountCard(hass);
    card.remove();
    const update = vi.spyOn(card, "requestUpdate");
    await vi.advanceTimersByTimeAsync(2 * TIMEOUT_MS);
    expect(update).not.toHaveBeenCalled();
  });

  it("AC-40: a map change while a reload is pending shows the rooms of the new map only", async () => {
    const reload = deferred();
    const hass = hassForRooms({
      selected: "Map 0",
      options: ["Map 0", "Map 1"],
      getMaps: scripted([
        () => Promise.reject(new Error("offline")),
        () => reload.promise,
        () => Promise.resolve(twoMaps()),
      ]),
    });
    const { root, card, update } = await mountCard(hass);
    reloadButton(root)?.click();
    await flush(card);
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    reload.resolve(twoMaps("Alt"));
    await flush(card);
    expect([getMapsCalls(hass).length, chips(root)]).toEqual([3, ["Keller", "Heizraum"]]);
  });
});

describe("focus and announcement after reload (AC-123)", () => {
  const failing = () => Promise.reject(new Error("offline"));
  const focused = (card: CardRef) => card.shadowRoot?.activeElement ?? null;

  it("AC-123: the heading of the room area is programmatically focusable", async () => {
    const { root } = await mountCard(hassForRooms({ getMaps: failing }));
    expect(heading(root)?.getAttribute("tabindex")).toBe("-1");
  });

  it("AC-123: the focus moves to the heading when a reload succeeds", async () => {
    const hass = hassForRooms({ getMaps: scripted([failing]) });
    const { root, card } = await mountCard(hass);
    reloadButton(root)?.click();
    await flush(card);
    expect(focused(card)).toBe(heading(root));
  });

  it("AC-123: the focus moves to the heading when a reload fails again", async () => {
    const { root, card } = await mountCard(hassForRooms({ getMaps: failing }));
    reloadButton(root)?.click();
    await flush(card);
    expect(focused(card)).toBe(heading(root));
  });

  it("AC-123: the focus moves to the heading when a reload hits the time limit", async () => {
    const hass = hassForRooms({
      getMaps: scripted([failing, () => new Promise(() => {})]),
    });
    const { root, card } = await mountCard(hass);
    reloadButton(root)?.click();
    await flush(card);
    await advance(card, TIMEOUT_MS);
    expect(focused(card)).toBe(heading(root));
  });

  it("AC-123: the focus stays on the card host for the document while the heading is focused", async () => {
    const { root, card } = await mountCard(hassForRooms({ getMaps: failing }));
    reloadButton(root)?.click();
    await flush(card);
    expect(document.activeElement).toBe(card);
  });

  it("AC-123: the focus does not move during the first load", async () => {
    const { card } = await mountCard(hassForRooms({ getMaps: failing }));
    expect(focused(card)).toBeNull();
  });

  it("AC-123: the focus does not move when the first load hits the time limit", async () => {
    const { card } = await mountCard(hassForRooms({ getMaps: () => new Promise(() => {}) }));
    await advance(card, TIMEOUT_MS);
    expect(focused(card)).toBeNull();
  });

  it("AC-123: a map change does not move the focus", async () => {
    const hass = hassForRooms({
      selected: "Map 0",
      options: ["Map 0", "Map 1"],
      getMaps: () => Promise.resolve(twoMaps()),
    });
    const { card, update } = await mountCard(hass);
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    expect(focused(card)).toBeNull();
  });

  it("AC-123: a repeated error is announced in a polite live region", async () => {
    const { root, card } = await mountCard(hassForRooms({ getMaps: failing }));
    const live = liveRegion(root);
    reloadButton(root)?.click();
    await flush(card);
    expect([live !== undefined, deepText(live ?? root)]).toEqual([
      true,
      expect.stringMatching(/nicht geladen werden/),
    ]);
  });

  it("AC-123: a successful reload announces no error", async () => {
    const hass = hassForRooms({ getMaps: scripted([failing]) });
    const { root, card } = await mountCard(hass);
    reloadButton(root)?.click();
    await flush(card);
    expect(deepText(liveRegion(root) ?? root)).not.toMatch(/nicht geladen werden/);
  });
});

describe("unavailable map select (AC-40 refined)", () => {
  const setup = async (selected = "Map 0") => {
    const hass = hassForRooms({
      selected,
      options: ["Map 0", "Map 1"],
      getMaps: () => Promise.resolve(twoMaps()),
    });
    const mounted = await mountCard(hass);
    return { hass, ...mounted };
  };

  it.each(["unavailable", "unknown"])(
    "AC-40: select state %s does not call get_maps again",
    async (state) => {
      const { hass, card, update } = await setup();
      await update(withSelectedMap(hass, state));
      await flush(card);
      expect(getMapsCalls(hass)).toHaveLength(1);
    },
  );

  it("AC-40: the room list stays unchanged while the select is unavailable", async () => {
    const { hass, root, card, update } = await setup();
    await update(withSelectedMap(hass, "unavailable"));
    await flush(card);
    expect(chips(root)).toEqual(["Esszimmer", "Küche"]);
  });

  it("AC-40: the same map after unavailable is not a map change", async () => {
    const { hass, root, card, update } = await setup();
    await update(withSelectedMap(hass, "unavailable"));
    await update(withSelectedMap(hass, "Map 0"));
    await flush(card);
    expect([getMapsCalls(hass).length, chips(root)]).toEqual([1, ["Esszimmer", "Küche"]]);
  });

  it("AC-40: a different valid map after unavailable counts as a change", async () => {
    const { hass, root, card, update } = await setup();
    await update(withSelectedMap(hass, "unknown"));
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    expect([getMapsCalls(hass).length, chips(root)]).toEqual([2, ["Keller", "Heizraum"]]);
  });
});

describe("no polling (AC-32)", () => {
  it("AC-32: with the real robot (30524) get_maps is the only service call over time", async () => {
    const hass = hassForRooms({ supported_features: 30524 });
    const { card, update } = await mountCard(hass);
    await advance(card, 60 * 60 * 1000);
    await update({ ...hass });
    await advance(card, 60 * 60 * 1000);
    expect(hass.callService.mock.calls.map((c) => `${c[0]}.${c[1]}`)).toEqual([
      "roborock.get_maps",
    ]);
  });
});

describe("re-attaching the card (AC-33)", () => {
  it("AC-33: re-attached card loads the rooms again without waiting for a hass update", async () => {
    const hass = hassForRooms();
    const { card } = await mountCard(hass);
    card.remove();
    document.body.append(card);
    await flush(card);
    expect(getMapsCalls(hass)).toHaveLength(2);
  });

  it("AC-33: re-attached card shows the current rooms without a hass update", async () => {
    const hass = hassForRooms({
      getMaps: scripted([
        () => new Promise(() => {}),
        () => Promise.resolve(keyedResponse(SPIKE_MAPS)),
      ]),
    });
    const { card, root } = await mountCard(hass);
    card.remove();
    document.body.append(card);
    await flush(card);
    expect(chips(root)).toHaveLength(7);
  });

  it("AC-33: a card removed while loading does not stay in the loading state after re-attaching", async () => {
    const hass = hassForRooms({
      getMaps: scripted([
        () => new Promise(() => {}),
        () => Promise.resolve(keyedResponse(SPIKE_MAPS)),
      ]),
    });
    const { card, root } = await mountCard(hass);
    card.remove();
    document.body.append(card);
    await flush(card);
    expect(busy(root)).toBe("false");
  });
});
