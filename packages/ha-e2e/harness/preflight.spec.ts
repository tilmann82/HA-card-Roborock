import { expect, test } from "@playwright/test";
import { fakeClient } from "./ha-fakes";
import { FAKE_TOKEN, FAKE_URL, rejectionMessage } from "./support";

// Harness tests for src/preflight.ts (ADR 0003, module `preflight`; steps 1 to 4).
//
// Contract the tests pin down:
//   classifyAuth({ status, isAdmin? }) ->
//     { ok: true } | { ok: false; reason: "invalid-token" | "not-admin" | "unexpected-status"; message: string }
//     401/403 -> invalid-token ("Token ungültig"); 200 + isAdmin false -> not-admin
//     ("Nutzer ist kein Admin"); 200 + isAdmin true -> ok; any other status -> unexpected-status
//     (message names the status).
//   versionWarning(found, expected) -> string | null
//     null when equal, otherwise a German warning ("Warnung") that names both versions.
//   runPreflight(client: { rest, currentUser }, url: string) -> Promise<{ version; warning }>
//     Step 1 GET /api/ (network error or 5xx -> reject with url and `pnpm ha:up`), step 2 status of
//     that response (-> classifyAuth message), step 3 currentUser().is_admin, step 4 GET /api/config.
//     Stops at the first failing step. A version mismatch does not reject, it sets `warning`.
//     Failures of steps 3 and 4 name the step ("Admin", "Version"), the url and `pnpm ha:up`; an
//     /api/config status other than 200 is reported as "Unerwartete Antwort (HTTP n)".
//     The expected version is 2026.12.2.
//
// The real HA client (transport, timeouts, token never in a message) is increment 3.

type PreflightModule = typeof import("../src/preflight");

let preflight: PreflightModule;
test.beforeAll(async () => {
  preflight = await import("../src/preflight");
});
const classifyAuth: PreflightModule["classifyAuth"] = (input) => preflight.classifyAuth(input);
const versionWarning: PreflightModule["versionWarning"] = (found, expected) =>
  preflight.versionWarning(found, expected);
const runPreflight: PreflightModule["runPreflight"] = (client, url) =>
  preflight.runPreflight(client, url);

test.describe("AC-11: classifyAuth distinguishes token and admin", () => {
  test("AC-11: status 401 is an invalid token", () => {
    expect(classifyAuth({ status: 401 })).toMatchObject({ ok: false, reason: "invalid-token" });
  });

  test("AC-11: status 403 is an invalid token", () => {
    expect(classifyAuth({ status: 403 })).toMatchObject({ ok: false, reason: "invalid-token" });
  });

  test("AC-11: invalid token message says Token ungültig and not kein Admin", () => {
    const verdict = classifyAuth({ status: 401 });

    expect(verdict.ok).toBe(false);
    if (verdict.ok) return;
    expect(verdict.message).toContain("Token ungültig");
    expect(verdict.message).not.toContain("kein Admin");
  });

  test("AC-11: a valid token of a non-admin is reported as not-admin", () => {
    expect(classifyAuth({ status: 200, isAdmin: false })).toMatchObject({
      ok: false,
      reason: "not-admin",
    });
  });

  test("AC-11: not-admin message says Nutzer ist kein Admin and not Token ungültig", () => {
    const verdict = classifyAuth({ status: 200, isAdmin: false });

    expect(verdict.ok).toBe(false);
    if (verdict.ok) return;
    expect(verdict.message).toContain("Nutzer ist kein Admin");
    expect(verdict.message).not.toContain("Token ungültig");
  });

  test("AC-11: a valid token of an admin is ok", () => {
    expect(classifyAuth({ status: 200, isAdmin: true })).toEqual({ ok: true });
  });

  test("AC-11: an unexpected status is neither invalid token nor not-admin", () => {
    expect(classifyAuth({ status: 500 })).toMatchObject({
      ok: false,
      reason: "unexpected-status",
    });
  });

  test("AC-11: unexpected status message names the status", () => {
    const verdict = classifyAuth({ status: 500 });

    expect(verdict.ok).toBe(false);
    if (verdict.ok) return;
    expect(verdict.message).toContain("500");
  });
});

