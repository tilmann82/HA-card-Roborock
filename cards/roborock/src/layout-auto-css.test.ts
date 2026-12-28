import { describe, expect, it } from "vitest";
import { statusViewStyles } from "./ui/styles";

/*
 * Increment 18g (v0.4.2; AC-282, AC-283, AC-275): CSS contract of "Automatisch" as text.
 * Contract chosen here (docs/design/roborock-card-v0.4.2-editor-regionen-vorgabe.md, section 18g):
 * - The card sets `data-measured` on `.view` together with `--rc-map-col` and `--rc-ref-h` (see layout-auto.test.ts).
 *   All rules below carry `[data-measured]`; without it the 18e/18f rules stay in force (1fr 1fr, clamped frame).
 * - Tracks: map left `var(--rc-map-col) minmax(320px, 1fr)`, map right `minmax(320px, 1fr) var(--rc-map-col)`; no fr
 *   on the map track.
 * - Reference frame: `.map[data-frame="reference"]` under `.view[data-measured]`: `block-size: var(--rc-ref-h)`,
 *   `aspect-ratio: auto`, no height cap.
 * - No transition or animation on any of these rules; `prefers-reduced-motion` needs no special case.
 */
const css = statusViewStyles.cssText;
const squash = (text: string): string => text.replace(/\s+/g, " ").trim();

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

interface Rule {
  selectors: string[];
  body: string;
}

const rulesIn = (scope: string): Rule[] =>
  [...scope.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: (m[1] ?? "").split(",").map(squash),
    body: squash(m[2] ?? ""),
  }));

const wide = (): string => blocksOf(/@container\s+rc-card\s*\(min-width:\s*800px\)\s*\{/);
const rulesWith = (scope: string, ...patterns: RegExp[]): Rule[] =>
  rulesIn(scope).filter((rule) =>
    rule.selectors.some((selector) => patterns.every((pattern) => pattern.test(selector))),
  );
const bodyOf = (scope: string, ...patterns: RegExp[]): string =>
  rulesWith(scope, ...patterns)
    .map((rule) => rule.body)
    .join(";");

const SPLIT_AUTO = (side: "left" | "right") => [
  /\.view\[data-layout="split"\]/,
  new RegExp(`\\[data-side="${side}"\\]`),
  /\[data-ratio="auto"\]/,
  /\[data-measured\]/,
];
const REFERENCE = [/\.map\[data-frame="reference"\]/, /\[data-measured\]/];

describe("tracks of Automatisch (AC-282)", () => {
  it("AC-282: map left uses the measured map column and keeps 320 px for the neighbour", () => {
    expect(bodyOf(wide(), ...SPLIT_AUTO("left"))).toContain(
      "grid-template-columns: var(--rc-map-col) minmax(320px, 1fr)",
    );
  });

  it("AC-282: map right mirrors the tracks", () => {
    expect(bodyOf(wide(), ...SPLIT_AUTO("right"))).toContain(
      "grid-template-columns: minmax(320px, 1fr) var(--rc-map-col)",
    );
  });

  it("AC-282: the measured rules sit inside the 800 px container query of the card", () => {
    expect(rulesWith(wide(), ...SPLIT_AUTO("left"))).not.toHaveLength(0);
  });

  it("AC-282: before the measurement Automatisch still renders 1 : 1 (18e rule without data-measured)", () => {
    const unmeasured = rulesWith(wide(), /\[data-side="left"\]/, /\[data-ratio="auto"\]/).filter(
      (rule) => rule.selectors.some((s) => !/data-measured/.test(s)),
    );

    expect(unmeasured.map((rule) => rule.body).join(";")).toContain(
      "grid-template-columns: minmax(0, 1fr) minmax(320px, 1fr)",
    );
  });

  it("AC-282: the measured track is not a fr track (width never depends on the content)", () => {
    expect(bodyOf(wide(), ...SPLIT_AUTO("left"))).not.toMatch(
      /var\(--rc-map-col\)\s*fr|minmax\(0,\s*\d*fr/,
    );
  });
});

describe("reference frame (AC-282)", () => {
  it("AC-282: the frame is as high as the reference height", () => {
    expect(bodyOf(css, ...REFERENCE)).toContain("block-size: var(--rc-ref-h)");
  });

  it("AC-282: the frame has no aspect ratio of its own", () => {
    expect(bodyOf(css, ...REFERENCE)).toContain("aspect-ratio: auto");
  });

  it("AC-282: the frame has no height cap (no 60svh, no 360 px)", () => {
    const body = bodyOf(css, ...REFERENCE);

    expect(body).toContain("max-block-size: none");
    expect(body).not.toMatch(/60svh|360px/);
  });

  it("AC-282: the reference rule sits outside the 800 px container query of the card", () => {
    const outside = css.replace(wide(), "");

    expect(rulesWith(wide(), ...REFERENCE)).toEqual([]);
    expect(bodyOf(outside, ...REFERENCE)).toContain("max-block-size: none");
  });

  it("AC-282: the reference rule is more specific than the Standard, Stack and Split height caps", () => {
    const specificity = (selector: string): number =>
      (selector.match(/\.[\w-]+|\[[^\]]+\]/g) ?? []).length;
    const reference = Math.min(
      ...rulesWith(css, ...REFERENCE)
        .flatMap((rule) => rule.selectors)
        .filter((s) => /data-measured/.test(s))
        .map(specificity),
    );
    const caps = [...rulesIn(css), ...rulesIn(wide())]
      .filter((rule) => /max-block-size:\s*(60s?vh|360px)/.test(rule.body))
      .flatMap((rule) => rule.selectors)
      .filter((s) => /\.map\b/.test(s) && !/data-frame/.test(s));

    expect(caps.length).toBeGreaterThan(0);
    expect(Math.max(...caps.map(specificity))).toBeLessThan(reference);
  });

  it("AC-285: without a measurement no reference rule applies (the clamped frame stays)", () => {
    const rules = rulesWith(css, /\.map\[data-frame="reference"\]/);

    expect(
      rules.length > 0 &&
        rules.every((rule) => rule.selectors.every((s) => /data-measured/.test(s))),
    ).toBe(true);
  });
});

describe("no movement (AC-275, AC-283)", () => {
  it("AC-283: no rule of Automatisch or the reference frame has a transition or an animation", () => {
    const rules = [
      ...rulesWith(css, /\[data-ratio="auto"\]/),
      ...rulesWith(css, /\.map\[data-frame="reference"\]/),
    ];

    expect(rules.length).toBeGreaterThan(0);
    expect(rules.filter((rule) => /transition|animation/.test(rule.body))).toEqual([]);
  });

  it("AC-283: prefers-reduced-motion blocks do not touch the column or the frame (nothing animates)", () => {
    const reduced = blocksOf(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/);

    expect(reduced).not.toMatch(/--rc-map-col|--rc-ref-h|data-ratio|data-frame="reference"/);
  });

  it("AC-283: no transition mentions the column or height variables anywhere", () => {
    expect(css).not.toMatch(
      /transition[^;{}]*(grid-template-columns|block-size|inline-size|height)/,
    );
  });
});
