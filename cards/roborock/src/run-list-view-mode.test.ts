import { render } from "lit";
import { describe, expect, it } from "vitest";
import type { ModeLine } from "./core/run-mode";
import type { RoomRow, RunView } from "./core/run-reducer";
import { translator } from "./i18n";
import { T } from "./run-fixtures";
import { placeholder, type RunListState, renderRunList } from "./ui/run-list-view";
import { renderStatusView, type StatusSlots } from "./ui/status-view";
import { statusViewStyles } from "./ui/styles";

/*
 * Increment 20e (ADR 0009, design brief of the ui-designer): the mode line `<p class="job-mode">` in the job
 * area (AC-288, AC-298, AC-301, AC-302, AC-303, AC-307, AC-309, AC-310) and its skeleton line
 * `job-skeleton-mode` (list placeholder and card skeleton). Container query evaluation, measured heights at
 * 320/600/1000 px and contrast are E2E; here the DOM contract and the rules of the stylesheet text.
 */

const ROWS: RoomRow[] = [
  { segment_id: 22, name: "Kitchen", status: "done" },
  { segment_id: 19, name: "Hallway", status: "running" },
];

const RUNNING: RunView = {
  phase: "running",
  has_plan: true,
  rows: ROWS,
  done_count: 1,
  total: 2,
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

const LINE: ModeLine = {
  text: "Saugen und Wischen · Saugstärke Ausgewogen · Wischen Standard, Intensiv",
  spoken:
    "Reinigungsmodus: Saugen und Wischen, Saugstärke: Ausgewogen, Wisch-Modus: Standard, Wisch-Intensität: Intensiv",
};

type ModeState = RunListState & { mode_line?: ModeLine | null; reserve_mode_line?: boolean };

const stateOf = (extra: Partial<ModeState> = {}, view: Partial<RunView> = {}): ModeState => ({
  view: { ...RUNNING, ...view },
  history: "ready",
  stale: false,
  active: true,
  announcement: "",
  end_text: null,
  ...extra,
});

function renderList(state: ModeState, language = "de"): HTMLElement {
  const host = document.createElement("div");
  render(renderRunList(state, translator(language), true), host);
  return host;
}

const line = (host: ParentNode): HTMLElement | null => host.querySelector<HTMLElement>(".job-mode");

describe("mode line in the job head (AC-288, AC-310)", () => {
  it("AC-288: renders exactly one mode line", () => {
    const host = renderList(stateOf({ mode_line: LINE }));

    expect(host.querySelectorAll(".job-mode")).toHaveLength(1);
  });

  it("AC-288: the mode line is a paragraph", () => {
    const host = renderList(stateOf({ mode_line: LINE }));

    expect(line(host)?.localName).toBe("p");
  });

  it("AC-288: the visible text is the text of the mode line", () => {
    const host = renderList(stateOf({ mode_line: LINE }));

    expect(line(host)?.querySelector('span[aria-hidden="true"]')?.textContent?.trim()).toBe(
      LINE.text,
    );
  });

  it("AC-288: the mode line follows the job head directly", () => {
    const host = renderList(stateOf({ mode_line: LINE }));

    expect(line(host)?.previousElementSibling?.classList.contains("job-head")).toBe(true);
  });

  it("AC-288: the summary follows the mode line, the line is not inside it", () => {
    const host = renderList(stateOf({ mode_line: LINE }));

    expect(line(host)?.nextElementSibling?.classList.contains("job-summary")).toBe(true);
    expect(host.querySelector(".job-summary .job-mode")).toBeNull();
  });

  it("AC-288: the mode line sits before the room list", () => {
    const host = renderList(stateOf({ mode_line: LINE }));
    const list = host.querySelector(".job-list");

    expect(line(host)?.compareDocumentPosition(list as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  for (const phase of ["running", "completed", "aborted", "ended"] as const) {
    it(`AC-310: the mode line shows in the phase ${phase}`, () => {
      const host = renderList(stateOf({ mode_line: LINE }, { phase }));

      expect(line(host)).not.toBeNull();
    });
  }

  it("AC-299: a stale job keeps the mode line", () => {
    const host = renderList(stateOf({ mode_line: LINE, stale: true }));

    expect(line(host)?.textContent).toContain(LINE.text);
  });
});

describe("states without a mode line (AC-291, AC-298, AC-309)", () => {
  it("AC-309: without mode_line there is no mode line element", () => {
    const host = renderList(stateOf());

    expect(line(host)).toBeNull();
  });

  it("AC-291: a null mode_line renders no line", () => {
    const host = renderList(stateOf({ mode_line: null }));

    expect(line(host)).toBeNull();
  });

  it("AC-291: a null mode_line with reserve renders no empty reserve line", () => {
    const host = renderList(stateOf({ mode_line: null, reserve_mode_line: true }));

    expect(line(host)).toBeNull();
  });

  it("AC-309: without the mode line the job head is followed by the summary as in v0.4.2", () => {
    const host = renderList(stateOf());

    expect(
      host.querySelector(".job-head")?.nextElementSibling?.classList.contains("job-summary"),
    ).toBe(true);
  });

  it("AC-298: the phase none renders no job area and so no mode line", () => {
    const host = renderList(stateOf({ mode_line: LINE }, { phase: "none" }));

    expect(line(host)).toBeNull();
  });

  it("AC-301: while the history loads the mode line is not rendered", () => {
    const host = renderList(stateOf({ mode_line: LINE, history: "loading" }));

    expect(line(host)).toBeNull();
  });
});

describe("mode line accessibility (AC-303)", () => {
  it("AC-303: the spoken text sits in a visually hidden span", () => {
    const host = renderList(stateOf({ mode_line: LINE }));

    expect(line(host)?.querySelector(".visually-hidden")?.textContent?.trim()).toBe(LINE.spoken);
  });

  it("AC-303: the visible text is hidden from assistive technology", () => {
    const host = renderList(stateOf({ mode_line: LINE }));

    expect(line(host)?.querySelector('span[aria-hidden="true"]')?.textContent).not.toContain(
      "Reinigungsmodus:",
    );
  });

  it("AC-303: the mode line is outside every live region", () => {
    const host = renderList(stateOf({ mode_line: LINE }));

    expect(line(host)?.closest('[role="status"], [aria-live]')).toBeNull();
  });

  it("AC-303: the polite announcement does not contain the mode line", () => {
    const host = renderList(stateOf({ mode_line: LINE, announcement: "Hallway" }));
    const region = host.querySelector('[role="status"]');

    expect(region?.textContent).toBe("Hallway");
  });

  it("AC-303: the mode line is not focusable and has no role or own label", () => {
    const host = renderList(stateOf({ mode_line: LINE }));
    const el = line(host);

    expect(
      ["tabindex", "role", "aria-label", "aria-live"].map((name) => el?.hasAttribute(name)),
    ).toEqual([false, false, false, false]);
  });
});

describe("skeleton line of the list placeholder (AC-301)", () => {
  const skeleton = (): HTMLElement => {
    const host = document.createElement("div");
    render(placeholder(), host);
    return host.querySelector<HTMLElement>(".job-skeleton") as HTMLElement;
  };

  it("AC-301: the list with reserve_mode_line shows a mode skeleton line while loading", () => {
    const host = renderList(stateOf({ history: "loading", reserve_mode_line: true }));

    expect(host.querySelectorAll(".job-skeleton-mode")).toHaveLength(1);
  });

  it("AC-301: the skeleton line is a skeleton block hidden from assistive technology", () => {
    const host = renderList(stateOf({ history: "loading", reserve_mode_line: true }));
    const bar = host.querySelector(".job-skeleton-mode");

    expect(
      bar?.classList.contains("skeleton") && bar.closest('[aria-hidden="true"]') !== null,
    ).toBe(true);
  });

  it("AC-301: the skeleton line sits between the head bar and the summary zone", () => {
    const host = renderList(stateOf({ history: "loading", reserve_mode_line: true }));
    const bar = host.querySelector(".job-skeleton-mode");

    expect([
      bar?.parentElement?.previousElementSibling?.classList.contains("job-head"),
      bar?.nextElementSibling?.classList.contains("job-skeleton-summary"),
    ]).toEqual([true, true]);
  });

  it("AC-301: without reserve_mode_line the placeholder has no mode skeleton line", () => {
    const host = renderList(stateOf({ history: "loading" }));

    expect(host.querySelector(".job-skeleton-mode")).toBeNull();
  });

  it("AC-309: reserve_mode_line false keeps the placeholder as in v0.4.2", () => {
    const host = renderList(stateOf({ history: "loading", reserve_mode_line: false }));

    expect(host.querySelector(".job-skeleton-mode")).toBeNull();
  });

  it("AC-301: the reserve and the note reserve can be combined", () => {
    const host = renderList(
      stateOf({ history: "loading", reserve_mode_line: true, reserve_note: true }),
    );

    expect([
      host.querySelectorAll(".job-skeleton-mode").length,
      host.querySelectorAll(".job-skeleton-note").length,
    ]).toEqual([1, 1]);
  });

  it("AC-301: the plain placeholder call without arguments has no mode skeleton line", () => {
    expect(skeleton().querySelector(".job-skeleton-mode")).toBeNull();
  });
});

describe("skeleton line of the card skeleton (AC-301)", () => {
  const JOB_ONLY = { kind: "standard", side: null, columns: [["job"]] } as const;
  const LOADING = {
    kind: "loading",
    status: null,
    battery: null,
    progress: null,
    error: null,
    controls_enabled: false,
    stale: false,
    config_error: null,
  } as const;

  function cardSkeleton(reserve?: boolean): HTMLElement {
    const host = document.createElement("div");
    const slots = {
      plan: JOB_ONLY,
      areas: { map: false, job: true, controls: false, dock: false },
      ...(reserve === undefined ? {} : { reserve_mode_line: reserve }),
    } as unknown as StatusSlots;
    render(renderStatusView(LOADING, translator("de"), slots), host);
    return host;
  }

  it("AC-301: the card skeleton with reserve_mode_line has one mode skeleton line", () => {
    expect(cardSkeleton(true).querySelectorAll(".job-skeleton-mode")).toHaveLength(1);
  });

  it("AC-301: the card skeleton without reserve_mode_line has none", () => {
    expect(cardSkeleton().querySelector(".job-skeleton-mode")).toBeNull();
  });

  it("AC-309: the card skeleton with reserve_mode_line false has none", () => {
    expect(cardSkeleton(false).querySelector(".job-skeleton-mode")).toBeNull();
  });

  it("AC-301: the card skeleton line sits between head bar and summary zone", () => {
    const bar = cardSkeleton(true).querySelector(".job-skeleton-mode");

    expect([
      bar?.previousElementSibling?.classList.contains("job-skeleton-head"),
      bar?.nextElementSibling?.classList.contains("job-skeleton-summary"),
    ]).toEqual([true, true]);
  });
});

const css = statusViewStyles.cssText.replace(/\/\*[\s\S]*?\*\//g, "");
const squash = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Bodies of all balanced blocks whose header (text before the brace) contains `header`. */
function blocksOf(header: string, source = css): string[] {
  const found: string[] = [];
  let from = 0;
  for (;;) {
    const at = source.indexOf(header, from);
    if (at < 0) return found;
    const open = source.indexOf("{", at);
    let depth = 0;
    let end = open;
    for (; end < source.length; end++) {
      if (source[end] === "{") depth++;
      if (source[end] === "}" && --depth === 0) break;
    }
    found.push(source.slice(open + 1, end));
    from = end;
  }
}

/** Declarations of the flat rules in `source` whose selector list contains `selector`. */
function rulesOf(selector: string, source: string): string {
  const bodies: string[] = [];
  for (const match of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? "").split(",").map(squash);
    if (selectors.includes(selector)) bodies.push(match[2] ?? "");
  }
  return squash(bodies.join(" "));
}

const declaration = (selector: string, property: string, source = css): string | undefined =>
  new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+)`)
    .exec(rulesOf(selector, source))?.[1]
    ?.trim();

describe("mode line styling (AC-302, design brief)", () => {
  it("AC-302: uses 15px, weight 400 and a line height of 20px", () => {
    expect([
      declaration(".job-mode", "font-size"),
      declaration(".job-mode", "font-weight"),
      declaration(".job-mode", "line-height"),
    ]).toEqual(["15px", "400", "20px"]);
  });

  it("AC-303: takes the muted job color without a hex value", () => {
    expect(declaration(".job-mode", "color")).toBe("var(--rc-job-muted)");
    expect(rulesOf(".job-mode", css)).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("AC-302: wraps instead of cutting off", () => {
    const body = rulesOf(".job-mode", css);

    expect(body).not.toMatch(/nowrap|ellipsis/);
    expect([
      declaration(".job-mode", "min-inline-size"),
      declaration(".job-mode", "overflow-wrap"),
    ]).toEqual(["0", "anywhere"]);
  });

  it("AC-301: the skeleton line is 20px high and 70% wide", () => {
    expect([
      declaration(".job-skeleton-mode", "block-size"),
      declaration(".job-skeleton-mode", "inline-size"),
    ]).toEqual(["20px", "70%"]);
  });

  it("AC-307: the mode line is hidden in the compact class", () => {
    const hidden = blocksOf("@container (max-width: 319px)").map((block) =>
      declaration(".job-mode", "display", block),
    );

    expect(hidden).toContain("none");
  });

  it("AC-307: the skeleton line is hidden in the compact class without a special reserve", () => {
    const hidden = blocksOf("@container (max-width: 319px)").map((block) =>
      declaration(".job-skeleton-mode", "display", block),
    );

    expect(hidden).toContain("none");
  });

  it("AC-303: in forced colors the mode line uses CanvasText", () => {
    const colors = blocksOf("@media (forced-colors: active)").map((block) =>
      declaration(".job-mode", "color", block),
    );

    expect(colors).toContain("CanvasText");
  });
});
