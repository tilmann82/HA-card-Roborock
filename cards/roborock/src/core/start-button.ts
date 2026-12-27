import type { TextKey } from "../i18n";

/** What the one start button says (AC-182, AC-187): all rooms, the n chosen rooms, or resume. */
export type StartLabel = { kind: "all" } | { kind: "selected"; n: number } | { kind: "resume" };

/** What a press does; null = nothing (locked). */
export type StartIntent = "whole_home" | "rooms" | "resume" | "plain" | null;

export interface StartButtonInput {
  /** Number of chosen rooms (0 without a loaded room list, AC-191). */
  selected: number;
  /** State of the vacuum entity; null while unknown. */
  state: string | null;
  /** The vacuum entity supports START. */
  start: boolean;
  /** A start waits for its effect (increment 16b). */
  waiting?: boolean;
  /** A sign of life showed the start is under way: locked with the hint "already triggered" (AC-242). */
  expected?: boolean;
  /** The label that applied when the start was triggered; kept while waiting (increment 16b). */
  frozen_label?: StartLabel | null;
}

export interface StartButtonModel {
  label: StartLabel;
  intent: StartIntent;
  /** Native `disabled` (only without a selection, AC-91). */
  disabled: boolean;
  /** `aria-disabled="true"`: focusable, a press sends nothing. */
  aria_disabled: boolean;
  hint: TextKey | null;
}

const OPEN: Pick<StartButtonModel, "disabled" | "aria_disabled" | "hint"> = {
  disabled: false,
  aria_disabled: false,
  hint: null,
};

/** The state matrix of the one start button (ADR 0006 X-1): selection x robot state. */
export function buildStartButton({
  selected,
  state,
  start,
  waiting,
  expected,
  frozen_label,
}: StartButtonInput): StartButtonModel {
  const current: StartLabel = selected > 0 ? { kind: "selected", n: selected } : { kind: "all" };
  // Unreachable robot and error outrank "already triggered" (AC-242): they fall through to the matrix.
  const outranks =
    state === null || state === "unavailable" || state === "unknown" || state === "error";
  if (expected === true && !outranks) {
    return {
      label: current,
      intent: null,
      disabled: false,
      aria_disabled: true,
      hint: "start_hint_already_started",
    };
  }
  if (waiting === true) {
    return {
      label: frozen_label ?? current,
      intent: null,
      disabled: false,
      aria_disabled: true,
      hint: null,
    };
  }
  const label = current;
  const without = selected === 0;
  const locked = (hint: TextKey): StartButtonModel => ({
    label,
    intent: null,
    disabled: false,
    aria_disabled: true,
    hint,
  });
  const off: StartButtonModel = { label, intent: null, ...OPEN, disabled: true };

  if (!start) return off;
  switch (state) {
    case "docked":
    case "idle":
      return { label, intent: without ? "whole_home" : "rooms", ...OPEN };
    case "paused":
      return {
        label: { kind: "resume" },
        intent: "resume",
        ...OPEN,
        hint: without ? null : "start_hint_paused_selection",
      };
    case "returning":
    case "error":
      if (without) return { label, intent: "plain", ...OPEN };
      return locked(state === "error" ? "rooms_block_error" : "rooms_block_running");
    case "cleaning":
      return without ? off : locked("rooms_block_running");
    default:
      return without ? off : locked("rooms_block_unreachable");
  }
}
