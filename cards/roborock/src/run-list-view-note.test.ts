import { render } from "lit";
import { describe, expect, it } from "vitest";
import type { DockNote, RoomRow, RunView } from "./core/run-reducer";
import { translator } from "./i18n";
import { T } from "./run-fixtures";
import { placeholder, type RunListState, renderRunList } from "./ui/run-list-view";
import { statusViewStyles } from "./ui/styles";

/*
 * Increment 21e: the dock note `RunView.interruption` in the job area (AC-328, AC-329, AC-331, AC-343;
 * AC-243/AC-269 no jump in height). One `<p class="job-note" data-note=...>` under `.job-active` (running)
 * or under `.job-end` (result); an empty reserved line while a note is expected (`reserve_note`).
 * Layout at 320/600/1000 px, contrast and the measured height jump are E2E.
 */

const de = translator("de");
const en = translator("en");

const ROWS: RoomRow[] = [
  { segment_id: 22, name: "Kitchen", status: "done" },
  { segment_id: 19, name: "Hallway", status: "running" },
  { segment_id: 17, name: "Bathroom", status: "open" },
];

const RUNNING: RunView = {
  phase: "running",
  has_plan: true,
  rows: ROWS,
  done_count: 1,
  total: 3,
  current: "Hallway",
  passing: null,
  notice: null,
  error: null,
  waiting: false,
  started_at: T,
  whole_home: false,
  start_sign: null,
  start_alive: false,
  interruption: null,
  ended_at: null,
  mode: null,
};

const ENDED: RunView = { ...RUNNING, phase: "ended", current: null, done_count: 3 };

type NoteState = RunListState & { reserve_note: boolean };

const stateOf = (view: Partial<RunView>, reserve_note = false, announcement = ""): NoteState => ({
  view: { ...RUNNING, ...view },
  history: "ready",
  stale: false,
  active: true,
  announcement,
  end_text: view.phase === "ended" ? "Beendet am 15.01. um 08:05" : null,
  reserve_note,
});

function renderList(state: NoteState, language = "de"): HTMLElement {
  const host = document.createElement("div");
  render(renderRunList(state, translator(language)), host);
  return host;
}

const note = (host: ParentNode): HTMLElement | null => host.querySelector<HTMLElement>(".job-note");
const noteText = (host: ParentNode): string => note(host)?.textContent?.trim() ?? "";

