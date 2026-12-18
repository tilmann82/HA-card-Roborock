/** HA-Version, gegen die der Layer entwickelt und getestet wird. */
export const EXPECTED_HA_VERSION = "2026.12.2";

export interface PreflightClient {
  rest: (method: string, path: string) => Promise<{ status: number; body: unknown; text: string }>;
  currentUser: () => Promise<unknown>;
}

export type AuthVerdict =
  | { ok: true }
  | {
      ok: false;
      reason: "invalid-token" | "not-admin" | "unexpected-status";
      message: string;
    };

/** Unterscheidet ungültiges Token, fehlende Admin-Rechte und unerwartete Antworten. */
export function classifyAuth(input: { status: number; isAdmin?: boolean }): AuthVerdict {
  const { status, isAdmin } = input;
  if (status === 401 || status === 403) {
    return {
      ok: false,
      reason: "invalid-token",
      message: `Token ungültig: Die Instanz lehnt es ab (HTTP ${status}). HA_E2E_TOKEN prüfen.`,
    };
  }
  if (status !== 200) {
    return {
      ok: false,
      reason: "unexpected-status",
      message: `Unerwartete Antwort der Instanz (HTTP ${status}).`,
    };
  }
  if (isAdmin === false) {
    return {
      ok: false,
      reason: "not-admin",
      message: "Nutzer ist kein Admin: Das Token gehört zu einem Nutzer ohne Administratorrechte.",
    };
  }
  return { ok: true };
}

/** Warnung bei abweichender HA-Version, sonst `null`. */
export function versionWarning(found: string, expected: string): string | null {
  if (found === expected) return null;
  return `Warnung: HA-Version ${found} statt erwartet ${expected}. Tests laufen weiter, Abweichungen sind möglich.`;
}

export interface PreflightResult {
  version: string;
  warning: string | null;
}

function assertAuth(verdict: AuthVerdict): void {
  if (!verdict.ok) throw new Error(verdict.message);
}

/** Feste Fehlertexte: Meldungen des Clients könnten das Token enthalten und werden nie übernommen. */
const REQUEST_FAILED = "Anfrage fehlgeschlagen";

function isAdminFlag(user: unknown): boolean | undefined {
  const flag = (user as { is_admin?: unknown } | null)?.is_admin;
  return typeof flag === "boolean" ? flag : undefined;
}

/** Preflight in vier Schritten; stoppt beim ersten Fehler. */
export async function runPreflight(client: PreflightClient, url: string): Promise<PreflightResult> {
  const unreachable = (detail: string): Error =>
    new Error(`HA-Instanz unter ${url} ${detail}. Läuft sie? Start mit \`pnpm ha:up\`.`);
  const stepFailed = (step: string, detail: string): Error =>
    new Error(
      `Preflight-Schritt „${step}“ fehlgeschlagen: ${detail} (${url}). Läuft die Instanz? Start mit \`pnpm ha:up\`.`,
    );

  let status: number;
  try {
    ({ status } = await client.rest("GET", "/api/"));
  } catch {
    throw unreachable("nicht erreichbar");
  }
  if (status >= 500) throw unreachable(`antwortet mit Serverfehler (HTTP ${status})`);
  assertAuth(classifyAuth({ status }));

  let isAdmin: boolean | undefined;
  try {
    isAdmin = isAdminFlag(await client.currentUser());
  } catch {
    throw stepFailed("Admin", REQUEST_FAILED);
  }
  if (isAdmin === undefined) {
    throw stepFailed("Admin", "Unerwartete Antwort ohne Angabe zu den Administratorrechten");
  }
  assertAuth(classifyAuth({ status: 200, isAdmin }));

  let config: Awaited<ReturnType<PreflightClient["rest"]>>;
  try {
    config = await client.rest("GET", "/api/config");
  } catch {
    throw stepFailed("Version", REQUEST_FAILED);
  }
  if (config.status !== 200) {
    throw stepFailed("Version", `Unerwartete Antwort (HTTP ${config.status})`);
  }
  const version = (config.body as { version?: unknown } | null)?.version;
  if (typeof version !== "string") {
    throw stepFailed("Version", "Unerwartete Antwort ohne Versionsangabe");
  }
  return { version, warning: versionWarning(version, EXPECTED_HA_VERSION) };
}
