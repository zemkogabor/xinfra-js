import { type CaptureExceptionOptions, type XInfraClient, createClient } from "./client.js";
import { optionsFromEnv } from "./config.js";
import type { EventOptions } from "./event.js";
import type { Level } from "./levels.js";

// On globalThis, so hot reload and bundles that load this module twice still share one client
const CLIENT_KEY = Symbol.for("xinfra-js.client");

type GlobalWithClient = typeof globalThis & { [CLIENT_KEY]?: XInfraClient };

/**
 * The shared client. Created from the XINFRA_* environment variables on first use,
 * unless one was set with setClient().
 */
export function getClient(): XInfraClient {
  const store = globalThis as GlobalWithClient;
  store[CLIENT_KEY] ??= createClient(optionsFromEnv());

  return store[CLIENT_KEY];
}

export function setClient(client: XInfraClient): void {
  (globalThis as GlobalWithClient)[CLIENT_KEY] = client;
}

export function captureException(error: unknown, options?: CaptureExceptionOptions): void {
  getClient().captureException(error, options);
}

export function captureMessage(level: Level, message: string, options?: EventOptions): void {
  getClient().captureMessage(level, message, options);
}

export function flush(): Promise<void> {
  return getClient().flush();
}
