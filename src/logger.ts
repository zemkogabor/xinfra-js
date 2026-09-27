import type { XInfraClient } from "./client.js";
import type { EventOptions } from "./event.js";
import { type Level, LEVELS } from "./levels.js";

export type LogOptions = EventOptions & {
  /** The error that caused the log. Sent as the exception of the event. */
  error?: unknown;
};

export type LogMethod = (message: string, options?: LogOptions) => void;

export type Logger = Record<Level, LogMethod>;

export type LoggerOptions = {
  /** Also write to the console. Default: true */
  console?: boolean | undefined;
  /** Default logger name for every event. */
  logger?: string | undefined;
};

const CONSOLE_METHODS: Record<Level, "debug" | "info" | "warn" | "error"> = {
  debug: "debug",
  info: "info",
  notice: "info",
  warning: "warn",
  error: "error",
  critical: "error",
  alert: "error",
  emergency: "error",
};

/**
 * A small logger that writes to the console and sends to xInfra. The client drops
 * the levels below its minimum, the console gets every level.
 */
export function createLogger(client: XInfraClient | (() => XInfraClient), options: LoggerOptions = {}): Logger {
  const getClient = typeof client === "function" ? client : () => client;
  const writeToConsole = options.console ?? true;

  const log = (level: Level, message: string, { error, ...eventOptions }: LogOptions = {}): void => {
    if (writeToConsole) {
      if (error !== undefined) {
        console[CONSOLE_METHODS[level]](message, error);
      } else {
        console[CONSOLE_METHODS[level]](message);
      }
    }

    const logger = eventOptions.logger ?? options.logger;
    const event = { ...eventOptions, logger };

    if (error !== undefined && error !== null) {
      getClient().captureException(error, { ...event, level, message });
    } else {
      getClient().captureMessage(level, message, event);
    }
  };

  return Object.fromEntries(
    LEVELS.map((level) => [level, (message: string, logOptions?: LogOptions) => log(level, message, logOptions)]),
  ) as Logger;
}
