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
import { rejectionMessage, resolveConfig } from "./support";

// Harness tests for src/restore.ts, the logic behind the fixture `restore` (ADR 0003, "Aufräumen",
// pro Test): AC-18 (a changed demo entity has its state from before the test afterwards, whether
// the test passes or fails), AC-19 (the virtual test entity is back at its base state), AC-21.
//
// Contract the tests pin down:
//   snapshotState(client, config) -> Promise<StateSnapshot>
//     Reads (GET only) the state of `entities.foreign` ("on" or "off"); rejects naming the entity
//     when it cannot be read (404).
//   restoreState(client, config, snapshot) -> Promise<void>
//     Sets `entities.driver.id` back to `driver.initial` (POST /api/services/<domain>/set_value),
//     the foreign entity back to the snapshot ("on" -> <domain>/turn_on, "off" -> turn_off) and the
//     test entity to its desired state (creates it when missing). Afterwards each value is checked
//     with GET /api/states; a deviation rejects with a message naming the entity. Numbers count
//     numerically (10.0 equals 10). Idempotent.
//   withRestore(client, config, body) -> Promise<T>
//     snapshotState, then body, then restoreState. Resolves with the result of body. When body
//     rejects, its error is rethrown (also when the restore ran). When both fail, the body error
//     stays the leading one and the restore failure hangs as `cause` (an Error without own cause)
//     or both are in an AggregateError (anything else). When only the restore fails, that error is
//     thrown.

type RestoreModule = typeof import("../src/restore");
type DesiredStateModule = typeof import("../src/desired-state");

let restore: RestoreModule;
let desiredModule: DesiredStateModule;
test.beforeAll(async () => {
  restore = await import("../src/restore");
  desiredModule = await import("../src/desired-state");
});

const config = () => resolveConfig();
const baseline = () => desiredModule.desiredState(config()).testEntity.state;

function instance(light: "on" | "off" = "on"): FakeProvisionHa {
  return fakeProvisionHa({
    states: {
      [DRIVER]: { state: String(DRIVER_BASELINE), attributes: {} },
      [FOREIGN]: { state: light, attributes: {} },
      [TEST_ENTITY]: structuredClone(baseline()),
    },
  });
}

/** Client whose service calls to the given path answer 200 but change nothing. */
function ignoringServices(ha: FakeProvisionHa, ignoredPath: string): Pick<HaClient, "rest"> {
  return {
    rest: async (method, path, body) =>
      method === "POST" && path === ignoredPath
        ? { status: 200, body: [], text: "[]" }
        : ha.client.rest(method, path, body),
  };
}

const TURN_ON = "/api/services/input_boolean/turn_on";
const TURN_OFF = "/api/services/input_boolean/turn_off";
const SET_VALUE = "/api/services/input_number/set_value";

test.describe("AC-18: the foreign entity returns to its state from before the test", () => {
  test("AC-18: an entity that was on is switched on again", async () => {
    const ha = instance("on");
    const snapshot = await restore.snapshotState(ha.client, config());
    await ha.client.rest("POST", TURN_OFF, { entity_id: FOREIGN });

    await restore.restoreState(ha.client, config(), snapshot);

    expect(ha.states[FOREIGN]?.state).toBe("on");
  });

  test("AC-18: an entity that was off is switched off again", async () => {
    const ha = instance("off");
    const snapshot = await restore.snapshotState(ha.client, config());
    await ha.client.rest("POST", TURN_ON, { entity_id: FOREIGN });

    await restore.restoreState(ha.client, config(), snapshot);

    expect(ha.states[FOREIGN]?.state).toBe("off");
  });

  test("AC-18: the snapshot only reads, it changes nothing", async () => {
    const ha = instance();

    await restore.snapshotState(ha.client, config());

    expect(ha.calls.length).toBeGreaterThan(0);
    expect(ha.calls.filter((call) => !call.startsWith("rest GET "))).toEqual([]);
  });

  test("AC-18: an entity that cannot be read fails the snapshot and names it", async () => {
    const ha = fakeProvisionHa();

    const message = await rejectionMessage(restore.snapshotState(ha.client, config()));

    expect(message).toContain(FOREIGN);
  });

  test("AC-18: an entity that stays switched wrong is reported with the entity", async () => {
    const ha = instance("on");
    const snapshot = await restore.snapshotState(ha.client, config());
    await ha.client.rest("POST", TURN_OFF, { entity_id: FOREIGN });
    const stubborn = ignoringServices(ha, TURN_ON);

    const message = await rejectionMessage(restore.restoreState(stubborn, config(), snapshot));

    expect(message).toContain(FOREIGN);
  });

  test("AC-5: only the entities of the own configuration are touched", async () => {
    const ha = instance();
    ha.states["input_boolean.wetter_fremd"] = { state: "on", attributes: {} };
    const snapshot = await restore.snapshotState(ha.client, config());

    await restore.restoreState(ha.client, config(), snapshot);

    expect(ha.calls.filter((call) => call.includes("wetter"))).toEqual([]);
  });
});

