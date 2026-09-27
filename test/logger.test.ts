import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient, createLogger } from "../src/index.js";
import { ENABLED, createFakeFetch } from "./helpers.js";

describe("createLogger", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes to the console and sends to xInfra", async () => {
    const fake = createFakeFetch();
    const client = createClient({ ...ENABLED, fetch: fake.fetch });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const consoleInfo = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const error = new Error("Timeout");
    const logger = createLogger(client, { logger: "sync" });

    logger.info("Sync started");
    logger.error("Sync failed", { error, context: { shop: 3 } });
    await client.flush();

    expect(consoleInfo).toHaveBeenCalledWith("Sync started");
    expect(consoleError).toHaveBeenCalledWith("Sync failed", error);
    expect(fake.events()).toEqual([
      expect.objectContaining({
        level: "error",
        message: "Sync failed",
        logger: "sync",
        context: { shop: 3 },
        exception: expect.objectContaining({ type: "Error", message: "Timeout" }),
      }),
    ]);
  });

  it("can stay quiet on the console", async () => {
    const fake = createFakeFetch();
    const consoleWarn = vi.spyOn(console, "warn");
    const logger = createLogger(() => createClient({ ...ENABLED, fetch: fake.fetch }), { console: false });

    logger.warning("Quiet");

    expect(consoleWarn).not.toHaveBeenCalled();
  });
});
