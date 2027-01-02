import { render } from "lit";
import { afterEach, describe, expect, it } from "vitest";
import type { RoomRow, RunView } from "./core/run-reducer";
import { translator } from "./i18n";
import { T } from "./run-fixtures";
import { type RunListState, renderRunList } from "./ui/run-list-view";

/*
 * View of the result "Lauf beendet" of a whole home run (v0.3.4, increment 14u; AC-177, AC-179, AC-86):
 * the row status `unreported` reads "nicht gemeldet" / "not reported", is announced as
 * "<Raum>, nicht gemeldet", differs from "offen" and "erledigt" by text AND by symbol (not only by
 * color) and is no error: the result pill is the neutral "Lauf beendet" / "Run ended", never "Abgebrochen",
 * and there is no alert. Rows keep the order of the view (AC-179). Contrast and colors: visual check.
 */

const de = translator("de") as (key: string) => string;
const en = translator("en") as (key: string) => string;

const ROWS: RoomRow[] = [
  { segment_id: 22, name: "Kitchen", status: "done" },
  { segment_id: 19, name: "Hallway", status: "done" },
  { segment_id: 17, name: "Bathroom", status: "unreported" },
  { segment_id: 18, name: "Guest room", status: "unreported" },
];

const ENDED: RunView = {
  phase: "ended",
  has_plan: true,
  rows: ROWS,
  done_count: 2,
  total: 4,
  current: null,
  passing: null,
  notice: null,
  error: null,
  waiting: false,
  started_at: T,
  whole_home: true,
  start_sign: null,
  start_alive: false,
  interruption: null,
  ended_at: null,
  mode: null,
};

const listState = (view: Partial<RunView> = {}, language = "de"): RunListState => ({
  view: { ...ENDED, ...view },
  history: "ready",
  stale: false,
  active: false,
  announcement: "",
  end_text: language === "de" ? "Beendet am 15.01. um 08:05" : "Ended on 01/15 at 08:05",
});

function renderList(state: RunListState, language = "de"): HTMLElement {
  const host = document.createElement("div");
  render(renderRunList(state, translator(language)), host);
  return host;
}

const items = (host: ParentNode): Element[] => [...host.querySelectorAll("li.job-row")];
const itemOf = (host: ParentNode, name: string): Element | undefined =>
  items(host).find((li) => li.querySelector(".job-row-name")?.textContent?.trim() === name);
const pillKinds = (host: ParentNode): string[] =>
  [...host.querySelectorAll(".job-pill")].map((p) => p.getAttribute("data-kind") ?? "");
