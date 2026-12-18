import { describe, expect, it } from "vitest";
import { createClient } from "../src/index.js";
import { createOnRequestError, requestInfoFromRequest } from "../src/next.js";
import { ENABLED, createFakeFetch } from "./helpers.js";

describe("next", () => {
  it("sends request errors and waits for sending", async () => {
    const fake = createFakeFetch();
    const client = createClient({ ...ENABLED, fetch: fake.fetch });
    const onRequestError = createOnRequestError({ client });
    const error = Object.assign(new Error("Database timeout"), { digest: "123456" });

    await onRequestError(
      error,
      {
        path: "/dashboard?tab=1",
        method: "GET",
        headers: {
          host: "app.example.com",
          "x-forwarded-proto": "https",
          "x-forwarded-for": "203.0.113.5, 10.0.0.1",
          "user-agent": ["Mozilla/5.0"],
          "x-request-id": "0f6c2a7e9b1d4c3a8e5f7b2d1c9a4e6f",
        },
      },
      { routerKind: "App Router", routePath: "/dashboard", routeType: "render", renderSource: "react-server-components" },
    );

    expect(fake.events()).toEqual([
      expect.objectContaining({
        level: "error",
        message: "Database timeout",
        logger: "/dashboard",
        context: { routerKind: "App Router", routePath: "/dashboard", routeType: "render", digest: "123456" },
        request: { url: "https://app.example.com/dashboard?tab=1", method: "GET" },
        ip: "203.0.113.5",
        userAgent: "Mozilla/5.0",
        tags: { request_id: "0f6c2a7e9b1d4c3a8e5f7b2d1c9a4e6f" },
      }),
    ]);
  });

  it("reads request info from a Request", () => {
    const request = new Request("https://app.example.com/api/items", {
      method: "POST",
      headers: {
        "x-forwarded-for": "198.51.100.7",
        "user-agent": "curl/8",
        "x-request-id": "0f6c2a7e9b1d4c3a8e5f7b2d1c9a4e6f",
      },
    });

    expect(requestInfoFromRequest(request)).toEqual({
      request: { url: "https://app.example.com/api/items", method: "POST" },
      ip: "198.51.100.7",
      userAgent: "curl/8",
      tags: { request_id: "0f6c2a7e9b1d4c3a8e5f7b2d1c9a4e6f" },
    });
  });

  it("leaves out the request id tag without a usable X-Request-Id header", () => {
    const withoutHeader = requestInfoFromRequest(new Request("https://app.example.com/"));
    const withText = requestInfoFromRequest(
      new Request("https://app.example.com/", { headers: { "x-request-id": "hello world, drop table" } }),
    );

    expect(withoutHeader).not.toHaveProperty("tags");
    expect(withText).not.toHaveProperty("tags");
  });
});
