import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { repeat } from "lit/directives/repeat.js";
import type { RoomRow, RowStatus, RunView } from "../core/run-reducer";
import { fill, type TextKey, type Translate } from "../i18n";
import {
  arrowIcon,
  checkIcon,
  circleCheckIcon,
  circleDotIcon,
  circleIcon,
  clockIcon,
  crossIcon,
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
}

const STATUS_TEXT: Record<RowStatus, TextKey> = {
  open: "job_status_open",
  running: "job_status_running",
  done: "job_status_done",
};

const STATUS_ICON: Record<RowStatus, () => TemplateResult> = {
  open: circleIcon,
  running: circleDotIcon,
  done: circleCheckIcon,
};

function row(item: RoomRow, hasPlan: boolean, total: number, t: Translate) {
  const status = t(STATUS_TEXT[item.status]);
  const label = hasPlan
    ? fill(t("job_item_label"), { room: item.name, status, pos: item.position, total })
    : fill(t("job_item_label_fallback"), { room: item.name, status });
  return html`<li class="job-row" data-status=${item.status} aria-label=${label}>
    <span class="job-row-name">${item.name}</span>
    <span class="job-row-status">${STATUS_ICON[item.status]()}<span class="job-row-word">${status}</span></span>
  </li>`;
}

const hint = (icon: TemplateResult, text: string) =>
  html`<p class="job-hint">${icon}<span>${text}</span></p>`;

function hints(state: RunListState, t: Translate) {
  const { view } = state;
  return html`${view.passing === null ? nothing : hint(arrowIcon(), fill(t("job_passing"), { room: view.passing }))}
    ${
      view.notice === "out_of_order" && view.current !== null
        ? hint(arrowIcon(), fill(t("job_out_of_order"), { room: view.current }))
        : nothing
    }
    ${view.notice === "order_unknown" ? hint(infoIcon(), t("job_order_unknown")) : nothing}
    ${state.history === "unavailable" ? hint(infoIcon(), t("job_done_unknown")) : nothing}`;
}

function summary(state: RunListState, t: Translate) {
  const { view } = state;
  return html`<div class="job-summary">
    ${view.current === null ? nothing : html`<p class="job-active">${circleDotIcon()}<span class="job-active-name">${view.current}</span></p>`}
    ${
      view.has_plan
        ? html`<p class="job-progress">${fill(t("job_progress"), { done: view.done_count, total: view.total })}</p>
          <div class="job-bar" aria-hidden="true"><div class="fill" style=${`--progress: ${view.total === 0 ? 0 : view.done_count / view.total}`}></div></div>`
        : nothing
    }
    ${
      view.next === null
        ? nothing
        : html`<p class="job-next"><span class="job-next-label">${t("job_next_label")}</span> <span class="job-next-name">${view.next}</span></p>`
    }
    ${hints(state, t)}
  </div>`;
}

const pill = (kind: string, icon: TemplateResult, text: string) =>
  html`<span class="job-pill" data-kind=${kind}>${icon}${text}</span>`;

function pills(state: RunListState, t: Translate) {
  const { phase } = state.view;
  return html`${phase === "completed" ? pill("done", checkIcon(), t("job_done_label")) : nothing}
    ${phase === "aborted" ? pill("aborted", crossIcon(), t("job_aborted_label")) : nothing}
    ${state.stale ? pill("stale", clockIcon(), t("job_stale")) : nothing}`;
}

const placeholder = () => html`<div class="job-skeleton" aria-hidden="true">
  <div class="skeleton job-skeleton-summary"></div>
  <div class="skeleton job-skeleton-row"></div>
  <div class="skeleton job-skeleton-row"></div>
  <div class="skeleton job-skeleton-row"></div>
</div>`;

function content(state: RunListState, t: Translate) {
  const { view } = state;
  return html`${summary(state, t)}
    <ol class="job-list" role="list" ?data-plan=${view.has_plan}>
      ${repeat(
        view.rows,
        (item) => `${item.segment_id ?? item.name}:${item.position}`,
        (item) => row(item, view.has_plan, view.total, t),
      )}
    </ol>`;
}

/**
 * The job area: the planned or visited rooms of the current or last run (AC-67 to AC-87). Not rendered
 * without a run, so that an idle card shows nothing (AC-81). One template for all states, so the
 * live region keeps its node (AC-87).
 */
export function renderRunList(state: RunListState, t: Translate) {
  const loading = state.history === "loading" && state.active;
  if (!loading && state.view.phase === "none") return nothing;
  const title = t("job_title");
  return html`<section class="job" role="region" aria-label=${title} aria-busy=${ifDefined(loading ? "true" : undefined)}>
    <div class="job-head"><h3 class="job-title">${title}</h3><div class="job-pills">${loading ? nothing : pills(state, t)}</div></div>
    ${loading ? placeholder() : content(state, t)}
    <p class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">${state.announcement}</p>
  </section>`;
}
