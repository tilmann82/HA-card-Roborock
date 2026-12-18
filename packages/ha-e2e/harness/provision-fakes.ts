import type { HaClient, RestResponse } from "../src/ha-client";

// Stateful in-memory stand-in for the parts of Home Assistant that setup, restore and teardown
// touch: Lovelace resources and dashboards over WebSocket, the served card file and the states
// and services API over REST. Unknown requests throw, so code that talks to something the ADR
// does not name fails loudly instead of silently passing. Nothing here belongs to a real card:
// the constants below are the derived values of the fake card `fake` from `validConfig()`.

export const RESOURCE = "/local/cards/fake-card.js";
export const TEST_ENTITY = "sensor.e2e_fake";
export const DRIVER = "input_number.fake_driver";
export const FOREIGN = "input_boolean.fake_foreign";
export const MAIN = "sensor.fake_main";
export const DASHBOARD = "e2e-fake";
/** `entities.driver.initial` of `validConfig()`. */
export const DRIVER_BASELINE = 10;

export interface FakeResource {
  id: string;
  type: string;
  url: string;
}

export interface FakeDashboard {
  id: string;
  url_path: string;
  title: string;
  mode?: string;
  require_admin?: boolean;
  show_in_sidebar?: boolean;
  icon?: string;
}

export interface FakeState {
  state: string;
  attributes: Record<string, unknown>;
}

export interface FakeProvisionOptions {
  resources?: FakeResource[];
  dashboards?: FakeDashboard[];
  /** Saved Lovelace configs by url_path. */
  dashboardConfigs?: Record<string, unknown>;
  states?: Record<string, FakeState>;
  /** Url path under which the instance serves the card file. Default: RESOURCE. */
  servedUrl?: string;
  /** Text the instance serves under `servedUrl`. Default: undefined, status 404. */
  served?: string;
  /** Requests that fail: "ws <type>" or "rest <METHOD> <path>". They throw, as the client does. */
  failOn?: string[];
  /** REST requests that answer with a fixed status and no body: "rest <METHOD> <path>" -> status. */
  statusOn?: Record<string, number>;
  /** WebSocket commands that answer with a fixed result, e.g. a wrong shape: type -> result. */
  wsResults?: Record<string, unknown>;
}

export interface FakeRestResponse extends RestResponse {
  text: string;
}

export interface FakeProvisionHa {
  client: Pick<HaClient, "rest" | "callWs">;
  /** Every request in order: "ws <type>" or "rest <METHOD> <path>". */
  calls: string[];
  resources: FakeResource[];
  dashboards: FakeDashboard[];
  dashboardConfigs: Record<string, unknown>;
  states: Record<string, FakeState>;
}

type WsCommand = Record<string, unknown>;

export function fakeProvisionHa(options: FakeProvisionOptions = {}): FakeProvisionHa {
  const calls: string[] = [];
  const resources = structuredClone(options.resources ?? []);
  const dashboards = structuredClone(options.dashboards ?? []);
  const dashboardConfigs = structuredClone(options.dashboardConfigs ?? {});
  const states = structuredClone(options.states ?? {});
  const failOn = new Set(options.failOn ?? []);
  const servedUrl = options.servedUrl ?? RESOURCE;
  let nextId = 100;

  function enter(label: string): void {
    calls.push(label);
    if (failOn.has(label)) throw new Error(`simulated failure of ${label}`);
  }

  async function callWs(message: WsCommand): Promise<unknown> {
    const type = String(message.type);
    enter(`ws ${type}`);
    if (options.wsResults && type in options.wsResults) return options.wsResults[type];
    switch (type) {
      case "lovelace/resources":
        return structuredClone(resources);
      case "lovelace/resources/create": {
        nextId += 1;
        const created: FakeResource = {
          id: `r${nextId}`,
          type: String(message.res_type),
          url: String(message.url),
        };
        resources.push(created);
        return created;
      }
      case "lovelace/resources/update": {
        const found = resources.find((resource) => resource.id === message.resource_id);
        if (!found) throw new Error("resource not found");
        if (message.res_type !== undefined) found.type = String(message.res_type);
        if (message.url !== undefined) found.url = String(message.url);
        return found;
      }
      case "lovelace/resources/delete": {
        const index = resources.findIndex((resource) => resource.id === message.resource_id);
        if (index === -1) throw new Error("resource not found");
        resources.splice(index, 1);
        return null;
      }
      case "lovelace/dashboards/list":
        return structuredClone(dashboards);
      case "lovelace/dashboards/create": {
        const { type: _type, ...fields } = message;
        const created = { id: String(message.url_path), ...fields } as unknown as FakeDashboard;
        dashboards.push(created);
        return created;
      }
      case "lovelace/dashboards/update": {
        const found = dashboards.find((dashboard) => dashboard.id === message.dashboard_id);
        if (!found) throw new Error("dashboard not found");
        const { type: _type, dashboard_id: _id, ...fields } = message;
        Object.assign(found, fields);
        return found;
      }
      case "lovelace/config":
        return structuredClone(dashboardConfigs[String(message.url_path)] ?? null);
      case "lovelace/config/save":
        dashboardConfigs[String(message.url_path)] = structuredClone(message.config);
        return null;
      default:
        throw new Error(`unexpected WebSocket command ${type}`);
    }
  }

  function reply(status: number, body: unknown): FakeRestResponse {
    const text = body === null ? "" : typeof body === "string" ? body : JSON.stringify(body);
    return { status, body, text };
  }

  function serveText(text: string): FakeRestResponse {
    try {
      return { status: 200, body: JSON.parse(text) as unknown, text };
    } catch {
      return { status: 200, body: text, text };
    }
  }

  async function rest(method: string, path: string, body?: unknown): Promise<RestResponse> {
    const label = `rest ${method} ${path}`;
    enter(label);
    const forcedStatus = options.statusOn?.[label];
    if (forcedStatus !== undefined) return reply(forcedStatus, null);
    if (method === "GET" && path === servedUrl) {
      return options.served === undefined
        ? reply(404, "404: Not Found")
        : serveText(options.served);
    }
    const statePath = /^\/api\/states\/(.+)$/.exec(path);
    if (statePath?.[1]) {
      const entityId = statePath[1];
      if (method === "GET") {
        const found = states[entityId];
        return found ? reply(200, structuredClone(found)) : reply(404, null);
      }
      if (method === "POST") {
        const existed = entityId in states;
        const { state, attributes } = body as FakeState;
        states[entityId] = structuredClone({ state, attributes: attributes ?? {} });
        return reply(existed ? 200 : 201, states[entityId]);
      }
      if (method === "DELETE") {
        if (!(entityId in states)) return reply(404, null);
        delete states[entityId];
        return reply(200, null);
      }
    }
    const setValue = /^\/api\/services\/([a-z_]+)\/set_value$/.exec(path);
    if (method === "POST" && setValue) {
      const { entity_id, value } = body as { entity_id: string; value: number };
      states[entity_id] = { state: String(value), attributes: states[entity_id]?.attributes ?? {} };
      return reply(200, []);
    }
    const toggle = /^\/api\/services\/([a-z_]+)\/(turn_on|turn_off)$/.exec(path);
    if (method === "POST" && toggle?.[2]) {
      const { entity_id } = body as { entity_id: string };
      states[entity_id] = {
        state: toggle[2] === "turn_on" ? "on" : "off",
        attributes: states[entity_id]?.attributes ?? {},
      };
      return reply(200, []);
    }
    throw new Error(`unexpected request ${method} ${path}`);
  }

  return { client: { rest, callWs }, calls, resources, dashboards, dashboardConfigs, states };
}
