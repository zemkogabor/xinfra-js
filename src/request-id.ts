import type { EventOptions } from "./event.js";

/** Request ids are kept only if they look like an id, not like free text. */
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,128}$/;

/**
 * The value of an X-Request-Id header (set e.g. by nginx `$request_id`), or null if it does not
 * look like an id. The same id is in the access log, so xInfra can link the access log line to
 * the events of the request.
 */
export function requestIdFromHeader(value: string | string[] | null | undefined): string | null {
  const first = (Array.isArray(value) ? value[0] : value)?.trim();

  return first !== undefined && REQUEST_ID_PATTERN.test(first) ? first : null;
}

/** The request id as the `request_id` tag, to spread into the event options. Empty without an id. */
export function requestIdTags(value: string | string[] | null | undefined): Pick<EventOptions, "tags"> {
  const requestId = requestIdFromHeader(value);

  return requestId !== null ? { tags: { request_id: requestId } } : {};
}
