import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  assertCardFits,
  assertDarkerThan,
  assertFocusIndicator,
  assertNoContrastViolations,
  axeInclude,
  CARD_WIDTHS,
  type CardLayout,
  COLOR_SCHEMES,
  calibrateViewportWidth,
  type FocusState,
  focusCardByKeyboard,
  focusSkipReason,
  pressTabUntil,
  screenshotPath,
  shootWithoutOverlay,
  uniqueHostChains,
  waitUntilGone,
} from "../src/appearance";
import * as index from "../src/index";
import { rejectionMessage } from "./support";

// Harness test for src/appearance.ts (ADR 0003, increment 8): AC-31 to AC-35 and AC-43. The
// page-level helpers (analyzeContrast, focusCardByKeyboard, ...) need a browser and are covered by
// the standard spec in real HA runs; here only the pure decision logic is pinned down.
//
// Contract:
//   COLOR_SCHEMES                       ["light", "dark"]
//   CARD_WIDTHS                         [150, 600]
//   focusSkipReason({ focusable })      "Karte hat kein fokussierbares Element" when not focusable,
//                                       undefined when focusable (AC-43)
//   uniqueHostChains(chains, element)   removes duplicate shadow-host chains; throws (message contains
//                                       `element`) when there is no chain
//   axeInclude(chain)                   selector, or { fromShadowDom } for a chain of hosts; throws when empty
//   assertNoContrastViolations(r, scope) throws naming rule, node count and scope; also for color-contrast
//                                       "incomplete" and when no node was checked
//   assertDarkerThan(dark, light)       css rgb strings, opaque, luminance gap >= 0.2
//   pressTabUntil({...})                returns number of presses; error message contains the limit,
//                                       "Tab" and "Fokus" (AC-33: no element received focus)
//   assertFocusIndicator(state)         throws naming focus-visible, clip, side or 3:1 contrast
//   assertCardFits(layout, label)       throws naming the failing aspect and the label
//   calibrateViewportWidth(...)         card within +-10 % of target
//   screenshotPath(scheme, cardDir?)    <cardDir>/ha-e2e-results/screenshots/karten-{hell,dunkel}.png,
//                                       cardDir defaults to HA_E2E_CARD_DIR
//   Everything above is exported through src/index.ts (page-level helpers included).

const passNode = { target: ["x"] };

test("AC-31/AC-32: both color schemes are checked, light first", () => {
  expect(COLOR_SCHEMES).toEqual(["light", "dark"]);
});

test("AC-34: the card is checked at about 150 px and 600 px", () => {
  expect(CARD_WIDTHS).toEqual([150, 600]);
});

test("AC-43: a non-focusable card is skipped with the documented reason", () => {
  expect(focusSkipReason({ focusable: false })).toBe("Karte hat kein fokussierbares Element");
});

test("AC-43: a card marked as focusable is not skipped", () => {
  expect(focusSkipReason({ focusable: true })).toBeUndefined();
});

test("AC-33: the layer exports the appearance helpers through the index", () => {
  const names = [
    "analyzeContrast",
    "assertCardFits",
    "assertDarkerThan",
    "assertFocusIndicator",
    "assertNoContrastViolations",
    "CARD_WIDTHS",
    "COLOR_SCHEMES",
    "focusCardByKeyboard",
    "focusSkipReason",
    "measureCardLayout",
    "readCardBackground",
    "shootDashboard",
  ];

  expect(names.filter((name) => !(name in index))).toEqual([]);
});

test("uniqueHostChains removes duplicate chains", () => {
  const chain = ["home-assistant", "hui-card", "fake-card"];

  expect(
    uniqueHostChains([chain, [...chain], ["home-assistant", "fake-card"]], "fake-card"),
  ).toEqual([chain, ["home-assistant", "fake-card"]]);
});

test("uniqueHostChains throws naming the element when no card was found", async () => {
  const message = await rejectionMessage(
    Promise.resolve().then(() => uniqueHostChains([], "fake-card")),
  );

  expect(message).toContain("fake-card");
});

test("axeInclude builds a shadow-DOM selector from a chain of hosts", () => {
  expect(axeInclude(["home-assistant", "hui-card", "fake-card"])).toEqual({
    fromShadowDom: ["home-assistant", "hui-card", "fake-card"],
  });
});

test("axeInclude returns a plain selector for a card without a shadow host", () => {
  expect(axeInclude(["fake-card"])).toBe("fake-card");
});

test("axeInclude throws for an empty chain", () => {
  expect(() => axeInclude([])).toThrow();
});

test("AC-31: assertNoContrastViolations accepts a result with checked nodes and no violations", () => {
  expect(() =>
    assertNoContrastViolations(
      { violations: [], incomplete: [], passes: [{ nodes: [passNode] }] },
      "light",
    ),
  ).not.toThrow();
});

