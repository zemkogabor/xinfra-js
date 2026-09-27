import { hostname } from "node:os";
import { describe, expect, it } from "vitest";
import { createNodeClient } from "../src/node.js";
import { ENABLED, createFakeFetch } from "./helpers.js";

describe("createNodeClient", () => {
  it("uses the hostname as the server name", async () => {
    const fake = createFakeFetch();
    const client = createNodeClient({ url: ENABLED.url, key: ENABLED.key, environment: "prod", fetch: fake.fetch });

    client.captureMessage("error", "Failed");
    await client.flush();

    expect(fake.events()[0]?.server).toBe(hostname());
  });
});
