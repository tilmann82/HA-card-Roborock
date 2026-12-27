import type { ReactiveControllerHost } from "lit";
import { describe, expect, it, type Mock, vi } from "vitest";
import type { DockRole } from "./core/dock";
import { DockSwitcher } from "./dock-switcher";

/*
 * Increment 17e (v0.4.1): DockSwitcher (ADR 0006 Y-3; spec AC-234, AC-235, AC-239, A-7).
 * Contract chosen by the test-engineer:
 *
 *   new DockSwitcher(host, send: (entityId: string, turnOn: boolean) => Promise<void>)
 *     registers with host.addController; the card passes callSwitch(hass, id, on).
 *   toggle(role, entityId, state): Promise<void>
 *     state is the HA state of the entity: "on" -> send(id, false), "off" -> send(id, true);
 *     any other state sends nothing. Resolves when the call has returned; never rejects.
 *     Ignored (no send) while the same role is pending, or while sync({ connected: false }).
 *     A new toggle of a role clears its failure first (AC-235).
 *   pendingRoles / failedRoles: ReadonlySet<DockRole>  (no optimistic state exists, A-7)
 *   sync({ connected })   hass.connected (undefined = unknown, sends)
 *   reset()               forgets running calls, pending and failed (vacuum entity change); a late
 *                         answer of a forgotten call is ignored silently (no failed, no update)
 *   hostDisconnected()    = reset()
 *   host.requestUpdate() on every change of pendingRoles/failedRoles.
 */

type Host = ReactiveControllerHost & { requestUpdate: Mock };

