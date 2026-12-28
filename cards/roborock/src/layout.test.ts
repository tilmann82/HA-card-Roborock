import { describe, expect, it } from "vitest";
import "./index";
import { RoborockCard } from "./roborock-card";
import { statusViewStyles } from "./ui/styles";

// Real widths and column counts are measured in the HA E2E layer (e2e-ha/roborock.spec.ts);
// happy-dom has no container queries. Here only the contract of the CSS and the grid sizes.
const css = statusViewStyles.cssText;

/** Declarations of the first rule whose selector list contains exactly `selector`. */
function declarationsOf(selector: string): string {
  const pattern = new RegExp(`(?:^|[},\\s])${selector}\\s*\\{([^}]*)\\}`);
  return css.match(pattern)?.[1] ?? "";
}

describe("roborock-card getGridOptions (ADR 0006, decision 5)", () => {
  it("AC-21: offers the default size of 12 columns with a minimum of 6", () => {
    expect(RoborockCard.getGridOptions()).toMatchObject({ columns: 12, min_columns: 6 });
  });

  it("AC-21: sizes the height automatically with a minimum of 2 rows", () => {
    // U-2: `rows: "auto"` is taken from the ADR; the real HA run decides whether HA accepts it.
    expect(RoborockCard.getGridOptions()).toMatchObject({ rows: "auto", min_rows: 2 });
  });

  it("AC-21: is also available on a card instance, as HA reads it there", () => {
    const card = document.createElement("roborock-card") as RoborockCard;

    expect(card.getGridOptions()).toEqual(RoborockCard.getGridOptions());
  });
});

