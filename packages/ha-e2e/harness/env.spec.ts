import { expect, test } from "@playwright/test";
import { FAKE_TOKEN, FAKE_URL, thrownMessage } from "./support";

// Harness tests for src/env.ts (ADR 0003, module `env`; guard against bypassing the runner).
//
// Contract: readHaEnv(env = process.env) -> { url: string; token: string }
//   Throws an Error when HA_E2E_RUNNER is missing or empty (message names the command `test:ha`)
//   and when HA_E2E_URL or HA_E2E_TOKEN is missing or empty (message names the variable).
//   No message contains a value of a variable.

type EnvModule = typeof import("../src/env");

// Loaded in beforeAll, so a missing module fails these tests and not the whole run.
let env: EnvModule;
test.beforeAll(async () => {
  env = await import("../src/env");
});
const readHaEnv = (source: NodeJS.ProcessEnv) => env.readHaEnv(source);

const withRunner = { HA_E2E_RUNNER: "1", HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN };
const withoutRunner = { HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN };

test.describe("AC-8: readHaEnv protects against running without the wrapper", () => {
  test("AC-8: returns url and token when the runner marker is set", () => {
    expect(readHaEnv(withRunner)).toEqual({ url: FAKE_URL, token: FAKE_TOKEN });
  });

  test("AC-8: throws when the runner marker is missing", () => {
    expect(() => readHaEnv(withoutRunner)).toThrow();
  });

  test("AC-8: throws when the runner marker is empty", () => {
    expect(() => readHaEnv({ ...withRunner, HA_E2E_RUNNER: "" })).toThrow();
  });

  test("AC-8: the message points to the test:ha command", () => {
    expect(thrownMessage(() => readHaEnv(withoutRunner))).toContain("test:ha");
  });

  test("AC-9: the message never contains the token", () => {
    const message = thrownMessage(() => readHaEnv(withoutRunner));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-9: the message never contains the url", () => {
    const message = thrownMessage(() => readHaEnv(withoutRunner));

    expect(message).not.toBe("");
    expect(message).not.toContain(FAKE_URL);
  });
});

test.describe("AC-9: readHaEnv treats whitespace-only values as missing (like the runner)", () => {
  test("AC-9: a whitespace-only token names HA_E2E_TOKEN", () => {
    const message = thrownMessage(() => readHaEnv({ ...withRunner, HA_E2E_TOKEN: "  \t " }));

    expect(message).toContain("HA_E2E_TOKEN");
  });

  test("AC-9: a whitespace-only url names HA_E2E_URL", () => {
    const message = thrownMessage(() => readHaEnv({ ...withRunner, HA_E2E_URL: "   " }));

    expect(message).toContain("HA_E2E_URL");
  });

  test("AC-8: a whitespace-only runner marker counts as missing", () => {
    expect(thrownMessage(() => readHaEnv({ ...withRunner, HA_E2E_RUNNER: " " }))).toContain(
      "test:ha",
    );
  });
});

test.describe("AC-9: readHaEnv names missing variables", () => {
  test("AC-9: missing token names HA_E2E_TOKEN", () => {
    const message = thrownMessage(() => readHaEnv({ HA_E2E_RUNNER: "1", HA_E2E_URL: FAKE_URL }));

    expect(message).toContain("HA_E2E_TOKEN");
  });

  test("AC-9: missing url names HA_E2E_URL", () => {
    const message = thrownMessage(() =>
      readHaEnv({ HA_E2E_RUNNER: "1", HA_E2E_TOKEN: FAKE_TOKEN }),
    );

    expect(message).toContain("HA_E2E_URL");
  });

  test("AC-9: missing url message does not contain the token", () => {
    const message = thrownMessage(() =>
      readHaEnv({ HA_E2E_RUNNER: "1", HA_E2E_TOKEN: FAKE_TOKEN }),
    );

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });
});
