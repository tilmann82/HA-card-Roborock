import { describe, expect, it } from "vitest";
import { statusViewStyles } from "./ui/styles";

/*
 * Increment 18f (v0.4.2; AC-258, AC-260, AC-263, AC-278, AC-279, AC-281, AC-285, AC-286): CSS contract as text.
 * Selectors and declarations follow docs/design/roborock-card-v0.4.2-editor-regionen-vorgabe.md, section 18f.
 * Real heights, scrolling and coverage are measured in e2e-ha/layout-frame-v042.spec.ts.
 * Contract details chosen here:
 * - Follow rules carry [data-crop], so without a crop the base (clamped) rules stay in force (AC-285).
 * - Follow rules repeat the layout (`.view[data-layout="..."]`) so they beat the 360 px / 60svh caps.
 * - The scroll area is `ha-card:has(.view[data-height="fixed"])`; `.view` and `section` never scroll.
 */
const css = statusViewStyles.cssText;
const squash = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Inner text of every at-rule block whose header matches `header` (brace matching). */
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

function rulesIn(scope: string): Rule[] {
  return [...scope.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: (m[1] ?? "").split(",").map(squash),
    body: squash(m[2] ?? ""),
  }));
}

const WIDE = /@container\s+rc-card\s*\(min-width:\s*800px\)\s*\{/;
const wide = (): string => blocksOf(WIDE);
const outsideWide = (): string => css.replace(wide(), "");

/** Rules of `scope` that have a selector matching every pattern in `patterns`. */
const rulesWith = (scope: string, ...patterns: RegExp[]): Rule[] =>
  rulesIn(scope).filter((rule) =>
    rule.selectors.some((selector) => patterns.every((pattern) => pattern.test(selector))),
  );
const bodyOf = (scope: string, ...patterns: RegExp[]): string =>
  rulesWith(scope, ...patterns)
    .map((rule) => rule.body)
    .join(";");

const FOLLOW = /\.map\[data-frame="follow"\]/;
const FILL = /\.map\[data-frame="fill"\]/;
const FIXED_CARD = /^ha-card:has\(.*\.view\[data-height="fixed"\].*\)/;

describe("clamped mode stays as in v0.4.1 (AC-243, AC-259)", () => {
  it("AC-259: the base .map keeps the clamped ratio with the standard fallback", () => {
    expect(bodyOf(css, /^\.map$/)).toContain(
      "aspect-ratio: var(--rc-frame-ratio, var(--rc-map-ratio, 4 / 3))",
    );
  });

  it("AC-259: the base .map keeps the 60svh cap", () => {
    expect(bodyOf(css, /^\.map$/)).toContain("max-block-size: 60svh");
  });

  it("AC-259: Standard from 800 px keeps the 360 px cap", () => {
    expect(bodyOf(wide(), /^\.view\[data-layout="standard"\] \.map$/)).toContain(
      "max-block-size: 360px",
    );
  });

  it("AC-259: no rule applies a mode to the base selector .map[data-frame=clamped]", () => {
    expect(rulesWith(css, /data-frame="clamped"/)).toEqual([]);
  });
});

describe("follow mode: ratio of the crop, no 360 px / 60 % cap (AC-278, AC-279, AC-281)", () => {
  it("AC-278: the follow frame uses the raw ratio variable", () => {
    expect(bodyOf(css, FOLLOW, /\[data-crop\]/)).toContain("aspect-ratio: var(--rc-frame-ratio)");
  });

  it("AC-278: the follow frame takes the full column width", () => {
    expect(bodyOf(css, FOLLOW, /\[data-crop\]/)).toContain("inline-size: 100%");
  });

  it("AC-279: the follow frame is capped by the maximum height variable only", () => {
    expect(bodyOf(css, FOLLOW, /\[data-crop\]/)).toContain(
      "max-block-size: var(--rc-map-max, none)",
    );
  });

  it("AC-285: every follow rule applies only while a crop is shown", () => {
    const rules = rulesWith(css, FOLLOW);

    expect(
      rules.length > 0 &&
        rules.every((rule) => rule.selectors.every((s) => /\[data-crop\]/.test(s))),
    ).toBe(true);
  });

  it("AC-281: no follow rule mentions the 360 px or the 60 % cap", () => {
    expect(
      rulesWith(css, FOLLOW)
        .map((rule) => rule.body)
        .join(";"),
    ).not.toMatch(/360px|60svh|60vh/);
  });

  it.each(["stack", "split"])(
    "AC-281: the follow rule beats the 60svh cap of the %s layout",
    (layout) => {
      expect(bodyOf(outsideWide(), FOLLOW, new RegExp(`data-layout="${layout}"`))).toContain(
        "max-block-size: var(--rc-map-max, none)",
      );
    },
  );

  it("AC-281: the follow rule beats the 60svh cap of Standard below 800 px", () => {
    expect(bodyOf(outsideWide(), FOLLOW, /data-layout="standard"/)).toContain(
      "max-block-size: var(--rc-map-max, none)",
    );
  });

  it("AC-281: the follow rule beats the 360 px cap of Standard from 800 px", () => {
    expect(bodyOf(wide(), FOLLOW, /data-layout="standard"/)).toContain(
      "max-block-size: var(--rc-map-max, none)",
    );
  });

  it("AC-258: the follow frame fits the image with contain (no crop-off)", () => {
    expect(css).toMatch(
      /\.map\[data-crop\] img\s*\{[^}]*--rc-cw:\s*min\(100cqw,\s*100cqh \* var\(--rc-crop-r\)\)/,
    );
  });
});

describe("fill mode: rest of the column, at least 120 px (AC-260, AC-263)", () => {
  it("AC-260: the fill frame takes the rest of the column", () => {
    expect(bodyOf(css, FILL)).toContain("flex: 1 1 0");
  });

  it("AC-260: the fill frame is at least 120 px high", () => {
    expect(bodyOf(css, FILL)).toContain("min-block-size: 120px");
  });

  it("AC-263: the fill frame has no ratio", () => {
    expect(bodyOf(css, FILL)).toContain("aspect-ratio: auto");
  });

  it("AC-260: the fill frame has no maximum height", () => {
    expect(bodyOf(css, FILL)).toContain("max-block-size: none");
  });

  it("AC-260: the fill skeleton is at least 120 px high as well", () => {
    expect(bodyOf(css, /\.map-block/, /data-frame="fill"/)).toContain("min-block-size: 120px");
  });

  it("AC-260: the first row of Standard is minmax(120px, 1fr) with a fixed height", () => {
    expect(bodyOf(css, /\.view\[data-height="fixed"\]/, /data-layout="standard"/)).toMatch(
      /grid-template-rows:\s*minmax\(120px,\s*1fr\)/,
    );
  });

  it("AC-260: the Karte region of Gestapelt takes the rest with a fixed height", () => {
    expect(
      bodyOf(css, /\.view\[data-height="fixed"\]/, /data-layout="stack"/, /\.region-map/),
    ).toMatch(/flex:\s*1 1 0|grid-template-rows:\s*minmax\(120px,\s*1fr\)/);
  });

  it("AC-260: the map column of a split stretches with a fixed height", () => {
    expect(bodyOf(css, /\.view\[data-height="fixed"\]/, /data-layout="split"/)).toContain(
      "align-self: stretch",
    );
  });
});

describe("Standard from 800 px with job and controls: card row is at least 240 px (AC-260)", () => {
  const ROW_240 = /grid-template-rows:\s*minmax\(240px,\s*1fr\)/;
  const rules240 = (): Rule[] => rulesIn(css).filter((rule) => ROW_240.test(rule.body));

  it("AC-260: a fixed-height fill Standard view with controls and job gets minmax(240px, 1fr)", () => {
    expect(
      rules240().some((rule) =>
        rule.selectors.some(
          (s) =>
            /\.view\[data-height="fixed"\]\[data-layout="standard"\]/.test(s) &&
            /data-frame="fill"/.test(s) &&
            /:has\(\.controls:not\(:empty\)\)/.test(s) &&
            /:has\(\.job\)/.test(s),
        ),
      ),
    ).toBe(true);
  });

  it("AC-260: the 240 px row rule does not need the redundant ha-card:has(.region-map) prefix", () => {
    expect(
      rules240().some((rule) =>
        rule.selectors.some((s) => !/^ha-card:has\(\.region-map\)/.test(s)),
      ),
    ).toBe(true);
  });

  it("AC-260: the 240 px row rule lives inside the 800 px container query", () => {
    expect(rulesIn(wide()).some((rule) => ROW_240.test(rule.body))).toBe(true);
  });

  it("AC-260: without job and controls the first row stays minmax(120px, 1fr)", () => {
    expect(
      bodyOf(
        css,
        /\.view\[data-height="fixed"\]/,
        /data-layout="standard"/,
        /^(?!.*:has\(\.job\))/,
      ),
    ).toMatch(/grid-template-rows:\s*minmax\(120px,\s*1fr\)/);
  });
});

describe("scroll only inside ha-card (AC-260)", () => {
  const fixedCard = () => bodyOf(css, FIXED_CARD);

  it("AC-260: ha-card is the scroll area of a fixed height", () => {
    expect(fixedCard()).toContain("overflow-y: auto");
  });

  it("AC-260: ha-card never scrolls sideways", () => {
    expect(fixedCard()).toContain("overflow-x: hidden");
  });

  it("AC-260: ha-card does not chain the scroll to the page", () => {
    expect(fixedCard()).toContain("overscroll-behavior: contain");
  });

  it("AC-260: ha-card fills the height HA gives it", () => {
    expect(fixedCard()).toContain("block-size: 100%");
  });

  it("AC-260: ha-card is a flex column so the view can stretch", () => {
    expect(fixedCard()).toMatch(
      /display:\s*flex[^}]*flex-direction:\s*column|flex-direction:\s*column[^}]*display:\s*flex/,
    );
  });

  it("AC-260: a focused element is scrolled into view with 16 px of room", () => {
    expect(fixedCard()).toContain("scroll-padding-block: 16px");
  });

  it("AC-260: the scroll bar is thin and uses the text colour (light and dark)", () => {
    expect(fixedCard()).toMatch(
      /scrollbar-width:\s*thin[^}]*scrollbar-color:\s*color-mix\(in srgb, var\(--primary-text-color\)/,
    );
  });

  it("AC-260: the host passes the height HA gives it on (block-size 100%)", () => {
    expect(bodyOf(css, /^:host$/)).toContain("block-size: 100%");
  });

  it("AC-260: the view fills the card but never scrolls itself", () => {
    expect(bodyOf(css, /^\.view\[data-height="fixed"\]$/)).toMatch(
      /min-block-size:\s*100%[^}]*flex:\s*1 0 auto|flex:\s*1 0 auto[^}]*min-block-size:\s*100%/,
    );
  });

  it("AC-260: no rule of a fixed height lets .view or section scroll", () => {
    const scrolling = rulesWith(css, /data-height="fixed"/)
      .filter((rule) => rule.selectors.some((s) => !/^ha-card/.test(s)))
      .filter((rule) => /overflow(-y)?:\s*(auto|scroll)/.test(rule.body));

    expect(scrolling).toEqual([]);
  });

  it("AC-286: the scroll area exists only for a fixed height (ha-card alone does not scroll)", () => {
    expect(bodyOf(css, /^ha-card$/)).not.toMatch(/overflow-y:\s*auto/);
  });

  it("AC-260: the focus ring of ha-card is 3 px wide and uses the accent", () => {
    expect(bodyOf(css, /^ha-card\[tabindex\]:focus-visible/)).toMatch(
      /outline:\s*3px solid var\(--(primary-color|rc-accent)/,
    );
  });
});

describe("no animation on the frame (AC-275, AC-285)", () => {
  it("AC-285: no .map rule animates height, ratio or flex basis", () => {
    const animated = rulesWith(css, /\.map(\[[^\]]*\])*$/).filter((rule) =>
      /transition[^;]*(aspect-ratio|block-size|height|flex|max-)/.test(rule.body),
    );

    expect(animated).toEqual([]);
  });

  it("AC-285: no .map-block rule animates height or ratio", () => {
    const animated = rulesWith(css, /\.map-block(\[[^\]]*\])*$/).filter((rule) =>
      /transition[^;]*(aspect-ratio|block-size|height|flex|max-)/.test(rule.body),
    );

    expect(animated).toEqual([]);
  });
});
