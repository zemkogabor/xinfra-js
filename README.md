# xinfra-js

JavaScript client for **xInfra**, a log collection and monitoring app. It sends log events and
errors to the xInfra ingest API from Node.js and Next.js apps.

- No runtime dependencies, written in TypeScript
- Events are buffered and sent in batches, errors are sent right away
- Sending never breaks your app: the timeout is short and every error is swallowed
- Integrations: [pino](#pino) (e.g. Fastify), [Next.js](#nextjs), [Node.js process handlers](#nodejs-process-handlers)
- The core and the Next.js integration also run in edge runtimes

## Requirements

- Node.js 22 or newer (or any runtime with `fetch` and `AbortSignal.timeout`)
- ESM only. Node.js 22.12 and newer can also `require()` it.

## Installation

```bash
npm install xinfra-js
# or
pnpm add xinfra-js
```

## Configuration

The shared client (`getClient()`) and `createNodeClient()` read these environment variables at
runtime, so they are not baked into a build:

| Variable | Required | Description |
| --- | --- | --- |
| `XINFRA_INGEST_URL` | yes | The ingest endpoint, e.g. `https://xinfra.example.com/api/ingest/events` |
| `XINFRA_INGEST_KEY` | yes | The key of the log client |
| `XINFRA_ENVIRONMENT` | yes | Environment name, e.g. `prod`. It must exist on the project in xInfra. |
| `XINFRA_LOG_LEVEL` | no | Minimum level to send. Default: `warning` |
| `XINFRA_RELEASE` | no | Version of your app, e.g. a git tag |

If the URL or the key is empty, sending is turned off and the client does nothing.
This is handy in development and tests. If they are set, the environment is required too.

Levels: `debug`, `info`, `notice`, `warning`, `error`, `critical`, `alert`, `emergency`.

You can also pass options in code:

```ts
import { createClient } from "xinfra-js";

const client = createClient({
  url: "https://xinfra.example.com/api/ingest/events",
  key: "your-key",
  environment: "prod",
  minLevel: "warning",
  release: "v1.4.0",
  server: "web-1",              // default: the HOSTNAME environment variable
  maxBatchSize: 50,             // events per request, at most 100
  flushIntervalMs: 5000,        // buffered events are sent at the latest after this
  flushImmediatelyFrom: "error", // these levels are sent right away, null turns it off
  maxQueueSize: 1000,           // events over this are dropped while the server can not be reached
  timeoutMs: 2000,
});
```

## Usage

```ts
import { captureException, captureMessage, flush } from "xinfra-js";

captureMessage("warning", "Stock sync was slow", { context: { seconds: 42 } });

try {
  await chargeCard(order);
} catch (error) {
  captureException(error, {
    message: "Payment failed",
    context: { orderId: order.id },
    tags: { module: "billing" },
    user: { id: String(user.id) },
  });
}

// Before a short script exits
await flush();
```

These functions use the shared client, created from the environment on first use. You can
replace it with `setClient(createClient({ ... }))`.

### Event options

| Option | Description |
| --- | --- |
| `context` | Any extra data. Errors, dates, maps and circular references are handled. |
| `tags` | Short key-value pairs for filtering |
| `logger` | Name of the component. Events without an exception are grouped by logger and message. |
| `fingerprint` | Custom grouping key |
| `request` | `{ url, method }` of the HTTP request |
| `ip`, `userAgent`, `user` | The client and the user |

Sensitive data (passwords, tokens) is masked and long fields are cut on the server side.

### Logger

A small logger that writes to the console and sends to xInfra:

```ts
import { createLogger, getClient } from "xinfra-js";

export const logger = createLogger(getClient, { logger: "sync" });

logger.info("Sync started");                                      // console only, below the minimum level
logger.error("Sync failed", { error, context: { shopId: 3 } });   // console and xInfra
```

Pass `{ console: false }` to only send to xInfra.

## pino

Use `createPinoStream()` as the pino destination. Every line is still written to stdout, and the
lines over the minimum level are sent to xInfra too.

```ts
import pino from "pino";
import { createNodeClient } from "xinfra-js/node";
import { createPinoStream } from "xinfra-js/pino";

const xinfra = createNodeClient();
const logger = pino({ level: "info" }, createPinoStream(xinfra));
```

With Fastify:

```ts
const xinfra = createNodeClient();
const app = Fastify({ logger: { level: "info", stream: createPinoStream(xinfra) } });

app.addHook("onClose", async () => {
  await xinfra.close();
});
```

The `err` field becomes the exception, `req` gives the URL, method and client IP, and the other
fields go to the context. If `req.headers` is logged (pino-http does it), the `X-Request-Id`
header becomes the `request_id` tag. pino levels are mapped like this: `fatal` → `critical`,
`error` → `error`, `warn` → `warning`, `info` → `info`, `debug` and `trace` → `debug`.

## Next.js

Uncaught server errors (rendering, route handlers, server actions) in `instrumentation.ts`:

```ts
import { createOnRequestError } from "xinfra-js/next";

export const onRequestError = createOnRequestError();
```

It sends the error with the URL, method, client IP, user agent and route, and waits until the
event is sent. It works in the Node.js and the edge runtime. The `X-Request-Id` header (e.g. nginx
`$request_id`) is sent as the `request_id` tag, so the event can be linked to the access log line of
the same request.

Errors you catch yourself, e.g. in a route handler:

```ts
import { captureException } from "xinfra-js";
import { requestInfoFromRequest } from "xinfra-js/next";

export async function POST(request: Request) {
  try {
    // ...
  } catch (error) {
    captureException(error, requestInfoFromRequest(request));
    return Response.json({ message: "Something went wrong" }, { status: 500 });
  }
}
```

`requestInfoFromRequest()` also returns the `request_id` tag. To add your own tags, merge them:
`{ ...info, tags: { ...info.tags, module: "billing" } }`.

## Node.js process handlers

```ts
import { createNodeClient, registerProcessHandlers } from "xinfra-js/node";

const xinfra = createNodeClient();
registerProcessHandlers(xinfra);
```

- Uncaught exceptions and unhandled promise rejections are printed as usual, sent to xInfra,
  and the process exits with code 1, like Node.js does by default
- The buffer is sent when the event loop has nothing left to do

`createNodeClient()` reads the environment variables like `getClient()`, and uses the hostname
as the server name. Options passed to it override the environment.

## Long running processes

The buffer is sent when a batch is full, when an error comes in, and at the latest after
`flushIntervalMs`. The timer does not keep the process alive. Before a process exits on its own
(e.g. on `SIGTERM`), call `await client.close()`.

## Development

```bash
pnpm install
pnpm check   # type check, build, tests
```

## License

MIT
