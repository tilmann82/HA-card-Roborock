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
      /@container\s*\(min-width:\s*800px\)[\s\S]*grid-template-columns:\s*1fr 1fr/,
    );
  });

  it("AC-20: stays single column below 800 px (no multi-column rule outside the 800 px query)", () => {
    const beforeWide = css.slice(0, css.search(/@container\s*\(min-width:\s*800px\)/));

    expect(declarationsOf("\\.view")).not.toMatch(/grid-template-columns/);
    expect(beforeWide).not.toMatch(/\.view[^{]*\{[^}]*grid-template-columns:\s*1fr 1fr/);
  });

  it("AC-20: follows the card width, not the window width (no viewport media queries on width)", () => {
    expect(css).not.toMatch(/@media[^{]*(min|max)-width/);
  });
});

interface Rule {
  selectors: string[];
  body: string;
}

/** Flat rules inside the 800 px container query (no nested at-rules there). */
function wideRules(): Rule[] {
  const start = css.search(/@container\s*\(min-width:\s*800px\)\s*\{/);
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
        s.endsWith(`> ${target}`) && s.includes(requires) && s.includes(".controls:not(:empty)"),
    ),
  );
}

describe("roborock-card layout styles: banner and notice next to the controls (AC-20)", () => {
  const items = [
    { name: "error banner", target: ".error-banner", requires: ":has(> .error-banner)" },
    { name: "full-width notice", target: ".notice", requires: ":has(> .notice)" },
  ];

  for (const { name, target, requires } of items) {
    it(`AC-20: from 800 px the ${name} sits in column 1, row 3 when controls are present`, () => {
      const body = rulesFor(target, requires)
        .map((r) => r.body)
        .join(";");

      expect(body).toMatch(/grid-column:\s*1\s*(;|$)/);
      expect(body).toMatch(/grid-row:\s*3\s*(;|$)/);
    });

    it(`AC-20: from 800 px the controls span three rows when a ${name} is present`, () => {
      const body = rulesFor(".controls", requires)
        .map((r) => r.body)
        .join(";");

      expect(body).toMatch(/grid-column:\s*2\s*(;|$)/);
      expect(body).toMatch(/grid-row:\s*1\s*\/\s*span 3/);
    });

    it(`AC-20: the ${name} is not forced to full width by an unconditional rule`, () => {
      const unconditional = wideRules().filter(
        (r) => r.selectors.includes(target) || r.selectors.includes(`.view > ${target}`),
      );

      expect(unconditional.map((r) => r.body).join(";")).not.toMatch(/grid-column:\s*1\s*\/\s*-1/);
    });
  }

  it("AC-20: a nested .controls .notice or .controls .error-banner does not trigger row 3 / span 3", () => {
    const rowThreeRules = wideRules().filter((r) => /span 3|grid-row:\s*3\s*(;|$)/.test(r.body));
    const selectors = rowThreeRules.flatMap((r) => r.selectors);

    expect(selectors.length).toBeGreaterThan(0);
    expect(selectors.filter((s) => /:has\(\s*\.(notice|error-banner)\s*\)/.test(s))).toEqual([]);
  });

  it("AC-20: without a banner the controls keep spanning two rows", () => {
    const body = declarationsOf("\\.view:has\\(\\.controls:not\\(:empty\\)\\) > \\.controls");

    expect(body).toMatch(/grid-row:\s*1\s*\/\s*span 2/);
  });

  it("AC-20: the placeholder stays full width", () => {
    const rule = wideRules().find(
      (r) => r.selectors.includes(".placeholder") && /grid-column:\s*1\s*\/\s*-1/.test(r.body),
    );

    expect(rule).toBeDefined();
  });
});
