import { describe, expect, it } from "vitest";
import { validateConfig } from "./config";
import "./index";
import { editorForm } from "./editor-schema";
import { ROLES, type Role } from "./types";

// Shape of the HA `getConfigForm` contract that the card is expected to fulfil (ADR 0006, Entscheidung 2).
interface EntityFilter {
  integration?: string;
  domain?: string | string[];
}
interface FormField {
  name: string;
  title?: string;
  type?: string;
  required?: boolean;
  schema?: FormField[];
  selector?: {
    entity?: { filter?: EntityFilter | EntityFilter[] };
    text?: Record<string, unknown>;
  };
}
interface ConfigForm {
  schema: FormField[];
  computeLabel?: (field: FormField) => string;
  computeHelper?: (field: FormField) => string | undefined;
}

const getForm = (): ConfigForm => editorForm({});

// Pure layout containers (expandable with an empty name) carry no data; their children are the data fields.
const isLayoutContainer = (f: FormField): boolean => f.type === "expandable" && f.name === "";
const layoutContainers = (fields: FormField[]): FormField[] => fields.filter(isLayoutContainer);
const dataFields = (fields: FormField[]): FormField[] =>
  fields.flatMap((f) => (isLayoutContainer(f) ? dataFields(f.schema ?? []) : [f]));

const topField = (name: string): FormField | undefined =>
  getForm().schema.find((f) => f.name === name);
const overrideGroup = (): FormField | undefined => topField("entities");
const roleField = (role: Role): FormField | undefined =>
  overrideGroup()?.schema?.find((f) => f.name === role);

const filtersOf = (field: FormField | undefined): EntityFilter[] => {
  const filter = field?.selector?.entity?.filter;
  return filter === undefined ? [] : Array.isArray(filter) ? filter : [filter];
};
const domainsOf = (field: FormField | undefined): string[] =>
  filtersOf(field).flatMap((f) => (f.domain === undefined ? [] : [f.domain].flat()));
const integrationsOf = (field: FormField | undefined): Array<string | undefined> =>
  filtersOf(field).map((f) => f.integration);

// Domain of each role as resolved by core/roles.ts.
const ROLE_DOMAIN: Record<Role, string> = {
  status: "sensor",
  battery: "sensor",
  error: "sensor",
  progress: "sensor",
  current_room: "sensor",
  selected_map: "select",
  map_image: "image",
  cleaning_mode: "select",
  mop_mode: "select",
  mop_intensity: "select",
  dock_error: "sensor",
  dnd: "switch",
  last_clean_end: "sensor",
  dock_mop_drying: "switch",
  dock_mop_washing: "switch",
  dock_dust_emptying: "switch",
  dock_child_lock: "switch",
};

describe("editor schema: device selection (AC-8)", () => {
  it("AC-8: editor provides a non-empty schema", () => {
    expect(getForm().schema.length).toBeGreaterThan(0);
  });

  it("AC-8: offers an entity field for the vacuum", () => {
    expect(topField("entity")?.selector?.entity).toBeDefined();
  });

  it("AC-8: requires the entity field", () => {
    expect(topField("entity")?.required).toBe(true);
  });

  it("AC-8: restricts the entity selector to the roborock integration", () => {
    expect(integrationsOf(topField("entity"))).toEqual(["roborock"]);
  });

  it("AC-8: restricts the entity selector to the vacuum domain", () => {
    expect(domainsOf(topField("entity"))).toEqual(["vacuum"]);
  });

  it("AC-8: requires no other field than entity", () => {
    const all = getForm().schema.flatMap((f) => [f, ...(f.schema ?? [])]);
    expect(all.filter((f) => f.required === true).map((f) => f.name)).toEqual(["entity"]);
  });
});

describe("editor schema: role overrides (AC-7)", () => {
  it("AC-7: groups the overrides in a collapsible section bound to entities", () => {
    expect(overrideGroup()?.type).toBe("expandable");
  });

  it("AC-7: offers an override field for every role", () => {
    const names = overrideGroup()?.schema?.map((f) => f.name) ?? [];
    expect([...names].sort()).toEqual([...ROLES].sort());
  });

  it.each(ROLES)("AC-7: restricts the %s override to the domain of that role", (role) => {
    expect(domainsOf(roleField(role))).toEqual([ROLE_DOMAIN[role]]);
  });

  it.each(ROLES)("AC-7: restricts the %s override to the roborock integration", (role) => {
    expect(integrationsOf(roleField(role))).toEqual(["roborock"]);
  });

  it("AC-7: keeps every role override optional so that automatic detection stays the default", () => {
    const required = (overrideGroup()?.schema ?? []).filter((f) => f.required === true);
    expect(required).toEqual([]);
  });

  it("AC-7: produces a form value that the config validation keeps unchanged", () => {
    const value = {
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      entities: { battery: "sensor.custom_battery" },
    };
    expect(validateConfig(value).entities).toEqual({ battery: "sensor.custom_battery" });
  });

  it("AC-7: accepts an emptied override group from the form", () => {
    expect(() =>
      validateConfig({ type: "custom:roborock-card", entity: "vacuum.robert", entities: {} }),
    ).not.toThrow();
  });
});

