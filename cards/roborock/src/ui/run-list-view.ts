import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { repeat } from "lit/directives/repeat.js";
import type { ModeLine } from "../core/run-mode";
import {
  type DockNote,
  isResultPhase,
  type RoomRow,
  type RowStatus,
  type RunView,
} from "../core/run-reducer";
import { fill, type TextKey, type Translate } from "../i18n";
import {
  arrowIcon,
  checkIcon,
  circleCheckIcon,
  circleDotIcon,
  circleIcon,
  circleMinusIcon,
  clockIcon,
  crossIcon,
  flagIcon,
  infoIcon,
} from "./icons";

/** What the job area shows (AC-67, AC-68, AC-71 to AC-87). */
export interface RunListState {
  view: RunView;
  /** The history request of the run controller; "loading" with an active robot shows the placeholder. */
  history: "loading" | "ready" | "unavailable";
  /** The room sensor, vacuum or helper is unavailable: the last known plan is marked (AC-83). */
  stale: boolean;
  /** The robot is on a run (cleaning, paused, returning, error): the area may show its loading state. */
  active: boolean;
  /** Text of the polite live region; changes only when the active room changes (AC-87). */
  announcement: string;
  /** "Beendet am 15.01. um 08:05" for a finished run with a valid end time, else null (AC-158 to AC-160). */
  end_text: string | null;
  /** A dock note is expected (status sensor known, running; in the result only at `docked`): reserve its line (AC-243). */
  reserve_note?: boolean;
  /** The mode line of the run (AC-288); null or missing: no line. */
  mode_line?: ModeLine | null;
  /** A mode source exists and the option is on: the placeholder reserves the line (AC-301). */
  reserve_mode_line?: boolean;
}

const STATUS_TEXT: Record<RowStatus, TextKey> = {
  open: "job_status_open",
  running: "job_status_running",
  done: "job_status_done",
  unreported: "job_status_unreported",
};

const STATUS_ICON: Record<RowStatus, () => TemplateResult> = {
  open: circleIcon,
  running: circleDotIcon,
  done: circleCheckIcon,
  unreported: circleMinusIcon,
};

const NOTE_TEXT: Record<DockNote, TextKey> = {
  washing_the_mop: "job_note_washing_the_mop",
  emptying_the_bin: "job_note_emptying_the_bin",
  charging: "job_note_charging",
  docked: "job_note_docked",
};

function row(item: RoomRow, t: Translate) {
  const status = t(STATUS_TEXT[item.status]);
  const label = fill(t("job_item_label"), { room: item.name, status });
  return html`<li class="job-row" data-key=${item.segment_id ?? item.name} data-status=${item.status} aria-label=${label}>
    <span class="job-row-icon" aria-hidden="true">${STATUS_ICON[item.status]()}</span>
    <span class="job-row-name">${item.name}</span>
    <span class="job-row-word">${status}</span>
  </li>`;
}

const hint = (icon: TemplateResult, text: string) =>
  html`<p class="job-hint">${icon}<span>${text}</span></p>`;

function hints(state: RunListState, t: Translate) {
  const { view } = state;
  return html`${view.passing === null ? nothing : hint(arrowIcon(), fill(t("job_passing"), { room: view.passing }))}
    ${view.notice === "plan_unknown" ? hint(infoIcon(), t("job_plan_unknown")) : nothing}`;
}

/** The waiting text: the sign of life (AC-225) or the plain "robot is starting". */
function startingText(sign: RunView["start_sign"]): TextKey {
  switch (sign) {
    case "washing_the_mop":
      return "job_start_washing_mop";
    case "emptying_the_bin":
      return "job_start_emptying_bin";
    case null:
      return "job_starting";
  }
}

/** The dock note of an interruption or after the run (AC-328, AC-329, AC-343); an empty line when only reserved. */
function dockNote(state: RunListState, t: Translate) {
  const { phase, interruption } = state.view;
  const result = isResultPhase(phase);
  if (phase !== "running" && !result) return nothing;
  // In the result only work after the run counts (AC-343).
  const shown =
    result && interruption !== "washing_the_mop" && interruption !== "emptying_the_bin"
      ? null
      : interruption;
  if (shown !== null) {
    return html`<p class="job-note" data-note=${shown}>${clockIcon()}<span>${t(NOTE_TEXT[shown])}</span></p>`;
  }
  return state.reserve_note ? html`<p class="job-note"></p>` : nothing;
}

