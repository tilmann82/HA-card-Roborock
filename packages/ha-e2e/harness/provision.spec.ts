import { expect, test } from "@playwright/test";
import {
  DASHBOARD,
  DRIVER,
  DRIVER_BASELINE,
  type FakeProvisionHa,
  type FakeProvisionOptions,
  FOREIGN,
  fakeProvisionHa,
  RESOURCE,
  TEST_ENTITY,
} from "./provision-fakes";
import { rejectionMessage, resolveConfig } from "./support";

// Harness tests for src/provision.ts (ADR 0003; the mechanics of ADR 0004 of the source apply):
// AC-13 (desired state from an empty instance), AC-14 (existing state with deviations, resource
// exactly once), AC-15 (the instance serves the build of the current source), AC-16 (a failing
// step is named, the setup cleans up after itself and rethrows), AC-21 (running twice).
//
// Contract the tests pin down (the real HaClient is replaced by the stateful fake):
//   provision({ client, config, deploy, readBuild }) -> Promise<void>
//     client: Pick<HaClient, "rest" | "callWs">; config: ResolvedConfig of the card
//     deploy(): runs the build script of the card, rejects when it fails
//     readBuild(): content of the build file after the deploy
//   Steps in this order, each with a German name that every failure message contains:
//     "Karte bauen und ausliefern": deploy(), then GET <config.resourceUrl> must answer 200 with
//        exactly the content of readBuild() (compared as raw text); otherwise reject with a hint
//        to the build, the volume and a "Neustart" of Home Assistant
//     "Ressource": list with `lovelace/resources`; entries with exactly the url config.resourceUrl
//        are reduced to one of type "module" (first updated, others deleted, none: created);
//        entries with other urls (also the same path with a query) stay untouched
//     "Dashboard": `lovelace/dashboards/list`; create (meta of desiredState) when the url_path is
//        missing, otherwise update the metadata; then `lovelace/config/save` with the dashboard
//        configuration of desiredState
//     "Testentität": POST /api/states/<config.testEntity> with the desired state, and
//        POST /api/services/<domain>/set_value { entity_id, value: driver.initial } for the driver
//   Fails a step from "Karte bauen und ausliefern" on, provision runs cleanupTestState and then
//   rejects with the error of the step (message names the step). A failing cleanup does not hide
//   that error but is added ("Aufräumen ebenfalls fehlgeschlagen"). The foreign entity is never
//   touched.
//   A WebSocket answer that is not an array (`lovelace/resources`, `lovelace/dashboards/list`)
//   rejects with a message naming the step, the command type and "unerwartete Antwort"; nothing
//   is created or changed after that.

type ProvisionModule = typeof import("../src/provision");
type DesiredStateModule = typeof import("../src/desired-state");

let provisionModule: ProvisionModule;
let desiredModule: DesiredStateModule;
test.beforeAll(async () => {
  provisionModule = await import("../src/provision");
  desiredModule = await import("../src/desired-state");
});

const BUILD = "export const card = 'current build';";
const STEPS = ["Karte bauen und ausliefern", "Ressource", "Dashboard", "Testentität"] as const;

interface Setup {
  ha: FakeProvisionHa;
  run: () => Promise<void>;
}

function setup(options: FakeProvisionOptions = {}, deployError?: Error, build = BUILD): Setup {
  const ha = fakeProvisionHa({ served: build, ...options });
  return {
    ha,
    run: () =>
      provisionModule.provision({
        client: ha.client,
        config: resolveConfig(),
        deploy: async () => {
          ha.calls.push("deploy");
          if (deployError) throw deployError;
        },
        readBuild: async () => build,
      }),
  };
}

const desired = () => desiredModule.desiredState(resolveConfig());