test.describe("AC-18: the driver entity returns to its initial value", () => {
  test("AC-18: a changed driver entity is set back to its initial value", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client, config());
    await ha.client.rest("POST", SET_VALUE, { entity_id: DRIVER, value: 30 });

    await restore.restoreState(ha.client, config(), snapshot);

    expect(ha.states[DRIVER]?.state).toBe(String(DRIVER_BASELINE));
  });

  test("AC-18: a driver entity that stays changed is reported with the entity", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client, config());
    await ha.client.rest("POST", SET_VALUE, { entity_id: DRIVER, value: 30 });
    const stubborn = ignoringServices(ha, SET_VALUE);

    const message = await rejectionMessage(restore.restoreState(stubborn, config(), snapshot));

    expect(message).toContain(DRIVER);
  });

  test("AC-18: HA reporting 10.0 for the restored value counts as 10", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client, config());
    const decimal: Pick<HaClient, "rest"> = {
      rest: async (method, path, body) => {
        const answer = await ha.client.rest(method, path, body);
        if (method === "GET" && path === `/api/states/${DRIVER}`) {
          const state = answer.body as { state: string; attributes: object };
          const patched = { ...state, state: `${state.state}.0` };
          return { status: 200, body: patched, text: JSON.stringify(patched) };
        }
        return answer;
      },
    };

    await expect(restore.restoreState(decimal, config(), snapshot)).resolves.toBeUndefined();
  });
});

test.describe("AC-19: every test starts with the same test entity", () => {
  test("AC-19: a changed test entity is reset to its base state", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client, config());
    ha.states[TEST_ENTITY] = { state: "17", attributes: { friendly_name: "changed" } };

    await restore.restoreState(ha.client, config(), snapshot);

    expect(ha.states[TEST_ENTITY]).toEqual(baseline());
  });

  test("AC-19: a test entity that a test deleted is created again", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client, config());
    delete ha.states[TEST_ENTITY];

    await restore.restoreState(ha.client, config(), snapshot);

    expect(ha.states[TEST_ENTITY]).toEqual(baseline());
  });

  test("AC-21: restoring twice leaves the same state", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client, config());
    await restore.restoreState(ha.client, config(), snapshot);
    const once = structuredClone(ha.states);

    await restore.restoreState(ha.client, config(), snapshot);

    expect(ha.states).toEqual(once);
  });
});

