import { expect, test } from "@playwright/test";
import {
  DASHBOARD,
  DRIVER,
  FOREIGN,
  fakeProvisionHa,
  MAIN,
  RESOURCE,
  TEST_ENTITY,
} from "./provision-fakes";
import { FAKE_TOKEN, FAKE_URL, rejectionMessage, resolveConfig } from "./support";

// Harness tests for src/setup.ts, the glue of the project `ha-setup` (ADR 0003, data flow steps
// 1 to 4): AC-7, AC-9, AC-13, AC-16. setup/ha.setup.ts only calls this function.
//
// Contract the tests pin down:
//   runSetup({ env, config, createClient, deploy, readBuild, warn? }) -> Promise<void>
//     1. runSetupPreflight with the given env (runner check first, then token, admin, version)
//     2. checkEntities for the configuration (AC-7), with the client of the preflight
//     3. provision({ client, config, deploy, readBuild }) with exactly that client
//     createClient is called once. An error of step 1 or 2 is rethrown unchanged and deploy is
//     not called, nothing is created in the instance.

type SetupModule = typeof import("../src/setup");

let setupModule: SetupModule;
test.beforeAll(async () => {
  setupModule = await import("../src/setup");
});

const ENV = { HA_E2E_RUNNER: "1", HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN };
const BUILD = "export const card = 'current build';";

function harness(options: { apiStatus?: number; missing?: string[] } = {}) {
  const ha = fakeProvisionHa({
    served: BUILD,
    states: {
      [MAIN]: { state: "1", attributes: {} },
      [DRIVER]: { state: "10", attributes: {} },
      [FOREIGN]: { state: "off", attributes: {} },
    },
  });
  for (const id of options.missing ?? []) delete ha.states[id];
  const created: Array<{ url: string; token: string }> = [];
  const calls: string[] = [];
  const client = {
    ...ha.client,
    rest: async (method: string, path: string, body?: unknown) => {
      if (path === "/api/") {
        return { status: options.apiStatus ?? 200, body: { message: "API running." }, text: "" };
      }
      if (path === "/api/config") {
        return { status: 200, body: { version: "2026.12.2" }, text: "" };
      }
      return ha.client.rest(method, path, body);
    },
    currentUser: async () => ({ id: "u", name: "e2e", is_owner: false, is_admin: true }),
  };
  const run = (env: NodeJS.ProcessEnv = ENV) =>
    setupModule.runSetup({
      env,
      config: resolveConfig(),
      createClient: (clientOptions) => {
        created.push(clientOptions);
        return client;
      },
      deploy: async () => {
        calls.push("deploy");
      },
      readBuild: async () => BUILD,
      warn: () => undefined,
    });
  return { ha, created, calls, run };
}

test.describe("AC-13: the glue of the setup project", () => {
  test("AC-13: provision works with the client created for the preflight", async () => {
    const { ha, run } = harness();

    await run();

    expect(ha.resources.map((entry) => entry.url)).toEqual([RESOURCE]);
    expect(ha.dashboards.map((entry) => entry.url_path)).toEqual([DASHBOARD]);
    expect(TEST_ENTITY in ha.states).toBe(true);
  });

  test("AC-13: the client is created exactly once, with url and token of the environment", async () => {
    const { created, run } = harness();

    await run();

    expect(created).toEqual([{ url: FAKE_URL, token: FAKE_TOKEN }]);
  });
});

test.describe("AC-11: a failing preflight stops everything", () => {
  test("AC-11: a rejected token rejects and nothing is built", async () => {
    const { calls, run } = harness({ apiStatus: 401 });

    const message = await rejectionMessage(run());

    expect(message).toContain("Token ungültig");
    expect(calls).toEqual([]);
  });

  test("AC-9: without the runner marker nothing is created and nothing is built", async () => {
    const { created, calls, run } = harness();

    const message = await rejectionMessage(run({ HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN }));

    expect(message).toContain("test:ha");
    expect(created).toEqual([]);
    expect(calls).toEqual([]);
  });
});

test.describe("AC-7: the entity check runs before anything is built or created", () => {
  test("AC-7: a missing entity rejects with its id and configuration.yaml", async () => {
    const { run } = harness({ missing: [FOREIGN] });

    const message = await rejectionMessage(run());

    expect(message).toContain(FOREIGN);
    expect(message).toContain("configuration.yaml");
  });

  test("AC-7: a missing entity means deploy is not called", async () => {
    const { calls, run } = harness({ missing: [DRIVER] });

    await rejectionMessage(run());

    expect(calls).toEqual([]);
  });

  test("AC-7: a missing entity means nothing is created in the instance", async () => {
    const { ha, run } = harness({ missing: [MAIN] });

    await rejectionMessage(run());

    expect(ha.resources).toEqual([]);
    expect(ha.dashboards).toEqual([]);
    expect(TEST_ENTITY in ha.states).toBe(false);
  });
});
