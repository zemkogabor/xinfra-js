import type { Level } from "./levels.js";

export type ExceptionData = {
  type: string | null;
  message: string;
  file?: string | null;
  line?: number | null;
  stacktrace: string | null;
};

export type RequestData = {
  url: string;
  method: string;
  headers?: Record<string, unknown>;
  data?: Record<string, unknown>;
};

export type UserData = {
  id?: string;
  name?: string;
};

/** Optional fields of an event. */
export type EventOptions = {
  /** Name of the component that wrote the log. Events without an exception are grouped by logger and message. */
  logger?: string | undefined;
  /** Custom grouping key. Events with the same fingerprint end up in the same issue. */
  fingerprint?: string | undefined;
  context?: Record<string, unknown> | undefined;
  /** Short key-value pairs for filtering. */
  tags?: Record<string, string | number | boolean> | undefined;
  request?: RequestData | null | undefined;
  user?: UserData | null | undefined;
  ip?: string | null | undefined;
  userAgent?: string | null | undefined;
  /** Overrides the server name from the config. */
  server?: string | undefined;
  /** Defaults to now. */
  timestamp?: Date | undefined;
};

export type XInfraEvent = EventOptions & {
  level: Level;
  message: string;
  exception?: ExceptionData | null | undefined;
};

/** Exception data from any thrown value. */
export function toException(error: unknown): ExceptionData {
  if (error instanceof Error) {
    return {
      type: error.name,
      message: error.message || error.name,
      stacktrace: error.stack ?? null,
    };
  }

  return { type: null, message: stringify(error), stacktrace: null };
}

function stringify(value: unknown): string {
  if (typeof value === "string") {
    return value !== "" ? value : "Unknown error";
  }

  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}
