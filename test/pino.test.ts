import { describe, expect, it } from "vitest";
import { createClient } from "../src/index.js";
import { createPinoStream, parsePinoLine } from "../src/pino.js";
import { ENABLED, createFakeFetch } from "./helpers.js";

describe("pino", () => {
  it("parses an error line", () => {
    const line = JSON.stringify({
      level: 50,
      time: 1767323045000,
      pid: 1,
      hostname: "api-1",
      reqId: "req-7",
      req: { method: "POST", url: "/api/orders", remoteAddress: "203.0.113.5" },
      err: { type: "TypeError", message: "x is undefined", stack: "TypeError: x is undefined\n    at handler" },
      msg: "Request failed",
    });

    expect(parsePinoLine(line)).toEqual({
      level: "error",
      message: "Request failed",
      timestamp: new Date(1767323045000),
      server: "api-1",
      context: { reqId: "req-7" },
      exception: { type: "TypeError", message: "x is undefined", stacktrace: "TypeError: x is undefined\n    at handler" },
      request: { url: "/api/orders", method: "POST" },
      ip: "203.0.113.5",
    });
  });

  it("skips lines that are not pino JSON", () => {
    expect(parsePinoLine("plain text")).toBeNull();
    expect(parsePinoLine('{"msg":"no level"}')).toBeNull();
  });

  it("writes every line to the output and sends the ones over the level", async () => {
    const fake = createFakeFetch();
    const client = createClient({ ...ENABLED, fetch: fake.fetch });
    const written: string[] = [];
    const stream = createPinoStream(client, { output: { write: (line: string) => written.push(line) } });

    stream.write(`${JSON.stringify({ level: 30, time: 1, msg: "Server started" })}\n`);
    stream.write(`${JSON.stringify({ level: 60, time: 2, msg: "Out of memory" })}\n`);
    await client.flush();

    expect(written).toHaveLength(2);
    expect(fake.events().map((event) => [event.level, event.message])).toEqual([["critical", "Out of memory"]]);
  });
});
