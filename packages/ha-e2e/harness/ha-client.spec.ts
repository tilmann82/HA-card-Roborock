import { expect, test } from "@playwright/test";
import {
  closedPortUrl,
  createFakeWebSocket,
  withFakeHa,
  withSilentServer,
} from "./ha-server-fakes";
import { FAKE_TOKEN, rejectionMessage } from "./support";

// Harness tests for src/ha-client.ts (ADR 0003, module `ha-client`; decision 6A / H12):
// REST with fetch, one WebSocket connection per `callWs` call, `auth/current_user`. REST runs
// against a local HTTP server, the WebSocket is injected. Serves AC-10 (unreachable instance),
// AC-11 (token, admin) and AC-22 (the token is never part of a message).
//
// Contract the tests pin down:
//   createHaClient({ url, token, webSocket?, timeoutMs? }) -> HaClient
//     url: base URL, with or without trailing slash; webSocket: WebSocket implementation (default:
//     global); timeoutMs: upper bound per REST request and per WebSocket call (default 10 s), the
//     failure message then says "Zeitüberschreitung"
//   client.rest(method, path, body?) -> Promise<{ status: number; body: unknown; text: string }>
//     Sends `Authorization: Bearer <token>`. HTTP error statuses are returned, not thrown.
//     Network errors reject with a message that names method and path, never the token. When the
//     error has `cause.code` (e.g. ECONNREFUSED), only that code string is appended, never the
//     cause itself (its message may contain host, port or headers).
//   client.callWs(message) -> Promise<unknown>
//     Opens <ws-url>/api/websocket, answers auth_required with {type:"auth", access_token}, sends
//     the message with a numeric `id`, resolves with `result`, closes the socket afterwards.
//     Rejects when auth fails ("auth_invalid" in the message), when the command fails (type and
//     error code in the message) or when the connection fails. Never the token in a message.
//   client.currentUser() -> Promise<{ id; name; is_owner; is_admin }>
//     Same as callWs({ type: "auth/current_user" }); a result without a boolean `is_admin`
//     rejects with "unerwartete Antwort".

type ClientModule = typeof import("../src/ha-client");

// Loaded in beforeAll, so a missing module fails these tests and not the whole run.
let clientModule: ClientModule;
test.beforeAll(async () => {
  clientModule = await import("../src/ha-client");
});
const createHaClient: ClientModule["createHaClient"] = (options) =>
  clientModule.createHaClient(options);

const USER = { id: "abc", name: "e2e", is_owner: false, is_admin: true };

// Short injected timeout (option `timeoutMs`): tests wait on the promise, never on a fixed delay.
const SHORT_TIMEOUT_MS = 100;

test.describe("AC-11: REST requests of the client", () => {
  test("AC-11: sends the token as bearer authorization", async () => {
    await withFakeHa(
      () => ({ status: 200, json: { message: "API running." } }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        await client.rest("GET", "/api/");

        expect(fake.requests[0]?.headers.authorization).toBe(`Bearer ${FAKE_TOKEN}`);
      },
    );
  });

  test("AC-11: requests the given method and path", async () => {
    await withFakeHa(
      () => ({ status: 200, json: {} }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        await client.rest("GET", "/api/config");

        expect([fake.requests[0]?.method, fake.requests[0]?.path]).toEqual(["GET", "/api/config"]);
      },
    );
  });

  test("AC-11: a trailing slash on the base url does not double the slash", async () => {
    await withFakeHa(
      () => ({ status: 200, json: {} }),
      async (fake) => {
        const client = createHaClient({ url: `${fake.url}/`, token: FAKE_TOKEN });

        await client.rest("GET", "/api/");

        expect(fake.requests[0]?.path).toBe("/api/");
      },
    );
  });

  test("AC-11: returns status, parsed JSON body and the raw text", async () => {
    await withFakeHa(
      () => ({ status: 200, json: { version: "2026.12.2" } }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        const response = await client.rest("GET", "/api/config");

        expect(response).toEqual({
          status: 200,
          body: { version: "2026.12.2" },
          text: JSON.stringify({ version: "2026.12.2" }),
        });
      },
    );
  });

  test("AC-11: returns status 401 instead of throwing", async () => {
    await withFakeHa(
      () => ({ status: 401, json: { message: "nope" } }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        const response = await client.rest("GET", "/api/");

        expect(response.status).toBe(401);
      },
    );
  });

  test("AC-11: sends a JSON body with POST", async () => {
    await withFakeHa(
      () => ({ status: 200, json: {} }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        await client.rest("POST", "/api/states/sensor.x", { state: "1" });

        const request = fake.requests[0];
        expect([request?.method, request?.headers["content-type"], request?.body]).toEqual([
          "POST",
          "application/json",
          JSON.stringify({ state: "1" }),
        ]);
      },
    );
  });
});

