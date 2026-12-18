import { expect, test } from "@playwright/test";
import { screenshotPath } from "../src/appearance";
import { FAKE_TOKEN } from "./support";

// AC-22: neither screenshot paths nor file names may carry the token, even when the card folder
// or the environment contains it. Screenshots are stored as full-page images and written only
// below the ignored results folder of the card.

const TOKEN_VARIABLE = "HA_E2E_TOKEN";
const CARD_DIR_VARIABLE = "HA_E2E_CARD_DIR";

/** Runs `body` with the given variables set and restores the whole environment afterwards. */
function withEnvironment(values: Record<string, string>, body: () => void): void {
  // The real values are never read: the whole environment is snapshotted and restored as a copy.
  const snapshot = { ...process.env };
  Object.assign(process.env, values);
  try {
    body();
  } finally {
    for (const key of Object.keys(process.env)) {
      if (!(key in snapshot)) delete process.env[key];
    }
    Object.assign(process.env, snapshot);
  }
}

test.describe("AC-22: screenshots carry no token", () => {
  test("AC-22: the default path does not contain the token", () => {
    withEnvironment(
      { [TOKEN_VARIABLE]: FAKE_TOKEN, [CARD_DIR_VARIABLE]: "/work/cards/fake" },
      () => {
        expect(screenshotPath("light")).not.toContain(FAKE_TOKEN);
        expect(screenshotPath("dark")).not.toContain(FAKE_TOKEN);
      },
    );
  });

  test("AC-22: the default path lies below the results folder of the card from the environment", () => {
    withEnvironment({ [CARD_DIR_VARIABLE]: "/work/cards/fake" }, () => {
      expect(screenshotPath("light")).toBe(
        "/work/cards/fake/ha-e2e-results/screenshots/karten-hell.png",
      );
      expect(screenshotPath("dark")).toBe(
        "/work/cards/fake/ha-e2e-results/screenshots/karten-dunkel.png",
      );
    });
  });

  test("AC-22: an explicit card folder wins over the environment", () => {
    withEnvironment({ [CARD_DIR_VARIABLE]: "/work/cards/other" }, () => {
      expect(screenshotPath("light", "/work/cards/fake")).toContain("/work/cards/fake/");
    });
  });

  test("AC-22: screenshots lie below the ignored results folder", () => {
    expect(screenshotPath("light", "/work/cards/fake")).toContain("/ha-e2e-results/");
  });
});
