import { expect, test } from "@playwright/test";

// Harness tests for src/render-count.ts (ADR 0003, increment 7): AC-29/AC-30/AC-42 count renders
// of the card from outside in the browser, without helper code in the card.
//
// Contract (both functions run in the browser and must stay self-contained, like seedHassTokens):
//   installRenderCounter({ element }) is passed to `page.addInitScript`. It sets
//     `window.__haE2eRenderCount = 0` immediately and, as soon as `customElements.whenDefined(element)`
//     resolves, wraps `prototype.update` of that class: every call increments the counter by one
//     (all instances together), then calls the original with the same `this` and arguments and
//     returns its result.
//   readRenderCount() is passed to `page.evaluate` and returns `window.__haE2eRenderCount`
//     (0 if the counter is not installed).
//   Both are exported through src/index.ts.

type RenderCountModule = typeof import("../src/render-count");
type IndexModule = typeof import("../src/index");

let counter: RenderCountModule;
let index: IndexModule;
test.beforeAll(async () => {
  counter = await import("../src/render-count");
  index = await import("../src/index");
});

class FakeCard {
  calls: unknown[][] = [];
  update(...args: unknown[]): string {
    this.calls.push(args);
    return "result";
  }
}

interface Scope {
  window?: Record<string, unknown>;
  customElements?: unknown;
}

/** Installs the counter against fake browser globals; `run` works while they are in place. */
async function withBrowser(
  defined: Record<string, unknown>,
  run: () => void | Promise<void>,
): Promise<void> {
  const scope = globalThis as unknown as Scope;
  const previous = { window: scope.window, customElements: scope.customElements };
  scope.window = {};
  scope.customElements = {
    whenDefined: (name: string) =>
      name in defined ? Promise.resolve(defined[name]) : new Promise(() => {}),
    get: (name: string) => defined[name],
  };
  try {
    await run();
  } finally {
    scope.window = previous.window;
    scope.customElements = previous.customElements;
  }
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test.describe("AC-29/AC-30/AC-42: renders are counted from outside", () => {
  test("AC-29: the count is 0 right after installation, before the element is defined", async () => {
    await withBrowser({}, () => {
      counter.installRenderCounter({ element: "fake-card" });

      expect(counter.readRenderCount()).toBe(0);
    });
  });

  test("AC-29: every update of an instance increments the count", async () => {
    await withBrowser({ "fake-card": FakeCard }, async () => {
      counter.installRenderCounter({ element: "fake-card" });
      await settle();
      const card = new FakeCard();

      card.update();
      card.update();

      expect(counter.readRenderCount()).toBe(2);
    });
  });

  test("AC-30: updates of several instances are counted together", async () => {
    await withBrowser({ "fake-card": FakeCard }, async () => {
      counter.installRenderCounter({ element: "fake-card" });
      await settle();

      new FakeCard().update();
      new FakeCard().update();

      expect(counter.readRenderCount()).toBe(2);
    });
  });

  test("AC-30: without an update the count stays unchanged", async () => {
    await withBrowser({ "fake-card": FakeCard }, async () => {
      counter.installRenderCounter({ element: "fake-card" });
      await settle();
      new FakeCard();

      expect(counter.readRenderCount()).toBe(0);
    });
  });

  test("AC-42: the original update still runs with this, arguments and result", async () => {
    await withBrowser({ "fake-card": FakeCard }, async () => {
      counter.installRenderCounter({ element: "fake-card" });
      await settle();
      const card = new FakeCard();

      const result = card.update("changed");

      expect(result).toBe("result");
      expect(card.calls).toEqual([["changed"]]);
    });
  });

  test("AC-29: updates of another element class are not counted", async () => {
    class Other {
      update(): void {}
    }
    await withBrowser({ "fake-card": FakeCard, other: Other }, async () => {
      counter.installRenderCounter({ element: "fake-card" });
      await settle();

      new Other().update();

      expect(counter.readRenderCount()).toBe(0);
    });
  });

  test("AC-29: readRenderCount returns 0 if the counter was never installed", async () => {
    await withBrowser({}, () => {
      expect(counter.readRenderCount()).toBe(0);
    });
  });

  for (const name of ["installRenderCounter", "readRenderCount"]) {
    test(`AC-4: the index exports ${name}`, () => {
      expect(typeof (index as unknown as Record<string, unknown>)[name]).toBe("function");
    });
  }
});