test.describe("AC-12: versionWarning", () => {
  test("AC-12: equal versions give no warning", () => {
    expect(versionWarning("2026.12.2", "2026.12.2")).toBeNull();
  });

  test("AC-12: a different version names the found version", () => {
    expect(versionWarning("2026.11.0", "2026.12.2")).toContain("2026.11.0");
  });

  test("AC-12: a different version names the expected version", () => {
    expect(versionWarning("2026.11.0", "2026.12.2")).toContain("2026.12.2");
  });

  test("AC-12: the message is marked as a warning", () => {
    expect(versionWarning("2026.11.0", "2026.12.2")).toMatch(/warnung/i);
  });
});

test.describe("AC-10: preflight step 1, reachability", () => {
  const unreachable = () => fakeClient({ apiError: new TypeError("fetch failed") });

  test("AC-10: an unreachable instance rejects with the url in the message", async () => {
    const message = await rejectionMessage(runPreflight(unreachable().client, FAKE_URL));

    expect(message).toContain(FAKE_URL);
  });

  test("AC-10: an unreachable instance points to pnpm ha:up", async () => {
    const message = await rejectionMessage(runPreflight(unreachable().client, FAKE_URL));

    expect(message).toContain("pnpm ha:up");
  });

  test("AC-10: an unreachable instance is not reported as invalid token", async () => {
    const message = await rejectionMessage(runPreflight(unreachable().client, FAKE_URL));

    expect(message).not.toBe("");
    expect(message).not.toContain("Token ungültig");
  });

  test("AC-10: no further step runs after an unreachable instance", async () => {
    const { client, calls } = unreachable();

    await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(calls).toEqual(["GET /api/"]);
  });
});

test.describe("AC-10: preflight step 2, instance answers with a server error", () => {
  test("AC-10: a 5xx status names the url", async () => {
    const { client } = fakeClient({ apiStatus: 503 });

    expect(await rejectionMessage(runPreflight(client, FAKE_URL))).toContain(FAKE_URL);
  });

  test("AC-10: a 5xx status points to pnpm ha:up", async () => {
    const { client } = fakeClient({ apiStatus: 503 });

    expect(await rejectionMessage(runPreflight(client, FAKE_URL))).toContain("pnpm ha:up");
  });

  test("AC-11: a 5xx status is not reported as invalid token", async () => {
    const { client } = fakeClient({ apiStatus: 503 });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).not.toBe("");
    expect(message).not.toContain("Token ungültig");
  });
});

test.describe("AC-11: preflight steps 2 and 3, token and admin", () => {
  test("AC-11: status 401 rejects with Token ungültig", async () => {
    const { client } = fakeClient({ apiStatus: 401 });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain("Token ungültig");
    expect(message).not.toContain("kein Admin");
  });

  test("AC-11: status 403 rejects with Token ungültig", async () => {
    const { client } = fakeClient({ apiStatus: 403 });

    expect(await rejectionMessage(runPreflight(client, FAKE_URL))).toContain("Token ungültig");
  });

  test("AC-11: an invalid token stops before the admin check and the version check", async () => {
    const { client, calls } = fakeClient({ apiStatus: 401 });

    await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(calls).toEqual(["GET /api/"]);
  });

  test("AC-11: a non-admin rejects with Nutzer ist kein Admin", async () => {
    const { client } = fakeClient({ isAdmin: false });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain("Nutzer ist kein Admin");
    expect(message).not.toContain("Token ungültig");
  });

  test("AC-11: a non-admin stops before the version check", async () => {
    const { client, calls } = fakeClient({ isAdmin: false });

    await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(calls).toEqual(["GET /api/", "currentUser"]);
  });

  test("AC-11: a user without a boolean is_admin aborts with unexpected answer", async () => {
    const { client } = fakeClient({ currentUserResult: { id: "abc", name: "e2e" } });

    expect(await rejectionMessage(runPreflight(client, FAKE_URL))).toMatch(/unerwartete Antwort/i);
  });

  test("AC-11: a non-boolean is_admin is not silently treated as admin", async () => {
    const { client } = fakeClient({
      currentUserResult: { id: "abc", name: "e2e", is_admin: "yes" },
    });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).not.toBe("");
    expect(message).not.toContain("kein Admin");
  });
});

