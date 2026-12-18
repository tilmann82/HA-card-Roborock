import { expect, test } from "@playwright/test";
import {
  closedPortUrl,
  createFakeWebSocket,
  withFakeHa,
  withSilentServer,
} from "./ha-server-fakes";
import { FAKE_TOKEN, rejectionMessage } from "./support";

// Preflight against the REAL HA client (ADR 0003, increment 3): closed port, instance that does
// not answer in time, rejected token, non-admin over WebSocket. The fake-client cases of
// increment 2 live in preflight.spec.ts. Serves AC-10, AC-11, AC-12 and AC-22.

type ClientModule = typeof import("../src/ha-client");
type PreflightModule = typeof import("../src/preflight");

let clientModule: ClientModule;
let preflight: PreflightModule;
test.beforeAll(async () => {
  clientModule = await import("../src/ha-client");
  preflight = await import("../src/preflight");
});
const createHaClient: ClientModule["createHaClient"] = (options) =>
  clientModule.createHaClient(options);
const runPreflight: PreflightModule["runPreflight"] = (client, url) =>
  preflight.runPreflight(client, url);

const SHORT_TIMEOUT_MS = 100;

test.describe("AC-12: expected version", () => {
  test("AC-12: the pinned version is 2026.12.2", () => {
    expect(preflight.EXPECTED_HA_VERSION).toBe("2026.12.2");
  });
});

test.describe("AC-10: preflight step 1 with the real client, closed port", () => {
  test("AC-10: the message names the url and points to pnpm ha:up", async () => {
    const url = await closedPortUrl();
    const client = createHaClient({ url, token: FAKE_TOKEN });

    const message = await rejectionMessage(runPreflight(client, url));

    expect(message).toContain(url);
    expect(message).toContain("pnpm ha:up");
  });

  test("AC-22: the message for an unreachable instance does not contain the token", async () => {
    const url = await closedPortUrl();
    const client = createHaClient({ url, token: FAKE_TOKEN });

    const message = await rejectionMessage(runPreflight(client, url));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });
});

test.describe("AC-10: preflight step 1 with the real client, silent instance", () => {
  test.describe.configure({ timeout: 5_000 });

  test("AC-10: a timeout names the url", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(runPreflight(client, url));

      expect(message).toContain(url);
    });
  });

  test("AC-10: a timeout points to pnpm ha:up", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(runPreflight(client, url));

      expect(message).toContain("pnpm ha:up");
    });
  });

  test("AC-22: a timeout does not contain the token", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(runPreflight(client, url));

      expect(message).not.toBe("");
      expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
    });
  });
});

test.describe("AC-11: preflight steps 2 and 3 with the real client", () => {
  test("AC-11: a rejecting server gives Token ungültig and never leaks the token", async () => {
    await withFakeHa(
      () => ({ status: 401, json: { message: "401: Unauthorized" } }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        const message = await rejectionMessage(runPreflight(client, fake.url));

        expect(message).toContain("Token ungültig");
        expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
      },
    );
  });

  test("AC-11: a non-admin from auth/current_user is reported as Nutzer ist kein Admin", async () => {
    const socket = createFakeWebSocket({
      onCommand: () => ({ result: { id: "abc", name: "e2e", is_owner: false, is_admin: false } }),
    });
    await withFakeHa(
      () => ({ status: 200, json: { message: "API running." } }),
      async (fake) => {
        const client = createHaClient({
          url: fake.url,
          token: FAKE_TOKEN,
          webSocket: socket.WebSocketImpl,
        });

        const message = await rejectionMessage(runPreflight(client, fake.url));

        expect(message).toContain("Nutzer ist kein Admin");
        expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
      },
    );
  });

  test("AC-12: a different version over the real client is a warning, not an error", async () => {
    const socket = createFakeWebSocket({
      onCommand: () => ({ result: { id: "abc", name: "e2e", is_owner: false, is_admin: true } }),
    });
    await withFakeHa(
      (request) =>
        request.path === "/api/config"
          ? { status: 200, json: { version: "2026.11.0" } }
          : { status: 200, json: { message: "API running." } },
      async (fake) => {
        const client = createHaClient({
          url: fake.url,
          token: FAKE_TOKEN,
          webSocket: socket.WebSocketImpl,
        });

        const result = await runPreflight(client, fake.url);

        expect(result.version).toBe("2026.11.0");
        expect(result.warning).toContain("2026.12.2");
      },
    );
  });
});
