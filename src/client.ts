import { type ResolvedConfig, type XInfraOptions, resolveConfig } from "./config.js";
import { type EventOptions, type XInfraEvent, toException } from "./event.js";
import { type Level, severity } from "./levels.js";
import { normalize, normalizeRecord } from "./normalize.js";

export type CaptureExceptionOptions = EventOptions & {
  /** Default: error */
  level?: Level | undefined;
  /** Default: the error message */
  message?: string | undefined;
};

export type XInfraClient = {
  /** False when the URL or the key is empty. Then every method does nothing. */
  readonly enabled: boolean;
  capture(event: XInfraEvent): void;
  captureException(error: unknown, options?: CaptureExceptionOptions): void;
  captureMessage(level: Level, message: string, options?: EventOptions): void;
  /** Sends every buffered event. Never rejects. */
  flush(): Promise<void>;
  /** Sends the buffer and stops the client. Later events are ignored. */
  close(): Promise<void>;
};

type Payload = Record<string, unknown>;

/**
 * Creates a client. Events are buffered and sent in batches: when the batch is full,
 * when an event reaches `flushImmediatelyFrom`, or after `flushIntervalMs`.
 *
 * Sending never throws and never breaks the app: the timeout is short and every error is
 * swallowed. It does not log its own errors either, because that could loop back here.
 */
export function createClient(options: XInfraOptions = {}): XInfraClient {
  const config = resolveConfig(options);
  let buffer: Payload[] = [];
  let inFlight: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  const send = async (events: Payload[]): Promise<void> => {
    try {
      await config.fetch(config.url ?? "", {
        method: "POST",
        headers: { "content-type": "application/json", "x-xinfra-key": config.key ?? "" },
        body: JSON.stringify({ events }),
        signal: AbortSignal.timeout(config.timeoutMs),
      });
    } catch {
      // Logging must never break the app
    }
  };

  const flush = (): Promise<void> => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }

    // One request at a time; the events that arrive meanwhile go in the next batch
    if (inFlight !== null) {
      return inFlight.then(flush);
    }

    if (buffer.length === 0) {
      return Promise.resolve();
    }

    const batch = buffer.splice(0, config.maxBatchSize);
    inFlight = send(batch).finally(() => {
      inFlight = null;
    });

    return inFlight.then(flush);
  };

  const scheduleFlush = (): void => {
    if (timer !== null) {
      return;
    }

    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, config.flushIntervalMs);

    // The timer alone should not keep a Node.js process alive
    if (typeof timer === "object" && timer !== null && "unref" in timer) {
      timer.unref();
    }
  };

  const capture = (event: XInfraEvent): void => {
    if (!config.enabled || closed || severity(event.level) < severity(config.minLevel)) {
      return;
    }

    if (buffer.length >= config.maxQueueSize) {
      return;
    }

    buffer.push(toPayload(event, config));

    const isUrgent = config.flushImmediatelyFrom !== null && severity(event.level) >= severity(config.flushImmediatelyFrom);

    if (isUrgent || buffer.length >= config.maxBatchSize) {
      void flush();
    } else {
      scheduleFlush();
    }
  };

  return {
    enabled: config.enabled,
    capture,
    captureException(error, { level = "error", message, ...eventOptions } = {}) {
      const exception = toException(error);
      capture({ ...eventOptions, level, message: message ?? exception.message, exception });
    },
    captureMessage(level, message, eventOptions = {}) {
      capture({ ...eventOptions, level, message });
    },
    flush,
    async close() {
      await flush();
      closed = true;
    },
  };
}

function toPayload(event: XInfraEvent, config: ResolvedConfig): Payload {
  const payload: Payload = {
    level: event.level,
    message: event.message,
    environment: config.environment,
    timestamp: (event.timestamp ?? new Date()).toISOString(),
    server: event.server ?? config.server,
    release: config.release,
    logger: event.logger,
    fingerprint: event.fingerprint,
    context: event.context !== undefined && Object.keys(event.context).length > 0 ? normalizeRecord(event.context) : undefined,
    tags: event.tags !== undefined && Object.keys(event.tags).length > 0 ? stringifyTags(event.tags) : undefined,
    exception: event.exception,
    request: event.request != null ? normalize(event.request) : undefined,
    user: event.user,
    ip: event.ip,
    userAgent: event.userAgent,
  };

  for (const key of Object.keys(payload)) {
    if (payload[key] === undefined || payload[key] === null) {
      delete payload[key];
    }
  }

  return payload;
}

function stringifyTags(tags: Record<string, string | number | boolean>): Record<string, string> {
  return Object.fromEntries(Object.entries(tags).map(([key, value]) => [key, String(value)]));
}