const css = statusViewStyles.cssText.replace(/\/\*[\s\S]*?\*\//g, "");
const squash = (text: string): string => text.replace(/\s+/g, " ").trim();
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

describe("dock note text during an interruption (AC-328, AC-329)", () => {
  const cases: [DockNote, string, string][] = [
    ["washing_the_mop", "Wäscht Mopp", "Washing mop"],
    ["emptying_the_bin", "Leert Behälter", "Emptying bin"],
    ["charging", "Lädt", "Charging"],
    ["docked", "An der Station", "At the dock"],
  ];

  for (const [status, german, english] of cases) {
    it(`AC-329: shows "${german}" for ${status} in German`, () => {
      const host = renderList(stateOf({ interruption: status }, true));

      expect(noteText(host)).toBe(german);
      expect(note(host)?.getAttribute("data-note")).toBe(status);
    });

    it(`AC-329: shows "${english}" for ${status} in English`, () => {
      const host = renderList(stateOf({ interruption: status }, true), "en");

      expect(noteText(host)).toBe(english);
    });
  }

  it("AC-329: the i18n keys job_note_* exist in both languages", () => {
    const keys = ["washing_the_mop", "emptying_the_bin", "charging", "docked"].map(
      (status) => `job_note_${status}`,
    );

    expect(keys.map((key) => (de as (k: string) => string)(key))).toEqual([
      "Wäscht Mopp",
      "Leert Behälter",
      "Lädt",
      "An der Station",
    ]);
    expect(keys.map((key) => (en as (k: string) => string)(key))).toEqual([
      "Washing mop",
      "Emptying bin",
      "Charging",
      "At the dock",
    ]);
  });
});

describe("dock note position (AC-328)", () => {
  it("AC-328: sits in .job-summary directly after .job-active and before .job-progress", () => {
    const host = renderList(stateOf({ interruption: "charging" }, true));
    const summary = host.querySelector(".job-summary");
    const order = [...(summary?.children ?? [])].map((el) => el.className.split(" ")[0]);

    expect(order.slice(order.indexOf("job-active"), order.indexOf("job-progress") + 1)).toEqual([
      "job-active",
      "job-note",
      "job-progress",
    ]);
  });

  it("AC-343: in the result the note sits directly under .job-end", () => {
    const host = renderList(stateOf({ ...ENDED, interruption: "washing_the_mop" }, true));
    const end = host.querySelector(".job-end");

    expect(end?.nextElementSibling?.classList.contains("job-note")).toBe(true);
    expect(noteText(host)).toBe("Wäscht Mopp");
  });
});

describe("dock note visibility (AC-331, AC-343)", () => {
  it("AC-331: shows no note in the phase starting", () => {
    const host = renderList(stateOf({ phase: "starting", interruption: "docked" }, true));

    expect(noteText(host)).toBe("");
  });

  it("AC-331: shows no note in the phase paused", () => {
    const host = renderList(stateOf({ phase: "paused", interruption: "charging" }, true));

    expect(noteText(host)).toBe("");
  });

  it("AC-343: shows no text in the result for charging", () => {
    const host = renderList(stateOf({ ...ENDED, interruption: "charging" }, false));

    expect(noteText(host)).toBe("");
  });

  it("AC-343: shows no text in the result for docked", () => {
    const host = renderList(stateOf({ ...ENDED, interruption: "docked" }, false));

    expect(noteText(host)).toBe("");
  });

  it("AC-343: the result for charging reserves no line", () => {
    const host = renderList(stateOf({ ...ENDED, interruption: "charging" }, false));

    expect(note(host)).toBeNull();
  });

  it("AC-331: without note and without reserve the element is absent", () => {
    const host = renderList(stateOf({ interruption: null }, false));

    expect(note(host)).toBeNull();
  });
});

describe("dock note reserve (AC-243, AC-269)", () => {
  it("AC-243: reserve_note without note renders an empty .job-note", () => {
    const host = renderList(stateOf({ interruption: null }, true));

    expect(note(host)).not.toBeNull();
    expect(noteText(host)).toBe("");
  });

  it("AC-243: the empty reserved line carries no data-note", () => {
    const host = renderList(stateOf({ interruption: null }, true));

    expect(note(host)?.hasAttribute("data-note")).toBe(false);
  });

  it("AC-243: the reserved line keeps a min-block-size of 20px", () => {
    expect(declaration(".job-note", "min-block-size")).toBe("20px");
  });

  it("AC-269: the skeleton has a third line .job-skeleton-note when reserve_note is set", () => {
    const container = document.createElement("div");
    render(placeholder(true), container);

    expect(container.querySelectorAll(".job-skeleton-summary .job-skeleton-note")).toHaveLength(1);
  });

  it("AC-269: the skeleton has no note line without reserve_note", () => {
    const container = document.createElement("div");
    render(placeholder(), container);

    expect(container.querySelector(".job-skeleton-note")).toBeNull();
  });

  it("AC-269: the skeleton note line is hidden from assistive technology", () => {
    const container = document.createElement("div");
    render(placeholder(true), container);

    expect(container.querySelector(".job-skeleton")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("AC-269: the skeleton note line has a fixed block-size in px", () => {
    expect(declaration(".job-skeleton-note", "block-size")).toMatch(/^\d+px$/);
  });
});

describe("dock note accessibility (AC-331, AC-343)", () => {
  it("AC-331: the icon is decorative (aria-hidden)", () => {
    const host = renderList(stateOf({ interruption: "docked" }, true));

    expect(note(host)?.querySelector("svg, .icon")?.closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("AC-331: the note is no live region", () => {
    const host = renderList(stateOf({ interruption: "docked" }, true));

    expect(note(host)?.hasAttribute("aria-live")).toBe(false);
  });

  it("AC-331: the note has no own role", () => {
    const host = renderList(stateOf({ interruption: "docked" }, true));

    expect(note(host)?.hasAttribute("role")).toBe(false);
  });

  it("AC-331: the note is not focusable", () => {
    const host = renderList(stateOf({ interruption: "docked" }, true));

    expect(note(host)?.hasAttribute("tabindex")).toBe(false);
  });

  it("AC-331: the note is not inside the live region", () => {
    const host = renderList(stateOf({ interruption: "docked" }, true));

    expect(note(host)?.closest("[role='status']")).toBeNull();
  });

  it("AC-343: changes of the note leave the live region text unchanged", () => {
    const first = renderList(stateOf({ interruption: "washing_the_mop" }, true, "Hallway"));
    const second = renderList(stateOf({ interruption: "charging" }, true, "Hallway"));
    const text = (host: ParentNode) => host.querySelector("[role='status']")?.textContent?.trim();

    expect(text(second)).toBe(text(first));
  });

  it("AC-343: the live region text never contains the note text", () => {
    const host = renderList(stateOf({ interruption: "washing_the_mop" }, true, "Hallway"));

    expect(host.querySelector("[role='status']")?.textContent).not.toContain("Wäscht Mopp");
  });
});

describe("dock note style (AC-331)", () => {
  it("AC-331: uses the muted job color", () => {
    expect(declaration(".job-note", "color")).toBe("var(--rc-job-muted)");
  });

  it("AC-331: uses 15px text", () => {
    expect(declaration(".job-note", "font-size")).toBe("15px");
  });

  it("AC-331: breaks long text anywhere", () => {
    expect(declaration(".job-note", "overflow-wrap")).toBe("anywhere");
  });

  it("AC-331: contains no hex color", () => {
    expect(bodyOf(".job-note")).not.toBe("");
    expect(bodyOf(".job-note")).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("AC-331: has no animation or transition", () => {
    expect(bodyOf(".job-note")).not.toMatch(/animation|transition/);
  });
});
