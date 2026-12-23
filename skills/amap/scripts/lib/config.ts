import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { parseEnv } from "node:util";

export const AMAP_API_KEY_ENV = "AMAP_MAPS_API_KEY";
export const AMAP_API_BASE_URL = "https://restapi.amap.com";
export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_RETRY_COUNT = 2;
export const DEFAULT_BACKOFF_MS = 200;

export enum ExitCode {
  OK = 0,
  PARAM_OR_CONFIG = 2,
  NETWORK = 3,
  API_BUSINESS = 4,
  INTERNAL = 5,
}

export class CliError extends Error {
  constructor(message: string, readonly exitCode: ExitCode) {
    super(message);
    this.name = "CliError";
  }
}

export function getAmapApiKey(env: NodeJS.ProcessEnv = process.env): string {
  // Bun 1.3.1 loads cwd env files before the script runs. Do not trust that environment.
  if (!process.execArgv.includes("--env-file=/dev/null") &&
      [".env", ".env.development", ".env.test", ".env.production"].some(file => existsSync(file) || existsSync(`${file}.local`))) {
    throw new CliError(`Run bun --env-file=/dev/null to isolate ${AMAP_API_KEY_ENV}.`, ExitCode.PARAM_OR_CONFIG);
  }
  let key = env[AMAP_API_KEY_ENV]?.trim();
  if (!key && env.HOME && isAbsolute(env.HOME)) {
    try {
      const file = join(env.HOME, ".config/amap/.env");
      key = parseEnv(readFileSync(file, "utf8"))[AMAP_API_KEY_ENV]?.trim();
    } catch (error) {
      if (!isRecord(error) || error.code !== "ENOENT") {
        throw new CliError("Cannot read private AMap configuration.", ExitCode.PARAM_OR_CONFIG);
      }
    }
  }
  if (!key) {
    throw new CliError(`${AMAP_API_KEY_ENV} is required (environment or ~/.config/amap/.env).`, ExitCode.PARAM_OR_CONFIG);
  }
  return key;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
