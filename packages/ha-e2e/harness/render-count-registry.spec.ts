import { expect, test } from "@playwright/test";

// Regression (ADR 0003, increment 9, first real run against HA 2026.12): HA loads the scoped
// custom element registry polyfill. There `customElements.whenDefined(name)` resolves with a
// wrapper constructor whose prototype is NOT the prototype of the defined card class, while
// `customElements.get(name)` returns the real class. The counter must wrap the prototype of the
// class from `customElements.get`, otherwise it counts 0 renders.

class RealCard {
  update(): string {
    return "result";
  }
}

class PolyfillWrapper {}

interface Scope {
  window?: Record<string, unknown>;
  customElements?: unknown;
}

test("AC-29: renders of the real class are counted when whenDefined resolves with a polyfill wrapper", async () => {
  const { installRenderCounter, readRenderCount } = await import("../src/render-count");
  const scope = globalThis as unknown as Scope;
  const previous = { window: scope.window, customElements: scope.customElements };
  scope.window = {};
  scope.customElements = {
    whenDefined: () => Promise.resolve(PolyfillWrapper),
    get: (name: string) => (name === "fake-card" ? RealCard : undefined),
  };
  try {
    installRenderCounter({ element: "fake-card" });
    await new Promise((resolve) => setTimeout(resolve, 0));

    new RealCard().update();

    expect(readRenderCount()).toBe(1);
  } finally {
    scope.window = previous.window;
    scope.customElements = previous.customElements;
  }
});