function makeHost(): Host {
  return {
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  } as unknown as Host;
}

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: Error) => void;
}
function deferred(): Deferred {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const LOCK = "switch.robert_dock_child_lock";
const DRY = "switch.robert_dock_mop_drying";

function setup(send?: (entityId: string, turnOn: boolean) => Promise<void>) {
  const spy = vi.fn(send ?? (() => Promise.resolve()));
  const host = makeHost();
  const switcher = new DockSwitcher(host, spy);
  return { spy, host, switcher };
}

const roles = (set: ReadonlySet<DockRole>): DockRole[] => [...set];

describe("DockSwitcher: sending (AC-234)", () => {
  it("AC-234: registers itself as a controller of the host", () => {
    const { host } = setup();
    expect(host.addController).toHaveBeenCalledTimes(1);
  });

  it("AC-234: turns an off switch on, exactly once", async () => {
    const { spy, switcher } = setup();
    await switcher.toggle("dock_child_lock", LOCK, "off");
    expect(spy.mock.calls).toEqual([[LOCK, true]]);
  });

  it("AC-234: turns an on switch off, exactly once", async () => {
    const { spy, switcher } = setup();
    await switcher.toggle("dock_child_lock", LOCK, "on");
    expect(spy.mock.calls).toEqual([[LOCK, false]]);
  });

  it.each(["unavailable", "unknown", "", "foo"])(
    "AC-236: sends nothing for state %s",
    async (state) => {
      const { spy, switcher } = setup();
      await switcher.toggle("dock_child_lock", LOCK, state);
      expect(spy).not.toHaveBeenCalled();
    },
  );

  it("AC-234: marks the role pending until the call returns", async () => {
    const call = deferred();
    const { switcher } = setup(() => call.promise);
    const done = switcher.toggle("dock_child_lock", LOCK, "off");
    const during = roles(switcher.pendingRoles);
    call.resolve();
    await done;
    expect([during, roles(switcher.pendingRoles)]).toEqual([["dock_child_lock"], []]);
  });

  it("AC-234: requests a host update when pending starts and when it ends", async () => {
    const call = deferred();
    const { host, switcher } = setup(() => call.promise);
    const done = switcher.toggle("dock_child_lock", LOCK, "off");
    const afterStart = host.requestUpdate.mock.calls.length;
    call.resolve();
    await done;
    expect([afterStart > 0, host.requestUpdate.mock.calls.length > afterStart]).toEqual([
      true,
      true,
    ]);
  });

  it("AC-234: ignores a second trigger of the same tile while the call runs", async () => {
    const call = deferred();
    const { spy, switcher } = setup(() => call.promise);
    const first = switcher.toggle("dock_child_lock", LOCK, "off");
    await switcher.toggle("dock_child_lock", LOCK, "off");
    call.resolve();
    await first;
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("AC-234: allows a new trigger after the call has returned", async () => {
    const { spy, switcher } = setup();
    await switcher.toggle("dock_child_lock", LOCK, "off");
    await switcher.toggle("dock_child_lock", LOCK, "on");
    expect(spy.mock.calls).toEqual([
      [LOCK, true],
      [LOCK, false],
    ]);
  });

  it("A-7: does not keep any optimistic state after a successful call", async () => {
    const { switcher } = setup();
    await switcher.toggle("dock_child_lock", LOCK, "off");
    expect([roles(switcher.pendingRoles), roles(switcher.failedRoles)]).toEqual([[], []]);
  });
});

describe("DockSwitcher: independent tiles (AC-234)", () => {
  it("AC-234: a pending tile does not block another tile", async () => {
    const calls = new Map<string, Deferred>();
    const { spy, switcher } = setup((id) => {
      const d = deferred();
      calls.set(id, d);
      return d.promise;
    });
    const a = switcher.toggle("dock_child_lock", LOCK, "off");
    const b = switcher.toggle("dock_mop_drying", DRY, "on");
    const during = spy.mock.calls;
    calls.get(LOCK)?.resolve();
    calls.get(DRY)?.resolve();
    await Promise.all([a, b]);
    expect(during).toEqual([
      [LOCK, true],
      [DRY, false],
    ]);
  });

  it("AC-234: tracks pending per role", async () => {
    const calls = new Map<string, Deferred>();
    const { switcher } = setup((id) => {
      const d = deferred();
      calls.set(id, d);
      return d.promise;
    });
    const a = switcher.toggle("dock_child_lock", LOCK, "off");
    const b = switcher.toggle("dock_mop_drying", DRY, "on");
    calls.get(LOCK)?.resolve();
    await a;
    const whileOtherRuns = roles(switcher.pendingRoles);
    calls.get(DRY)?.resolve();
    await b;
    expect(whileOtherRuns).toEqual(["dock_mop_drying"]);
  });

  it("AC-235: a failure of one tile does not mark another tile", async () => {
    const { switcher } = setup((id) =>
      id === LOCK ? Promise.reject(new Error("boom")) : Promise.resolve(),
    );
    await Promise.all([
      switcher.toggle("dock_child_lock", LOCK, "off"),
      switcher.toggle("dock_mop_drying", DRY, "off"),
    ]);
    expect(roles(switcher.failedRoles)).toEqual(["dock_child_lock"]);
  });
});

describe("DockSwitcher: failure (AC-235)", () => {
  it("AC-235: marks the role failed when the call rejects, and the promise does not reject", async () => {
    const { switcher } = setup(() => Promise.reject(new Error("boom")));
    await expect(switcher.toggle("dock_child_lock", LOCK, "off")).resolves.toBeUndefined();
    expect(roles(switcher.failedRoles)).toEqual(["dock_child_lock"]);
  });

  it("AC-235: no longer pending after a failure", async () => {
    const { switcher } = setup(() => Promise.reject(new Error("boom")));
    await switcher.toggle("dock_child_lock", LOCK, "off");
    expect(roles(switcher.pendingRoles)).toEqual([]);
  });

  it("AC-235: does not retry automatically", async () => {
    const { spy, switcher } = setup(() => Promise.reject(new Error("boom")));
    await switcher.toggle("dock_child_lock", LOCK, "off");
    await Promise.resolve();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("AC-235: keeps the failure until the tile is operated again", async () => {
    const { switcher } = setup(() => Promise.reject(new Error("boom")));
    await switcher.toggle("dock_child_lock", LOCK, "off");
    switcher.sync({ connected: true });
    expect(roles(switcher.failedRoles)).toEqual(["dock_child_lock"]);
  });

  it("AC-235: clears the failure at the next trigger of the same tile", async () => {
    const call = deferred();
    let first = true;
    const { switcher } = setup(() => {
      if (first) {
        first = false;
        return Promise.reject(new Error("boom"));
      }
      return call.promise;
    });
    await switcher.toggle("dock_child_lock", LOCK, "off");
    const second = switcher.toggle("dock_child_lock", LOCK, "off");
    const during = roles(switcher.failedRoles);
    call.resolve();
    await second;
    expect([during, roles(switcher.failedRoles)]).toEqual([[], []]);
  });

  it("AC-235: a trigger of another tile keeps the failure of this tile", async () => {
    const { switcher } = setup((id) =>
      id === LOCK ? Promise.reject(new Error("boom")) : Promise.resolve(),
    );
    await switcher.toggle("dock_child_lock", LOCK, "off");
    await switcher.toggle("dock_mop_drying", DRY, "off");
    expect(roles(switcher.failedRoles)).toEqual(["dock_child_lock"]);
  });

  it("AC-235: a successful retry leaves no failure", async () => {
    let first = true;
    const { switcher } = setup(() => {
      if (first) {
        first = false;
        return Promise.reject(new Error("boom"));
      }
      return Promise.resolve();
    });
    await switcher.toggle("dock_child_lock", LOCK, "off");
    await switcher.toggle("dock_child_lock", LOCK, "off");
    expect(roles(switcher.failedRoles)).toEqual([]);
  });
});

describe("DockSwitcher: connection and reset (AC-234)", () => {
  it("AC-234: sends nothing while hass reports connected: false", async () => {
    const { spy, switcher } = setup();
    switcher.sync({ connected: false });
    await switcher.toggle("dock_child_lock", LOCK, "off");
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([true, undefined])("AC-234: sends when connected is %s", async (connected) => {
    const { spy, switcher } = setup();
    switcher.sync({ connected });
    await switcher.toggle("dock_child_lock", LOCK, "off");
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("AC-234: sends again after the connection returns", async () => {
    const { spy, switcher } = setup();
    switcher.sync({ connected: false });
    await switcher.toggle("dock_child_lock", LOCK, "off");
    switcher.sync({ connected: true });
    await switcher.toggle("dock_child_lock", LOCK, "off");
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("AC-234: reset clears pending so that the tile can be operated again", async () => {
    const call = deferred();
    const { spy, switcher } = setup(() => call.promise);
    void switcher.toggle("dock_child_lock", LOCK, "off");
    switcher.reset();
    const second = switcher.toggle("dock_child_lock", LOCK, "off");
    call.resolve();
    await second;
    expect([roles(switcher.pendingRoles), spy.mock.calls.length]).toEqual([[], 2]);
  });

  it("AC-235: reset clears an existing failure", async () => {
    const { switcher } = setup(() => Promise.reject(new Error("boom")));
    await switcher.toggle("dock_child_lock", LOCK, "off");
    switcher.reset();
    expect(roles(switcher.failedRoles)).toEqual([]);
  });

  it("AC-235: a late failure of a forgotten call stays silent after reset", async () => {
    const call = deferred();
    const { switcher } = setup(() => call.promise);
    const done = switcher.toggle("dock_child_lock", LOCK, "off");
    switcher.reset();
    call.reject(new Error("late"));
    await done;
    expect(roles(switcher.failedRoles)).toEqual([]);
  });

  it("AC-234: a late answer of a forgotten call does not end a newer pending call", async () => {
    const calls: Deferred[] = [];
    const { switcher } = setup(() => {
      const d = deferred();
      calls.push(d);
      return d.promise;
    });
    const oldCall = switcher.toggle("dock_child_lock", LOCK, "off");
    switcher.reset();
    void switcher.toggle("dock_child_lock", LOCK, "off");
    calls[0]?.resolve();
    await oldCall;
    expect(roles(switcher.pendingRoles)).toEqual(["dock_child_lock"]);
  });

  it("AC-234: hostDisconnected forgets pending and failed", async () => {
    const call = deferred();
    const { switcher } = setup(() => call.promise);
    void switcher.toggle("dock_child_lock", LOCK, "off");
    switcher.hostDisconnected();
    expect(roles(switcher.pendingRoles)).toEqual([]);
  });

  it("AC-234: reset requests a host update", () => {
    const { host, switcher } = setup();
    switcher.reset();
    expect(host.requestUpdate).toHaveBeenCalled();
  });
});