describe("editor schema: further options", () => {
  it("offers job_helper as an entity selector limited to input_text, not required", () => {
    const field = topField("job_helper");
    expect([domainsOf(field), field?.required === true]).toEqual([["input_text"], false]);
  });

  it("offers name as an optional text field", () => {
    const field = topField("name");
    expect([field?.selector?.text !== undefined, field?.required === true]).toEqual([true, false]);
  });

  it("only offers top-level fields that the config validation knows", () => {
    const names = dataFields(getForm().schema).map((f) => f.name);
    expect(
      names.filter(
        (n) =>
          ![
            "entity",
            "name",
            "job_helper",
            "cleaning_mode_helper",
            "entities",
            "areas",
            "layout",
            "column_ratio",
            "map_height_follows_width",
            "map_max_height",
            "show_job_mode",
          ].includes(n),
      ),
    ).toEqual([]);
  });

  it("AC-112: offers cleaning_mode_helper as an entity selector limited to input_select, not required", () => {
    const field = topField("cleaning_mode_helper");
    expect([domainsOf(field), field?.required === true]).toEqual([["input_select"], false]);
  });

  it("AC-112: does not restrict cleaning_mode_helper to the roborock integration (helpers have no device)", () => {
    expect(integrationsOf(topField("cleaning_mode_helper"))).toEqual([undefined]);
  });

  it("AC-112: labels cleaning_mode_helper as default mode helper (German)", () => {
    const field = topField("cleaning_mode_helper");
    expect(field ? getForm().computeLabel?.(field) : "").toMatch(/Standardmodus/);
  });

  it("AC-112: explains in the help text the purpose (mode is set before every start)", () => {
    const field = topField("cleaning_mode_helper");
    expect(field ? getForm().computeHelper?.(field) : "").toMatch(/vor jedem Start/);
  });

  it("AC-112: names the helper type input_select and its one-time creation in the help text", () => {
    const field = topField("cleaning_mode_helper");
    expect(field ? getForm().computeHelper?.(field) : "").toMatch(/input_select/);
  });

  it("AC-112: tells in the help text that the helper options must match the cleaning mode options", () => {
    const field = topField("cleaning_mode_helper");
    expect(field ? getForm().computeHelper?.(field) : "").toMatch(/Optionen/);
  });

  it("AC-112: names the cleaning mode select in the help text", () => {
    const field = topField("cleaning_mode_helper");
    expect(field ? getForm().computeHelper?.(field) : "").toMatch(/Reinigungsmodus/);
  });

  it("produces a complete form value that the config validation accepts", () => {
    const roles = Object.fromEntries(ROLES.map((r) => [r, `${ROLE_DOMAIN[r]}.${r}_override`]));
    expect(() =>
      validateConfig({
        type: "custom:roborock-card",
        entity: "vacuum.robert",
        name: "Robert",
        job_helper: "input_text.robert_job",
        cleaning_mode_helper: "input_select.robert_standardmodus",
        entities: roles,
      }),
    ).not.toThrow();
  });
});

describe("editor schema: labels and help texts", () => {
  it("labels every top-level field", () => {
    const form = getForm();
    const labels = dataFields(form.schema).map((f) => form.computeLabel?.(f) ?? "");
    expect(labels.filter((l) => l.trim() === "")).toEqual([]);
  });

  it("titles every pure layout container", () => {
    const titles = layoutContainers(getForm().schema).map((f) => f.title ?? "");
    expect(titles.filter((t) => t.trim() === "")).toEqual([]);
  });

  it.each(ROLES)("labels the %s override with a text that is not the raw role key", (role) => {
    const field = roleField(role);
    const label = field ? (getForm().computeLabel?.(field) ?? "") : "";
    expect([label.trim() !== "", label !== role]).toEqual([true, true]);
  });

  it("names the override section so that its purpose is clear (German default)", () => {
    const group = overrideGroup();
    expect(group ? getForm().computeLabel?.(group) : "").toMatch(/überschreib/i);
  });

  it("explains in the help text of a role override that empty means automatic", () => {
    const field = roleField("battery");
    expect(field ? getForm().computeHelper?.(field) : "").toMatch(/automatisch/i);
  });

  it("AC-62: labels the job_helper field as Auftrags-Helfer (German default)", () => {
    const field = topField("job_helper");
    expect(field ? getForm().computeLabel?.(field) : "").toMatch(/Auftrags-Helfer/);
  });

  it("AC-62: explains in the help text of job_helper that it is created once in HA as input_text", () => {
    const field = topField("job_helper");
    const help = field ? (getForm().computeHelper?.(field) ?? "") : "";
    expect([/input_text/.test(help), /einmal/i.test(help)]).toEqual([true, true]);
  });

  it("explains in the help text of job_helper the recommended maximum length of 255", () => {
    const field = topField("job_helper");
    expect(field ? getForm().computeHelper?.(field) : "").toContain("255");
  });
});