test.describe("AC-10: preflight step 3, WebSocket failure", () => {
  const failing = () =>
    fakeClient({ currentUserError: new Error("HA-WebSocket (auth/current_user): Verbindung") });

  test("AC-10: the message names the step Admin", async () => {
    expect(await rejectionMessage(runPreflight(failing().client, FAKE_URL))).toContain("Admin");
  });

  test("AC-10: the message names the url and pnpm ha:up", async () => {
    const message = await rejectionMessage(runPreflight(failing().client, FAKE_URL));

    expect(message).toContain(FAKE_URL);
    expect(message).toContain("pnpm ha:up");
  });

  test("AC-10: the version check does not run after the failure", async () => {
    const { client, calls } = failing();

    await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(calls).toEqual(["GET /api/", "currentUser"]);
  });
});

test.describe("AC-10: preflight step 4, /api/config failure", () => {
  test("AC-10: a transport error names the step Version, the url and pnpm ha:up", async () => {
    const { client } = fakeClient({ configError: new TypeError("fetch failed") });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain("Version");
    expect(message).toContain(FAKE_URL);
    expect(message).toContain("pnpm ha:up");
  });

  test("AC-10: status 500 is reported as Unerwartete Antwort (HTTP 500)", async () => {
    const { client } = fakeClient({ configStatus: 500 });

    expect(await rejectionMessage(runPreflight(client, FAKE_URL))).toMatch(
      /Unerwartete Antwort.*\(HTTP 500\)/,
    );
  });

  test("AC-10: status 404 is reported as Unerwartete Antwort (HTTP 404)", async () => {
    const { client } = fakeClient({ configStatus: 404 });

    expect(await rejectionMessage(runPreflight(client, FAKE_URL))).toMatch(
      /Unerwartete Antwort.*\(HTTP 404\)/,
    );
  });

  test("AC-10: a bad status names the step Version", async () => {
    const { client } = fakeClient({ configStatus: 503 });

    expect(await rejectionMessage(runPreflight(client, FAKE_URL))).toContain("Version");
  });
});

// A client error may carry the token (e.g. a request URL or header in its message). The preflight
// does not know the token, so its messages must not pass client error text through.
test.describe("AC-11: preflight messages never contain the token", () => {
  const leaking = (text = `request with ${FAKE_TOKEN} failed`) => new Error(text);

  test("AC-11: an error of step 1 does not leak the token", async () => {
    const { client } = fakeClient({ apiError: leaking() });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-11: an error of step 3 does not leak the token", async () => {
    const { client } = fakeClient({ currentUserError: leaking() });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-11: an error of step 4 does not leak the token", async () => {
    const { client } = fakeClient({ configError: leaking() });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-11: an error of step 3 still names the step and pnpm ha:up", async () => {
    const { client } = fakeClient({ currentUserError: leaking() });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain("Admin");
    expect(message).toContain("pnpm ha:up");
  });
});

test.describe("AC-12: preflight step 4, version", () => {
  test("AC-12: the expected version 2026.12.2 resolves without a warning", async () => {
    const { client } = fakeClient({ version: "2026.12.2" });

    expect(await runPreflight(client, FAKE_URL)).toEqual({ version: "2026.12.2", warning: null });
  });

  test("AC-12: a different version resolves instead of aborting", async () => {
    const { client } = fakeClient({ version: "2026.11.0" });

    expect((await runPreflight(client, FAKE_URL)).version).toBe("2026.11.0");
  });

  test("AC-12: a different version yields a warning with found and expected version", async () => {
    const { client } = fakeClient({ version: "2026.11.0" });

    const { warning } = await runPreflight(client, FAKE_URL);

    expect(warning).toContain("2026.11.0");
    expect(warning).toContain("2026.12.2");
  });

  test("AC-12: all steps run in order for a healthy instance", async () => {
    const { client, calls } = fakeClient();

    await runPreflight(client, FAKE_URL);

    expect(calls).toEqual(["GET /api/", "currentUser", "GET /api/config"]);
  });
});
