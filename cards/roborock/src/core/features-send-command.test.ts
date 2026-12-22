import { describe, expect, it } from "vitest";
import { parseFeatures } from "./features";

describe("parseFeatures: SEND_COMMAND flag (AC-35)", () => {
  it("AC-35: is set for the real robot's supported_features 30524", () => {
    expect(parseFeatures(30524).send_command).toBe(true);
  });

  it("AC-35: is set for the bare flag 256", () => {
    expect(parseFeatures(256).send_command).toBe(true);
  });

  it("AC-35: is not set when only the bit 256 is cleared from 30524", () => {
    expect(parseFeatures(30524 & ~256).send_command).toBe(false);
  });

  it("AC-35: is not set without the attribute", () => {
    expect(parseFeatures(undefined).send_command).toBe(false);
  });
});
