import { render } from "lit";
import { describe, expect, it } from "vitest";
import { placeholder } from "./ui/run-list-view";
import { statusViewStyles } from "./ui/styles";

/*
 * AC-269 (v0.4.2): the job skeleton keeps the geometry of the finished job area. Finding from the E2E run:
 * skeleton 220 px vs. finished area with three rooms 282 px, because the skeleton lacked the head line
 * (.job-head) and the summary zone (active line, progress line, progress bar). Real heights are measured in
 * e2e-ha/layout-templates-v042.spec.ts; here the structure and the CSS rules that make the heights equal.
 */
const css = statusViewStyles.cssText.replace(/\/\*[\s\S]*?\*\//g, "");
const squash = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Declarations of all flat rules whose selector list has exactly the selector `selector`. */
function bodyOf(selector: string): string {
  const bodies: string[] = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? "").split(",").map(squash);
    if (selectors.includes(selector)) bodies.push(match[2] ?? "");
  }
  return squash(bodies.join(" "));
}

const declaration = (selector: string, property: string): string | undefined =>
  new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+)`).exec(bodyOf(selector))?.[1]?.trim();

function mountSkeleton(): HTMLElement {
  const container = document.createElement("div");
  render(placeholder(), container);
  const root = container.querySelector<HTMLElement>(".job-skeleton");
  if (!root) throw new Error("no .job-skeleton rendered");
  return root;
}

describe("job skeleton structure (AC-269)", () => {
  it("AC-269: starts with a head bar like the finished job-head", () => {
    const root = mountSkeleton();

    expect(root.children[0]?.classList.contains("job-skeleton-head")).toBe(true);
  });

  it("AC-269: has the summary zone as second part", () => {
    const root = mountSkeleton();

    expect(root.children[1]?.classList.contains("job-skeleton-summary")).toBe(true);
  });

  it("AC-269: summary zone has an active line and a progress line", () => {
    const root = mountSkeleton();

    expect(root.querySelectorAll(".job-skeleton-summary .job-skeleton-line")).toHaveLength(2);
  });

  it("AC-269: summary zone ends with a progress bar skeleton", () => {
    const root = mountSkeleton();
    const summary = root.querySelector(".job-skeleton-summary");

    expect(summary?.lastElementChild?.classList.contains("job-skeleton-bar")).toBe(true);
  });

  it("AC-269: has a room list as third part with one row per room (three)", () => {
    const root = mountSkeleton();

    expect({
      third: root.children[2]?.classList.contains("job-skeleton-list"),
      rows: root.querySelectorAll(".job-skeleton-list > .job-skeleton-row").length,
    }).toEqual({ third: true, rows: 3 });
  });

  it("AC-269: has exactly three parts (head, summary, list)", () => {
    const root = mountSkeleton();

    expect(root.children).toHaveLength(3);
  });

  it("AC-269: all skeleton bars are skeleton elements and the whole is hidden from assistive tech", () => {
    const root = mountSkeleton();
    const bars = root.querySelectorAll(
      ".job-skeleton-head, .job-skeleton-line, .job-skeleton-bar, .job-skeleton-row",
    );

    expect({
      hidden: root.getAttribute("aria-hidden"),
      allSkeleton: [...bars].every((bar) => bar.classList.contains("skeleton")),
      bars: bars.length,
    }).toEqual({ hidden: "true", allSkeleton: true, bars: 7 });
  });
});

describe("job skeleton CSS makes the heights equal (AC-269)", () => {
  it("AC-269: the skeleton has the same gap between its parts as the finished .job", () => {
    expect(declaration(".job", "gap")).toBe("12px");
    expect(declaration(".job-skeleton", "gap")).toBe(declaration(".job", "gap"));
  });

  it("AC-269: the summary skeleton has the same gap as .job-summary", () => {
    expect(declaration(".job-skeleton-summary", "gap")).toBe(declaration(".job-summary", "gap"));
  });

  it("AC-269: the summary skeleton is a grid like .job-summary", () => {
    expect(declaration(".job-skeleton-summary", "display")).toBe("grid");
  });

  it("AC-269: the head skeleton is as high as the title line (title line-height = head block-size)", () => {
    const head = declaration(".job-skeleton-head", "block-size");

    expect({ head: head, titleLine: declaration(".job-title", "line-height") }).toEqual({
      head,
      titleLine: head,
    });
    expect(head).toMatch(/^\d+px$/);
  });

  it("AC-269: the active line and the progress line have a fixed minimum height equal to the skeleton line", () => {
    const line = declaration(".job-skeleton-line", "block-size");

    expect({
      line,
      active: declaration(".job-active", "min-block-size"),
      progress: declaration(".job-progress", "min-block-size"),
    }).toEqual({ line, active: line, progress: line });
    expect(line).toMatch(/^\d+px$/);
  });

  it("AC-269: the progress bar skeleton is as high as .job-bar including its margin", () => {
    expect({
      height: declaration(".job-skeleton-bar", "block-size"),
      margin: declaration(".job-skeleton-bar", "margin-block"),
    }).toEqual({
      height: declaration(".job-bar", "block-size"),
      margin: declaration(".job-bar", "margin-block"),
    });
  });

  it("AC-269: the room skeleton rows are as high as the finished rows (48 px)", () => {
    expect({
      skeleton: declaration(".job-skeleton-row", "block-size"),
      finished: declaration(".job-row", "min-block-size"),
    }).toEqual({ skeleton: "48px", finished: "48px" });
  });

  it("AC-269: the room skeleton rows have the 1 px separator of the finished rows", () => {
    expect(declaration(".job-skeleton-row + .job-skeleton-row", "border-block-start")).toBe(
      declaration(".job-row + .job-row", "border-block-start"),
    );
  });
});
