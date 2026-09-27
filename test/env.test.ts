import { afterEach, describe, expect, it, vi } from "vitest";
import { getClient, optionsFromEnv, parseLevel, setClient } from "../src/index.js";

describe("optionsFromEnv", () => {
  it("reads the XINFRA variables", () => {
    expect(
      optionsFromEnv({
        XINFRA_INGEST_URL: "https://xinfra.example.com/api/ingest/events",
        XINFRA_INGEST_KEY: "secret",
        XINFRA_ENVIRONMENT: "prod",
        XINFRA_LOG_LEVEL: "ERROR",
        XINFRA_RELEASE: "v2",
      }),
    ).toEqual({
      url: "https://xinfra.example.com/api/ingest/events",
      key: "secret",
      environment: "prod",
      minLevel: "error",
      release: "v2",
    });
  });

  it("rejects an unknown level", () => {
    expect(() => optionsFromEnv({ XINFRA_LOG_LEVEL: "loud" })).toThrow("Unknown log level: loud");
    expect(() => parseLevel("warn")).toThrow();
  });
});

describe("getClient", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    delete (globalThis as Record<symbol, unknown>)[Symbol.for("xinfra-js.client")];
  });

  it("creates one shared client from the environment", () => {
    vi.stubEnv("XINFRA_INGEST_URL", "https://xinfra.example.com/api/ingest/events");
    vi.stubEnv("XINFRA_INGEST_KEY", "secret");
    vi.stubEnv("XINFRA_ENVIRONMENT", "prod");

    const client = getClient();

    expect(client.enabled).toBe(true);
    expect(getClient()).toBe(client);
  });

  it("can be replaced", () => {
    vi.stubEnv("XINFRA_INGEST_URL", "");
    const custom = getClient();
    setClient(custom);

    expect(getClient()).toBe(custom);
    expect(custom.enabled).toBe(false);
  });
});
