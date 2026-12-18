import { inspect } from "node:util";
import { expect, test } from "@playwright/test";
import type { HaClient } from "../src/ha-client";
import {
  DRIVER,
  DRIVER_BASELINE,
  type FakeProvisionHa,
  FOREIGN,
  fakeProvisionHa,
  TEST_ENTITY,
} from "./provision-fakes";
import { FAKE_TOKEN, resolveConfig } from "./support";

// Harness tests for the masking in withRestore (ADR 0003, increment 6, note of increment 4): the
// failure of the restore hangs on the test error as `cause` (or is thrown itself). Step errors of
// the HA client may carry the token (e.g. in a message of a failed request), so the error that
// withRestore hands on must not contain it anywhere: message, nested errors and stack.
//
// Contract the tests pin down:
//   withRestore(client, config, body, { token }) -> Promise<T>
//     The fourth argument is optional. With `token`, every literal occurrence of it in messages,
//     nested errors and stacks of the restore failure is replaced by `***` (see mask.ts). The
//     information stays: the entity and the failed step remain readable.
//   Full serialization via util.inspect is what Playwright would print, so it is the measure.

type RestoreModule = typeof import("../src/restore");
type DesiredStateModule = typeof import("../src/desired-state");

let restore: RestoreModule;
let desiredModule: DesiredStateModule;
test.beforeAll(async () => {
  restore = await import("../src/restore");
  desiredModule = await import("../src/desired-state");
});

const config = () => resolveConfig();

function instance(): FakeProvisionHa {
  return fakeProvisionHa({
    states: {
      [DRIVER]: { state: String(DRIVER_BASELINE), attributes: {} },
      [FOREIGN]: { state: "on", attributes: {} },
      [TEST_ENTITY]: structuredClone(desiredModule.desiredState(config()).testEntity.state),
    },
  });
}

const TURN_ON = "/api/services/input_boolean/turn_on";

/** Client whose switching of the foreign entity fails with an error that carries the token. */
function leakyClient(ha: FakeProvisionHa): Pick<HaClient, "rest"> {
  return {
    rest: async (method, path, body) => {
      if (method === "POST" && path === TURN_ON) {
        throw new Error(`request to ${path} failed, header Authorization: Bearer ${FAKE_TOKEN}`);
      }
      return ha.client.rest(method, path, body);
    },
  };
}

async function thrownBy(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to throw");
}

const serialized = (error: unknown) => inspect(error, { depth: 10 });

test.describe("AC-18/AC-22: withRestore does not leak the token through the restore failure", () => {
  test("AC-22: the sample client really puts the token into the step error", async () => {
    const ha = instance();

    const error = await thrownBy(() =>
      restore.restoreState(leakyClient(ha), config(), { foreign: "on" }),
    );

    expect(serialized(error)).toContain(FAKE_TOKEN);
  });

  test("AC-22: the cause of a failing test error does not contain the token", async () => {
    const ha = instance();

    const error = await thrownBy(() =>
      restore.withRestore(
        leakyClient(ha),
        config(),
        async () => {
          throw new Error("assertion failed in the test");
        },
        { token: FAKE_TOKEN },
      ),
    );

    expect(serialized(error).includes(FAKE_TOKEN), "token in the error").toBe(false);
  });

  test("AC-22: the masked cause still names the foreign entity", async () => {
    const ha = instance();

    const error = await thrownBy(() =>
      restore.withRestore(
        leakyClient(ha),
        config(),
        async () => {
          throw new Error("assertion failed in the test");
        },
        { token: FAKE_TOKEN },
      ),
    );

    expect(serialized(error)).toContain(FOREIGN);
  });

  test("AC-22: the masked cause shows the placeholder instead of the token", async () => {
    const ha = instance();

    const error = await thrownBy(() =>
      restore.withRestore(
        leakyClient(ha),
        config(),
        async () => {
          throw new Error("assertion failed in the test");
        },
        { token: FAKE_TOKEN },
      ),
    );

    expect(serialized(error)).toContain("***");
  });

  test("AC-22: the original test error stays the leading one", async () => {
    const ha = instance();

    const error = await thrownBy(() =>
      restore.withRestore(
        leakyClient(ha),
        config(),
        async () => {
          throw new Error("assertion failed in the test");
        },
        { token: FAKE_TOKEN },
      ),
    );

    expect((error as Error).message).toBe("assertion failed in the test");
  });

  test("AC-22: the AggregateError of a non-Error body failure does not contain the token", async () => {
    const ha = instance();

    const error = await thrownBy(() =>
      restore.withRestore(
        leakyClient(ha),
        config(),
        async () => {
          throw "plain string failure";
        },
        { token: FAKE_TOKEN },
      ),
    );

    expect(serialized(error).includes(FAKE_TOKEN), "token in the error").toBe(false);
  });

  test("AC-22: a restore failure after a passing body does not contain the token", async () => {
    const ha = instance();

    const error = await thrownBy(() =>
      restore.withRestore(leakyClient(ha), config(), async () => "ok", { token: FAKE_TOKEN }),
    );

    expect(serialized(error).includes(FAKE_TOKEN), "token in the error").toBe(false);
  });

  test("AC-18: masking does not change the result of a passing run", async () => {
    const ha = instance();

    const result = await restore.withRestore(ha.client, config(), async () => "value", {
      token: FAKE_TOKEN,
    });

    expect(result).toBe("value");
  });
});
