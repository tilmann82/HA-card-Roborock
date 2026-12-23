import { describe, expect, it } from "vitest";
import { endTimeOf, formatEndTime } from "./end-time";

const sec = (iso: string): number => Date.parse(iso) / 1000;
const START = sec("2026-12-23T18:33:30Z");

describe("endTimeOf (AC-159, AC-160)", () => {
  it("AC-159: returns the end time as epoch seconds when it is after the run start", () => {
    expect(endTimeOf("2026-12-23T18:42:00+00:00", START)).toBe(sec("2026-12-23T18:42:00Z"));
  });

  it("AC-159: accepts a Z suffix", () => {
    expect(endTimeOf("2026-12-23T18:42:00Z", START)).toBe(sec("2026-12-23T18:42:00Z"));
  });

  it("AC-159: honours a positive UTC offset", () => {
    expect(endTimeOf("2026-12-23T19:42:00+01:00", START)).toBe(sec("2026-12-23T18:42:00Z"));
  });

  it("AC-159: compares across offsets (19:00+01:00 is before 18:33:30Z start)", () => {
    expect(endTimeOf("2026-12-23T19:00:00+01:00", START)).toBeNull();
  });

  it("AC-159: returns null when the end time is earlier than the run start", () => {
    expect(endTimeOf("2026-12-23T18:28:00+00:00", START)).toBeNull();
  });

  it("AC-159: accepts an end time equal to the run start (no tolerance)", () => {
    expect(endTimeOf("2026-12-23T18:33:30Z", START)).toBe(START);
  });

  it("AC-159: rejects an end time one second before the run start", () => {
    expect(endTimeOf("2026-12-23T18:33:29Z", START)).toBeNull();
  });

  it("AC-159: returns null when the run start is unknown", () => {
    expect(endTimeOf("2026-12-23T18:42:00Z", null)).toBeNull();
  });

  it("AC-160: returns null for a missing entity", () => {
    expect(endTimeOf(undefined, START)).toBeNull();
  });

  it.each(["unavailable", "unknown", "", "   ", "yesterday evening"])(
    "AC-160: returns null for the state %j",
    (state) => {
      expect(endTimeOf(state, START)).toBeNull();
    },
  );

  it("AC-160: returns null for a timestamp without time zone", () => {
    expect(endTimeOf("2026-12-23T19:42:00", START)).toBeNull();
  });

  it("AC-160: returns null for a date without time", () => {
    expect(endTimeOf("2026-12-23", START)).toBeNull();
  });
});

const BERLIN_DE = {
  locale: { language: "de", time_format: "24" as const, time_zone: "server" as const },
  serverTimeZone: "Europe/Berlin",
  now: sec("2026-12-23T20:00:00Z"),
};

describe("formatEndTime", () => {
  it("AC-158: formats German text with day, month and 24 h time in the server time zone", () => {
    expect(formatEndTime(sec("2026-12-23T18:42:00Z"), BERLIN_DE)).toBe(
      "Beendet am 23.12. um 19:42",
    );
  });

  it("AC-158: applies summer time (UTC+2)", () => {
    const context = { ...BERLIN_DE, now: sec("2026-07-01T20:00:00Z") };
    expect(formatEndTime(sec("2026-07-01T17:42:00Z"), context)).toBe("Beendet am 01.07. um 19:42");
  });

  it("AC-158: moves to the next day when the time zone crosses midnight", () => {
    expect(formatEndTime(sec("2026-12-23T23:30:00Z"), BERLIN_DE)).toBe(
      "Beendet am 24.12. um 00:30",
    );
  });

  it("AC-158: shows the year when it differs from the current year", () => {
    expect(formatEndTime(sec("2025-12-23T18:42:00Z"), BERLIN_DE)).toBe(
      "Beendet am 23.12.2025 um 19:42",
    );
  });

  it("AC-158: compares the year in the display time zone, not in UTC", () => {
    const context = { ...BERLIN_DE, now: sec("2026-12-31T23:40:00Z") };
    expect(formatEndTime(sec("2026-12-31T23:30:00Z"), context)).toBe("Beendet am 01.01. um 00:30");
  });

  it("AC-158: formats English text with the 24 h profile setting", () => {
    const context = {
      ...BERLIN_DE,
      locale: { language: "en", time_format: "24" as const, time_zone: "server" as const },
    };
    expect(formatEndTime(sec("2026-12-23T18:42:00Z"), context)).toBe("Ended on 12/23 at 19:42");
  });

  it("AC-158: formats English text with the 12 h profile setting", () => {
    const context = {
      ...BERLIN_DE,
      locale: { language: "en", time_format: "12" as const, time_zone: "server" as const },
    };
    expect(formatEndTime(sec("2026-12-23T18:42:00Z"), context)).toMatch(
      /^Ended on 12\/23 at 7:42[\s ]PM$/,
    );
  });

  it("AC-158: uses the server time zone of the HA profile, not UTC", () => {
    const context = { ...BERLIN_DE, serverTimeZone: "America/New_York" };
    expect(formatEndTime(sec("2026-12-23T18:42:00Z"), context)).toBe("Beendet am 23.12. um 13:42");
  });
});

