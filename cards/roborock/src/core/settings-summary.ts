import type { ModePicker } from "./default-mode";
import type { RepeatCount } from "./room-selection";

/** What the header of the settings area says about the default mode (AC-129, AC-131). */
export type SettingsSummaryMode =
  /** No picker (no helper, or the helper is not available): only the repeats are named. */
  | { kind: "none" }
  | { kind: "mode"; label: string }
  /** The picker shows a problem (invalid value, no matching option, failed change). */
  | { kind: "check" };

export interface SettingsSummary {
  repeat: RepeatCount;
  mode: SettingsSummaryMode;
}

export interface SettingsSummaryInput {
  repeat: RepeatCount;
  picker: ModePicker;
  /** Localized option names; the raw option is the fallback. */
  labels: Readonly<Record<string, string>>;
  changeFailed: boolean;
}

function summaryMode({ picker, labels, changeFailed }: SettingsSummaryInput): SettingsSummaryMode {
  if (picker.kind === "hidden" || picker.kind === "unavailable") return { kind: "none" };
  if (changeFailed || picker.kind === "empty" || !picker.value_valid) return { kind: "check" };
  const value = picker.value ?? "";
  return { kind: "mode", label: labels[value] ?? value };
}

export function buildSettingsSummary(input: SettingsSummaryInput): SettingsSummary {
  return { repeat: input.repeat, mode: summaryMode(input) };
}