test.describe("AC-18: withRestore restores also when the test fails", () => {
  async function disturb(ha: FakeProvisionHa): Promise<void> {
    await ha.client.rest("POST", SET_VALUE, { entity_id: DRIVER, value: 30 });
    await ha.client.rest("POST", TURN_OFF, { entity_id: FOREIGN });
  }

  test("AC-18: after a passing body the driver entity has its initial value", async () => {
    const ha = instance("on");

    await restore.withRestore(ha.client, config(), () => disturb(ha));

    expect(ha.states[DRIVER]?.state).toBe(String(DRIVER_BASELINE));
  });

  test("AC-18: after a passing body the foreign entity has its state from before", async () => {
    const ha = instance("on");

    await restore.withRestore(ha.client, config(), () => disturb(ha));

    expect(ha.states[FOREIGN]?.state).toBe("on");
  });

  test("AC-18: after a failing body the driver entity has its initial value", async () => {
    const ha = instance("on");

    await rejectionMessage(
      restore.withRestore(ha.client, config(), async () => {
        await disturb(ha);
        throw new Error("assertion failed in the test");
      }),
    );

    expect(ha.states[DRIVER]?.state).toBe(String(DRIVER_BASELINE));
  });

  test("AC-18: after a failing body the foreign entity has its state from before", async () => {
    const ha = instance("off");

    await rejectionMessage(
      restore.withRestore(ha.client, config(), async () => {
        await ha.client.rest("POST", TURN_ON, { entity_id: FOREIGN });
        throw new Error("assertion failed in the test");
      }),
    );

    expect(ha.states[FOREIGN]?.state).toBe("off");
  });

  test("AC-18: the error of a failing body is rethrown", async () => {
    const ha = instance();

    const message = await rejectionMessage(
      restore.withRestore(ha.client, config(), async () => {
        throw new Error("assertion failed in the test");
      }),
    );

    expect(message).toBe("assertion failed in the test");
  });

  test("AC-18: the result of a passing body is returned", async () => {
    const ha = instance();

    const result = await restore.withRestore(ha.client, config(), async () => "result of the test");

    expect(result).toBe("result of the test");
  });

  test("AC-18: when body and restore both fail, the body error stays the leading one", async () => {
    const ha = instance("on");
    const stubborn = ignoringServices(ha, TURN_ON);

    const message = await rejectionMessage(
      restore.withRestore(stubborn, config(), async () => {
        await ha.client.rest("POST", TURN_OFF, { entity_id: FOREIGN });
        throw new Error("assertion failed in the test");
      }),
    );

    expect(message).toBe("assertion failed in the test");
  });

  test("AC-18: when body and restore both fail, the restore failure is reported too", async () => {
    const ha = instance("on");
    const stubborn = ignoringServices(ha, TURN_ON);
    let thrown: unknown;

    try {
      await restore.withRestore(stubborn, config(), async () => {
        await ha.client.rest("POST", TURN_OFF, { entity_id: FOREIGN });
        throw new Error("assertion failed in the test");
      });
    } catch (error) {
      thrown = error;
    }

    const err = thrown as { cause?: unknown; errors?: unknown[] };
    const related = [err.cause, ...(err.errors ?? [])].map((e) =>
      e instanceof Error ? e.message : String(e),
    );
    expect(related.join("\n")).toContain(FOREIGN);
  });

  test("AC-18: a failing restore after a passing body is thrown with the entity", async () => {
    const ha = instance("on");
    const stubborn = ignoringServices(ha, TURN_ON);

    const message = await rejectionMessage(
      restore.withRestore(stubborn, config(), async () => {
        await ha.client.rest("POST", TURN_OFF, { entity_id: FOREIGN });
      }),
    );

    expect(message).toContain(FOREIGN);
  });
});

test.describe("AC-18: withRestore keeps the restore failure when the body throws a non-Error", () => {
  async function thrownBy(body: () => Promise<never>): Promise<unknown> {
    const ha = instance("on");
    const stubborn = ignoringServices(ha, TURN_ON);
    try {
      await restore.withRestore(stubborn, config(), async () => {
        await ha.client.rest("POST", TURN_OFF, { entity_id: FOREIGN });
        return body();
      });
    } catch (error) {
      return error;
    }
    return undefined;
  }

  function relatedMessages(thrown: unknown): string {
    const err = thrown as { cause?: unknown; errors?: unknown[] };
    return [err.cause, ...(err.errors ?? [])]
      .map((e) => (e instanceof Error ? e.message : String(e)))
      .join("\n");
  }

  test("AC-18: a thrown string with a failing restore still reports the entity", async () => {
    const thrown = await thrownBy(async () => {
      throw "plain string failure";
    });

    expect(relatedMessages(thrown)).toContain(FOREIGN);
  });

  test("AC-18: a thrown string with a failing restore still reports the original value", async () => {
    const thrown = await thrownBy(async () => {
      throw "plain string failure";
    });

    expect(relatedMessages(thrown)).toContain("plain string failure");
  });

  test("AC-18: a thrown non-Error object with a failing restore still reports the entity", async () => {
    const thrown = await thrownBy(async () => {
      throw { reason: "not an error instance" };
    });

    expect(relatedMessages(thrown)).toContain(FOREIGN);
  });

  test("AC-18: a thrown string without a restore failure is rethrown unchanged", async () => {
    const ha = instance("on");
    let thrown: unknown;

    try {
      await restore.withRestore(ha.client, config(), async () => {
        throw "plain string failure";
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBe("plain string failure");
  });
});
