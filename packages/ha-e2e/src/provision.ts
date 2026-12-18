import { cleanupTestState, createTestEntity, setDriverBaseline } from "./cleanup";
import type { ResolvedConfig } from "./config.mjs";
import { type DesiredState, desiredState } from "./desired-state";
import type { HaClient } from "./ha-client";

export interface ProvisionOptions {
  client: Pick<HaClient, "rest" | "callWs">;
  config: ResolvedConfig;
  /** Runs the build script of the card and rejects when it fails. */
  deploy: () => Promise<void>;
  /** Content of the build file after the deploy. */
  readBuild: () => Promise<string>;
}

type Client = ProvisionOptions["client"];

interface ListedResource {
  id: string;
  url: string;
}

interface ListedDashboard {
  id: string;
  url_path: string;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Calls a list command and checks that the answer is an array. */
async function callWsList<T>(client: Client, type: string): Promise<T[]> {
  const answer = await client.callWs({ type });
  if (!Array.isArray(answer)) {
    throw new Error(`HA-WebSocket (${type}): unerwartete Antwort.`);
  }
  return answer as T[];
}

async function buildAndDeliver({
  client,
  config,
  deploy,
  readBuild,
}: ProvisionOptions): Promise<void> {
  await deploy();
  const served = await client.rest("GET", config.resourceUrl);
  if (served.status !== 200 || served.text !== (await readBuild())) {
    throw new Error(
      `Die Instanz liefert nicht den aktuellen Build von ${config.resourceUrl} aus (HTTP ${served.status}). ` +
        "Build, Volume-Einbindung und einen Neustart von Home Assistant prüfen.",
    );
  }
}

async function ensureResource(client: Client, { resource }: DesiredState): Promise<void> {
  const listed = await callWsList<ListedResource>(client, "lovelace/resources");
  const [first, ...duplicates] = listed.filter((entry) => entry.url === resource.url);
  if (first) {
    await client.callWs({
      type: "lovelace/resources/update",
      resource_id: first.id,
      res_type: resource.type,
      url: resource.url,
    });
  } else {
    await client.callWs({
      type: "lovelace/resources/create",
      res_type: resource.type,
      url: resource.url,
    });
  }
  for (const duplicate of duplicates) {
    await client.callWs({ type: "lovelace/resources/delete", resource_id: duplicate.id });
  }
}

async function ensureDashboard(client: Client, { dashboard }: DesiredState): Promise<void> {
  const listed = await callWsList<ListedDashboard>(client, "lovelace/dashboards/list");
  const existing = listed.find((entry) => entry.url_path === dashboard.urlPath);
  if (existing) {
    const { title, require_admin, show_in_sidebar } = dashboard.meta;
    await client.callWs({
      type: "lovelace/dashboards/update",
      dashboard_id: existing.id,
      title,
      require_admin,
      show_in_sidebar,
    });
  } else {
    await client.callWs({ type: "lovelace/dashboards/create", ...dashboard.meta });
  }
  await client.callWs({
    type: "lovelace/config/save",
    url_path: dashboard.urlPath,
    config: dashboard.config,
  });
}

async function ensureTestEntity(client: Client, config: ResolvedConfig): Promise<void> {
  await createTestEntity(client, config);
  await setDriverBaseline(client, config);
}

/** Setup steps of ADR 0003; on a failure it cleans up and rethrows the error naming the step. */
export async function provision(options: ProvisionOptions): Promise<void> {
  const { client, config } = options;
  const desired = desiredState(config);
  const steps: Array<[string, () => Promise<void>]> = [
    ["Karte bauen und ausliefern", () => buildAndDeliver(options)],
    ["Ressource", () => ensureResource(client, desired)],
    ["Dashboard", () => ensureDashboard(client, desired)],
    ["Testentität", () => ensureTestEntity(client, config)],
  ];
  for (const [name, run] of steps) {
    try {
      await run();
    } catch (error) {
      const cleanupFailure = await cleanupTestState(client, config).then(
        () => "",
        (cleanupError: unknown) => ` Aufräumen ebenfalls fehlgeschlagen: ${describe(cleanupError)}`,
      );
      throw new Error(
        `Setup-Schritt „${name}“ fehlgeschlagen: ${describe(error)}${cleanupFailure}`,
      );
    }
  }
}
