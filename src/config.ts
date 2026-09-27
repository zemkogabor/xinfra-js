import { type Level, parseLevel } from "./levels.js";

export type XInfraOptions = {
  /** The ingest endpoint. Empty = sending is off. */
  url?: string | null | undefined;
  /** The key of the log client. Empty = sending is off. */
  key?: string | null | undefined;
  /** Environment name, required when sending is on. */
  environment?: string | null | undefined;
  /** Minimum level to send. Default: warning */
  minLevel?: Level | undefined;
  /** Version of the app, e.g. a git tag. */
  release?: string | null | undefined;
  /** Default: the HOSTNAME environment variable. */
  server?: string | null | undefined;
  /** Events per request, at most 100. Default: 50 */
  maxBatchSize?: number | undefined;
  /** Buffered events are sent at the latest after this time. Default: 5000 */
  flushIntervalMs?: number | undefined;
  /** Events from this level are sent right away. Null turns it off. Default: error */
  flushImmediatelyFrom?: Level | null | undefined;
  /** Events over this count are dropped while the server can not be reached. Default: 1000 */
  maxQueueSize?: number | undefined;
  /** Request timeout. Default: 2000 */
  timeoutMs?: number | undefined;
  /** Custom fetch, e.g. for tests. */
  fetch?: typeof fetch | undefined;
};

export type ResolvedConfig = {
  url: string | null;
  key: string | null;
  environment: string | null;
  minLevel: Level;
  release: string | null;
  server: string | null;
  maxBatchSize: number;
  flushIntervalMs: number;
  flushImmediatelyFrom: Level | null;
  maxQueueSize: number;
  timeoutMs: number;
  fetch: typeof fetch;
  enabled: boolean;
};

/** The ingest API accepts at most this many events in one request. */
export const MAX_BATCH_SIZE_LIMIT = 100;

type Env = Record<string, string | undefined>;

/**
 * Options from the XINFRA_* environment variables. Read at runtime, so the values
 * are not baked into a build.
 */
export function optionsFromEnv(env: Env = readProcessEnv()): XInfraOptions {
  const level = emptyToNull(env.XINFRA_LOG_LEVEL);

  return {
    url: env.XINFRA_INGEST_URL,
    key: env.XINFRA_INGEST_KEY,
    environment: env.XINFRA_ENVIRONMENT,
    minLevel: level !== null ? parseLevel(level) : undefined,
    release: env.XINFRA_RELEASE,
  };
}

export function resolveConfig(options: XInfraOptions): ResolvedConfig {
  const url = emptyToNull(options.url);
  const key = emptyToNull(options.key);
  const environment = emptyToNull(options.environment);
  const enabled = url !== null && key !== null;
  const maxBatchSize = options.maxBatchSize ?? 50;

  if (!Number.isInteger(maxBatchSize) || maxBatchSize < 1 || maxBatchSize > MAX_BATCH_SIZE_LIMIT) {
    throw new Error(`maxBatchSize must be between 1 and ${MAX_BATCH_SIZE_LIMIT}.`);
  }

  // The server drops events without an environment, so this would lose every event silently
  if (enabled && environment === null) {
    throw new Error("The environment is required when sending is enabled.");
  }

  return {
    url,
    key,
    environment,
    minLevel: options.minLevel ?? "warning",
    release: emptyToNull(options.release),
    server: emptyToNull(options.server) ?? emptyToNull(readProcessEnv().HOSTNAME),
    maxBatchSize,
    flushIntervalMs: options.flushIntervalMs ?? 5000,
    flushImmediatelyFrom: options.flushImmediatelyFrom === undefined ? "error" : options.flushImmediatelyFrom,
    maxQueueSize: options.maxQueueSize ?? 1000,
    timeoutMs: options.timeoutMs ?? 2000,
    fetch: options.fetch ?? globalThis.fetch,
    enabled,
  };
}

/** Works where `process` does not exist (browsers, some edge runtimes). */
function readProcessEnv(): Env {
  return typeof process !== "undefined" && typeof process.env === "object" ? process.env : {};
}

function emptyToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();

  return trimmed !== undefined && trimmed !== "" ? trimmed : null;
}
