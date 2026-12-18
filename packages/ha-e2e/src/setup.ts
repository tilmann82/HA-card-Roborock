import type { ResolvedConfig } from "./config.mjs";
import { checkEntities } from "./entity-check";
import type { HaClient } from "./ha-client";
import { provision } from "./provision";
import { runSetupPreflight } from "./setup-preflight";

export interface SetupOptions {
  env: NodeJS.ProcessEnv;
  config: ResolvedConfig;
  createClient: (options: { url: string; token: string }) => HaClient;
  deploy: () => Promise<void>;
  readBuild: () => Promise<string>;
  warn?: (message: string) => void;
}

/** Runner check and preflight, entity check, then provisioning with the same client. */
export async function runSetup({
  env,
  config,
  createClient,
  deploy,
  readBuild,
  warn,
}: SetupOptions): Promise<void> {
  let client: HaClient | undefined;
  await runSetupPreflight({
    env,
    warn,
    createClient: (options) => {
      client = createClient(options);
      return client;
    },
  });
  if (!client) throw new Error("Setup: Es wurde kein Client erzeugt.");
  await checkEntities({ client, config });
  await provision({ client, config, deploy, readBuild });
}
