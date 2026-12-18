# Changelog

## 1.1.0 - 2026-12-18

- The Next.js integration (`createOnRequestError()`, `requestInfoFromRequest()`) and the pino stream
  (`req.headers`, as logged by pino-http) add the `X-Request-Id` header of the request as the
  `request_id` tag, so xInfra can link the events to the access log line of the same request. Only
  id-like values (8-128 characters of letters, digits, `.`, `_` and `-`) are used.

## 1.0.0 - 2026-09-27

- First release