test("AC-31: assertNoContrastViolations names rule, node count and scope for a violation", () => {
  const results = {
    violations: [{ id: "color-contrast", nodes: [{ target: ["a"] }, { target: ["b"] }] }],
    incomplete: [],
    passes: [{ nodes: [passNode] }],
  };

  expect(() => assertNoContrastViolations(results, "dark theme")).toThrow(
    /dark theme.*color-contrast.*2/s,
  );
});

test("AC-31: assertNoContrastViolations throws when no node was checked", () => {
  expect(() =>
    assertNoContrastViolations({ violations: [], incomplete: [], passes: [] }, "light"),
  ).toThrow(/0 |kein/i);
});

test("AC-31: assertNoContrastViolations throws when the passing rules contain no nodes", () => {
  expect(() =>
    assertNoContrastViolations(
      { violations: [], incomplete: [], passes: [{ nodes: [] }] },
      "light",
    ),
  ).toThrow();
});

test("AC-31: assertNoContrastViolations throws for a node axe could not decide", () => {
  const results = {
    violations: [],
    incomplete: [{ id: "color-contrast", nodes: [{ target: ["card-unavailable"] }] }],
    passes: [{ nodes: [passNode] }],
  };

  expect(() => assertNoContrastViolations(results, "light scheme")).toThrow(
    /light scheme.*color-contrast.*card-unavailable/s,
  );
});

test("AC-31: assertNoContrastViolations ignores incomplete results of other rules", () => {
  const results = {
    violations: [],
    incomplete: [{ id: "aria-allowed-attr", nodes: [{ target: ["x"] }] }],
    passes: [{ nodes: [passNode] }],
  };

  expect(() => assertNoContrastViolations(results, "light")).not.toThrow();
});

test("AC-32: assertDarkerThan accepts a darker first color", () => {
  expect(() => assertDarkerThan("rgb(28, 28, 28)", "rgb(255, 255, 255)")).not.toThrow();
});

test("AC-32: assertDarkerThan throws for identical colors", () => {
  expect(() => assertDarkerThan("rgb(255, 255, 255)", "rgb(255, 255, 255)")).toThrow(
    /dunklen Modus/,
  );
});

test("AC-32: assertDarkerThan throws when the first color is lighter", () => {
  expect(() => assertDarkerThan("rgb(255, 255, 255)", "rgb(28, 28, 28)")).toThrow();
});

test("AC-32: assertDarkerThan throws for a transparent dark background", () => {
  expect(() => assertDarkerThan("rgba(0, 0, 0, 0)", "rgb(255, 255, 255)")).toThrow(
    /transparent|alpha|deckend/i,
  );
});

test("AC-32: assertDarkerThan throws for a translucent light background", () => {
  expect(() => assertDarkerThan("rgb(28, 28, 28)", "rgba(255, 255, 255, 0.5)")).toThrow(
    /transparent|alpha|deckend/i,
  );
});

test("AC-32: assertDarkerThan accepts fully opaque rgba colors", () => {
  expect(() => assertDarkerThan("rgba(28, 28, 28, 1)", "rgba(255, 255, 255, 1)")).not.toThrow();
});

test("AC-32: assertDarkerThan throws when the luminance gap is too small for a real theme change", () => {
  expect(() => assertDarkerThan("rgb(250, 250, 250)", "rgb(255, 255, 255)")).toThrow(
    /Abstand|gap|difference/i,
  );
});

test("AC-33: pressTabUntil returns the number of presses until the target is focused", async () => {
  let pressed = 0;
  const labels = ["a", "b", "Target"];

  const presses = await pressTabUntil({
    press: async () => {
      pressed += 1;
    },
    read: async () => labels[pressed - 1] ?? null,
    isTarget: (label) => label === "Target",
    max: 10,
  });

  expect(presses).toBe(3);
});

test("AC-33: pressTabUntil checks the current focus before pressing", async () => {
  const presses = await pressTabUntil({
    press: async () => {
      throw new Error("must not press");
    },
    read: async () => "Target",
    isTarget: (label) => label === "Target",
    max: 10,
  });

  expect(presses).toBe(0);
});

test("AC-33: pressTabUntil reports that no element got the focus, with the limit", async () => {
  const message = await rejectionMessage(
    pressTabUntil({
      press: async () => undefined,
      read: async () => "other",
      isTarget: () => false,
      max: 5,
    }),
  );

  expect(message).toContain("5");
  expect(message).toContain("Tab");
  expect(message).toContain("Fokus");
});

