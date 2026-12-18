interface CounterWindow {
  __haE2eRenderCount?: number;
}

/** Browser init script: counts renders of the card element from outside. Must stay self-contained. */
export function installRenderCounter({ element }: { element: string }): void {
  const scope = window as unknown as CounterWindow;
  scope.__haE2eRenderCount = 0;
  void customElements.whenDefined(element).then(() => {
    // Scoped-registry polyfills resolve whenDefined with a wrapper; `get` returns the real class.
    const definition = customElements.get(element) as
      | { prototype: { update: (...args: unknown[]) => unknown } }
      | undefined;
    if (!definition) {
      console.warn(
        `[ha-e2e] Render counter: customElements.get("${element}") returned nothing; renders are not counted.`,
      );
      return;
    }
    const prototype = definition.prototype;
    const original = prototype.update;
    prototype.update = function (this: unknown, ...args: unknown[]): unknown {
      scope.__haE2eRenderCount = (scope.__haE2eRenderCount ?? 0) + 1;
      return original.apply(this, args);
    };
  });
}

/** Browser function for `page.evaluate`: number of renders counted so far. Self-contained. */
export function readRenderCount(): number {
  return (window as unknown as CounterWindow).__haE2eRenderCount ?? 0;
}