test.describe("AC-10: REST errors name method and path but never the token", () => {
  test("AC-10: an unreachable instance rejects", async () => {
    const client = createHaClient({ url: await closedPortUrl(), token: FAKE_TOKEN });

    await expect(client.rest("GET", "/api/")).rejects.toThrow();
  });

  test("AC-10: rejection message names method and path", async () => {
    const client = createHaClient({ url: await closedPortUrl(), token: FAKE_TOKEN });

    const message = await rejectionMessage(client.rest("GET", "/api/"));

    expect(message).toContain("GET /api/");
  });

  test("AC-22: rejection message does not contain the token", async () => {
    const client = createHaClient({ url: await closedPortUrl(), token: FAKE_TOKEN });

    const message = await rejectionMessage(client.rest("GET", "/api/"));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-10: a refused connection appends the error code ECONNREFUSED", async () => {
    const client = createHaClient({ url: await closedPortUrl(), token: FAKE_TOKEN });

    const message = await rejectionMessage(client.rest("GET", "/api/"));

    expect(message).toContain("ECONNREFUSED");
  });

  test("AC-22: only the code of the cause is appended, never the cause message", async () => {
    const original = globalThis.fetch;
    const cause = Object.assign(new Error(`connect failed for ${FAKE_TOKEN} at 10.1.2.3:8123`), {
      code: "ECONNRESET",
    });
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed", { cause });
    }) as typeof fetch;
    try {
      const client = createHaClient({ url: "http://127.0.0.1:1", token: FAKE_TOKEN });

      const message = await rejectionMessage(client.rest("GET", "/api/"));

      expect(message).toContain("ECONNRESET");
      expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
      expect(message).not.toContain("10.1.2.3");
    } finally {
      globalThis.fetch = original;
    }
  });

  test("AC-10: an error without a cause code still gives method and path", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    try {
      const client = createHaClient({ url: "http://127.0.0.1:1", token: FAKE_TOKEN });

      const message = await rejectionMessage(client.rest("GET", "/api/"));

      expect(message).toContain("GET /api/");
    } finally {
      globalThis.fetch = original;
    }
  });
});

test.describe("AC-10: REST request that is never answered", () => {
  // Guards against a client without timeout; the injected timeout is far shorter.
  test.describe.configure({ timeout: 5_000 });

  test("AC-10: rejects with Zeitüberschreitung", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(client.rest("GET", "/api/"));

      expect(message).toContain("Zeitüberschreitung");
    });
  });

  test("AC-10: the timeout message names method and path", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(client.rest("GET", "/api/config"));

      expect(message).toContain("GET /api/config");
    });
  });

  test("AC-22: the timeout message does not contain the token", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(client.rest("GET", "/api/"));

      expect(message).not.toBe("");
      expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
    });
  });
});