test.describe("AC-13: empty instance gets the desired state", () => {
  test("AC-13: the resource is created exactly once with type module", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.resources.map(({ url, type }) => ({ url, type }))).toEqual([
      { url: RESOURCE, type: "module" },
    ]);
  });

  test("AC-13: the dashboard is created with the desired metadata", async () => {
    const { ha, run } = setup();

    await run();

    const { url_path, title, mode, require_admin, show_in_sidebar } = ha.dashboards[0] ?? {};
    expect({ url_path, title, mode, require_admin, show_in_sidebar }).toEqual(
      desired().dashboard.meta,
    );
    expect(ha.dashboards).toHaveLength(1);
  });

  test("AC-13: the dashboard holds the desired configuration", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.dashboardConfigs[DASHBOARD]).toEqual(desired().dashboard.config);
  });

  test("AC-13: the test entity is created with the desired state and attributes", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.states[TEST_ENTITY]).toEqual(desired().testEntity.state);
  });

  test("AC-13: the driver entity is set to its initial value", async () => {
    const { ha, run } = setup({ states: { [DRIVER]: { state: "25", attributes: {} } } });

    await run();

    expect(ha.states[DRIVER]?.state).toBe(String(DRIVER_BASELINE));
  });

  test("AC-13: the steps run in the order build, resource, dashboard, test entity", async () => {
    const { ha, run } = setup();

    await run();

    const order = [
      "deploy",
      "ws lovelace/resources/create",
      "ws lovelace/dashboards/create",
      "ws lovelace/config/save",
      `rest POST /api/states/${TEST_ENTITY}`,
    ].map((call) => ha.calls.indexOf(call));
    expect(
      order.every((position) => position >= 0),
      `positions ${order.join(", ")}`,
    ).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  test("AC-13: the foreign entity is never touched", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.calls.filter((call) => call.includes(FOREIGN))).toEqual([]);
  });
});

test.describe("AC-14: existing state with deviations is corrected", () => {
  const resource = (id: string, url: string, type = "module") => ({ id, type, url });

  test("AC-14: duplicate resources are reduced to exactly one", async () => {
    const { ha, run } = setup({
      resources: [resource("a", RESOURCE), resource("b", RESOURCE), resource("c", RESOURCE)],
    });

    await run();

    expect(ha.resources.filter((entry) => entry.url === RESOURCE)).toHaveLength(1);
  });

  test("AC-14: the remaining resource has the type module", async () => {
    const { ha, run } = setup({
      resources: [resource("a", RESOURCE, "js"), resource("b", RESOURCE)],
    });

    await run();

    expect(ha.resources.find((entry) => entry.url === RESOURCE)?.type).toBe("module");
  });

  test("AC-14: the first resource is updated instead of recreated", async () => {
    const { ha, run } = setup({ resources: [resource("a", RESOURCE, "js")] });

    await run();

    expect(ha.resources.map((entry) => entry.id)).toEqual(["a"]);
  });

  test("AC-14: resources with other paths stay untouched", async () => {
    const other = resource("x", "/local/other-card.js", "js");
    const { ha, run } = setup({ resources: [other, resource("a", RESOURCE)] });

    await run();

    expect(ha.resources.find((entry) => entry.id === "x")).toEqual(other);
  });

  test("AC-14: a resource with a query on the path is not treated as a duplicate", async () => {
    const withQuery = resource("q", `${RESOURCE}?v=1`);
    const { ha, run } = setup({ resources: [resource("a", RESOURCE), withQuery] });

    await run();

    expect(ha.resources.find((entry) => entry.id === "q")).toEqual(withQuery);
  });

  test("AC-14: a resource with a query does not count as the one resource", async () => {
    const { ha, run } = setup({ resources: [resource("q", `${RESOURCE}?v=1`)] });

    await run();

    expect(ha.resources.filter((entry) => entry.url === RESOURCE)).toHaveLength(1);
  });

  test("AC-14: an existing dashboard with another title is updated, not duplicated", async () => {
    const { ha, run } = setup({
      dashboards: [
        {
          id: DASHBOARD,
          url_path: DASHBOARD,
          title: "Alt",
          mode: "storage",
          require_admin: false,
          show_in_sidebar: false,
        },
      ],
    });

    await run();

    expect(ha.dashboards).toHaveLength(1);
    expect(ha.dashboards[0]).toMatchObject({
      title: desired().dashboard.meta.title,
      require_admin: true,
      show_in_sidebar: true,
    });
  });

  test("AC-14: an existing dashboard configuration with other content is overwritten", async () => {
    const { ha, run } = setup({
      dashboards: [{ id: DASHBOARD, url_path: DASHBOARD, title: "E2E fake" }],
      dashboardConfigs: {
        [DASHBOARD]: { views: [{ path: "alt", cards: [{ type: "markdown", content: "stale" }] }] },
      },
    });

    await run();

    expect(ha.dashboardConfigs[DASHBOARD]).toEqual(desired().dashboard.config);
  });

  test("AC-14: a leftover test entity is replaced by the base state", async () => {
    const { ha, run } = setup({
      states: { [TEST_ENTITY]: { state: "99", attributes: { friendly_name: "Rest" } } },
    });

    await run();

    expect(ha.states[TEST_ENTITY]).toEqual(desired().testEntity.state);
  });

  test("AC-21: running twice gives the same state as running once", async () => {
    const { ha, run } = setup();
    await run();
    const snapshot = () =>
      structuredClone({
        resources: ha.resources,
        dashboards: ha.dashboards,
        configs: ha.dashboardConfigs,
        states: ha.states,
      });
    const once = snapshot();

    await run();

    expect(snapshot()).toEqual(once);
  });
});

