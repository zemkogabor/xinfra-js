import { spawn } from "node:child_process";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Runs the built package in a child process, because the handlers exit the process
const nodeEntry = fileURLToPath(new URL("../dist/node.js", import.meta.url));

describe("registerProcessHandlers", () => {
  let server: Server;
  let received: Record<string, unknown>[];
  let url: string;

  beforeEach(async () => {
    received = [];
    server = createServer((request, response) => {
      let body = "";
      request.on("data", (chunk: Buffer) => {
        body += chunk.toString();
      });
      request.on("end", () => {
        received.push(...(JSON.parse(body) as { events: Record<string, unknown>[] }).events);
        response.end('{"accepted":1}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/ingest/events`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const run = (failure: string): Promise<{ code: number | null; stderr: string }> => {
    const script = `
      import { createNodeClient, registerProcessHandlers } from ${JSON.stringify(nodeEntry)};
      const client = createNodeClient({ url: ${JSON.stringify(url)}, key: "test-key", environment: "prod" });
      registerProcessHandlers(client);
      ${failure}
    `;
    const child = spawn(process.execPath, ["--input-type=module", "-e", script], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    return new Promise((resolve) => child.on("close", (code) => resolve({ code, stderr })));
  };

  it("sends an uncaught exception and exits with code 1", async () => {
    const result = await run('setTimeout(() => { throw new Error("boom"); }, 10);');

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("boom");
    expect(received).toEqual([expect.objectContaining({ level: "critical", message: "Uncaught exception: boom" })]);
  });

  it("sends an unhandled rejection", async () => {
    const result = await run('Promise.reject(new Error("rejected"));');

    expect(result.code).toBe(1);
    expect(received).toEqual([expect.objectContaining({ level: "critical", message: "Unhandled rejection: rejected" })]);
  });

  it("sends the buffer when the process has nothing left to do", async () => {
    const result = await run('client.captureMessage("warning", "Buffered");');

    expect(result.code).toBe(0);
    expect(received).toEqual([expect.objectContaining({ level: "warning", message: "Buffered" })]);
  });
});
