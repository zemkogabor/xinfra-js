import { hostname } from "node:os";
import { type XInfraClient, createClient } from "./client.js";
import { type XInfraOptions, optionsFromEnv } from "./config.js";

/**
 * A client for Node.js: options from the XINFRA_* environment variables (overridable),
 * the server name defaults to the hostname.
 */
export function createNodeClient(options: XInfraOptions = {}): XInfraClient {
  return createClient({ server: hostname(), ...optionsFromEnv(), ...options });
}

export type ProcessHandlerOptions = {
  /** Max time to wait for sending before the process exits. Default: 2000 */
  timeoutMs?: number | undefined;
};

/**
 * Sends uncaught exceptions and unhandled promise rejections, then exits with code 1
 * like Node.js does. Also sends the buffer when the event loop becomes empty.
 */
export function registerProcessHandlers(client: XInfraClient, options: ProcessHandlerOptions = {}): void {
  const timeoutMs = options.timeoutMs ?? 2000;

  process.on("uncaughtException", (error: unknown, origin: string) => {
    // Keep the normal Node.js output
    console.error(error);

    const prefix = origin === "unhandledRejection" ? "Unhandled rejection" : "Uncaught exception";
    const message = error instanceof Error ? error.message : String(error);
    client.captureException(error, { level: "critical", message: `${prefix}: ${message}` });

    const timeout = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs).unref());
    void Promise.race([client.flush(), timeout]).then(() => process.exit(1));
  });

  let flushingBeforeExit = false;

  process.on("beforeExit", () => {
    // Sending creates new work, which fires beforeExit again when it is done
    if (flushingBeforeExit) {
      return;
    }

    flushingBeforeExit = true;
    void client.flush().then(() => {
      flushingBeforeExit = false;
    });
  });
}
