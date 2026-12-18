import { cleanupTestState, expectEntityState, readEntityState } from "./cleanup";
import type { ResolvedConfig } from "./config.mjs";
import { readHaEnv } from "./env";
import type { HaClient } from "./ha-client";
import { maskSecret } from "./mask";

export interface TeardownOptions {
  env: NodeJS.ProcessEnv;
  config: ResolvedConfig;
  createClient: (options: { url: string; token: string }) => HaClient;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Message of an error plus those of its collected step errors, token masked. */
function reportable(error: unknown, token: string): string {
  const details = error instanceof AggregateError ? error.errors.map(describe) : [];
  return maskSecret([describe(error), ...details].join("\n"), token);
}

/** Runner check, cleanup, then verification that the test entity is gone and the driver is reset. */
export async function runTeardown({ env, config, createClient }: TeardownOptions): Promise<void> {
  const { url, token } = readHaEnv(env);
  const client = createClient({ url, token });
  try {
    await cleanupTestState(client, config);
  } catch (error) {
    // No `cause`: the reporter may print it, and the unmasked step errors could carry the token.
    throw new Error(reportable(error, token));
  }

  if ((await readEntityState(client, config.testEntity)) !== undefined) {
    throw new Error(`Aufräumen: ${config.testEntity} existiert nach dem Löschen noch.`);
  }
  const { id, initial } = config.entities.driver;
  await expectEntityState(client, id, String(initial), "Aufräumen");
}
