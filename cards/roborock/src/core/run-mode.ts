import { labelOf, MOP_MODE_LABELS } from "./strengths";

/** Raw option values of the run; each null when unknown (ADR 0009). */
export interface RunMode {
  mode: string | null;
  fan: string | null;
  mop_mode: string | null;
  mop_intensity: string | null;
}

export interface ModeLine {
  text: string;
  spoken: string;
}

const SPOKEN = {
  de: {
    mode: "Reinigungsmodus",
    fan: "Saugstärke",
    mop_mode: "Wisch-Modus",
    mop_intensity: "Wisch-Intensität",
  },
  en: {
    mode: "Cleaning mode",
    fan: "Suction",
    mop_mode: "Mop mode",
    mop_intensity: "Mop intensity",
  },
} as const;

const PREFIX = { de: { fan: "Saugstärke", mop: "Wischen" }, en: { fan: "Suction", mop: "Mop" } };

/** Modes that set the strengths themselves show no parts (AC-290). */
const NAME_ONLY_MODES: readonly string[] = ["custom", "smart_mode"];

/**
 * The run mode line under the status (AC-288 to AC-291): mode, suction and mop parts, each only
 * when determinable and relevant for the mode. Null when nothing can be determined.
 */
export function runModeLine(
  mode: RunMode,
  modeLabel: string | null,
  language: string | undefined,
): ModeLine | null {
  const lang = language === undefined || language.toLowerCase().startsWith("de") ? "de" : "en";
  const spoken = SPOKEN[lang];
  const prefix = PREFIX[lang];
  const nameOnly = mode.mode !== null && NAME_ONLY_MODES.includes(mode.mode);
  const showFan = !nameOnly && mode.mode !== "mop";
  const showMop = !nameOnly && mode.mode !== "vacuum";

  const fan = showFan && mode.fan !== null ? labelOf(mode.fan, language) : null;
  const mopMode =
    showMop && mode.mop_mode !== null ? labelOf(mode.mop_mode, language, MOP_MODE_LABELS) : null;
  const mopIntensity =
    showMop && mode.mop_intensity !== null ? labelOf(mode.mop_intensity, language) : null;
  const modeName = modeLabel ?? (mode.mode === null ? null : labelOf(mode.mode, language));

  const mopParts = [mopMode, mopIntensity].filter((part): part is string => part !== null);
  const text = [
    modeName,
    fan === null ? null : `${prefix.fan} ${fan}`,
    mopParts.length === 0 ? null : `${prefix.mop} ${mopParts.join(", ")}`,
  ].filter((part): part is string => part !== null);
  if (text.length === 0) return null;

  const spokenParts = [
    modeName === null ? null : `${spoken.mode}: ${modeName}`,
    fan === null ? null : `${spoken.fan}: ${fan}`,
    mopMode === null ? null : `${spoken.mop_mode}: ${mopMode}`,
    mopIntensity === null ? null : `${spoken.mop_intensity}: ${mopIntensity}`,
  ].filter((part): part is string => part !== null);

  return { text: text.join(" · "), spoken: spokenParts.join(", ") };
}

/** Whether the line can appear at all: at least one source entity exists (reserve_mode_line). */
export function expectsModeLine(sources: {
  mode: boolean;
  fan_speed: boolean;
  mop_mode: boolean;
  mop_intensity: boolean;
}): boolean {
  return sources.mode || sources.fan_speed || sources.mop_mode || sources.mop_intensity;
}