const iconOf = (li: Element | undefined): string => {
  const icon = li?.querySelector(".job-row-icon");
  if (!icon) return "";
  const clone = icon.cloneNode(true) as Element;
  const walker = document.createTreeWalker(clone, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  for (const comment of comments) comment.parentNode?.removeChild(comment);
  return clone.innerHTML;
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("row 'nicht gemeldet' (AC-177, AC-179, AC-86)", () => {
  it("AC-177: the status word is 'nicht gemeldet' in German", () => {
    const host = renderList(listState());

    expect(itemOf(host, "Bathroom")?.querySelector(".job-row-word")?.textContent?.trim()).toBe(
      "nicht gemeldet",
    );
  });

  it("AC-177: the status word is 'not reported' in English", () => {
    const host = renderList(listState({}, "en"), "en");

    expect(itemOf(host, "Bathroom")?.querySelector(".job-row-word")?.textContent?.trim()).toBe(
      "not reported",
    );
  });

  it("AC-179: the row is announced as '<Raum>, nicht gemeldet'", () => {
    const host = renderList(listState());

    expect(itemOf(host, "Bathroom")?.getAttribute("aria-label")).toBe("Bathroom, nicht gemeldet");
  });

  it("AC-179: the row is announced as '<room>, not reported' in English", () => {
    const host = renderList(listState({}, "en"), "en");

    expect(itemOf(host, "Bathroom")?.getAttribute("aria-label")).toBe("Bathroom, not reported");
  });

  it("AC-179: the row carries the status 'unreported' for the styling", () => {
    const host = renderList(listState());

    expect(itemOf(host, "Guest room")?.getAttribute("data-status")).toBe("unreported");
  });

  it("AC-86: the symbol differs from the symbol of an open room", () => {
    const open = renderList(
      listState({ rows: [{ segment_id: 17, name: "Bathroom", status: "open" }] }),
    );
    const host = renderList(listState());

    expect(iconOf(itemOf(host, "Bathroom"))).not.toBe(iconOf(itemOf(open, "Bathroom")));
  });

  it("AC-86: the symbol differs from the symbol of a done room", () => {
    const host = renderList(listState());

    expect(iconOf(itemOf(host, "Bathroom"))).not.toBe(iconOf(itemOf(host, "Kitchen")));
  });

  it("AC-86: the row has a symbol that is hidden from assistive technology", () => {
    const host = renderList(listState());

    const icon = itemOf(host, "Bathroom")?.querySelector(".job-row-icon");

    expect([icon?.querySelector("svg") !== null, icon?.getAttribute("aria-hidden")]).toEqual([
      true,
      "true",
    ]);
  });

  it("AC-86: the word differs from 'offen' and 'erledigt'", () => {
    expect([de("job_status_unreported"), de("job_status_open"), de("job_status_done")]).toEqual([
      "nicht gemeldet",
      "offen",
      "erledigt",
    ]);
  });

  it("AC-177: the English word differs from 'open' and 'done'", () => {
    expect([en("job_status_unreported"), en("job_status_open"), en("job_status_done")]).toEqual([
      "not reported",
      "open",
      "done",
    ]);
  });
});

describe("result 'Lauf beendet' of a whole home run (AC-177, AC-179, AC-158)", () => {
  it("AC-177: shows the neutral pill 'Lauf beendet' next to 'Ganzes Haus'", () => {
    const host = renderList(listState());

    expect(pillKinds(host)).toEqual(["scope", "ended"]);
  });

  it("AC-177: the pill texts are 'Ganzes Haus' and 'Lauf beendet'", () => {
    const host = renderList(listState());

    expect([...host.querySelectorAll(".job-pill")].map((p) => p.textContent?.trim())).toEqual([
      "Ganzes Haus",
      "Lauf beendet",
    ]);
  });

  it("AC-177: the pill texts are 'Whole home' and 'Run ended' in English", () => {
    const host = renderList(listState({}, "en"), "en");

    expect([...host.querySelectorAll(".job-pill")].map((p) => p.textContent?.trim())).toEqual([
      "Whole home",
      "Run ended",
    ]);
  });

  it("AC-177: shows neither 'Abgebrochen' nor 'Abgeschlossen'", () => {
    const text = renderList(listState()).textContent ?? "";

    expect([/Abgebrochen/.test(text), /Abgeschlossen/.test(text)]).toEqual([false, false]);
  });

  it("AC-177: shows no alert and no error hint", () => {
    const host = renderList(listState());

    expect(host.querySelectorAll('[role="alert"], .notice.error, .job-error').length).toBe(0);
  });

  it("AC-158: shows the end time", () => {
    const host = renderList(listState());

    expect(host.querySelector(".job-end")?.textContent?.trim()).toBe("Beendet am 15.01. um 08:05");
  });

  it("AC-179: the rows keep the order of the view", () => {
    const host = renderList(listState());

    expect(items(host).map((li) => li.getAttribute("aria-label"))).toEqual([
      "Kitchen, erledigt",
      "Hallway, erledigt",
      "Bathroom, nicht gemeldet",
      "Guest room, nicht gemeldet",
    ]);
  });

  it("AC-177: the progress counts the visited rooms", () => {
    const host = renderList(listState());

    expect(host.querySelector(".job-progress")?.textContent?.trim()).toBe("2 von 4 erledigt");
  });

  it("AC-179: the region is named with the whole home marking", () => {
    const host = renderList(listState());

    expect(host.querySelector('[role="region"]')?.getAttribute("aria-label")).toBe(
      "Reinigungsauftrag, Ganzes Haus",
    );
  });
});

describe("texts of the new status (AC-177)", () => {
  it("AC-177: the German word is 'nicht gemeldet'", () => {
    expect(de("job_status_unreported")).toBe("nicht gemeldet");
  });

  it("AC-177: the English word is 'not reported'", () => {
    expect(en("job_status_unreported")).toBe("not reported");
  });
});
