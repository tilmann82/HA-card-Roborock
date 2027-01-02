import { afterEach, describe, expect, it, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import "./index";
import { hassForMode, withEntityState } from "./mode-fixtures";
import { RoborockCard } from "./roborock-card";
import { mountCard } from "./test-dom";
import { hassWithoutRoborock, hassWithRobert } from "./test-fixtures";

/*
 * Increment 20a (v0.4.3, ADR 0009 decisions 2 and 3): the card side of `show_job_mode` and the role mop_mode.
 * - `getStubConfig` always contains `show_job_mode: true` (new cards start with the row on);
 * - `setConfig` reports an invalid `show_job_mode` in the language of `hass` (page language, then German);
 * - the card re-renders when only the state of the mop_mode select changes, registered or by override.
 */

const MODE_SELECT = "select.robert_mop_mode";
const newCard = () => document.createElement("roborock-card") as RoborockCard;
const config = (options: Record<string, unknown>) => ({
  type: "custom:roborock-card",
  entity: "vacuum.robert",
  ...options,
});

const mounted: HTMLElement[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
  document.documentElement.removeAttribute("lang");
});

describe("roborock-card getStubConfig: show_job_mode (AC-308)", () => {
  it("AC-308: turns the job mode row on for a new card with a found vacuum", () => {
    expect(RoborockCard.getStubConfig(hassWithRobert())).toMatchObject({ show_job_mode: true });
  });

  it("AC-308: turns the job mode row on when no Roborock vacuum exists", () => {
    expect(RoborockCard.getStubConfig(hassWithoutRoborock())).toMatchObject({
      show_job_mode: true,
    });
  });

  it("AC-308: turns the job mode row on while hass is not yet available", () => {
    expect(RoborockCard.getStubConfig(undefined)).toMatchObject({ show_job_mode: true });
  });

  it("AC-308: returns a configuration the card accepts without further input", () => {
    const stub = { type: "custom:roborock-card", ...RoborockCard.getStubConfig(hassWithRobert()) };
    expect(() => newCard().setConfig(stub)).not.toThrow();
  });
});

describe("roborock-card setConfig: show_job_mode (AC-312, AC-313)", () => {
  it("AC-312: accepts a configuration without the option", () => {
    expect(() => newCard().setConfig(config({}))).not.toThrow();
  });

  it("AC-313: throws the German message for hass language de", () => {
    const card = newCard();
    card.hass = { ...hassWithRobert(), language: "de" };
    expect(() => card.setConfig(config({ show_job_mode: "ja" }))).toThrow(
      `Ungültiger Wert für 'show_job_mode': "ja". Gültig: true, false`,
    );
  });

  it("AC-313: throws the English message for hass language en", () => {
    const card = newCard();
    card.hass = { ...hassWithRobert(), language: "en" };
    expect(() => card.setConfig(config({ show_job_mode: "yes" }))).toThrow(
      `Invalid value for 'show_job_mode': "yes". Valid: true, false`,
    );
  });

  it("AC-313: uses the page language when setConfig runs before hass exists", () => {
    document.documentElement.lang = "en";
    expect(() => newCard().setConfig(config({ show_job_mode: "yes" }))).toThrow(
      `Invalid value for 'show_job_mode': "yes". Valid: true, false`,
    );
  });

  it("AC-313: uses German without any language", () => {
    expect(() => newCard().setConfig(config({ show_job_mode: "ja" }))).toThrow(
      `Ungültiger Wert für 'show_job_mode': "ja". Gültig: true, false`,
    );
  });
});

/** hassForMode plus a mop mode select; `registered` false leaves it out of the entity registry. */
function hassWithMopMode(registered: boolean): ControlsHass {
  const hass = hassForMode({ helper: "vac_and_mop" });
  return {
    ...hass,
    states: {
      ...hass.states,
      [MODE_SELECT]: {
        entity_id: MODE_SELECT,
        state: "standard",
        attributes: { options: ["standard", "deep", "deep_plus"] },
      },
    },
    entities: {
      ...hass.entities,
      ...(registered
        ? {
            [MODE_SELECT]: {
              entity_id: MODE_SELECT,
              platform: "roborock",
              device_id: "dev_robert",
              translation_key: "mop_mode",
            },
          }
        : {}),
    },
  };
}

describe("roborock-card shouldUpdate: mop_mode (AC-305)", () => {
  async function renderCountAfterChange(
    registered: boolean,
    entities: Record<string, string> | undefined,
  ): Promise<number> {
    const hass = hassWithMopMode(registered);
    const { card, update } = await mountCard(hass, entities ? { entities } : {});
    mounted.push(card);
    const render = vi.spyOn(card as unknown as { render: () => unknown }, "render");
    await update(withEntityState(hass, MODE_SELECT, "deep"));
    return render.mock.calls.length;
  }

  it("AC-305: renders again when only the state of the detected mop mode select changes", async () => {
    expect(await renderCountAfterChange(true, undefined)).toBeGreaterThan(0);
  });

  it("AC-305: renders again when only the state of an overridden mop mode select changes", async () => {
    expect(await renderCountAfterChange(true, { mop_mode: MODE_SELECT })).toBeGreaterThan(0);
  });

  it("AC-305: renders again for an overridden mop mode select without a registry entry", async () => {
    expect(await renderCountAfterChange(false, { mop_mode: MODE_SELECT })).toBeGreaterThan(0);
  });

  it("AC-305: does not render for a change of an unrelated entity", async () => {
    const hass = hassWithMopMode(true);
    const { card, update } = await mountCard(hass);
    mounted.push(card);
    const render = vi.spyOn(card as unknown as { render: () => unknown }, "render");
    await update({
      ...hass,
      states: {
        ...hass.states,
        "sensor.unrelated": { entity_id: "sensor.unrelated", state: "1", attributes: {} },
      },
    });
    expect(render).not.toHaveBeenCalled();
  });
});
