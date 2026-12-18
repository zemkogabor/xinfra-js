import type { XInfraClient } from "./client.js";
import type { EventOptions } from "./event.js";
import { getClient } from "./global.js";
import { requestIdTags } from "./request-id.js";

/** The request argument of Next.js `onRequestError`. */
export type NextRequestInfo = {
  path: string;
  method: string;
  headers: Record<string, string | string[] | undefined>;
};

/** The context argument of Next.js `onRequestError`. */
export type NextErrorContext = {
  routerKind: string;
  routePath: string;
  routeType: string;
  [key: string]: unknown;
};

export type OnRequestErrorOptions = {
  /** Default: the shared client, see getClient() */
  client?: XInfraClient | undefined;
};

/**
 * The `onRequestError` hook for `instrumentation.ts`. Sends every uncaught server error
 * (rendering, route handlers, server actions) and waits for the request to finish.
 * It works in the Node.js and the edge runtime.
 *
 * ```ts
 * export const onRequestError = createOnRequestError();
 * ```
 */
export function createOnRequestError(options: OnRequestErrorOptions = {}) {
  return async (error: unknown, request: NextRequestInfo, context: NextErrorContext): Promise<void> => {
    const client = options.client ?? getClient();
    const digest = typeof error === "object" && error !== null && "digest" in error ? error.digest : undefined;

    client.captureException(error, {
      logger: context.routePath,
      context: {
        routerKind: context.routerKind,
        routePath: context.routePath,
        routeType: context.routeType,
        ...(typeof digest === "string" ? { digest } : {}),
      },
      ...requestInfoFromHeaders(request.path, request.method, (name) => firstHeader(request.headers[name])),
    });

    await client.flush();
  };
}

/**
 * Request fields for an event from a Web API `Request`, e.g. in a route handler.
 * The X-Request-Id header becomes the `request_id` tag.
 *
 * ```ts
 * captureException(error, requestInfoFromRequest(request));
 * ```
 */
export function requestInfoFromRequest(request: Request): Pick<EventOptions, "request" | "ip" | "userAgent" | "tags"> {
  return {
    request: { url: request.url, method: request.method },
    ip: clientIp(request.headers.get("x-forwarded-for")),
    userAgent: request.headers.get("user-agent"),
    ...requestIdTags(request.headers.get("x-request-id")),
  };
}

function requestInfoFromHeaders(
  path: string,
  method: string,
  header: (name: string) => string | null,
): Pick<EventOptions, "request" | "ip" | "userAgent" | "tags"> {
  const host = header("x-forwarded-host") ?? header("host");
  const protocol = header("x-forwarded-proto")?.split(",")[0]?.trim() ?? "http";

  return {
    request: { url: host !== null ? `${protocol}://${host}${path}` : path, method },
    ip: clientIp(header("x-forwarded-for")),
    userAgent: header("user-agent"),
    ...requestIdTags(header("x-request-id")),
  };
}

/** Behind a proxy the first address is the original client. */
function clientIp(forwardedFor: string | null): string | null {
  const first = forwardedFor?.split(",")[0]?.trim();

  return first !== undefined && first !== "" ? first : null;
}

function firstHeader(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;

  return first !== undefined && first !== "" ? first : null;
}
