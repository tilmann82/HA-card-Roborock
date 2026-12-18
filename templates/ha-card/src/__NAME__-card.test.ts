import { beforeEach, describe, expect, it, vi } from "vitest";
import "./index";
import type { __CLASS__Card } from "./__NAME__-card";
import type { Hass, HassEntity } from "./types";

const hassWith = (state: string, unit = "°C"): Hass => ({
  states: {
    "sensor.temp": {
      entity_id: "sensor.temp",
      state,
      attributes: { friendly_name: "Wohnzimmer", unit_of_measurement: unit },
    },
  },
});

async function mount(config: unknown, hass?: Hass): Promise<__CLASS__Card> {
  const card = document.createElement("__NAME__-card") as __CLASS__Card;
  card.setConfig(config);
  if (hass) card.hass = hass;
  document.body.append(card);
  await card.updateComplete;
  return card;
}

const text = (card: __CLASS__Card) => card.shadowRoot?.textContent?.replace(/\s+/g, " ").trim();

describe("__NAME__-card", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("AC-1: shows entity name, state and unit", async () => {
    const card = await mount({ entity: "sensor.temp" }, hassWith("21.5"));
    expect(text(card)).toContain("Wohnzimmer");
    expect(text(card)).toContain("21.5");
    expect(text(card)).toContain("°C");
  });

  it("AC-2: shows a fallback when the entity is unavailable or missing", async () => {
    const unavailable = await mount({ entity: "sensor.temp" }, hassWith("unavailable"));
    expect(text(unavailable)).toContain("nicht verfügbar");

    const missing = await mount({ entity: "sensor.gibt_es_nicht" }, hassWith("1"));
    expect(text(missing)).toContain("nicht verfügbar");
  });

  it("AC-3: rejects a configuration without entity with a helpful message", () => {
    const card = document.createElement("__NAME__-card") as __CLASS__Card;
    expect(() => card.setConfig({ type: "custom:__NAME__-card" })).toThrow(/Entität/);
  });

  it("AC-4: prefers the configured name over the friendly name", async () => {
    const card = await mount({ entity: "sensor.temp", name: "Mein Titel" }, hassWith("20"));
    expect(text(card)).toContain("Mein Titel");
  });

  it("registers itself in window.customCards for the card picker", () => {
    expect(window.customCards?.some((c) => c.type === "__NAME__-card")).toBe(true);
  });

  it("updates when hass changes", async () => {
    const card = await mount({ entity: "sensor.temp" }, hassWith("20"));
    card.hass = hassWith("23");
    await card.updateComplete;
    expect(text(card)).toContain("23");
  });

  describe("AC-42: renders only when its own entity or configuration changes", () => {
    const other = (state: string): HassEntity => ({
      entity_id: "sensor.other",
      state,
      attributes: {},
    });

    const hassWithOther = (own: HassEntity, otherState: string): Hass => ({
      states: { "sensor.temp": own, "sensor.other": other(otherState) },
    });

    const spyOnRender = (card: __CLASS__Card) =>
      vi.spyOn(card as unknown as { render: () => unknown }, "render");

    it("AC-42: does not render again when only a foreign entity changes", async () => {
      const own = hassWith("20").states["sensor.temp"] as HassEntity;
      const card = await mount({ entity: "sensor.temp" }, hassWithOther(own, "1"));
      const render = spyOnRender(card);

      card.hass = hassWithOther(own, "2");
      await card.updateComplete;

      expect(render).not.toHaveBeenCalled();
    });

    it("AC-42: renders again and shows the new state when its own entity changes", async () => {
      const own = hassWith("20").states["sensor.temp"] as HassEntity;
      const card = await mount({ entity: "sensor.temp" }, hassWithOther(own, "1"));
      const render = spyOnRender(card);

      card.hass = hassWithOther(hassWith("23").states["sensor.temp"] as HassEntity, "1");
      await card.updateComplete;

      expect(render).toHaveBeenCalled();
      expect(text(card)).toContain("23");
    });

    it("AC-42: renders again and shows the new title when the configuration changes", async () => {
      const own = hassWith("20").states["sensor.temp"] as HassEntity;
      const card = await mount({ entity: "sensor.temp" }, hassWithOther(own, "1"));

      card.setConfig({ entity: "sensor.temp", name: "Neuer Titel" });
      await card.updateComplete;

      expect(text(card)).toContain("Neuer Titel");
    });

    it("AC-42: renders again when its entity appears in a later hass", async () => {
      const card = await mount({ entity: "sensor.temp" }, { states: {} });
      expect(text(card)).toContain("nicht verfügbar");

      card.hass = hassWith("21");
      await card.updateComplete;

      expect(text(card)).toContain("21");
    });
  });
});
