import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "../src/index.js";
import { ENABLED, createFakeFetch } from "./helpers.js";

describe("createClient", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("buffers warnings and sends them after the flush interval", async () => {
    vi.useFakeTimers();
    const fake = createFakeFetch();
    const client = createClient({ ...ENABLED, fetch: fake.fetch, flushIntervalMs: 5000 });

    client.captureMessage("warning", "Slow import", { context: { seconds: 42 } });
    client.captureMessage("warning", "Slow export");

    expect(fake.requests).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(5000);

    expect(fake.requests).toHaveLength(1);
    expect(fake.requests[0]?.url).toBe(ENABLED.url);
    expect(fake.requests[0]?.headers).toMatchObject({ "content-type": "application/json", "x-xinfra-key": "test-key" });
    expect(fake.events().map((event) => event.message)).toEqual(["Slow import", "Slow export"]);
  });

  it("sends errors right away with the buffered events", async () => {
    const fake = createFakeFetch();
    const client = createClient({ ...ENABLED, fetch: fake.fetch, release: "v1.2.3" });
    const error = new TypeError("Cannot read properties of undefined");

    client.captureMessage("warning", "Before");
    client.captureException(error, { context: { orderId: 42 }, tags: { module: "billing", retry: true }, user: { id: "7" } });
    await client.flush();

    expect(fake.requests).toHaveLength(1);
    const [warning, sent] = fake.events();
    expect(warning?.message).toBe("Before");
    expect(sent).toMatchObject({
      level: "error",
      message: "Cannot read properties of undefined",
      environment: "prod",
      server: "web-1",
      release: "v1.2.3",
      context: { orderId: 42 },
      tags: { module: "billing", retry: "true" },
      user: { id: "7" },
      exception: { type: "TypeError", message: "Cannot read properties of undefined", stacktrace: error.stack },
    });
    expect(typeof sent?.timestamp).toBe("string");
    expect(sent).not.toHaveProperty("request");
  });

  it("skips events below the minimum level", async () => {
    const fake = createFakeFetch();
    const client = createClient({ ...ENABLED, fetch: fake.fetch, minLevel: "error" });

    client.captureMessage("warning", "Skipped");
    client.captureMessage("critical", "Sent");
    await client.flush();

    expect(fake.events().map((event) => event.message)).toEqual(["Sent"]);
  });

  it("does nothing without a URL or key", async () => {
    const fake = createFakeFetch();
    const client = createClient({ url: "", key: "test-key", fetch: fake.fetch });

    client.captureMessage("emergency", "Nothing happens");
    await client.flush();

    expect(client.enabled).toBe(false);
    expect(fake.requests).toHaveLength(0);
  });

  it("requires the environment when enabled", () => {
    expect(() => createClient({ url: ENABLED.url, key: "test-key" })).toThrow("environment is required");
  });

  it("splits large buffers into batches", async () => {
    const fake = createFakeFetch();
    const client = createClient({ ...ENABLED, fetch: fake.fetch, maxBatchSize: 3, flushImmediatelyFrom: null });

    for (let i = 1; i <= 7; i++) {
      client.captureMessage("warning", `Event ${i}`);
    }

    await client.flush();

    expect(fake.requests.map((request) => request.events.length)).toEqual([3, 3, 1]);
  });

  it("sends one request at a time and groups what arrives meanwhile", async () => {
    const fake = createFakeFetch({ delayMs: 20 });
    const client = createClient({ ...ENABLED, fetch: fake.fetch });

    client.captureMessage("error", "First");
    client.captureMessage("error", "Second");
    client.captureMessage("error", "Third");
    await client.flush();

    expect(fake.requests.map((request) => request.events.map((event) => event.message))).toEqual([["First"], ["Second", "Third"]]);
  });

  it("drops events over the queue limit", async () => {
    const fake = createFakeFetch();
    const client = createClient({ ...ENABLED, fetch: fake.fetch, maxQueueSize: 2, flushImmediatelyFrom: null, maxBatchSize: 10 });

    client.captureMessage("warning", "One");
    client.captureMessage("warning", "Two");
    client.captureMessage("warning", "Three");
    await client.flush();

    expect(fake.events()).toHaveLength(2);
  });

  it("swallows sending errors", async () => {
    const fake = createFakeFetch({ fail: true });
    const client = createClient({ ...ENABLED, fetch: fake.fetch });

    client.captureMessage("error", "Lost");

    await expect(client.flush()).resolves.toBeUndefined();
    expect(fake.requests).toHaveLength(1);
  });

  it("makes the context JSON safe", async () => {
    const fake = createFakeFetch();
    const client = createClient({ ...ENABLED, fetch: fake.fetch });
    const circular: Record<string, unknown> = { name: "loop" };
    circular.self = circular;

    client.captureMessage("error", "Odd context", {
      context: {
        circular,
        big: 10n,
        date: new Date("2026-01-02T03:04:05.000Z"),
        error: new RangeError("Too far"),
        map: new Map([["a", 1]]),
        nan: Number.NaN,
        missing: undefined,
      },
    });
    await client.flush();

    expect(fake.events()[0]?.context).toEqual({
      circular: { name: "loop", self: "[Circular]" },
      big: "10",
      date: "2026-01-02T03:04:05.000Z",
      error: expect.objectContaining({ name: "RangeError", message: "Too far" }),
      map: { a: 1 },
      nan: "NaN",
    });
  });

  it("handles thrown values that are not errors", async () => {
    const fake = createFakeFetch();
    const client = createClient({ ...ENABLED, fetch: fake.fetch });

    client.captureException("plain string");
    client.captureException({ code: 5 }, { level: "critical", message: "Worker crashed" });
    await client.flush();

    expect(fake.events().map((event) => [event.level, event.message, event.exception])).toEqual([
      ["error", "plain string", { type: null, message: "plain string", stacktrace: null }],
      ["critical", "Worker crashed", { type: null, message: '{"code":5}', stacktrace: null }],
    ]);
  });

  it("ignores events after close", async () => {
    const fake = createFakeFetch();
    const client = createClient({ ...ENABLED, fetch: fake.fetch, flushImmediatelyFrom: null });

    client.captureMessage("warning", "Before close");
    await client.close();
    client.captureMessage("error", "After close");
    await client.flush();

    expect(fake.events().map((event) => event.message)).toEqual(["Before close"]);
  });
});