test("AC-33: pressTabUntil presses no more than the limit", async () => {
  let pressed = 0;

  await rejectionMessage(
    pressTabUntil({
      press: async () => {
        pressed += 1;
      },
      read: async () => null,
      isTarget: () => false,
      max: 4,
    }),
  );

  expect(pressed).toBe(4);
});

// Fake page for focusCardByKeyboard. The in-browser reads are answered by call order of
// page.evaluate: 1 deepest focused element, 2 settle, 3 focused card, 4 pixel read.
// Contract for call 1: { isCard: boolean; tag: string | null; label: string | null }.
function fakeFocusPage(deepActive: { isCard: boolean; tag: string | null; label: string | null }) {
  const screenshots: Record<string, unknown>[] = [];
  let evaluations = 0;
  const focused = {
    focusVisible: true,
    insideClip: true,
    ring: "rgb(33, 33, 33)",
    background: "rgb(255, 255, 255)",
    rect: { x: 10.5, y: 20.5, width: 100, height: 50 },
  };
  const page = {
    keyboard: { press: async () => undefined },
    screenshot: async (options: Record<string, unknown>) => {
      screenshots.push(options);
      return Buffer.from("png");
    },
    evaluate: async (_fn: unknown, arg?: { points?: Record<string, number[]> }) => {
      evaluations += 1;
      if (!deepActive.isCard || evaluations === 1) return deepActive;
      if (evaluations === 3) return focused;
      if (arg?.points) {
        return Object.fromEntries(Object.keys(arg.points).map((name) => [name, [33, 33, 33]]));
      }
      return undefined;
    },
  };
  return { page: page as unknown as Parameters<typeof focusCardByKeyboard>[0], screenshots };
}

test("AC-33: focusCardByKeyboard names tag and aria-label of the last focused element when the card is not reached", async () => {
  const { page } = fakeFocusPage({ isCard: false, tag: "button", label: "Menü öffnen" });

  const message = await rejectionMessage(focusCardByKeyboard(page, "demo-card"));

  expect(message).toContain("button");
  expect(message).toContain("Menü öffnen");
});

test("AC-33: focusCardByKeyboard takes the focus screenshot in CSS pixels", async () => {
  const { page, screenshots } = fakeFocusPage({ isCard: true, tag: "ha-card", label: null });

  await focusCardByKeyboard(page, "demo-card");

  expect(screenshots[0]?.scale).toBe("css");
});

const ring: [number, number, number] = [33, 33, 33];
const background: [number, number, number] = [255, 255, 255];
const goodFocus: FocusState = {
  focusVisible: true,
  insideClip: true,
  edge: { left: ring, right: ring, top: ring, bottom: ring },
  ring,
  background,
};

test("AC-33: assertFocusIndicator accepts a visible, unclipped indicator with contrast", () => {
  expect(() => assertFocusIndicator(goodFocus)).not.toThrow();
});

test("AC-33: assertFocusIndicator throws when the card does not match :focus-visible", () => {
  expect(() => assertFocusIndicator({ ...goodFocus, focusVisible: false })).toThrow(
    /focus-visible/,
  );
});

test("AC-33: assertFocusIndicator throws when an ancestor clips the card", () => {
  expect(() => assertFocusIndicator({ ...goodFocus, insideClip: false })).toThrow(/clip/i);
});

test("AC-33: assertFocusIndicator names the side whose edge pixel is not the ring color", () => {
  const state = { ...goodFocus, edge: { ...goodFocus.edge, bottom: background } };

  expect(() => assertFocusIndicator(state)).toThrow(/bottom/);
});

test("AC-33: assertFocusIndicator throws when the ring has less than 3:1 contrast", () => {
  const faint: [number, number, number] = [240, 240, 240];
  const state = {
    ...goodFocus,
    ring: faint,
    edge: { left: faint, right: faint, top: faint, bottom: faint },
  };

  expect(() => assertFocusIndicator(state)).toThrow(/3:1|contrast/i);
});

const fitting: CardLayout = {
  hostOverflows: false,
  cardOverflows: false,
  valueOverflows: false,
  titleInside: true,
  valueInside: true,
  valueWidth: 80,
};

test("AC-34: assertCardFits accepts a layout without overflow", () => {
  expect(() => assertCardFits(fitting, "150 px")).not.toThrow();
});

for (const key of ["hostOverflows", "cardOverflows", "valueOverflows"] as const) {
  test(`AC-34: assertCardFits throws when ${key} is true and names the label`, () => {
    expect(() => assertCardFits({ ...fitting, [key]: true }, "150 px")).toThrow(
      new RegExp(`150 px.*${key}|${key}.*150 px`, "s"),
    );
  });
}

