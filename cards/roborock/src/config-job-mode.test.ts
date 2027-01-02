import { afterEach, describe, expect, it } from "vitest";
import { validateConfig } from "./config";

/*
 * Increment 20a (v0.4.3, ADR 0009 decision 2 and 3): option `show_job_mode` and the domain check of
 * `entities.mop_mode`. Contract used here:
 * - `validateConfig(config, language?)`: missing or cleared `show_job_mode` is normalized to `false` (OP-6 C);
 *   the language is `hass.language`; without it `document.documentElement.lang`, otherwise German.
 * - a non-boolean value throws, naming option, wrong value and valid values, in German or English.
 */

const base = { type: "custom:roborock-card", entity: "vacuum.robert" };
const withOptions = (options: Record<string, unknown>) => ({ ...base, ...options });

const messageOf = (config: unknown, language?: string): string => {
  try {
    validateConfig(config, language);
  } catch (error) {
    return (error as Error).message;
  }
  return "";
};

afterEach(() => {
  document.documentElement.removeAttribute("lang");
});

describe("validateConfig: show_job_mode defaults (AC-312)", () => {
  it("AC-312: turns the option off when a v0.4.2 configuration does not have it", () => {
    expect(validateConfig(base).show_job_mode).toBe(false);
  });

  it("AC-312: accepts a v0.4.2 configuration with all its other options without an error", () => {
    const old = withOptions({
      name: "Robert",
      areas: { map: true, job: true, controls: false, dock: true },
      layout: "map_left",
      column_ratio: "3-2",
      map_height_follows_width: true,
      map_max_height: 600,
      entities: { battery: "sensor.robert_battery" },
    });
    expect(messageOf(old)).toBe("");
  });

  it("AC-312: keeps the other options unchanged next to the new default", () => {
    const config = validateConfig(withOptions({ layout: "stacked", name: "Robert" }));
    expect([config.layout, config.name]).toEqual(["stacked", "Robert"]);
  });

  it("AC-312: does not rewrite the configuration object it received", () => {
    const input = withOptions({ layout: "stacked" });
    validateConfig(input);
    expect(input).toEqual({ ...base, layout: "stacked" });
  });

  it("AC-312: treats a cleared (undefined) option as off", () => {
    expect(validateConfig(withOptions({ show_job_mode: undefined })).show_job_mode).toBe(false);
  });

  it("AC-312: treats an empty text option as off", () => {
    expect(validateConfig(withOptions({ show_job_mode: "" })).show_job_mode).toBe(false);
  });
});

describe("validateConfig: show_job_mode values (AC-313)", () => {
  it("AC-313: keeps true", () => {
    expect(validateConfig(withOptions({ show_job_mode: true })).show_job_mode).toBe(true);
  });

  it("AC-313: keeps false", () => {
    expect(validateConfig(withOptions({ show_job_mode: false })).show_job_mode).toBe(false);
  });

  it("AC-313: does not list show_job_mode as an unknown option", () => {
    expect(messageOf(withOptions({ show_job_mode: true }))).toBe("");
  });

  it("AC-313: names option, wrong value and valid values in German for hass language de", () => {
    expect(messageOf(withOptions({ show_job_mode: "ja" }), "de")).toBe(
      `Ungültiger Wert für 'show_job_mode': "ja". Gültig: true, false`,
    );
  });

  it("AC-313: names option, wrong value and valid values in English for hass language en", () => {
    expect(messageOf(withOptions({ show_job_mode: "yes" }), "en")).toBe(
      `Invalid value for 'show_job_mode': "yes". Valid: true, false`,
    );
  });

  it("AC-313: reports a number as invalid and names it", () => {
    expect(messageOf(withOptions({ show_job_mode: 5 }), "en")).toMatch(
      /^Invalid value for 'show_job_mode': .*5.*\. Valid: true, false$/,
    );
  });

  it("AC-313: falls back to the page language when no hass language is known", () => {
    document.documentElement.lang = "en";
    expect(messageOf(withOptions({ show_job_mode: "yes" }))).toBe(
      `Invalid value for 'show_job_mode': "yes". Valid: true, false`,
    );
  });

  it("AC-313: prefers the hass language over the page language", () => {
    document.documentElement.lang = "en";
    expect(messageOf(withOptions({ show_job_mode: "ja" }), "de")).toBe(
      `Ungültiger Wert für 'show_job_mode': "ja". Gültig: true, false`,
    );
  });

  it("AC-313: uses German when neither hass nor the page gives a language", () => {
    expect(messageOf(withOptions({ show_job_mode: "ja" }))).toBe(
      `Ungültiger Wert für 'show_job_mode': "ja". Gültig: true, false`,
    );
  });
});

describe("validateConfig: entities.mop_mode domain (AC-305)", () => {
  it("AC-305: rejects an override that is not a select, naming field and expected type", () => {
    expect(messageOf(withOptions({ entities: { mop_mode: "sensor.robert_mop" } }))).toBe(
      "'entities.mop_mode' muss eine Entität vom Typ select sein, gefunden: sensor.robert_mop",
    );
  });

  it("AC-305: accepts an override of the domain select", () => {
    expect(
      validateConfig(withOptions({ entities: { mop_mode: "select.my_mode" } })).entities,
    ).toEqual({ mop_mode: "select.my_mode" });
  });

  it("AC-305: still accepts a cleared override", () => {
    expect(validateConfig(withOptions({ entities: { mop_mode: "" } })).entities).toEqual({});
  });
});