const END = sec("2026-12-23T18:42:00Z");
const withLocale = (locale: Record<string, string>, extra: Record<string, unknown> = {}) => ({
  ...BERLIN_DE,
  ...extra,
  locale: { time_zone: "server", ...locale } as never,
});

describe("formatEndTime: invalid input falls back instead of throwing", () => {
  it("AC-158: an invalid server time zone does not throw and still yields the German text", () => {
    const context = withLocale(
      { language: "de", time_format: "24" },
      { serverTimeZone: "Mars/Base" },
    );
    expect(formatEndTime(END, context)).toMatch(/^Beendet am \d\d\.\d\d\. um \d\d:\d\d$/);
  });

  it("AC-158: an invalid language tag does not throw and falls back to the app language (German)", () => {
    const context = withLocale({ language: "de_DE", time_format: "24" });
    expect(formatEndTime(END, context)).toBe("Beendet am 23.12. um 19:42");
  });
});

describe("formatEndTime: time_format language and system do not force 12/24 h", () => {
  it.each(["language", "system"])("AC-158: en with %s shows 12 h", (time_format) => {
    expect(formatEndTime(END, withLocale({ language: "en", time_format }))).toMatch(
      /^Ended on 12\/23 at 7:42[\s ]PM$/,
    );
  });

  it.each(["language", "system"])("AC-158: de with %s shows 24 h", (time_format) => {
    expect(formatEndTime(END, withLocale({ language: "de", time_format }))).toBe(
      "Beendet am 23.12. um 19:42",
    );
  });

  it("AC-158: de with 12 forces 12 h", () => {
    expect(formatEndTime(END, withLocale({ language: "de", time_format: "12" }))).toMatch(
      /^Beendet am 23\.12\. um 7:42[\s ]PM$/i,
    );
  });
});

describe("formatEndTime: time_zone local", () => {
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // A server zone that certainly differs from the browser zone.
  const otherZone =
    browserZone === "Pacific/Kiritimati" ? "Pacific/Pago_Pago" : "Pacific/Kiritimati";
  const hhmm = (zone?: string): string =>
    new Intl.DateTimeFormat("de", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      ...(zone ? { timeZone: zone } : {}),
    }).format(new Date(END * 1000));

  it("AC-158: uses the browser time zone, not serverTimeZone", () => {
    const context = withLocale(
      { language: "de", time_format: "24", time_zone: "local" },
      { serverTimeZone: otherZone },
    );
    expect(formatEndTime(END, context)).toMatch(new RegExp(`um ${hhmm()}$`));
  });

  it("AC-158: server mode without serverTimeZone uses the browser time zone", () => {
    const context = withLocale(
      { language: "de", time_format: "24", time_zone: "server" },
      { serverTimeZone: undefined },
    );
    expect(formatEndTime(END, context)).toMatch(new RegExp(`um ${hhmm()}$`));
  });
});
