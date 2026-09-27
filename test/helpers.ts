export type SentRequest = {
  url: string;
  headers: Record<string, string>;
  events: Record<string, unknown>[];
};

/** A fetch that records the requests instead of sending them. */
export function createFakeFetch(options: { fail?: boolean; delayMs?: number } = {}) {
  const requests: SentRequest[] = [];

  const fakeFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (options.delayMs !== undefined) {
      await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    }

    const body = JSON.parse(String(init?.body)) as { events: Record<string, unknown>[] };
    requests.push({ url: String(input), headers: init?.headers as Record<string, string>, events: body.events });

    if (options.fail === true) {
      throw new TypeError("fetch failed");
    }

    return new Response('{"accepted":1}', { status: 200 });
  };

  return {
    fetch: fakeFetch as typeof fetch,
    requests,
    events: () => requests.flatMap((request) => request.events),
  };
}

export const ENABLED = {
  url: "https://xinfra.example.com/api/ingest/events",
  key: "test-key",
  environment: "prod",
  server: "web-1",
} as const;
