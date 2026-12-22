/** State and options of a select-like entity; the core knows nothing about hass types. */
export interface ModeEntity {
  state: string;
  options: readonly string[];
}

export interface DefaultModeInput {
  /** Config `cleaning_mode_helper` is set. */
  helper_configured: boolean;
  /** The helper entity (input_select); null when it does not exist. */
  helper: ModeEntity | null;
  /** The select of the role `cleaning_mode`; null when the role is not found. */
  select: ModeEntity | null;
}

export type DefaultMode =
  /** No helper configured (AC-115): no mode change, no picker. */
  | { kind: "none" }
  /** Helper configured but missing, `unavailable` or `unknown` (AC-115): start without mode change. */
  | { kind: "fallback" }
  /** Start must not happen (AC-114). `value` is the helper value for the message. */
  | { kind: "blocked"; reason: "select_unavailable" | "value_invalid"; value: string }
  /** Valid default M; `set_needed` is false when the select already shows M (AC-113). */
  | { kind: "ready"; mode: string; set_needed: boolean };

export interface ModePicker {
  /**
   * hidden: no helper configured (AC-115). unavailable: helper missing/unavailable/unknown, shows the
   * notice. empty: no helper option is a select option. ready: picker with options.
   */
  kind: "hidden" | "unavailable" | "empty" | "ready";
  /** Helper state; null for hidden/unavailable. */
  value: string | null;
  /** Helper options that are also select options, in helper order (AC-121). */
  options: string[];
  /** False when the helper value is not an option of the select (warning, start blocked). */
  value_valid: boolean;
}

/** The entity itself, or null when it is missing, `unavailable` or `unknown`. */
const usable = (entity: ModeEntity | null): ModeEntity | null =>
  entity !== null && entity.state !== "unavailable" && entity.state !== "unknown" ? entity : null;

export function resolveDefaultMode(input: DefaultModeInput): DefaultMode {
  if (!input.helper_configured) return { kind: "none" };
  const helper = usable(input.helper);
  if (helper === null) return { kind: "fallback" };
  const mode = helper.state;
  const select = usable(input.select);
  if (select === null) return { kind: "blocked", reason: "select_unavailable", value: mode };
  if (!select.options.includes(mode)) {
    return { kind: "blocked", reason: "value_invalid", value: mode };
  }
  return { kind: "ready", mode, set_needed: select.state !== mode };
}

export function buildModePicker(input: DefaultModeInput): ModePicker {
  if (!input.helper_configured) {
    return { kind: "hidden", value: null, options: [], value_valid: false };
  }
  const helper = usable(input.helper);
  if (helper === null) return { kind: "unavailable", value: null, options: [], value_valid: false };
  const available = input.select?.options ?? [];
  const options = helper.options.filter((option) => available.includes(option));
  return {
    kind: options.length === 0 ? "empty" : "ready",
    value: helper.state,
    options,
    value_valid: available.includes(helper.state),
  };
}