test.describe("AC-15: the instance serves the build of the current source", () => {
  test("AC-15: the card is built and delivered exactly once per run", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.calls.filter((call) => call === "deploy")).toHaveLength(1);
  });

  test("AC-15: the served file is compared after the deploy", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.calls.indexOf("deploy")).toBeLessThan(ha.calls.indexOf(`rest GET ${RESOURCE}`));
  });

  test("AC-15: an older build on the instance aborts with the step name", async () => {
    const { run } = setup({ served: "export const card = 'old build';" });

    const message = await rejectionMessage(run());

    expect(message).toContain("Karte bauen und ausliefern");
  });

  test("AC-15: an older build points to the build, the volume and a restart", async () => {
    const { run } = setup({ served: "export const card = 'old build';" });

    const message = await rejectionMessage(run());

    expect(message).toContain("Neustart");
  });

  test("AC-15: status 404 for the card file aborts and points to a restart", async () => {
    const { run } = setup({ served: undefined });

    const message = await rejectionMessage(run());

    expect(message).toContain("Karte bauen und ausliefern");
    expect(message).toContain("Neustart");
  });

  test("AC-15: a build that parses as JSON is compared as raw text and matches", async () => {
    const { run } = setup({}, undefined, '{"card": "current build"}');

    const message = await rejectionMessage(run());

    expect(message).toBe("");
  });

  test("AC-15: a build that only differs in trailing whitespace is not the current build", async () => {
    const { run } = setup({ served: `${BUILD}\n` });

    const message = await rejectionMessage(run());

    expect(message).toContain("Karte bauen und ausliefern");
  });

  test("AC-15: a JSON build that only differs in whitespace is not the current build", async () => {
    const { run } = setup(
      { served: '{ "card":  "current build" }' },
      undefined,
      '{"card":"current build"}',
    );

    const message = await rejectionMessage(run());

    expect(message).toContain("Karte bauen und ausliefern");
  });

  test("AC-15: an older build stops before resource and dashboard are touched", async () => {
    const { ha, run } = setup({ served: "old" });

    await rejectionMessage(run());

    expect(ha.calls.filter((call) => call.startsWith("ws lovelace/"))).toEqual([]);
  });

  test("AC-16: a failing deploy aborts with the step name before anything is compared", async () => {
    const { ha, run } = setup({}, new Error("vite build failed"));

    const message = await rejectionMessage(run());

    expect(message).toContain("Karte bauen und ausliefern");
    expect(ha.calls).not.toContain(`rest GET ${RESOURCE}`);
  });
});

