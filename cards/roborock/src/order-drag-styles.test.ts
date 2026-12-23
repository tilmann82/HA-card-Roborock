import { describe, expect, it } from "vitest";
import { statusViewStyles } from "./ui/styles";

/*
 * CSS contract for drag & drop of the order list (AC-134, AC-139). happy-dom has no layout, so only the
 * declarations are checked; the look, the animation course and touch on real devices are checked by sight
 * (ui-designer). Hooks: `[data-drag-handle]` (handle), `[data-dragging]` (lifted row),
 * `[data-drop-marker]` (insertion marker).
 */
const css = statusViewStyles.cssText;

function blocksOf(header: RegExp): string {
  const out: string[] = [];
  const re = new RegExp(header.source, `${header.flags.replace("g", "")}g`);
  for (const m of css.matchAll(re)) {
    const open = css.indexOf("{", m.index ?? 0);
    let depth = 1;
    let i = open + 1;
    while (i < css.length && depth > 0) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    out.push(css.slice(open + 1, i - 1));
  }
  return out.join("\n");
}

const rulesMatching = (scope: string, pattern: RegExp): string =>
  [...scope.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => pattern.test(m[1] ?? ""))
    .map((m) => `${m[1]}{${m[2]}}`)
    .join("\n");

const HANDLE = /\[data-drag-handle\]/;
const DRAGGING = /\[data-dragging/;
const MARKER = /\[data-drop-marker/;
const REDUCED = /@media\s*\(prefers-reduced-motion:\s*reduce\)/;

describe("drag handle styles (AC-134)", () => {
  it("AC-134: the handle blocks touch scrolling", () => {
    expect(rulesMatching(css, HANDLE)).toMatch(/touch-action:\s*none/);
  });

  it("AC-134: only the handle blocks touch scrolling", () => {
    const blocking = [...css.matchAll(/([^{}]+)\{([^{}]*touch-action:\s*none[^{}]*)\}/g)];
    const others = blocking.filter((m) => !HANDLE.test(m[1] ?? ""));
    expect(others).toHaveLength(0);
  });

  it("AC-134: the handle is at least 44 px wide", () => {
    expect(rulesMatching(css, HANDLE)).toMatch(/(min-)?width:\s*(44px|2\.75rem)/);
  });

  it("AC-134: the handle is at least 44 px high", () => {
    expect(rulesMatching(css, HANDLE)).toMatch(/(min-)?height:\s*(44px|2\.75rem)/);
  });

  it("AC-134: the handle shows a grab cursor on pointer devices", () => {
    expect(rulesMatching(css, HANDLE)).toMatch(/cursor:\s*(grab|move)/);
  });
});

describe("drag visuals use theme variables (AC-139)", () => {
  const visual = () =>
    [rulesMatching(css, HANDLE), rulesMatching(css, DRAGGING), rulesMatching(css, MARKER)].join(
      "\n",
    );

  it("AC-139: the insertion marker uses the primary colour", () => {
    expect(rulesMatching(css, MARKER)).toMatch(/var\(--primary-color/);
  });

  it("AC-139: handle, lifted row and marker contain no hard-coded hex colours", () => {
    expect(visual()).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("AC-139: the lifted row is styled", () => {
    expect(rulesMatching(css, DRAGGING)).not.toBe("");
  });
});

describe("drag motion (AC-139)", () => {
  const durations = (rules: string): number[] =>
    [...rules.matchAll(/(\d+(?:\.\d+)?)ms/g)].map((m) => Number(m[1]));

  it("AC-139: transitions of the lifted row last at most 200 ms", () => {
    const found = durations(rulesMatching(css, DRAGGING));
    expect(found.length > 0 && found.every((ms) => ms <= 200)).toBe(true);
  });

  it("AC-139: transitions of the insertion marker last at most 200 ms", () => {
    const found = durations(rulesMatching(css, MARKER));
    expect(found.length > 0 && found.every((ms) => ms <= 200)).toBe(true);
  });

  it("AC-139: reduced motion removes the transition of the lifted row", () => {
    expect(rulesMatching(blocksOf(REDUCED), DRAGGING)).toMatch(/transition:\s*none/);
  });

  it("AC-139: reduced motion removes the transition of the insertion marker", () => {
    expect(rulesMatching(blocksOf(REDUCED), MARKER)).toMatch(/transition:\s*none/);
  });

  it("AC-139: the lifted row does not animate its pointer-following transform", () => {
    const rules = rulesMatching(css, DRAGGING);
    expect([rules !== "", /transition:[^;}]*transform/.test(rules)]).toEqual([true, false]);
  });
});
