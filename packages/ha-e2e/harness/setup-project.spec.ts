import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import config from "../playwright.ha.config";
import { closedPortUrl, withFakeHa } from "./ha-server-fakes";
import {
  cleanupScratch,
  createFixtureRepo,
  createLinkedCardDir,
  FAKE_TOKEN,
  FAKE_URL,
  runPlaywright,
} from "./support";

// Harness tests for the wiring of the project `ha-setup` (ADR 0003, data flow step 4): project
// chain harness -> ha-setup -> ha -> ha-teardown, runner check as first step of the setup test,
// preflight messages through the real HA client. The setup project is started as a child process
// with `--no-deps` and a fixture card folder (HA_E2E_CARD_DIR), so no instance is needed: the
// local fake server or a closed port stands in for Home Assistant.
//
// Contract the tests pin down (playwright.ha.config.ts, setup/ha.setup.ts):
//   project `ha-setup`: testDir `setup/` of this package, depends on `harness`, names `ha-teardown`
//     as its teardown, longer timeout than 30 s (the build runs there)
//   project `ha`: depends on `ha-setup`; project `ha-teardown` has no dependencies of its own
//   one worker, not fully parallel (AC-20)
//   The setup test reads the configuration of HA_E2E_CARD_DIR, then calls runSetup.

test.afterAll(cleanupScratch);

test.describe("AC-16: the project chain stops the instance tests when the setup fails", () => {
  test("AC-16: the project ha depends on ha-setup", () => {
    const project = config.projects?.find((entry) => entry.name === "ha");

    expect(project?.dependencies).toContain("ha-setup");
  });

  test("AC-16: the project ha-setup depends on harness", () => {
    const project = config.projects?.find((entry) => entry.name === "ha-setup");

    expect(project?.dependencies).toContain("harness");
  });

  test("AC-16: the setup project has more than the default test timeout for the build", () => {
    const project = config.projects?.find((entry) => entry.name === "ha-setup");

    expect(project?.timeout ?? 0).toBeGreaterThan(30_000);
  });

  test("AC-19: ha-setup names ha-teardown as its teardown", () => {
    const project = config.projects?.find((entry) => entry.name === "ha-setup");

    expect(project?.teardown).toBe("ha-teardown");
  });

  test("AC-19: the project ha-teardown exists and has no dependencies of its own", () => {
    const project = config.projects?.find((entry) => entry.name === "ha-teardown");

    expect(project).toBeDefined();
    expect(project?.dependencies ?? []).toEqual([]);
  });

  test("AC-20: the tests run with one worker and not fully parallel", () => {
    expect(config.workers).toBe(1);
    expect(config.fullyParallel).toBe(false);
  });

  test("AC-16: listing shows harness, ha-setup, ha and ha-teardown in this order", async () => {
    const card = createLinkedCardDir("ha-e2e-chain-card-");
    const spec = join(card, "e2e-ha", "marker.spec.ts");
    mkdirSync(dirname(spec), { recursive: true });
    writeFileSync(
      spec,
      'import { test } from "@factory/ha-e2e";\ntest("chain marker", () => {});\n',
    );

    const { output } = await runPlaywright(["--project=ha", "--list"], {
      HA_E2E_RUNNER: "1",
      HA_E2E_CARD_DIR: card,
    });

    // Playwright prints paths relative to the top-level testDir, so only the file name is pinned,
    // on the same line as the project name.
    const order = [
      /\[harness\] ›/,
      /\[ha-setup\] ›[^\n]*ha\.setup\.ts/,
      /\[ha\] ›[^\n]*marker\.spec\.ts/,
    ].map((marker) => output.search(marker));
    expect(
      order.every((position) => position >= 0),
      `positions ${order.join(", ")}`,
    ).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const teardown = await runPlaywright(["--project=ha-teardown", "--list"], {
      HA_E2E_RUNNER: "1",
      HA_E2E_CARD_DIR: card,
    });
    expect(teardown.output).toMatch(/\[ha-teardown\] ›[^\n]*ha\.teardown\.ts/);
  });
});

