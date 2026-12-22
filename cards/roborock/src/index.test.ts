import { describe, expect, it } from "vitest";
import "./index";

describe("card picker registration", () => {
  const entries = () => (window.customCards ?? []).filter((c) => c.type === "roborock-card");

  it("AC-5: registers exactly one entry for roborock-card", () => {
    expect(entries()).toHaveLength(1);
  });

  it("AC-5: has a card name", () => {
    expect(entries()[0]?.name?.trim()).toBeTruthy();
  });

  it("AC-5: has a real description instead of the template placeholder", () => {
    const description = entries()[0]?.description ?? "";
    expect(description.trim()).not.toBe("");
    expect(description).not.toBe("Beschreibung der Karte");
  });

  it("AC-111: describes the card with the delivered scope only", () => {
    expect(entries()[0]?.description).toBe(
      "Status, Steuerung und Karte eines Roborock-Saugroboters",
    );
  });

  it("AC-5: enables the preview", () => {
    expect(entries()[0]?.preview).toBe(true);
  });
});
