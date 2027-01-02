import { render } from "lit";
import { describe, expect, it } from "vitest";
import type { RoomRow, RunView } from "./core/run-reducer";
import { translator } from "./i18n";
import { T } from "./run-fixtures";
import { placeholder, type RunListState, renderRunList } from "./ui/run-list-view";
import { renderStatusView, type StatusSlots } from "./ui/status-view";

/*
 * AC-301 / AC-243 / AC-269: placeholder and finished job area have the same height. Finding from the E2E run:
 * in the loading state renderRunList rendered the real `.job-head` AND the skeleton head `.job-skeleton-head`
 * (24 px + 12 px gap), so the placeholder was 36 px taller (342 px vs. 306 px). In the list the real head
 * stays; only the card skeleton (no real head) keeps the skeleton head.
 */

const ROWS: RoomRow[] = [{ segment_id: 22, name: "Kitchen", status: "running" }];

const RUNNING: RunView = {
  phase: "running",
  has_plan: true,
  rows: ROWS,
  done_count: 0,
  total: 1,
  current: "Kitchen",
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

type LoadingState = RunListState & { reserve_mode_line?: boolean };

const loadingState = (extra: Partial<LoadingState> = {}): LoadingState => ({
  view: RUNNING,
  history: "loading",
  stale: false,
  active: true,
  announcement: "",
  end_text: null,
  ...extra,
});

function renderList(state: LoadingState): HTMLElement {
  const host = document.createElement("div");
  render(renderRunList(state, translator("de"), true), host);
  return host;
}

const VARIANTS: Array<[string, Partial<LoadingState>]> = [
  ["without reserves", {}],
  ["with reserve_note", { reserve_note: true }],
  ["with reserve_mode_line", { reserve_mode_line: true }],
  ["with both reserves", { reserve_note: true, reserve_mode_line: true }],
];

describe("list placeholder has exactly one head (AC-301, AC-243, AC-269)", () => {
  for (const [label, extra] of VARIANTS) {
    it(`AC-301: the loading list ${label} has the real head and no skeleton head`, () => {
      const host = renderList(loadingState(extra));

      expect({
        head: host.querySelectorAll(".job > .job-head").length,
        skeletonHead: host.querySelectorAll(".job-skeleton-head").length,
      }).toEqual({ head: 1, skeletonHead: 0 });
    });
  }

  it("AC-269: the remaining skeleton parts stay (two lines, bar, three rows)", () => {
    const host = renderList(loadingState());

    expect({
      lines: host.querySelectorAll(".job-skeleton-summary .job-skeleton-line").length,
      bar: host.querySelectorAll(".job-skeleton-summary .job-skeleton-bar").length,
      rows: host.querySelectorAll(".job-skeleton-list > .job-skeleton-row").length,
    }).toEqual({ lines: 2, bar: 1, rows: 3 });
  });

  it("AC-301: the mode skeleton line and the note skeleton appear only with their reserve", () => {
    const plain = renderList(loadingState());
    const reserved = renderList(loadingState({ reserve_note: true, reserve_mode_line: true }));

    expect({
      plain: [
        plain.querySelectorAll(".job-skeleton-mode").length,
        plain.querySelectorAll(".job-skeleton-note").length,
      ],
      reserved: [
        reserved.querySelectorAll(".job-skeleton-mode").length,
        reserved.querySelectorAll(".job-skeleton-note").length,
      ],
    }).toEqual({ plain: [0, 0], reserved: [1, 1] });
  });
});

describe("order in the list placeholder (AC-301, AC-269)", () => {
  const FOLLOWS = Node.DOCUMENT_POSITION_FOLLOWING;

  it("AC-301: head, mode line, summary, list in this order with reserve_mode_line", () => {
    const host = renderList(loadingState({ reserve_mode_line: true }));
    const parts = [
      ".job-head",
      ".job-skeleton-mode",
      ".job-skeleton-summary",
      ".job-skeleton-list",
    ].map((selector) => host.querySelector(selector));

    expect(
      parts.slice(1).map((part, index) => {
        const before = parts[index];
        return before && part ? (before.compareDocumentPosition(part) & FOLLOWS) !== 0 : false;
      }),
    ).toEqual([true, true, true]);
  });

  it("AC-269: head, summary, list in this order without reserve_mode_line", () => {
    const host = renderList(loadingState());
    const parts = [".job-head", ".job-skeleton-summary", ".job-skeleton-list"].map((selector) =>
      host.querySelector(selector),
    );

    expect(
      parts.slice(1).map((part, index) => {
        const before = parts[index];
        return before && part ? (before.compareDocumentPosition(part) & FOLLOWS) !== 0 : false;
      }),
    ).toEqual([true, true]);
  });
});

describe("card skeleton keeps its skeleton head (AC-301, AC-269)", () => {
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

  it("AC-269: the card skeleton has one skeleton head and no real head", () => {
    const host = document.createElement("div");
    const slots = {
      plan: { kind: "standard", side: null, columns: [["job"]] },
      areas: { map: false, job: true, controls: false, dock: false },
      reserve_mode_line: true,
    } as unknown as StatusSlots;
    render(renderStatusView(LOADING, translator("de"), slots), host);

    expect({
      skeletonHead: host.querySelectorAll(".job-skeleton-head").length,
      realHead: host.querySelectorAll(".job-head").length,
    }).toEqual({ skeletonHead: 1, realHead: 0 });
  });

  it("AC-269: the bare placeholder() has a skeleton head as first part", () => {
    const host = document.createElement("div");
    render(placeholder(), host);

    expect(
      host.querySelector(".job-skeleton")?.children[0]?.classList.contains("job-skeleton-head"),
    ).toBe(true);
  });
});