test.describe("AC-10: WebSocket that falls silent", () => {
  test.describe.configure({ timeout: 5_000 });
  const BASE = "http://ha.example:8123";

  test("AC-10: no result after auth_ok rejects with Zeitüberschreitung", async () => {
    const socket = createFakeWebSocket({ silence: "no-result" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
      timeoutMs: SHORT_TIMEOUT_MS,
    });

    const message = await rejectionMessage(client.callWs({ type: "lovelace/resources" }));

    expect(message).toContain("Zeitüberschreitung");
  });

  test("AC-10: the timeout message names the command type", async () => {
    const socket = createFakeWebSocket({ silence: "no-result" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
      timeoutMs: SHORT_TIMEOUT_MS,
    });

    const message = await rejectionMessage(client.callWs({ type: "lovelace/resources" }));

    expect(message).toContain("lovelace/resources");
  });

  test("AC-10: no auth_required at all rejects with Zeitüberschreitung", async () => {
    const socket = createFakeWebSocket({ silence: "no-greeting" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
      timeoutMs: SHORT_TIMEOUT_MS,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).toContain("Zeitüberschreitung");
  });

  test("AC-10: the socket is closed after a timeout", async () => {
    const socket = createFakeWebSocket({ silence: "no-result" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
      timeoutMs: SHORT_TIMEOUT_MS,
    });

    await rejectionMessage(client.callWs({ type: "lovelace/resources" }));

    expect(socket.closed()).toBeGreaterThanOrEqual(1);
  });

  test("AC-22: the WebSocket timeout message does not contain the token", async () => {
    const socket = createFakeWebSocket({ silence: "no-result" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
      timeoutMs: SHORT_TIMEOUT_MS,
    });

    const message = await rejectionMessage(client.callWs({ type: "lovelace/resources" }));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });
});

test.describe("AC-11: WebSocket frames that cannot be understood", () => {
  test.describe.configure({ timeout: 5_000 });
  const BASE = "http://ha.example:8123";

  test("AC-11: a frame that is not JSON rejects with Ungültige Antwort", async () => {
    const socket = createFakeWebSocket({ malformedFrame: true });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).toContain("Ungültige Antwort");
  });

  test("AC-22: the message for a broken frame does not contain the token", async () => {
    const socket = createFakeWebSocket({ malformedFrame: true });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-11: the socket is closed after a broken frame", async () => {
    const socket = createFakeWebSocket({ malformedFrame: true });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await rejectionMessage(client.currentUser());

    expect(socket.closed()).toBeGreaterThanOrEqual(1);
  });

  test("AC-11: a user without a boolean is_admin rejects with unexpected answer", async () => {
    const socket = createFakeWebSocket({
      onCommand: () => ({ result: { id: "abc", name: "e2e", is_owner: false } }),
    });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).toMatch(/unerwartete Antwort/i);
  });
});

test.describe("AC-11: WebSocket handshake and auth/current_user", () => {
  const BASE = "http://ha.example:8123";

  test("AC-11: connects to /api/websocket with the ws scheme", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await client.currentUser();

    expect(socket.urls).toEqual(["ws://ha.example:8123/api/websocket"]);
  });

  test("AC-11: uses wss for an https instance, even with trailing slash", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: "https://ha.example/",
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await client.currentUser();

    expect(socket.urls).toEqual(["wss://ha.example/api/websocket"]);
  });

  test("AC-11: answers auth_required with the access token", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await client.currentUser();

    expect(socket.sent[0]).toEqual({ type: "auth", access_token: FAKE_TOKEN });
  });

  test("AC-11: sends auth/current_user with a numeric id after auth", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await client.currentUser();

    const command = socket.sent[1];
    expect([command?.type, typeof command?.id]).toEqual(["auth/current_user", "number"]);
  });

  test("AC-11: resolves with the user of the result, including is_admin", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const user = await client.currentUser();

    expect(user).toEqual(USER);
  });

  test("AC-13: callWs resolves with the result of any command", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: [{ id: "r1" }] }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const result = await client.callWs({ type: "lovelace/resources" });

    expect(result).toEqual([{ id: "r1" }]);
  });

  test("AC-11: closes the socket after the call", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await client.currentUser();

    expect(socket.closed()).toBeGreaterThanOrEqual(1);
  });

  test("AC-13: every callWs opens its own connection (H12)", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: null }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await client.callWs({ type: "lovelace/resources" });
    await client.callWs({ type: "lovelace/dashboards/list" });

    expect(socket.urls).toHaveLength(2);
  });

  test("AC-11: rejected authentication names auth_invalid", async () => {
    const socket = createFakeWebSocket({ auth: "invalid" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).toContain("auth_invalid");
  });

  test("AC-22: rejected authentication does not leak the token", async () => {
    const socket = createFakeWebSocket({ auth: "invalid" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-13: a failed command names type and error code", async () => {
    const socket = createFakeWebSocket({
      onCommand: () => ({ error: { code: "unauthorized", message: "Unauthorized" } }),
    });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.callWs({ type: "lovelace/resources" }));

    expect(message).toContain("lovelace/resources");
    expect(message).toContain("unauthorized");
  });

  test("AC-10: a failing connection rejects with a message that names the WebSocket", async () => {
    const socket = createFakeWebSocket({ connect: "error" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).toContain("WebSocket");
  });

  test("AC-22: a failing connection does not leak the token", async () => {
    const socket = createFakeWebSocket({ connect: "error" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });
});
