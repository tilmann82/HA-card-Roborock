import { describe, expect, it } from "vitest";
import "./index";
import { RoborockCard } from "./roborock-card";

interface Field {
  name: string;
  schema?: Field[];
  selector?: { entity?: { filter?: { integration?: string; domain?: string | string[] } } };
}
interface Form {
  schema: Field[];
  computeLabel?: (field: { name: string }) => string;
  computeHelper?: (field: { name: string }) => string | undefined;
}

const form = (): Form => (RoborockCard as unknown as { getConfigForm(): Form }).getConfigForm();
const field = (): Field | undefined =>
  form()
    .schema.find((f) => f.name === "entities")
    ?.schema?.find((f) => f.name === "last_clean_end");

describe("editor schema: last_clean_end (AC-156)", () => {
  it("AC-156: offers an override field last_clean_end in the entities group", () => {
    expect(field()).toBeDefined();
  });

  it("AC-156: restricts the field to sensors", () => {
    expect(field()?.selector?.entity?.filter?.domain).toBe("sensor");
  });

  it("AC-156: restricts the field to the roborock integration", () => {
    expect(field()?.selector?.entity?.filter?.integration).toBe("roborock");
  });

  it("AC-156: labels the field 'Letztes Reinigungsende'", () => {
    expect(form().computeLabel?.({ name: "last_clean_end" })).toBe("Letztes Reinigungsende");
  });

  it("AC-156: explains that an empty field means automatic detection", () => {
    expect(form().computeHelper?.({ name: "last_clean_end" })).toContain("automatisch");
  });
});
