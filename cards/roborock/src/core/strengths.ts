import { type DefaultModeInput, type ModeEntity, resolveDefaultMode } from "./default-mode";

/** Device options that are no real strength: they never get a segment (AC-220). */
export const PSEUDO_STRENGTH_OPTIONS: readonly string[] = ["off", "smart_mode", "custom"];

export interface StrengthChoice {
  /** Real options in device order. */
  options: { value: string; label: string }[];
  /** Value of the checked segment; null when the current value has no segment. */
  selected: string | null;
  /** Label of a current value without segment; null otherwise. */
  outside: string | null;
}

interface StrengthInput {
  options: readonly string[];
  value: string | null;
}

const LABELS = {
  de: {
    quiet: "Leise",
    balanced: "Ausgewogen",
    turbo: "Turbo",
    max: "Max",
    max_plus: "Max+",
    mild: "Mild",
    standard: "Standard",
    intense: "Intensiv",
    extreme: "Extrem",
    off: "Aus",
    smart_mode: "Smart",
    custom: "Benutzerdefiniert",
  },
  en: {
    quiet: "Quiet",
    balanced: "Balanced",
    turbo: "Turbo",
    max: "Max",
    max_plus: "Max+",
    mild: "Mild",
    standard: "Standard",
    intense: "Intense",
    extreme: "Extreme",
    off: "Off",
    smart_mode: "Smart",
    custom: "Custom",
  },
} as const satisfies Record<string, Record<string, string>>;

/** Labels of the mop mode options (ADR 0009). */
export const MOP_MODE_LABELS = {
  de: {
    standard: "Standard",
    deep: "Tief",
    deep_plus: "Tief+",
    fast: "Schnell",
    smart_mode: "Smart",
    custom: "Benutzerdefiniert",
  },
  en: {
    standard: "Standard",
    deep: "Deep",
    deep_plus: "Deep+",
    fast: "Fast",
    smart_mode: "Smart",
    custom: "Custom",
  },
} as const satisfies Record<string, Record<string, string>>;

type LabelTable = Readonly<Record<"de" | "en", Readonly<Record<string, string>>>>;

/** Label of an option value; unknown values appear as readable raw value. */
export function labelOf(
  value: string,
  language: string | undefined,
  table: LabelTable = LABELS,
): string {
  const isGerman = language === undefined || language.toLowerCase().startsWith("de");
  const known = isGerman ? table.de : table.en;
  const label = known[value];
  if (label !== undefined) return label;
  const words = value.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function buildChoice(input: StrengthInput, language: string | undefined): StrengthChoice | null {
  const real = input.options.filter((option) => !PSEUDO_STRENGTH_OPTIONS.includes(option));
  if (real.length === 0) return null;
  const value = input.value === "" ? null : input.value;
  const selected = value !== null && real.includes(value) ? value : null;
  return {
    options: real.map((option) => ({ value: option, label: labelOf(option, language) })),
    selected,
    outside: value !== null && selected === null ? labelOf(value, language) : null,
  };
}

/** Segments for the fan speed (AC-194, AC-220); null when no real option exists. */
export function buildFanSpeedChoice(
  input: StrengthInput,
  language: string | undefined,
): StrengthChoice | null {
  return buildChoice(input, language);
}

/** Segments for the mop intensity (AC-196, AC-220); null when no real option exists. */
export function buildMopIntensityChoice(
  input: StrengthInput,
  language: string | undefined,
): StrengthChoice | null {
  return buildChoice(input, language);
}

const usableState = (entity: ModeEntity | null): string | null =>
  entity === null || entity.state === "unavailable" || entity.state === "unknown"
    ? null
    : entity.state;

/**
 * The cleaning mode that governs the visible strengths (AC-206, AC-207): the select while the
 * robot runs, otherwise the valid default (helper), otherwise the select. Null when unusable.
 */
export function governingMode(
  input: DefaultModeInput & { vacuum_state: string | null },
): string | null {
  const running = ["cleaning", "paused", "returning"].includes(input.vacuum_state ?? "");
  if (!running) {
    const resolved = resolveDefaultMode(input);
    if (resolved.kind === "ready") return resolved.mode;
  }
  return usableState(input.select);
}

/** Which selections the mode shows (AC-206, AC-207); everything for unknown modes. */
export function visibleStrengths(mode: string | null): { fan: boolean; mop: boolean } {
  if (mode === "vacuum") return { fan: true, mop: false };
  if (mode === "mop") return { fan: false, mop: true };
  return { fan: true, mop: true };
}

/** A run is under way: the vacuum says so, or the card expects its own start (AC-228). */
export function inRun(input: { vacuum_state: string | null; start_expected: boolean }): boolean {
  return (
    input.start_expected || ["cleaning", "paused", "returning"].includes(input.vacuum_state ?? "")
  );
}

export type StrengthLock = "mode" | "unavailable" | "run";

/** The reason a strength choice is locked; precedence mode, unavailable, run (AC-229). */
export function strengthLock(input: {
  unavailable: boolean;
  mode_locked: boolean;
  in_run: boolean;
}): StrengthLock | null {
  if (input.mode_locked) return "mode";
  if (input.unavailable) return "unavailable";
  return input.in_run ? "run" : null;
}

/** custom and smart_mode set the strengths themselves (AC-219). */
export function lockedByMode(mode: string | null): boolean {
  return mode === "custom" || mode === "smart_mode";
}
