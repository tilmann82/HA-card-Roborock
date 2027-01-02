import { describe, expect, it } from "vitest";
import "./index";
import { validateConfig } from "./config";
import { RoborockCard } from "./roborock-card";
import { hassWithForeignVacuumFirst, hassWithoutRoborock, hassWithRobert } from "./test-fixtures";

const newCard = () => document.createElement("roborock-card") as RoborockCard;

describe("roborock-card setConfig", () => {
  it("AC-1: throws a message naming the missing option entity", () => {
    expect(() => newCard().setConfig({ type: "custom:roborock-card" })).toThrow(/entity/);
  });

  it("AC-2: throws a message naming the expected entity type vacuum", () => {
    expect(() =>
      newCard().setConfig({ type: "custom:roborock-card", entity: "sensor.robert_battery" }),
    ).toThrow(/vacuum/);
  });

  it("AC-3: throws a message naming an unknown option", () => {
    expect(() =>
      newCard().setConfig({ type: "custom:roborock-card", entity: "vacuum.robert", colour: "red" }),
    ).toThrow(/colour/);
  });

  it("AC-63: throws a message naming job_helper and the expected type input_text", () => {
    expect(() =>
      newCard().setConfig({
        type: "custom:roborock-card",
        entity: "vacuum.robert",
        job_helper: "sensor.robert_battery",
      }),
    ).toThrow(/job_helper.*input_text|input_text.*job_helper/);
  });

  it("accepts a valid configuration without throwing", () => {
    expect(() =>
      newCard().setConfig({ type: "custom:roborock-card", entity: "vacuum.robert" }),
    ).not.toThrow();
  });
});

describe("roborock-card getStubConfig", () => {
  it("AC-4: suggests the Roborock vacuum entity from hass", () => {
    expect(RoborockCard.getStubConfig(hassWithRobert())).toMatchObject({ entity: "vacuum.robert" });
  });

  it("AC-4: ignores vacuums of other integrations, even when listed first", () => {
    expect(RoborockCard.getStubConfig(hassWithForeignVacuumFirst())).toMatchObject({
      entity: "vacuum.robert",
    });
  });

  it("AC-4: returns a configuration the card accepts without further input", () => {
    const stub = { type: "custom:roborock-card", ...RoborockCard.getStubConfig(hassWithRobert()) };
    expect(() => validateConfig(stub)).not.toThrow();
  });

  it("AC-4: does not suggest a vacuum when no Roborock vacuum exists", () => {
    const stub = RoborockCard.getStubConfig(hassWithoutRoborock());
    expect(stub).toEqual({ show_job_mode: true });
  });

  it("AC-4: does not throw without a Roborock vacuum", () => {
    expect(() => RoborockCard.getStubConfig(hassWithoutRoborock())).not.toThrow();
  });

  it("AC-4: does not throw when hass is not yet available", () => {
    expect(() => RoborockCard.getStubConfig(undefined)).not.toThrow();
  });
});