function summary(state: RunListState, t: Translate) {
  const { view } = state;
  // Nothing to summarise: no active room, no plan, no passing hint and no notice.
  const empty =
    view.current === null &&
    !view.has_plan &&
    view.passing === null &&
    view.notice !== "plan_unknown" &&
    !view.waiting;
  if (empty) return nothing;
  return html`<div class="job-summary">
    ${state.end_text === null ? nothing : html`<p class="job-end">${state.end_text}</p>`}
    ${view.waiting ? hint(clockIcon(), t(startingText(view.start_sign))) : nothing}
    ${view.current === null ? nothing : html`<p class="job-active">${circleDotIcon()}<span class="job-active-name">${view.current}</span></p>`}
    ${dockNote(state, t)}
    ${
      view.has_plan
        ? html`<p class="job-progress">${fill(t("job_progress"), { done: view.done_count, total: view.total })}</p>
          <div class="job-bar" aria-hidden="true"><div class="fill" style=${`--progress: ${view.total === 0 ? 0 : view.done_count / view.total}`}></div></div>`
        : nothing
    }
    ${hints(state, t)}
  </div>`;
}

const pill = (kind: string, icon: TemplateResult, text: string) =>
  html`<span class="job-pill" data-kind=${kind}>${icon}${text}</span>`;

function pills(state: RunListState, t: Translate) {
  const { phase } = state.view;
  return html`${state.view.whole_home ? html`<span class="job-pill" data-kind="scope">${t("job_whole_home")}</span>` : nothing}
    ${phase === "completed" ? pill("done", checkIcon(), t("job_done_label")) : nothing}
    ${phase === "aborted" ? pill("aborted", crossIcon(), t("job_aborted_label")) : nothing}
    ${phase === "ended" ? pill("ended", flagIcon(), t("job_ended_label")) : nothing}
    ${state.stale ? pill("stale", clockIcon(), t("job_stale")) : nothing}`;
}

/** Static skeleton of the job area (also used by the card's loading state). */
export const placeholder = (
  reserveNote = false,
  reserveModeLine = false,
  withHead = true,
) => html`<div class="job-skeleton" aria-hidden="true">
  ${withHead ? html`<div class="skeleton job-skeleton-head"></div>` : nothing}
  ${reserveModeLine ? html`<div class="skeleton job-skeleton-mode"></div>` : nothing}
  <div class="job-skeleton-summary">
    <div class="skeleton job-skeleton-line"></div>
    <div class="skeleton job-skeleton-line"></div>
    ${reserveNote ? html`<div class="skeleton job-skeleton-note"></div>` : nothing}
    <div class="skeleton job-skeleton-bar"></div>
  </div>
  <div class="job-skeleton-list">
    <div class="skeleton job-skeleton-row"></div>
    <div class="skeleton job-skeleton-row"></div>
    <div class="skeleton job-skeleton-row"></div>
  </div>
</div>`;

function modeLine(line: ModeLine | null | undefined) {
  return line
    ? html`<p class="job-mode"><span aria-hidden="true">${line.text}</span><span class="visually-hidden">${line.spoken}</span></p>`
    : nothing;
}

function content(state: RunListState, t: Translate) {
  const { view } = state;
  return html`${modeLine(state.mode_line)}${summary(state, t)}
    ${
      view.rows.length === 0
        ? nothing
        : html`<ul class="job-list" role="list">
          ${repeat(
            view.rows,
            (item) => item.segment_id ?? item.name,
            (item) => row(item, t),
          )}
        </ul>`
    }`;
}

/** The history loads during a run: the job area is busy (AC-82). */
export function runListLoading(state: RunListState): boolean {
  return state.history === "loading" && state.active;
}

/** Accessible name of the job area, e.g. "Reinigungsauftrag, Ganzes Haus". */
export function runListName(state: RunListState, t: Translate): string {
  const title = t("job_title");
  return state.view.whole_home
    ? fill(t("job_title_whole_home"), { title, scope: t("job_whole_home") })
    : title;
}

/**
 * The job area: the planned or visited rooms of the current or last run (AC-67 to AC-87). Not rendered
 * without a run, so that an idle card shows nothing (AC-81). One template for all states, so the
 * live region keeps its node (AC-87).
 */
export function renderRunList(state: RunListState, t: Translate, embedded = false) {
  const loading = runListLoading(state);
  if (!loading && state.view.phase === "none") return nothing;
  const title = t("job_title");
  const name = runListName(state, t);
  // Inside the region "Auftrag" the region carries the name; no second region (AC-273).
  const landmark = embedded
    ? { role: undefined, label: undefined }
    : { role: "region", label: name };
  return html`<section class="job" role=${ifDefined(landmark.role)} aria-label=${ifDefined(landmark.label)} aria-busy=${ifDefined(loading ? "true" : undefined)}>
    <div class="job-head"><h3 class="job-title">${title}</h3><div class="job-pills">${loading ? nothing : pills(state, t)}</div></div>
    ${loading ? placeholder(state.reserve_note === true, state.reserve_mode_line === true, false) : content(state, t)}
    <p class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">${state.announcement}</p>
  </section>`;
}
