import {
  createTestEntity,
  entityDomain,
  expectEntityState,
  HaStatusError,
  readEntityState,
  runAllSteps,
  setDriverBaseline,
} from "./cleanup";
import type { ResolvedConfig } from "./config.mjs";
import { desiredState } from "./desired-state";
import type { HaClient } from "./ha-client";
import { maskError } from "./mask";

type RestClient = Pick<HaClient, "rest">;

export interface StateSnapshot {
  foreign: string;
}

const ACTION = "Wiederherstellen";

/** Remembers the state of the foreign entity before the test (read only). */
export async function snapshotState(
  client: RestClient,
  config: ResolvedConfig,
): Promise<StateSnapshot> {
  const id = config.entities.foreign;
  const foreign = await readEntityState(client, id);
  if (foreign !== "on" && foreign !== "off") {
    throw new Error(
      `Snapshot: ${id} hat keinen lesbaren Zustand (${foreign ?? "nicht vorhanden"}).`,
    );
  }
  return { foreign };
}

async function switchEntity(client: RestClient, entityId: string, state: string): Promise<void> {
  const service = state === "on" ? "turn_on" : "turn_off";
  const toggled = await client.rest("POST", `/api/services/${entityDomain(entityId)}/${service}`, {
    entity_id: entityId,
  });
  if (toggled.status !== 200) {
    throw new HaStatusError(`${entityId} schalten scheiterte`, toggled.status);
  }
}

/**
 * Restores driver, foreign and test entity and verifies the result; idempotent. Every step runs,
 * failures end in one AggregateError (see `runAllSteps`).
 */
export async function restoreState(
  client: RestClient,
  config: ResolvedConfig,
  snapshot: StateSnapshot,
): Promise<void> {
  const { testEntity } = desiredState(config);
  const foreignId = config.entities.foreign;
  const { id: driverId, initial } = config.entities.driver;

  await runAllSteps(ACTION, [
    [`${driverId} zurücksetzen`, () => setDriverBaseline(client, config)],
    [`${foreignId} schalten`, () => switchEntity(client, foreignId, snapshot.foreign)],
    [`${testEntity.id} anlegen`, () => createTestEntity(client, config)],
    [`${driverId} prüfen`, () => expectEntityState(client, driverId, String(initial), ACTION)],
    [`${foreignId} prüfen`, () => expectEntityState(client, foreignId, snapshot.foreign, ACTION)],
    [
      `${testEntity.id} prüfen`,
      () => expectEntityState(client, testEntity.id, testEntity.state.state, ACTION),
    ],
  ]);
}

/**
 * Runs `body` between snapshot and restore; the error of `body` stays the leading one. When the
 * restore fails as well, its error hangs as `cause` (an Error without own cause) or both are in an
 * `AggregateError` (anything else).
 */
export async function withRestore<T>(
  client: RestClient,
  config: ResolvedConfig,
  body: () => Promise<T>,
  options: { token?: string } = {},
): Promise<T> {
  const snapshot = await snapshotState(client, config);
  const restoreMasked = async (): Promise<void> => {
    try {
      await restoreState(client, config, snapshot);
    } catch (restoreError) {
      throw maskError(restoreError, options.token);
    }
  };
  let result: T;
  try {
    result = await body();
  } catch (error) {
    try {
      await restoreMasked();
    } catch (restoreError) {
      if (error instanceof Error && error.cause === undefined) {
        error.cause = restoreError;
      } else {
        throw new AggregateError(
          [error, restoreError],
          "Der Test und das Wiederherstellen sind beide fehlgeschlagen.",
        );
      }
    }
    throw error;
  }
  await restoreMasked();
  return result;
}