test.describe("AC-16: a failing step is named and the setup cleans up", () => {
  const failures: Array<{ step: (typeof STEPS)[number]; failOn: string }> = [
    { step: "Ressource", failOn: "ws lovelace/resources" },
    { step: "Dashboard", failOn: "ws lovelace/dashboards/list" },
    { step: "Dashboard", failOn: "ws lovelace/config/save" },
    { step: "Testentität", failOn: `rest POST /api/states/${TEST_ENTITY}` },
    { step: "Testentität", failOn: "rest POST /api/services/input_number/set_value" },
  ];

  for (const { step, failOn } of failures) {
    test(`AC-16: a failure of ${failOn} names the step ${step}`, async () => {
      const { run } = setup({ failOn: [failOn] });

      const message = await rejectionMessage(run());

      expect(message).toContain(step);
    });
  }

  test("AC-16: a failing dashboard step does not name the later step Testentität", async () => {
    const { run } = setup({ failOn: ["ws lovelace/dashboards/list"] });

    const message = await rejectionMessage(run());

    expect(message).not.toContain("Testentität");
  });

  test("AC-16: after a failing dashboard step the test entity is deleted", async () => {
    const { ha, run } = setup({
      failOn: ["ws lovelace/dashboards/list"],
      states: { [TEST_ENTITY]: { state: "99", attributes: {} } },
    });

    await rejectionMessage(run());

    expect(TEST_ENTITY in ha.states).toBe(false);
  });

  test("AC-16: after a failing dashboard step the driver entity is back at its initial value", async () => {
    const { ha, run } = setup({
      failOn: ["ws lovelace/dashboards/list"],
      states: { [DRIVER]: { state: "25", attributes: {} } },
    });

    await rejectionMessage(run());

    expect(ha.states[DRIVER]?.state).toBe(String(DRIVER_BASELINE));
  });

  test("AC-16: after a failing build step the setup cleans up as well", async () => {
    const { ha, run } = setup(
      { states: { [TEST_ENTITY]: { state: "99", attributes: {} } } },
      new Error("vite build failed"),
    );

    await rejectionMessage(run());

    expect(TEST_ENTITY in ha.states).toBe(false);
  });

  test("AC-16: a failing cleanup does not hide the failed step", async () => {
    const { run } = setup({
      failOn: ["ws lovelace/dashboards/list", `rest DELETE /api/states/${TEST_ENTITY}`],
    });

    const message = await rejectionMessage(run());

    expect(message).toContain("Dashboard");
    expect(message).toContain("simulated failure of ws lovelace/dashboards/list");
  });

  test("AC-16: a failing cleanup is reported in the message next to the step", async () => {
    const { run } = setup({
      failOn: ["ws lovelace/dashboards/list", `rest DELETE /api/states/${TEST_ENTITY}`],
    });

    const message = await rejectionMessage(run());

    expect(message).toContain("Aufräumen ebenfalls fehlgeschlagen");
  });

  test("AC-16: a successful cleanup does not claim that it failed", async () => {
    const { run } = setup({ failOn: ["ws lovelace/dashboards/list"] });

    const message = await rejectionMessage(run());

    expect(message).not.toBe("");
    expect(message).not.toContain("Aufräumen ebenfalls fehlgeschlagen");
  });

  const unexpectedShapes: Array<{ step: string; type: string }> = [
    { step: "Ressource", type: "lovelace/resources" },
    { step: "Dashboard", type: "lovelace/dashboards/list" },
  ];

  for (const { step, type } of unexpectedShapes) {
    for (const answer of [{ message: "not a list" }, null]) {
      test(`AC-16: ${type} answering ${JSON.stringify(answer)} names step and command`, async () => {
        const { run } = setup({ wsResults: { [type]: answer } });

        const message = await rejectionMessage(run());

        expect(message).toContain(step);
        expect(message).toContain(type);
        expect(message).toContain("unerwartete Antwort");
      });
    }

    test(`AC-16: ${type} answering a non-array does not leak a TypeError`, async () => {
      const { run } = setup({ wsResults: { [type]: { message: "not a list" } } });

      const message = await rejectionMessage(run());

      expect(message).not.toBe("");
      expect(message).not.toContain("is not a function");
    });
  }

  test("AC-16: a test entity POST answered with status 500 names the step and the status", async () => {
    const { run } = setup({ statusOn: { [`rest POST /api/states/${TEST_ENTITY}`]: 500 } });

    const message = await rejectionMessage(run());

    expect(message).toContain("Testentität");
    expect(message).toContain("500");
  });

  test("AC-16: a successful run does not delete the test entity", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.calls).not.toContain(`rest DELETE /api/states/${TEST_ENTITY}`);
  });
});
