import { describe, expect, it } from "vitest";
import { statusViewStyles } from "./ui/styles";

/*
 * Increment 18e (v0.4.2; AC-251 to AC-257, AC-259, AC-264, AC-275): CSS contract as text, like AC-20.
 * Real widths and heights are measured in e2e-ha/layout-templates-v042.spec.ts.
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

/** Flat rules (selector list, body) of `scope`. */
function rulesIn(scope: string): Array<{ selectors: string[]; body: string }> {
  return [...scope.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: (m[1] ?? "").split(",").map(squash),
    body: m[2] ?? "",
  }));
}

/** Declarations of the flat rules of the whole stylesheet whose selector list has a selector matching `pattern`. */
function bodyOf(pattern: RegExp, scope: string = css): string {
  return rulesIn(scope)
    .filter((rule) => rule.selectors.some((selector) => pattern.test(selector)))
    .map((rule) => rule.body)
    .join(";");
}

const WIDE = /@container\s+rc-card\s*\(min-width:\s*800px\)\s*\{/;
const wide = () => blocksOf(WIDE);
const outsideWide = () => {
  let rest = css;
  for (const block of [wide()]) rest = rest.replace(block, "");
  return rest;
};

describe("named container rc-card (AC-251, AC-252)", () => {
  it("AC-252: ha-card is the container named rc-card", () => {
    expect(bodyOf(/^ha-card$/)).toMatch(
      /container-name:\s*rc-card|container:\s*rc-card\s*\/\s*inline-size/,
    );
  });

  it("AC-252: ha-card stays an inline-size container", () => {
    expect(bodyOf(/^ha-card$/)).toMatch(
      /container-type:\s*inline-size|container:\s*rc-card\s*\/\s*inline-size/,
    );
  });

  it("AC-251: the 800 px query asks the container rc-card", () => {
    expect(css).toMatch(WIDE);
  });

  it("AC-251: no unnamed 800 px container query is left (it would follow the columns)", () => {
    expect(css).not.toMatch(/@container\s*\(min-width:\s*800px\)/);
  });

  it("AC-251: no media query on width", () => {
    expect(css).not.toMatch(/@media[^{]*(min|max)-width/);
  });
});

describe("Standard rules are limited to data-layout=standard (AC-252, AC-259)", () => {
  const platzierung = () =>
    rulesIn(wide()).filter(
      (rule) =>
        !/--rc-map-ratio/.test(rule.body) ||
        /grid|max-block-size|align-self|display/.test(rule.body),
    );

  it('AC-259: the 360 px cap of .map only applies to .view[data-layout="standard"]', () => {
    const capped = rulesIn(wide()).filter((rule) => /max-block-size:\s*360px/.test(rule.body));

    expect(
      capped.length > 0 &&
        capped.every((rule) => rule.selectors.every((s) => /data-layout="standard"/.test(s))),
    ).toBe(true);
  });

  it("AC-252: every placement rule in the 800 px block names data-layout=standard", () => {
    const placing = platzierung().filter((rule) =>
      /grid-column|grid-row|max-block-size|min-block-size|contain:/.test(rule.body),
    );
    const loose = placing.filter(
      (rule) => !rule.selectors.every((s) => /data-layout="standard"/.test(s)),
    );

    expect(loose.map((rule) => rule.selectors.join(", "))).toEqual([]);
  });

  it("AC-252: the wide skeleton grid only applies to .placeholder[data-layout=standard]", () => {
    const grid = rulesIn(wide()).filter((rule) => /\.placeholder/.test(rule.selectors.join(",")));

    expect(
      grid.length > 0 &&
        grid.every((rule) => rule.selectors.every((s) => /data-layout="standard"/.test(s))),
    ).toBe(true);
  });

  it("AC-252: the dock placement of the wide Standard layout is limited to Standard", () => {
    const dock = rulesIn(blocksOf(/@container\s+rc-card\s*\(min-width:\s*800px\)\s*\{/)).filter(
      (rule) => rule.selectors.some((s) => /> \.dock/.test(s)),
    );

    expect(
      dock.length > 0 &&
        dock.every((rule) => rule.selectors.every((s) => /data-layout="standard"/.test(s))),
    ).toBe(true);
  });
});

describe("tracks of the split with the 320 px clamp (AC-257, AC-264, R-1)", () => {
  const split = (ratio: string, side: "left" | "right") =>
    rulesIn(wide())
      .filter((rule) =>
        rule.selectors.some(
          (s) =>
            /data-layout="split"/.test(s) &&
            new RegExp(`data-ratio="${ratio}"`).test(s) &&
            (side === "right" ? /data-side="right"/.test(s) : !/data-side="right"/.test(s)),
        ),
      )
      .map((rule) => squash(rule.body))
      .join(";");

  it.each([
    ["1-1", "1", "1"],
    ["3-2", "3", "2"],
    ["2-1", "2", "1"],
  ] as const)(
    "AC-257: ratio %s with the map left uses minmax(0, %sfr) minmax(320px, %sfr)",
    (ratio, a, b) => {
      expect(split(ratio, "left")).toContain(
        `grid-template-columns: minmax(0, ${a}fr) minmax(320px, ${b}fr)`,
      );
    },
  );

  it.each([
    ["1-1", "1", "1"],
    ["3-2", "3", "2"],
    ["2-1", "2", "1"],
  ] as const)(
    "AC-257: ratio %s with the map right uses minmax(320px, %sfr) minmax(0, %sfr)",
    (ratio, a, b) => {
      expect(split(ratio, "right")).toContain(
        `grid-template-columns: minmax(320px, ${b}fr) minmax(0, ${a}fr)`,
      );
    },
  );

  it("AC-264: the tracks do not depend on the map state, the crop or the image", () => {
    const split800 = rulesIn(wide()).filter((rule) =>
      rule.selectors.some((s) => /data-layout="split"/.test(s)),
    );

    expect(
      split800.some((rule) =>
        rule.selectors.some(
          (s) =>
            /data-(state|crop|frame|height)|:has\(/.test(s) &&
            /grid-template-columns/.test(rule.body),
        ),
      ),
    ).toBe(false);
  });

  it("AC-257: no unclamped fr pair for the split anywhere (no 1fr 1fr from the Standard layout)", () => {
    const trackValue = (body: string): string =>
      /grid-template-columns:\s*([^;]+)/.exec(body)?.[1] ?? "";
    const loose = rulesIn(wide()).filter((rule) => {
      if (!rule.selectors.some((s) => /data-layout="split"/.test(s))) return false;
      const withoutClamped = trackValue(rule.body).replace(/minmax\([^()]*\)/g, "");
      return /fr\b/.test(withoutClamped);
    });

    expect(loose).toEqual([]);
  });

  it("AC-257: the gap between the columns is 16 px (no extra spacing inside the columns)", () => {
    expect(bodyOf(/^\.view$/)).toMatch(/gap:\s*16px/);
  });
});

describe("layout columns (AC-254, AC-275)", () => {
  it("AC-254: .layout-column is an inline-size container", () => {
    expect(bodyOf(/^\.layout-column$/)).toMatch(/container-type:\s*inline-size/);
  });

  it("AC-254: .layout-column is a grid with a 16 px gap that does not stretch", () => {
    const body = squash(bodyOf(/^\.layout-column$/));

    expect(body).toMatch(/display:\s*grid/);
    expect(body).toMatch(/gap:\s*16px/);
    expect(body).toMatch(/align-self:\s*start/);
  });

  it("AC-275: .layout-column can shrink (min-inline-size: 0)", () => {
    expect(bodyOf(/^\.layout-column$/)).toMatch(/min-inline-size:\s*0/);
  });

  it("AC-251: below 800 px the columns vanish from the layout (display: contents)", () => {
    expect(bodyOf(/^\.layout-column$/, outsideWide())).toMatch(/display:\s*(contents|grid)/);
    const narrow = rulesIn(css).filter(
      (rule) =>
        rule.selectors.some((s) => /layout-column/.test(s)) &&
        /display:\s*contents/.test(rule.body),
    );

    expect(narrow.length).toBeGreaterThan(0);
  });

  it("AC-274: with the map on the right the map column is moved to the front below 800 px", () => {
    const rule = rulesIn(css).find(
      (r) =>
        r.selectors.some((s) => /data-side="right"/.test(s) && /layout-column/.test(s)) &&
        /order:\s*-1/.test(r.body),
    );

    expect(rule).toBeDefined();
  });

  it("AC-274: the wide split sets no order and no grid-row/column on the columns", () => {
    const inWide = rulesIn(wide()).filter((rule) =>
      rule.selectors.some((s) => /layout-column/.test(s)),
    );

    expect(inWide.filter((rule) => /\border:|grid-column|grid-row/.test(rule.body))).toEqual([]);
  });

  it("AC-275: regions are boxes in stack and split (display: grid, min-inline-size: 0)", () => {
    const body = rulesIn(css)
      .filter((rule) =>
        rule.selectors.some((s) => /data-layout="(stack|split)"/.test(s) && /\.region/.test(s)),
      )
      .map((rule) => squash(rule.body))
      .join(";");

    expect(body).toMatch(/display:\s*grid/);
    expect(body).toMatch(/min-inline-size:\s*0/);
  });

  it("AC-275: below 800 px the single column is minmax(0, 1fr)", () => {
    const body = rulesIn(outsideWide())
      .filter((rule) => rule.selectors.some((s) => /data-layout="(stack|split)"/.test(s)))
      .map((rule) => squash(rule.body))
      .join(";");

    expect(body).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
  });

  it("AC-275: no animation of the tracks, the size or the order", () => {
    const animated = rulesIn(css).filter(
      (rule) =>
        /transition[^;]*(grid-template-columns|inline-size|block-size|aspect-ratio|height|width|order)/.test(
          rule.body,
        ) && rule.selectors.some((s) => /layout-column|\.view|\.map|\.region/.test(s)),
    );

    expect(animated).toEqual([]);
  });
});

describe("map height in the templates (AC-259)", () => {
  it("AC-259: .map in stack and split is capped at 60svh at every width", () => {
    const body = rulesIn(css)
      .filter((rule) =>
        rule.selectors.some((s) => /data-layout="(stack|split)"/.test(s) && /\.map$/.test(s)),
      )
      .map((rule) => rule.body)
      .join(";");

    expect(body).toMatch(/max-block-size:\s*60svh/);
  });

  it("AC-259: the 60svh cap of stack and split does not sit inside the 800 px block only", () => {
    const body = rulesIn(outsideWide())
      .filter((rule) =>
        rule.selectors.some((s) => /data-layout="(stack|split)"/.test(s) && /\.map$/.test(s)),
      )
      .map((rule) => rule.body)
      .join(";");

    expect(body).toMatch(/max-block-size:\s*60svh/);
  });

  it("AC-259: stack and split use the full column width for the map", () => {
    const body = rulesIn(css)
      .filter((rule) =>
        rule.selectors.some((s) => /data-layout="(stack|split)"/.test(s) && /\.map$/.test(s)),
      )
      .map((rule) => rule.body)
      .join(";");

    expect(body).toMatch(/inline-size:\s*100%/);
  });
});

describe("skeleton in stack and split (AC-269)", () => {
  it("AC-269: .placeholder in stack and split is display: contents", () => {
    const body = rulesIn(css)
      .filter((rule) =>
        rule.selectors.some(
          (s) =>
            /\.placeholder\[data-layout="?(stack|split)"?\]/.test(s) ||
            /\.placeholder\[data-layout\]/.test(s),
        ),
      )
      .map((rule) => squash(rule.body))
      .join(";");

    expect(body).toMatch(/display:\s*contents/);
  });

  it('AC-269: the wide Standard skeleton rows stay limited to [data-layout="standard"]', () => {
    const loose = rulesIn(wide()).filter(
      (rule) =>
        rule.selectors.some((s) =>
          /\.placeholder \.(map-block|status-header|track|controls-block)/.test(s),
        ) && !rule.selectors.every((s) => /data-layout="standard"/.test(s)),
    );

    expect(loose.map((rule) => rule.selectors.join(", "))).toEqual([]);
  });

  it("AC-269: the job skeleton in stack and split has no fixed minimum height and no contain: size", () => {
    const body = rulesIn(css)
      .filter((rule) =>
        rule.selectors.some((s) => /data-layout="(stack|split)"/.test(s) && /\.job/.test(s)),
      )
      .map((rule) => squash(rule.body))
      .join(";");

    expect(body).not.toMatch(/min-block-size:\s*240px|contain:\s*size/);
  });

  it("AC-269: no 240 px minimum or contain: size for .job outside Standard", () => {
    const loose = rulesIn(css).filter(
      (rule) =>
        /min-block-size:\s*240px|contain:\s*size/.test(rule.body) &&
        !rule.selectors.every((s) => /data-layout="standard"/.test(s)),
    );

    expect(loose.map((rule) => rule.selectors.join(", "))).toEqual([]);
  });
});
