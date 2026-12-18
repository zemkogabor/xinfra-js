import type { XInfraClient } from "./client.js";
import type { XInfraEvent } from "./event.js";
import type { Level } from "./levels.js";
import { requestIdTags } from "./request-id.js";

type Output = { write: (line: string) => unknown };

export type PinoStreamOptions = {
  /** Where the log lines are written too. Default: process.stdout */
  output?: Output | undefined;
};

/** Fields that pino writes itself or that go to their own event field. */
const RESERVED_FIELDS = new Set(["level", "time", "msg", "err", "error", "req", "res", "pid", "hostname", "v"]);

/**
 * A pino destination that writes every line to the output as before, and also sends it to xInfra.
 *
 * ```ts
 * const logger = pino({ level: "info" }, createPinoStream(client));
 * ```
 */
export function createPinoStream(client: XInfraClient, options: PinoStreamOptions = {}): { write: (line: string) => void } {
  const output = options.output ?? process.stdout;

  return {
    write(line: string): void {
      output.write(line);

      const event = parsePinoLine(line);

      if (event !== null) {
        client.capture(event);
      }
    },
  };
}

/**
 * pino levels step by 10: 30 info, 40 warn, 50 error, 60 fatal.
 */
export function pinoLevelToLevel(pinoLevel: number): Level {
  if (pinoLevel >= 60) {
    return "critical";
  }

  if (pinoLevel >= 50) {
    return "error";
  }

  if (pinoLevel >= 40) {
    return "warning";
  }

  if (pinoLevel >= 30) {
    return "info";
  }

  return "debug";
}

/** An event from one pino JSON line, or null if the line can not be read. */
export function parsePinoLine(line: string): XInfraEvent | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }

  const record = asRecord(parsed);

  if (record === null || typeof record.level !== "number") {
    return null;
  }

  const error = asRecord(record.err) ?? asRecord(record.error);
  const request = asRecord(record.req);
  const message = asString(record.msg) ?? (error !== null ? asString(error.message) : null);

  if (message === null) {
    return null;
  }

  const context: Record<string, unknown> = {};

  for (const [field, value] of Object.entries(record)) {
    if (!RESERVED_FIELDS.has(field)) {
      context[field] = value;
    }
  }

  const requestUrl = request !== null ? asString(request.url) : null;
  const requestHeaders = request !== null ? asRecord(request.headers) : null;
  const server = asString(record.hostname);

  return {
    level: pinoLevelToLevel(record.level),
    message,
    timestamp: new Date(typeof record.time === "number" ? record.time : Date.now()),
    ...(server !== null ? { server } : {}),
    context,
    exception:
      error !== null
        ? { type: asString(error.type), message: asString(error.message) ?? message, stacktrace: asString(error.stack) }
        : null,
    request: request !== null && requestUrl !== null ? { url: requestUrl, method: asString(request.method) ?? "" } : null,
    ip: request !== null ? asString(request.remoteAddress) : null,
    // pino-http logs the request headers; Fastify does not by default
    ...requestIdTags(requestHeaders !== null ? asHeader(requestHeaders["x-request-id"]) : null),
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asHeader(value: unknown): string | string[] | null {
  return typeof value === "string" || (Array.isArray(value) && value.every((item) => typeof item === "string"))
    ? value
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}
