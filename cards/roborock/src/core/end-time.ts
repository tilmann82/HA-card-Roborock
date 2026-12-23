import { fill, translator } from "../i18n";
import type { HassLocale } from "../types";

/** ISO 8601 timestamp with a time zone designator (Z or ±hh:mm), as HA reports timestamp sensors. */
const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Valid end time (epoch seconds) of the finished run, or null (AC-157, AC-159, AC-160).
 * `startedAt` is the run start in epoch seconds (`RunView.started_at`). The phase is checked by the caller.
 */
export function endTimeOf(
  state: string | undefined | null,
  startedAt: number | null,
): number | null {
  if (startedAt === null || state === undefined || state === null) return null;
  const text = state.trim();
  if (!ISO_WITH_ZONE.test(text)) return null;
  const end = Date.parse(text) / 1000;
  return Number.isNaN(end) || end < startedAt ? null : end;
}

export interface EndTimeFormatContext {
  locale: HassLocale;
  /** `hass.config.time_zone`, used when `locale.time_zone` is "server". */
  serverTimeZone?: string;
  /** Current time in epoch seconds; decides whether the year is shown. */
  now: number;
}

/** "Beendet am 23.12. um 19:42" / "Ended on 12/23 at 7:42 PM" (AC-158 text, part of 14l). */
export function formatEndTime(end: number, context: EndTimeFormatContext): string {
  const { locale, serverTimeZone, now } = context;
  const appLanguage = locale.language.toLowerCase().startsWith("de") ? "de" : "en";
  const { language, timeZone } = usableIntlSettings(
    locale.language,
    appLanguage,
    locale.time_zone === "local" ? undefined : serverTimeZone,
  );
  const format = (options: Intl.DateTimeFormatOptions, seconds: number): string =>
    new Intl.DateTimeFormat(language, { ...options, timeZone }).format(seconds * 1000);
  const year = (seconds: number): string => format({ year: "numeric" }, seconds);
  const date = format(
    {
      day: "2-digit",
      month: "2-digit",
      ...(year(end) === year(now) ? {} : { year: "numeric" }),
    },
    end,
  );
  // Only "12" and "24" force the clock; "language" and "system" keep the locale default.
  const clock: Intl.DateTimeFormatOptions =
    locale.time_format === "12"
      ? { hour12: true }
      : locale.time_format === "24"
        ? { hourCycle: "h23" }
        : {};
  const time = format(
    { hour: locale.time_format === "24" ? "2-digit" : "numeric", minute: "2-digit", ...clock },
    end,
  );
  return fill(translator(language)("ended_at"), { date, time });
}

/** Falls back to the app language and the browser time zone when Intl rejects the HA values. */
function usableIntlSettings(
  language: string,
  appLanguage: string,
  timeZone: string | undefined,
): { language: string; timeZone: string | undefined } {
  const attempt = (lang: string, zone: string | undefined): boolean => {
    try {
      new Intl.DateTimeFormat(lang, { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  };
  return {
    language: attempt(language, undefined) ? language : appLanguage,
    timeZone: attempt(appLanguage, timeZone) ? timeZone : undefined,
  };
}