describe("roborock-card layout styles", () => {
  it("AC-20: ha-card is a block-level inline-size container", () => {
    const rule = declarationsOf("ha-card");

    expect(rule).toMatch(/container-type:\s*inline-size/);
    expect(rule).toMatch(/display:\s*block/);
  });

  it("AC-20: switches to compact controls below 320 px container width", () => {
    expect(css).toMatch(/@container\s*\(max-width:\s*319px\)/);
  });

  it("AC-20: gets more room from 480 px container width", () => {
    expect(css).toMatch(/@container\s*\(min-width:\s*480px\)/);
  });

  it("AC-20: uses multiple columns from 800 px container width", () => {
    expect(css).toMatch(
      /@container\s*(?:rc-card\s*)?\(min-width:\s*800px\)[\s\S]*grid-template-columns:\s*1fr 1fr/,
    );
  });

  it("AC-20: stays single column below 800 px (no multi-column rule outside the 800 px query)", () => {
    const beforeWide = css.slice(
      0,
      css.search(/@container\s*(?:rc-card\s*)?\(min-width:\s*800px\)/),
    );

    expect(declarationsOf("\\.view")).not.toMatch(/grid-template-columns/);
    expect(beforeWide).not.toMatch(/\.view[^{]*\{[^}]*grid-template-columns:\s*1fr 1fr/);
  });

  it("AC-20: follows the card width, not the window width (no viewport media queries on width)", () => {
    expect(css).not.toMatch(/@media[^{]*(min|max)-width/);
  });
});

describe("roborock-card layout styles: map area (AC-26)", () => {
  // Position of the map in the two-column layout (from 800 px) and skeleton size follow after the
  // ui-designer's specification; here only the reserved area, independent of the state.
  it("AC-26: the .map frame reserves its area with aspect-ratio regardless of its state", () => {
    expect(declarationsOf("\\.map")).toMatch(/aspect-ratio:\s*\S+/);
  });

  it("AC-26: the image fills the reserved frame instead of defining its height", () => {
    expect(declarationsOf("\\.map img")).toMatch(/(width:\s*100%|inline-size:\s*100%)/);
  });
});

interface Rule {
  selectors: string[];
  body: string;
}

/** Flat rules inside the 800 px container query (no nested at-rules there). */
function wideRules(): Rule[] {
  const start = css.search(/@container\s*(?:rc-card\s*)?\(min-width:\s*800px\)\s*\{/);
  const afterHeader = css.slice(css.indexOf("{", start) + 1);
  const end = afterHeader.search(/@media|@container/);
  const block = end === -1 ? afterHeader : afterHeader.slice(0, end);
  return [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: (m[1] ?? "").split(",").map((s) => s.replace(/\s+/g, " ").trim()),
    body: m[2] ?? "",
  }));
}

/** Rules in the wide query with a selector that targets `target` and requires a banner/notice. */
function rulesFor(target: string, requires: string): Rule[] {
  return wideRules().filter((r) =>
    r.selectors.some(
      (s) =>
        (s.endsWith(`> ${target}`) || s.endsWith(` ${target}`)) &&
        s.includes(requires) &&
        s.includes(".controls:not(:empty)"),
    ),
  );
}

describe("roborock-card layout styles: banner and notice next to the controls (AC-20)", () => {
  const items = [
    // Regions (ADR 0008, Z-3): the banner lives inside a region, hence a descendant selector.
    { name: "error banner", target: ".error-banner", requires: ":has(.error-banner)" },
    { name: "full-width notice", target: ".notice", requires: ":has(> .notice)" },
  ];

  for (const { name, target, requires } of items) {
    it(`AC-20: from 800 px the ${name} sits in column 1, row 4 when controls are present (map occupies row 1)`, () => {
      const body = rulesFor(target, requires)
        .map((r) => r.body)
        .join(";");

      expect(body).toMatch(/grid-column:\s*1\s*(;|$)/);
      expect(body).toMatch(/grid-row:\s*4\s*(;|$)/);
    });

    it(`AC-20: from 800 px the controls span three rows from row 2 when a ${name} is present`, () => {
      const body = rulesFor(".controls", requires)
        .map((r) => r.body)
        .join(";");

      expect(body).toMatch(/grid-column:\s*2\s*(;|$)/);
      expect(body).toMatch(/grid-row:\s*2\s*\/\s*span 3/);
    });

    it(`AC-20: the ${name} is not forced to full width by an unconditional rule`, () => {
      const unconditional = wideRules().filter(
        (r) => r.selectors.includes(target) || r.selectors.includes(`.view > ${target}`),
      );

      expect(unconditional.map((r) => r.body).join(";")).not.toMatch(/grid-column:\s*1\s*\/\s*-1/);
    });
  }

  it("AC-20: a nested .controls .notice or .controls .error-banner does not trigger row 4 / span 3", () => {
    const rowFourRules = wideRules().filter((r) => /span 3|grid-row:\s*4\s*(;|$)/.test(r.body));
    const selectors = rowFourRules.flatMap((r) => r.selectors);

    expect(selectors.length).toBeGreaterThan(0);
    // The notice is still a direct child of .view, so only its child-combinator form may trigger.
    // The banner sits in a region and is matched via descendant; a banner nested in .controls
    // can only be told apart by real geometry (E2E baseline).
    expect(selectors.filter((s) => /:has\(\s*\.notice\s*\)/.test(s))).toEqual([]);
  });

  it("AC-20: without a banner the controls span two rows from row 2", () => {
    const body = declarationsOf("\\.view:has\\(\\.controls:not\\(:empty\\)\\) \\.controls");

    expect(body).toMatch(/grid-row:\s*2\s*\/\s*span 2/);
  });

  it("AC-20: from 800 px the status header sits in column 1, row 2 below the map", () => {
    const body = declarationsOf("\\.view:has\\(\\.controls:not\\(:empty\\)\\) \\.status-header");

    expect(body).toMatch(/grid-column:\s*1\s*(;|$)/);
    expect(body).toMatch(/grid-row:\s*2\s*(;|$)/);
  });

  it("AC-20: from 800 px the progress track sits in column 1, row 3 below the header", () => {
    const body = declarationsOf("\\.view:has\\(\\.controls:not\\(:empty\\)\\) \\.progress");

    expect(body).toMatch(/grid-column:\s*1\s*(;|$)/);
    expect(body).toMatch(/grid-row:\s*3\s*(;|$)/);
  });

  it("AC-20: the placeholder stays full width", () => {
    const rule = wideRules().find(
      (r) =>
        r.selectors.some(
          (s) => s === ".placeholder" || s === '.placeholder[data-layout="standard"]',
        ) && /grid-column:\s*1\s*\/\s*-1/.test(r.body),
    );

    expect(rule).toBeDefined();
  });

  it("AC-26: the skeleton controls block sits in column 2, row 2, spanning two rows", () => {
    const body = wideRules()
      .filter((r) => r.selectors.some((s) => s.endsWith(".controls-block")))
      .map((r) => r.body)
      .join(";");

    expect(body).toMatch(/grid-column:\s*2\s*(;|$)/);
    expect(body).toMatch(/grid-row:\s*2\s*\/\s*span 2/);
  });

  it("AC-26: the skeleton header and track sit in rows 2 and 3 below the skeleton map", () => {
    const rows = (target: string) =>
      wideRules()
        .filter((r) => r.selectors.some((s) => s.startsWith(".placeholder") && s.endsWith(target)))
        .map((r) => r.body)
        .join(";");

    expect(rows(".status-header")).toMatch(/grid-row:\s*2\s*(;|$)/);
    expect(rows(".track")).toMatch(/grid-row:\s*3\s*(;|$)/);
  });
});

/** Inner text of every at-rule block whose header matches `header` (brace matching, nesting-safe). */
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

/** Declarations of every flat rule in `scope` whose selector list contains `selector` exactly. */
function bodyIn(scope: string, selector: string): string {
  return [...scope.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) =>
      (m[1] ?? "")
        .split(",")
        .map((s) => s.replace(/\s+/g, " ").trim())
        .includes(selector),
    )
    .map((m) => m[2] ?? "")
    .join(";");
}

