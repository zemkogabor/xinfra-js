import { describe, expect, it } from "vitest";
import { requestIdFromHeader, requestIdTags } from "../src/request-id.js";

describe("request id", () => {
  it("keeps id-like values", () => {
    expect(requestIdFromHeader("0f6c2a7e9b1d4c3a8e5f7b2d1c9a4e6f")).toBe("0f6c2a7e9b1d4c3a8e5f7b2d1c9a4e6f");
    expect(requestIdFromHeader(" 0f6c2a7e-9b1d.4c3a_8e5f ")).toBe("0f6c2a7e-9b1d.4c3a_8e5f");
    expect(requestIdFromHeader(["0f6c2a7e9b1d4c3a", "other-request-id"])).toBe("0f6c2a7e9b1d4c3a");
  });

  it("skips values that do not look like an id", () => {
    for (const value of [null, undefined, "", "abc123", "a".repeat(129), "hello world, drop table", "0f6c2a7e\r\nX-Evil: 1", []]) {
      expect(requestIdFromHeader(value)).toBeNull();
    }
  });

  it("gives the tag only with an id", () => {
    expect(requestIdTags("0f6c2a7e9b1d4c3a")).toEqual({ tags: { request_id: "0f6c2a7e9b1d4c3a" } });
    expect(requestIdTags(null)).toEqual({});
  });
});