for (const key of ["titleInside", "valueInside"] as const) {
  test(`AC-34: assertCardFits throws when ${key} is false`, () => {
    expect(() => assertCardFits({ ...fitting, [key]: false }, "600 px")).toThrow(new RegExp(key));
  });
}

test("AC-34: assertCardFits throws when the value has no width", () => {
  expect(() => assertCardFits({ ...fitting, valueWidth: 0 }, "600 px")).toThrow(/value|Wert/i);
});

test("AC-34: calibrateViewportWidth converges when the card is the viewport minus a constant gap", async () => {
  const result = await calibrateViewportWidth({
    target: 150,
    start: 1000,
    apply: async (viewport) => viewport - 300,
  });

  expect(result).toEqual({ viewport: 450, cardWidth: 150 });
});

test("AC-34: calibrateViewportWidth follows a gap that changes with the viewport", async () => {
  const result = await calibrateViewportWidth({
    target: 600,
    start: 1000,
    apply: async (viewport) => viewport - (viewport >= 870 ? 300 : 80),
  });

  expect(Math.abs(result.cardWidth - 600)).toBeLessThanOrEqual(60);
});

test("AC-34: calibrateViewportWidth accepts a card width within 10 percent of the target", async () => {
  const result = await calibrateViewportWidth({ target: 600, start: 900, apply: async () => 650 });

  expect(result.cardWidth).toBe(650);
});

test("AC-34: calibrateViewportWidth throws with target and last width when it cannot converge", async () => {
  const message = await rejectionMessage(
    calibrateViewportWidth({ target: 600, start: 900, apply: async () => 1000 }),
  );

  expect(message).toContain("600");
  expect(message).toContain("1000");
});

test("AC-35: waitUntilGone returns once the overlay has disappeared", async () => {
  let reads = 0;

  await waitUntilGone({
    isVisible: async () => {
      reads += 1;
      return reads < 3;
    },
    what: "Overlay",
    timeoutMs: 1000,
    intervalMs: 1,
  });

  expect(reads).toBe(3);
});

test("AC-35: waitUntilGone throws naming the overlay and the timeout when it stays visible", async () => {
  const message = await rejectionMessage(
    waitUntilGone({
      isVisible: async () => true,
      what: "Ladeoverlay",
      timeoutMs: 30,
      intervalMs: 5,
    }),
  );

  expect(message).toContain("Ladeoverlay");
  expect(message).toContain("30");
});

test("AC-35: shootWithoutOverlay never shoots while the overlay does not go away", async () => {
  let shots = 0;

  await rejectionMessage(
    shootWithoutOverlay({
      isVisible: async () => true,
      shoot: async () => {
        shots += 1;
      },
      what: "Overlay",
      timeoutMs: 20,
      intervalMs: 5,
    }),
  );

  expect(shots).toBe(0);
});

test("AC-35: shootWithoutOverlay throws when the overlay reappears during the shot", async () => {
  let reads = 0;

  const message = await rejectionMessage(
    shootWithoutOverlay({
      isVisible: async () => {
        reads += 1;
        return reads > 1;
      },
      shoot: async () => "png",
      what: "Overlay",
      timeoutMs: 100,
      intervalMs: 5,
    }),
  );

  expect(message).toContain("Overlay");
});

test("AC-35: shootWithoutOverlay returns the result of the shot", async () => {
  const result = await shootWithoutOverlay({
    isVisible: async () => false,
    shoot: async () => "png",
    what: "Overlay",
    timeoutMs: 100,
    intervalMs: 5,
  });

  expect(result).toBe("png");
});

test("AC-35: the light screenshot goes to karten-hell.png in the ignored results folder of the card", () => {
  expect(screenshotPath("light", "/work/cards/fake")).toBe(
    join("/work/cards/fake", "ha-e2e-results", "screenshots", "karten-hell.png"),
  );
});

test("AC-35: the dark screenshot goes to karten-dunkel.png in the ignored results folder of the card", () => {
  expect(screenshotPath("dark", "/work/cards/fake")).toBe(
    join("/work/cards/fake", "ha-e2e-results", "screenshots", "karten-dunkel.png"),
  );
});

test("AC-35: without an explicit folder the screenshot path uses HA_E2E_CARD_DIR of the runner", () => {
  const previous = process.env.HA_E2E_CARD_DIR;
  process.env.HA_E2E_CARD_DIR = "/work/cards/other";
  try {
    expect(screenshotPath("dark")).toBe(
      join("/work/cards/other", "ha-e2e-results", "screenshots", "karten-dunkel.png"),
    );
  } finally {
    if (previous === undefined) delete process.env.HA_E2E_CARD_DIR;
    else process.env.HA_E2E_CARD_DIR = previous;
  }
});
