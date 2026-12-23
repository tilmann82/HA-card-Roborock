import { describe, expect, it } from "vitest";
import { type RoleEntity, type RoleResolutionInput, resolveRoles } from "./roles";
import { robertDevices, robertEntities, zetaDevices, zetaEntities } from "./roles.fixtures";

const timestamp = (id: string, device: string, key: string): RoleEntity => ({
  entity_id: id,
  domain: "sensor",
  device_id: device,
  platform: "roborock",
  translation_key: key,
  device_class: "timestamp",
});

const input = (overrides: Record<string, string> = {}): RoleResolutionInput => ({
  anchor: "vacuum.robert",
  entities: [
    ...robertEntities(),
    timestamp("sensor.robert_last_clean_start", "dev_robert", "last_clean_start"),
    timestamp("sensor.robert_last_clean_end", "dev_robert", "last_clean_end"),
  ],
  devices: robertDevices(),
  overrides,
});

const endOf = (r: RoleResolutionInput): string | null | undefined =>
  (resolveRoles(r).roles as Record<string, string | null>).last_clean_end;

describe("resolveRoles: last_clean_end (AC-156)", () => {
  it("AC-156: assigns the end sensor via translation_key last_clean_end", () => {
    expect(endOf(input())).toBe("sensor.robert_last_clean_end");
  });

  it("AC-156: does not take last_clean_start although it has the same device_class", () => {
    const r = input();
    r.entities = r.entities.filter((e) => e.entity_id !== "sensor.robert_last_clean_end");
    expect(endOf(r)).toBeNull();
  });

  it("AC-156: never takes an end sensor of another device", () => {
    const r = input();
    r.entities = [
      ...r.entities.filter((e) => e.entity_id !== "sensor.robert_last_clean_end"),
      ...zetaEntities(),
      timestamp("sensor.zeta_last_clean_end", "dev_zeta", "last_clean_end"),
    ];
    r.devices = [...robertDevices(), ...zetaDevices()];
    expect(endOf(r)).toBeNull();
  });

  it("AC-156: a YAML override replaces the detection", () => {
    expect(endOf(input({ last_clean_end: "sensor.robert_last_clean_start" }))).toBe(
      "sensor.robert_last_clean_start",
    );
  });

  it("AC-156: an override to a missing entity is reported as invalid", () => {
    expect(
      resolveRoles(input({ last_clean_end: "sensor.missing" })).invalid_overrides as string[],
    ).toContain("last_clean_end");
  });
});
