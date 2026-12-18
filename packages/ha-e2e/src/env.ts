export interface HaEnv {
  url: string;
  token: string;
}

function isSet(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== "";
}

/**
 * Liest URL und Token der HA-Instanz. Ohne die Marke `HA_E2E_RUNNER` (gesetzt von `pnpm test:ha`)
 * wird abgebrochen. Meldungen nennen nur Variablennamen, nie Werte.
 */
export function readHaEnv(env: NodeJS.ProcessEnv = process.env): HaEnv {
  if (!isSet(env.HA_E2E_RUNNER)) {
    throw new Error(
      "HA-E2E-Tests dürfen nur über `pnpm test:ha` gestartet werden (HA_E2E_RUNNER fehlt).",
    );
  }
  const { HA_E2E_URL: url, HA_E2E_TOKEN: token } = env;
  if (!isSet(url)) throw new Error("Umgebungsvariable HA_E2E_URL fehlt oder ist leer.");
  if (!isSet(token)) throw new Error("Umgebungsvariable HA_E2E_TOKEN fehlt oder ist leer.");
  return { url, token };
}
