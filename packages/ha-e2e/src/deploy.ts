import { type ExecFileException, execFile } from "node:child_process";
import { maskSecret } from "./mask";

export interface DeployOptions {
  /** Card folder: working directory of the build. */
  cwd: string;
  /** npm script of the card, default `deploy:dev`. Used when `args` is not given. */
  script?: string;
  command?: string;
  args?: string[];
  env?: NodeJS.ProcessEnv;
  /** Upper bound of the build in milliseconds; the run is stopped after that. */
  timeoutMs?: number;
}

/** Default upper bound of the build; below the 180 s limit of the project `ha-setup`. */
export const DEFAULT_DEPLOY_TIMEOUT_MS = 120_000;

const OUTPUT_LIMIT = 4000;
const BUFFER_LIMIT = 16 * 1024 * 1024;

function failureReason(error: ExecFileException, timeoutMs: number): string {
  if (error.killed) return `Zeitüberschreitung nach ${timeoutMs} ms`;
  if (typeof error.code === "number") return `Exit-Code ${error.code}`;
  if (typeof error.code === "string") return `Startfehler ${error.code}`;
  return `Signal ${String(error.signal)}`;
}

/**
 * Builds the deploy run. The build never sees HA_E2E_TOKEN in its environment. A failing run
 * rejects with the reason (exit code, start error, signal or timeout) and the end of the output
 * (at most 4000 characters, token masked).
 */
export function createDeploy({
  cwd,
  script = "deploy:dev",
  command = "pnpm",
  args = ["run", script],
  env = process.env,
  timeoutMs = DEFAULT_DEPLOY_TIMEOUT_MS,
}: DeployOptions): () => Promise<void> {
  const { HA_E2E_TOKEN: token, ...childEnv } = env;
  const options = { cwd, env: childEnv, maxBuffer: BUFFER_LIMIT, timeout: timeoutMs };
  return () =>
    new Promise((resolve, reject) => {
      execFile(command, args, options, (error, stdout, stderr) => {
        if (!error) {
          resolve();
          return;
        }
        // Mask before cutting, so a token split by the cut cannot leak a fragment.
        const output = maskSecret(`${stdout}${stderr}`, token).slice(-OUTPUT_LIMIT);
        const message = `${command} ${args.join(" ")} fehlgeschlagen (${failureReason(error, timeoutMs)}).\n${output}`;
        reject(new Error(maskSecret(message, token)));
      });
    });
}
