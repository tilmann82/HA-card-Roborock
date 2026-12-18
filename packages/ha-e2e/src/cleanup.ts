import type { ResolvedConfig } from "./config.mjs";
import { desiredState } from "./desired-state";
import type { HaClient } from "./ha-client";

type RestClient = Pick<HaClient, "rest">;

/** Domain part of an entity id (`input_number.x` gives `input_number`). */
export function entityDomain(entityId: string): string {
  return entityId.split(".")[0] ?? "";
}

/** HA answered a request with an unexpected HTTP status; the status is safe to report. */
export class HaStatusError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(`${message} (HTTP ${status}).`);
    this.name = "HaStatusError";
  }
}

/** A named step of cleanup or restore; the name is a fixed text plus entity ids, never a secret. */
export type Step = readonly [name: string, run: () => Promise<void>];

/**
 * Runs every step, also after a failure. Failures end in one AggregateError: `errors` holds the
 * step errors, the message only names the action, the failed steps and HTTP status codes (step
 * error messages may carry secrets, so they stay out of it).
 */
export async function runAllSteps(action: string, steps: readonly Step[]): Promise<void> {
  const errors: unknown[] = [];
  const failed: string[] = [];
  for (const [name, run] of steps) {
    try {
      await run();
    } catch (error) {
      errors.push(error);
      failed.push(error instanceof HaStatusError ? `${name} (HTTP ${error.status})` : name);
    }
  }
  if (errors.length > 0) {
    throw new AggregateError(errors, `${action} fehlgeschlagen: ${failed.join(", ")}.`);
  }
}

async function deleteTestEntity(client: RestClient, config: ResolvedConfig): Promise<void> {
  const removal = await client.rest("DELETE", `/api/states/${config.testEntity}`);
  if (removal.status !== 200 && removal.status !== 404) {
    throw new HaStatusError(`${config.testEntity} löschen scheiterte`, removal.status);
  }
}

/** Deletes the test entity and resets the driver entity; idempotent, runs both steps always. */
export async function cleanupTestState(client: RestClient, config: ResolvedConfig): Promise<void> {
  await runAllSteps("Aufräumen", [
    [`${config.testEntity} löschen`, () => deleteTestEntity(client, config)],
    [`${config.entities.driver.id} zurücksetzen`, () => setDriverBaseline(client, config)],
  ]);
}

/** Reads the state of an entity; `undefined` when it does not exist (404). */
export async function readEntityState(
  client: RestClient,
  entityId: string,
): Promise<string | undefined> {
  const response = await client.rest("GET", `/api/states/${entityId}`);
  if (response.status === 404) return undefined;
  const { state } = (response.body ?? {}) as { state?: unknown };
  if (response.status !== 200 || typeof state !== "string") {
    throw new Error(`${entityId} lässt sich nicht lesen (HTTP ${response.status}).`);
  }
  return state;
}

/** Creates (or overwrites) the virtual test entity with its desired state. */
export async function createTestEntity(client: RestClient, config: ResolvedConfig): Promise<void> {
  const { testEntity } = desiredState(config);
  const created = await client.rest("POST", `/api/states/${testEntity.id}`, testEntity.state);
  if (created.status !== 200 && created.status !== 201) {
    throw new HaStatusError(`${testEntity.id} anlegen scheiterte`, created.status);
  }
}

/** Sets the driver entity back to its initial value. */
export async function setDriverBaseline(client: RestClient, config: ResolvedConfig): Promise<void> {
  const { id, initial } = config.entities.driver;
  const response = await client.rest("POST", `/api/services/${entityDomain(id)}/set_value`, {
    entity_id: id,
    value: initial,
  });
  if (response.status !== 200) {
    throw new HaStatusError(`${id} zurücksetzen scheiterte`, response.status);
  }
}

/** Checks that an entity has the expected state; numbers count numerically (10.0 equals 10). */
export async function expectEntityState(
  client: RestClient,
  entityId: string,
  expected: string,
  action: string,
): Promise<void> {
  const actual = await readEntityState(client, entityId);
  const same =
    actual === expected ||
    (actual !== undefined &&
      Number.isFinite(Number(expected)) &&
      Number(actual) === Number(expected));
  if (!same) {
    throw new Error(
      `${action}: ${entityId} hat den Zustand „${actual ?? "nicht vorhanden"}“ statt „${expected}“.`,
    );
  }
}
