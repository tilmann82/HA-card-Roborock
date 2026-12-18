// Test doubles for the preflight harness tests (ADR 0003). No Home Assistant, no network.
// The real HA client belongs to increment 3; the preflight only needs `rest` and `currentUser`.

import type { PreflightClient } from "../src/preflight";

export type { PreflightClient };

export interface FakeClient {
  client: PreflightClient;
  calls: string[];
}

export interface FakeClientOptions {
  apiStatus?: number;
  apiError?: Error;
  isAdmin?: boolean;
  version?: string;
  /** Status of GET /api/config. Default: 200. */
  configStatus?: number;
  /** GET /api/config rejects with this error (transport failure). */
  configError?: Error;
  /** currentUser() rejects with this error (WebSocket failure). */
  currentUserError?: Error;
  /** Replaces the answer of currentUser() (e.g. a user without a boolean is_admin). */
  currentUserResult?: unknown;
}

/** In-memory stand-in for the HA client as the preflight uses it; records the calls in order. */
export function fakeClient(options: FakeClientOptions = {}): FakeClient {
  const calls: string[] = [];
  const client: PreflightClient = {
    rest: async (method, path) => {
      calls.push(`${method} ${path}`);
      if (path === "/api/") {
        if (options.apiError) throw options.apiError;
        const body = { message: "API running." };
        return { status: options.apiStatus ?? 200, body, text: JSON.stringify(body) };
      }
      if (options.configError) throw options.configError;
      const body = { version: options.version ?? "2026.12.2" };
      return { status: options.configStatus ?? 200, body, text: JSON.stringify(body) };
    },
    currentUser: async () => {
      calls.push("currentUser");
      if (options.currentUserError) throw options.currentUserError;
      if ("currentUserResult" in options) return options.currentUserResult;
      return { id: "abc", name: "e2e", is_owner: false, is_admin: options.isAdmin ?? true };
    },
  };
  return { client, calls };
}
