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
      }),
    ]);
  });

  it("reads request info from a Request", () => {
    const request = new Request("https://app.example.com/api/items", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.7", "user-agent": "curl/8" },
    });

    expect(requestInfoFromRequest(request)).toEqual({
      request: { url: "https://app.example.com/api/items", method: "POST" },
      ip: "198.51.100.7",
      userAgent: "curl/8",
    });
  });
});