describe("roborock-card layout styles: map in the grid (AC-26, increment 7)", () => {
  it("AC-26: from 800 px the map spans both columns in row 1", () => {
    const body = wideRules()
      .filter((r) =>
        r.selectors.some(
          (s) => s === ".map" || s === ".view > .map" || s === '.view[data-layout="standard"] .map',
        ),
      )
      .map((r) => r.body)
      .join(";");

    expect(body).toMatch(/grid-column:\s*1\s*\/\s*-1/);
    expect(body).toMatch(/grid-row:\s*1\s*(;|$)/);
  });

  it("AC-26: the skeleton map block spans both columns in row 1 of the wide placeholder", () => {
    const body = wideRules()
      .filter((r) => r.selectors.some((s) => s.endsWith(".map-block")))
      .map((r) => r.body)
      .join(";");

    expect(body).toMatch(/grid-column:\s*1\s*\/\s*-1/);
    expect(body).toMatch(/grid-row:\s*1\s*(;|$)/);
  });
});

describe("roborock-card layout styles: map frame (AC-26, increment 7)", () => {
  const map = () => declarationsOf("\\.map");

  it("AC-26: the frame is positioned, clipped, rounded and full width", () => {
    expect(map()).toMatch(/position:\s*relative/);
    expect(map()).toMatch(/overflow:\s*hidden/);
    expect(map()).toMatch(/border-radius:\s*12px/);
    expect(map()).toMatch(/(inline-size|width):\s*100%/);
  });

  it("AC-26: the frame takes its aspect ratio from --rc-map-ratio", () => {
    expect(map()).toMatch(/aspect-ratio:\s*var\(--rc-frame-ratio,\s*var\(--rc-map-ratio/);
  });

  it("AC-26: the ratio is 4 / 3 below 480 px (default)", () => {
    const beforeSizeQueries = css.slice(0, css.search(/@container\s*\(min-width|@media/));

    expect(beforeSizeQueries).toMatch(/--rc-map-ratio:\s*4\s*\/\s*3/);
  });

  it("AC-26: the ratio is 3 / 2 from 480 px up to 799 px", () => {
    expect(blocksOf(/@container\s*\(min-width:\s*480px\)/)).toMatch(/--rc-map-ratio:\s*3\s*\/\s*2/);
  });

  it("AC-26: the ratio is 2 / 1 from 800 px, capped at 360 px height", () => {
    expect(blocksOf(/@container\s*(?:rc-card\s*)?\(min-width:\s*800px\)/)).toMatch(
      /--rc-map-ratio:\s*2\s*\/\s*1/,
    );
    expect(
      bodyIn(
        blocksOf(/@container\s*(?:rc-card\s*)?\(min-width:\s*800px\)/),
        '.view[data-layout="standard"] .map',
      ),
    ).toMatch(/max-block-size:\s*360px/);
  });

  it("AC-26: the image is absolutely positioned, fills the frame and is never cropped", () => {
    const img = declarationsOf("\\.map img");

    expect(img).toMatch(/position:\s*absolute/);
    expect(img).toMatch(/inset:\s*0/);
    expect(img).toMatch(/object-fit:\s*contain/);
    expect(img).toMatch(/(block-size|height):\s*100%/);
  });

  it("AC-26: the skeleton map block uses the same --rc-map-ratio", () => {
    expect(declarationsOf("\\.skeleton\\.map-block")).toMatch(
      /aspect-ratio:\s*var\(--rc-map-ratio/,
    );
  });

  it("AC-26: the map is not a hover or click target", () => {
    expect(map()).not.toMatch(/cursor:\s*pointer/);
    expect(css).not.toMatch(/\.map[^{]*:(hover|focus)/);
  });
});

describe("roborock-card layout styles: map states (AC-26, AC-27, increment 7)", () => {
  const loading = /\.map\[data-state=["']?loading["']?\]/;
  const ready = /\.map\[data-state=["']?ready["']?\]/;
  const rulesMatching = (scope: string, pattern: RegExp) =>
    [...scope.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => pattern.test(m[1] ?? ""))
      .map((m) => `${m[1]}{${m[2]}}`)
      .join("\n");

  it("AC-26: the loading frame pulses and hides the image", () => {
    const rules = rulesMatching(css, loading);

    expect(rules).toMatch(/animation:/);
    expect(rules).toMatch(/img[^{]*\{[^}]*opacity:\s*0\s*(;|\})/);
  });

  it("AC-26: reduced motion keeps the loading frame static at opacity 0.8", () => {
    const rules = rulesMatching(blocksOf(/@media\s*\(prefers-reduced-motion:\s*reduce\)/), loading);

    expect(rules).toMatch(/animation:\s*none/);
    expect(rules).toMatch(/opacity:\s*0\.8/);
  });

  it("AC-26: the ready image fades in over 200 ms", () => {
    const rules = rulesMatching(css, ready);

    expect(rules).toMatch(/(transition|animation)[^;]*200ms/);
  });

  it("AC-26: reduced motion fades nothing in", () => {
    const rules = rulesMatching(blocksOf(/@media\s*\(prefers-reduced-motion:\s*reduce\)/), ready);

    expect(rules).toMatch(/(transition|animation):\s*none/);
  });

  it("AC-27: empty, unavailable and error keep the full frame (no flatter ratio per state)", () => {
    expect(css).not.toMatch(
      /\.map\[data-state=["']?(empty|unavailable|error)["']?\][^{]*\{[^}]*aspect-ratio/,
    );
  });

  it("AC-27: the state content is centred", () => {
    expect(css).toMatch(
      /\.map\[data-state[^{]*\{[^}]*(align-items|place-items|justify-content):\s*center/,
    );
  });

  it("AC-26: prefers-contrast adds a 1 px border to the map", () => {
    const body = bodyIn(blocksOf(/@media\s*\(prefers-contrast:\s*more\)/), ".map");

    expect(body).toMatch(/border:\s*1px solid var\(--primary-text-color/);
  });

  it("AC-26: forced colors give the map a CanvasText border", () => {
    const body = bodyIn(blocksOf(/@media\s*\(forced-colors:\s*active\)/), ".map");

    expect(body).toMatch(/border:\s*1px solid CanvasText/);
  });
});

describe("roborock-card layout styles: crop review findings (AC-92, AC-95)", () => {
  const cropImgBodies = () =>
    [...css.matchAll(/([^{}]*\[data-crop\]\s*img[^{}]*)\{([^{}]*)\}/g)].map((m) => m[2] ?? "");

  it("AC-92: positions the cropped image from the physical left edge, not inset-inline-start (RTL)", () => {
    const bodies = cropImgBodies().join("\n");

    expect(bodies).not.toMatch(/inset-inline-start/);
    expect(bodies).toMatch(/(?:^|[;\s])left:\s*calc\(/);
  });

  it("AC-95: .map has a 60vh fallback before 60svh", () => {
    const body = declarationsOf("\\.map");

    expect(body).toMatch(/max-block-size:\s*60vh;[\s\S]*max-block-size:\s*60svh/);
  });

  it("AC-95: the skeleton has a 60vh fallback before 60svh", () => {
    const body = declarationsOf("\\.skeleton\\.map-block");

    expect(body).toMatch(/max-block-size:\s*60vh;[\s\S]*max-block-size:\s*60svh/);
  });
});

describe("roborock-card layout styles: map crop (ADR 0007, increment 8c)", () => {
  const map = () => declarationsOf("\\.map");

  it("AC-94: the frame ratio prefers --rc-frame-ratio and falls back to --rc-map-ratio", () => {
    expect(map()).toMatch(/aspect-ratio:\s*var\(--rc-frame-ratio,\s*var\(--rc-map-ratio/);
  });

  it("AC-95: below 800 px the frame height is limited to 60svh", () => {
    expect(map()).toMatch(/max-block-size:\s*60svh/);
  });

  it("AC-95: from 800 px the frame height stays limited to 360px", () => {
    expect(
      bodyIn(
        blocksOf(/@container\s*(?:rc-card\s*)?\(min-width:\s*800px\)/),
        '.view[data-layout="standard"] .map',
      ),
    ).toMatch(/max-block-size:\s*360px/);
  });

  it("AC-94: a plain .map is no size container (states without an image keep their container)", () => {
    expect(map()).not.toMatch(/container-type/);
  });

  it("AC-94: .map is a size container only in the loading and ready states", () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*container-type:\s*size[^{}]*)\}/g)];
    const selectors = rules.flatMap((m) => (m[1] ?? "").split(",").map((s) => s.trim()));

    expect(rules.length).toBeGreaterThan(0);
    expect(selectors).toContainEqual(expect.stringMatching(/\.map\[data-state=["']?loading/));
    expect(selectors).toContainEqual(expect.stringMatching(/\.map\[data-state=["']?ready/));
    expect(selectors.join(" ")).not.toMatch(/data-state=["']?(empty|unavailable|error)/);
  });

  it("AC-94: positions the image from the crop properties with container units", () => {
    expect(css).toMatch(/inline-size:\s*calc\([^;]*var\(--rc-crop-w\)/);
    expect(css).toMatch(/block-size:\s*calc\([^;]*var\(--rc-crop-h\)/);
    expect(css).toMatch(/\d*cqw/);
    expect(css).toMatch(/\d*cqh/);
  });

  it("AC-101: no transition on ratio, size or position (ratio changes without animation)", () => {
    const transitions = [...css.matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1] ?? "");

    for (const value of transitions) {
      expect(value).not.toMatch(/aspect-ratio|inline-size|block-size|inset|width|height|\ball\b/);
    }
  });
});

describe('roborock-card layout styles: two columns only with the region "Karte" (AC-244)', () => {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const controlRules = [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map((m) => ({
      selectors: (m[1] ?? "").split(",").map((s) => s.replace(/\s+/g, " ").trim()),
      body: m[2] ?? "",
    }))
    .filter((rule) => rule.selectors.some((s) => s.includes(".controls:not(:empty)")));

  it("AC-244: the CSS has rules that depend on filled controls (guard against a vanished selector)", () => {
    expect(controlRules.length).toBeGreaterThan(0);
  });

  it("AC-244: the two-column grid of .view needs the region Karte (no empty column 1 without a map)", () => {
    const twoColumns = controlRules.filter((rule) =>
      /grid-template-columns:\s*1fr 1fr/.test(rule.body),
    );

    expect(twoColumns.length).toBeGreaterThan(0);
    for (const rule of twoColumns) {
      for (const selector of rule.selectors) {
        expect(selector).toContain(":has(.region-map)");
      }
    }
  });

  it("AC-244: every rule that places content into the two columns needs the region Karte", () => {
    const withoutMap = controlRules.flatMap((rule) =>
      rule.selectors.filter((selector) => !selector.includes(":has(.region-map)")),
    );

    expect(withoutMap).toEqual([]);
  });
});
