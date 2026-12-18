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

// Review round 1 (increment 3): cleanup and restore run EVERY step even when one fails, collect the
// errors and throw them as one AggregateError at the end (AC-18, AC-19). One test per step that
// fails; the remaining steps must still have done their work.
//
// Contract the tests pin down:
//   cleanupTestState / restoreState: a failing step does not stop the others. At the end they
//   reject with an `AggregateError` whose `errors` hold the errors of the failed steps (at least
//   one) and whose `message` consists of fixed texts only: it names the steps, never a message of
//   a step error (those may carry the token) and never the token itself.

type CleanupModule = typeof import("../src/cleanup");
type RestoreModule = typeof import("../src/restore");

let cleanup: CleanupModule;
let restore: RestoreModule;
test.beforeAll(async () => {
  cleanup = await import("../src/cleanup");
  restore = await import("../src/restore");
});

const config = () => resolveConfig();
const SET_VALUE = "/api/services/input_number/set_value";
const TURN_ON = "/api/services/input_boolean/turn_on";

async function thrownBy(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  return undefined;
}

function drifted(): FakeProvisionHa {
  return fakeProvisionHa({
    states: {
      [DRIVER]: { state: "30", attributes: {} },
      [FOREIGN]: { state: "on", attributes: {} },
      [TEST_ENTITY]: { state: "17", attributes: { friendly_name: "changed" } },
    },
  });
}

/** Client that answers like `ha` but fails the given request with a message carrying the token. */
function leakingFailure(ha: FakeProvisionHa, label: string): Pick<HaClient, "rest"> {
  return {
    rest: async (method, path, body) => {
      if (`rest ${method} ${path}` === label) {
        throw new Error(`request failed for ${FAKE_TOKEN}`);
      }
      return ha.client.rest(method, path, body);
    },
  };
}

test.describe("AC-19: cleanupTestState runs every step", () => {
  test("AC-19: a failing DELETE still resets the driver entity", async () => {
    const ha = drifted();
    const failing = fakeProvisionHa({
      states: ha.states,
      failOn: [`rest DELETE /api/states/${TEST_ENTITY}`],
    });

    await thrownBy(() => cleanup.cleanupTestState(failing.client, config()));

    expect(failing.states[DRIVER]?.state).toBe(String(DRIVER_BASELINE));
  });

  test("AC-19: a failing driver reset still deletes the test entity", async () => {
    const ha = drifted();
    const failing = fakeProvisionHa({ states: ha.states, failOn: [`rest POST ${SET_VALUE}`] });

    await thrownBy(() => cleanup.cleanupTestState(failing.client, config()));

    expect(TEST_ENTITY in failing.states).toBe(false);
  });

  test("AC-19: a failing step ends in an AggregateError with the error of that step", async () => {
    const failing = fakeProvisionHa({
      states: drifted().states,
      failOn: [`rest DELETE /api/states/${TEST_ENTITY}`],
    });

    const error = await thrownBy(() => cleanup.cleanupTestState(failing.client, config()));

    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors).toHaveLength(1);
  });

  test("AC-19: both steps failing give two errors in one AggregateError", async () => {
    const failing = fakeProvisionHa({
      states: drifted().states,
      failOn: [`rest DELETE /api/states/${TEST_ENTITY}`, `rest POST ${SET_VALUE}`],
    });

    const error = await thrownBy(() => cleanup.cleanupTestState(failing.client, config()));

    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors).toHaveLength(2);
  });

  test("AC-19: an HTTP failure of one step is collected like a thrown error", async () => {
    const failing = fakeProvisionHa({
      states: drifted().states,
      statusOn: { [`rest DELETE /api/states/${TEST_ENTITY}`]: 500 },
    });

    const error = await thrownBy(() => cleanup.cleanupTestState(failing.client, config()));

    expect(error).toBeInstanceOf(AggregateError);
    expect(failing.states[DRIVER]?.state).toBe(String(DRIVER_BASELINE));
  });

  test("AC-22: the message of the AggregateError never contains the token", async () => {
    const client = leakingFailure(drifted(), `rest DELETE /api/states/${TEST_ENTITY}`);

    const error = await thrownBy(() => cleanup.cleanupTestState(client, config()));

    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).message).not.toBe("");
    expect((error as AggregateError).message.includes(FAKE_TOKEN), "message has the token").toBe(
      false,
    );
  });

  test("AC-19: a clean run does not throw", async () => {
    const ha = drifted();

    await expect(cleanup.cleanupTestState(ha.client, config())).resolves.toBeUndefined();
  });
});

test.describe("AC-18: restoreState runs every step", () => {
  async function snapshotOn(ha: FakeProvisionHa) {
    // The snapshot is taken from an instance where the foreign entity is "on".
    return restore.snapshotState(ha.client, config());
  }

  function failing(label: string): { ha: FakeProvisionHa; run: () => Promise<unknown> } {
    const base = drifted();
    const ha = fakeProvisionHa({ states: base.states, failOn: [label] });
    // The foreign entity is switched off during the "test", the snapshot says "on".
    ha.states[FOREIGN] = { state: "off", attributes: {} };
    delete ha.states[TEST_ENTITY];
    return {
      ha,
      run: async () => restore.restoreState(ha.client, config(), { foreign: "on" }),
    };
  }

  test("AC-18: a failing driver reset still restores the foreign entity and the test entity", async () => {
    const { ha, run } = failing(`rest POST ${SET_VALUE}`);

    await thrownBy(run);

    expect(ha.states[FOREIGN]?.state).toBe("on");
    expect(TEST_ENTITY in ha.states).toBe(true);
  });

  test("AC-18: a failing foreign switch still resets the driver and recreates the test entity", async () => {
    const { ha, run } = failing(`rest POST ${TURN_ON}`);

    await thrownBy(run);

    expect(ha.states[DRIVER]?.state).toBe(String(DRIVER_BASELINE));
    expect(TEST_ENTITY in ha.states).toBe(true);
  });

  test("AC-19: a failing test entity creation still resets the driver and the foreign entity", async () => {
    const { ha, run } = failing(`rest POST /api/states/${TEST_ENTITY}`);

    await thrownBy(run);

    expect(ha.states[DRIVER]?.state).toBe(String(DRIVER_BASELINE));
    expect(ha.states[FOREIGN]?.state).toBe("on");
  });

  test("AC-18: a failing step ends in an AggregateError with at least one error", async () => {
    const { run } = failing(`rest POST ${TURN_ON}`);

    const error = await thrownBy(run);

    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors.length).toBeGreaterThanOrEqual(1);
  });

  test("AC-18: a failing step is still reported although the later verification ran", async () => {
    const { run } = failing(`rest POST ${SET_VALUE}`);

    const error = await thrownBy(run);

    expect(error).toBeInstanceOf(AggregateError);
  });

  test("AC-22: the message of the AggregateError never contains the token", async () => {
    const base = drifted();
    base.states[FOREIGN] = { state: "off", attributes: {} };
    const client = leakingFailure(base, `rest POST ${TURN_ON}`);

    const error = await thrownBy(() => restore.restoreState(client, config(), { foreign: "on" }));

    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).message).not.toBe("");
    expect((error as AggregateError).message.includes(FAKE_TOKEN), "message has the token").toBe(
      false,
    );
  });

  test("AC-18: a clean restore does not throw", async () => {
    const ha = drifted();
    const snapshot = await snapshotOn(ha);

    await expect(restore.restoreState(ha.client, config(), snapshot)).resolves.toBeUndefined();
  });
});