function runSetupProject(env: Record<string, string>, cardDir: string) {
  return runPlaywright(["--project=ha-setup", "--no-deps"], {
    ...env,
    HA_E2E_CARD_DIR: cardDir,
  });
}

test.describe("AC-9: the setup test checks the runner marker first", () => {
  test("AC-9: without HA_E2E_RUNNER the setup test fails and points to test:ha", async () => {
    const { cardDir } = createFixtureRepo();

    const { status, output } = await runSetupProject(
      { HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN },
      cardDir,
    );

    expect(output).toContain("test:ha");
    expect(status).not.toBe(0);
  });

  test("AC-9: without HA_E2E_RUNNER the setup test does not contact the instance", async () => {
    const { cardDir } = createFixtureRepo();
    await withFakeHa(
      () => ({ status: 200, json: { message: "API running." } }),
      async (fake) => {
        const { output } = await runSetupProject(
          { HA_E2E_URL: fake.url, HA_E2E_TOKEN: FAKE_TOKEN },
          cardDir,
        );

        expect(output).toContain("test:ha");
        expect(fake.requests).toHaveLength(0);
      },
    );
  });

  test("AC-22: without HA_E2E_RUNNER the output contains neither token nor url", async () => {
    const { cardDir } = createFixtureRepo();

    const { output } = await runSetupProject(
      { HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN },
      cardDir,
    );

    expect(output).toContain("test:ha");
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    expect(output).not.toContain(FAKE_URL);
  });
});

test.describe("AC-10/AC-11: the setup test runs the preflight and reports its message", () => {
  test("AC-10: an unreachable instance fails the setup with url and pnpm ha:up", async () => {
    const { cardDir } = createFixtureRepo();
    const url = await closedPortUrl();

    const { status, output } = await runSetupProject(
      { HA_E2E_RUNNER: "1", HA_E2E_URL: url, HA_E2E_TOKEN: FAKE_TOKEN },
      cardDir,
    );

    expect(output).toContain(url);
    expect(output).toContain("pnpm ha:up");
    expect(status).not.toBe(0);
  });

  test("AC-22: an unreachable instance does not print the token", async () => {
    const { cardDir } = createFixtureRepo();
    const url = await closedPortUrl();

    const { output } = await runSetupProject(
      { HA_E2E_RUNNER: "1", HA_E2E_URL: url, HA_E2E_TOKEN: FAKE_TOKEN },
      cardDir,
    );

    expect(output).toContain("pnpm ha:up");
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-16: a failing step aborts the setup with exit code not 0 and names the step", async () => {
    const { cardDir } = createFixtureRepo();
    // The plain HTTP server answers /api/ but does not speak the WebSocket protocol: step "Admin" fails.
    await withFakeHa(
      () => ({ status: 200, json: { message: "API running." } }),
      async (fake) => {
        const { status, output } = await runSetupProject(
          { HA_E2E_RUNNER: "1", HA_E2E_URL: fake.url, HA_E2E_TOKEN: FAKE_TOKEN },
          cardDir,
        );

        expect(output).toContain("Admin");
        expect(output).toContain("pnpm ha:up");
        expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
        expect(status).not.toBe(0);
      },
    );
  });

  test("AC-11: a rejected token fails the setup with Token ungültig and without the token", async () => {
    const { cardDir } = createFixtureRepo();
    await withFakeHa(
      () => ({ status: 401, json: { message: "401: Unauthorized" } }),
      async (fake) => {
        const { status, output } = await runSetupProject(
          { HA_E2E_RUNNER: "1", HA_E2E_URL: fake.url, HA_E2E_TOKEN: FAKE_TOKEN },
          cardDir,
        );

        expect(output).toContain("Token ungültig");
        expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
        expect(status).not.toBe(0);
      },
    );
  });
});
