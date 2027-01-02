# Change a Kernel HTTP operation

Follow the [mounted catalogue](../src/http/kernel.ts), the owning domain declaration and the
[request pipeline](../src/http/app.ts). After a contract change,
[regenerate the client and OpenAPI](client.md).

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## HTTP contract

`createKernel` composes the pure Progress, Continue and Feed operation declarations for API, worker
and persona setup. The Elysia adapter binds their framework schemas and derives mounted security,
exposure, action and rate metadata; domain handlers remain the owners of native behavior.

The [operation catalogue](../../../packages/operations/README.md) validates the mounted declarations together.
Optional deployments declare `x-requires-mount` on the operation. Deployment availability and
authorization are independent. Resolve local response references through `components.responses`.
Full, index and exact-operation documents factor identical problems after viewer filtering.
A document includes only the schema dependencies of its selected operations.

The [idempotency header](../src/http/idempotency-key.ts) contains a quoted Structured Field string.
OpenAPI publishes the serialized value as the parameter example. Generate a fresh key for a new command.
For a UUID, send the value of `JSON.stringify(uuid)` as the complete header value. The quotation marks
are part of the header. Declare any tighter requirements on the decoded key in the header schema description
and enforce them at the operation. Exact agent discovery includes the parameter description and wire example.

[Problem definitions](../../../packages/operations/src/problem.ts) pair each code with its status, title, retry
policy and possible command effects. The [HTTP mapper](../src/http/problem.ts) supplies the effect of this attempt
and a request ID. A domain declares its own refusal codes and typed extensions through `problemSchema`.
Each alternative is a closed document. [Publication](../src/http/openapi.ts) adds the failures from the common
request pipeline, including gate closure, own-account scope rejection and composed write budgets.
GET and other read-only operations omit command receipt and event failures from shared response families.
A read can still return a domain-specific 422 such as `unsupported_query`. Request validation produces 400.
Eden uses these same status and code alternatives.
A rate delay is measured in seconds. A board slow-mode deadline uses an HTTP date.

### Register custom methods

Register AIP-136 custom methods with `customMethod(resourcePath, verb)` from `src/http/route-metadata.ts`, then use
that path with `.post(...)`. The resource path must not end in `/` and the verb must match `^[a-z][A-Za-z0-9]*$`
(lowerCamelCase). For example, `customMethod('/v1/media/:id', 'complete')` registers `/v1/media/:id/$complete`
internally and serves `POST /v1/media/{id}:complete`; `customMethod('/v1/subjects', 'merge')` serves
`POST /v1/subjects:merge`. Every app from `createApp` translates the last literal colon in the last path segment
when its suffix is a registered custom verb. Parameters can contain colons; `%3A` never acts as the separator.
Internal `/$` paths return `404 not_found`. OpenAPI uses the public AIP paths. Eden exposes custom methods as
`client.media({ id }).$complete.post(body)` or `client.subjects.$merge.post(body)` and the client fetcher sends
them to their public AIP paths.

## Validate the incoming request

JSON request bodies are validated against the declared body schema without type coercion. JSON strings are
refused for numeric or boolean fields, as are numbers for string fields, with `400 invalid_request` and the field's
JSON pointer. The app runs each route's body check before Elysia's coercing validation.
Selected routes compile during startup. The others cache the check on first use. Query and path parameters
retain type coercion because their values arrive as strings.

Shared `ProblemError` identity initializes in a dependency-free HTTP module so native command and Realm imports
cannot prevent media admission or contract construction from loading. Error mapping and concealment use that
identity; unrelated errors propagate.

The shared bounded JSON wire parser rejects repeated decoded member names within any one object, including
escaped equivalents and objects nested in arrays, with `400 invalid_request` before schema checks or route effects.
Names compare exactly as native JSON strings, without case folding or Unicode normalization; separate object
scopes may reuse names. Native JSON syntax and fatal UTF-8 decoding remain authoritative. Raw bodies retain
their exact bytes; absent bodies remain absent and a present empty JSON body is invalid.

## Diagnose a deadline

The composed Kernel prepares the mounted routes at startup. A request's deadline is fixed at arrival from
`requestDeadlineMs`. Code reached by a route takes its deadline from the route's `job.deadline` or
`deadlineFor(budgetMs)`, never from `Date.now() + N` or the kernel clock, which is business time and tests move.
Durable work gets `Date.now() + budgetMs` from the same `deadlineFor`. A deadline crossing the Auth service boundary
still travels explicitly through the Auth contract. An expired `AbortSignal.timeout` is a deadline outcome
(`deadline_exceeded`), never an invalid credential. This costs one async context scope per request and one O(1) store
read per `deadlineFor` call, with no database statements.

A `503 deadline_exceeded` writes one JSON line to stderr beside `internal_error` diagnostics, with
`event: "deadline_exceeded"`, `request_id`, `method`, the route template, `elapsed_ms`, `phases_ms`,
`dominant_phase`, and `contention_retries`. Monotonic phase durations partition the request's elapsed time:
`before_command` includes parsing, validation, digest, authentication and request admission; `time_mint`
includes its connection checkout; `access_prepare`, `gate_wait`, `transaction_pool_wait`, `transaction_body`
(including authorization, receipt/fence writes and rollback), `commit`, `writable_wait`, `contention_pause`,
`command_overhead`, and `request_completion` cover the remaining time across all attempts. Contention pauses
are summed and retries counted. [Knowledge saves](../src/content/knowledge-contract.md#concurrent-document-saves)
separate notebook lock, document lock and revision write statements from `transaction_body`.
No request body is logged. Success adds no log, database statement or row;
recording costs constant space and O(phases + retries) clock reads, with retries bounded by the deadline.

## HTTP ingress body bounds

The shared reader enforces a 1 MiB default wire limit before JSON parsing and schema validation. Route owners keep
canonical validity limits (such as the 4 MiB canonical definition release limit). HTTP wire limits
cover the bytes that carry those values. Definition publish allows `RELEASE_LIMITS.bytes + 65,536`
bytes for its compact JSON envelope. [Bun's transport backstop](../src/http/body.ts) uses the greater
of that limit and 48 MiB to accommodate the bounded archive endpoint.

The [group reservation](../src/http/app.ts) counts normal permits plus waiting places, multiplied by
the default wire limit, plus twice the largest mounted limit with the definition limit as a floor.
The [private Subject dispatcher](../src/http/subject-dispatch.ts) uses the definition limit for its
two extra bodies. Shared-port workers charge the same
counter. Each request reserves its declared length capped at its route limit, or the route limit when no length
is declared. The handler can read its exact owned bytes and wire length. Response completion or settlement of an
aborted handler drops the Request's body reference and releases the reservation.

These are examples of the mounted limits. Read each operation's `x-body-limit` and any
owner-specific parser before setting a client payload budget. The paths below are public paths.

| Mounted body route / family                  | Wire limit                       | Reader       |
| -------------------------------------------- | -------------------------------- | ------------ |
| Shared JSON without `x-body-limit`           | 1 MiB                            | shared JSON  |
| `POST /v1/definitions/releases`              | canonical release limit + 64 KiB | shared JSON  |
| `POST /v1/threads`, `/v1/threads/{id}/posts` | existing bounded content parser  | route parser |
| `POST /v1/posts/{id}/revisions`              | existing bounded content parser  | route parser |
| `POST /v1/reports`                           | existing bounded report parser   | route parser |
| `POST /v1/media/{id}:takeDown`               | 8 KiB                            | route parser |
| `POST /v1/sourceFences:takedown`             | 16 KiB                           | route parser |
| `POST /v1/webhooks/stripe`                   | 256 KiB                          | route parser |

## Opaque list cursors

A keyset cursor can carry the position of an item the reader cannot see. The
[list cursor helper](../src/tokens/list-cursor.ts) protects that position with authenticated encryption.

```ts
encodeListCursor(ring, { route, viewer, query }, { epoch, after }, now): Promise<string>
decodeListCursor(ring, { route, viewer, query }, token, now): Promise<{ ok: true; epoch; after } | { ok: false; reason: 'expired' | 'invalid' }>
```

Both functions accept an optional final `{ profile?: ListCursorProfile }` argument. The exported profile type is
`'default' | 'search'`; omitting it selects the default behavior described below.

- `route` is the list's method and path template, or a feed's fixed name. `viewer` is the acting account's lowercase
  UUID, or `null` for an anonymous viewer; the two never match. `query` holds every parameter that shapes the list
  (filters, sort, page size). A cursor decodes only for the route, viewer and query it was issued for.
- Anonymous cursors (`viewer: null`) are deterministic: the same route, canonical query and position under the same
  current key produce the same token at any time. This gives each public page one stable URL for pagination and
  indexing. Their plaintext has no issue time and they never expire by time.
- Account cursors use a fresh random salt and carry an issue time on every encode. `now` is the kernel clock's time
  and is required for both kinds. An account cursor issued more than 60 s after `now` is `invalid`; one older than
  15 minutes is `expired`. Every other failure (tamper, another viewer, route or query, unknown key id) answers
  `invalid`, and `decodeListCursor` never throws.
- Caps: each string after-key at most 256 UTF-8 bytes, at most 8 after-keys, `route` at most 256 bytes, canonical
  query at most 2,048 bytes, token at most 4,096 characters. Encoding above a cap throws `TypeError`; decoding an
  oversized token answers `invalid` before any decryption.
- Construction: WebCrypto HKDF-SHA-256 and AES-256-GCM with a 128-bit tag. The 16-byte salt derives the encryption
  key and IV with HKDF info `rezics/list-cursor/v1`, so the raw ring key never encrypts and the HMAC seal, session
  tokens and list cursors share no key material. The route, viewer kind and id, canonical query, version and key id
  are authenticated associated data and do not travel in the token. For anonymous cursors, the salt is synthetic,
  as in AES-SIV (RFC 5297): the first 16 bytes of HMAC-SHA-256 over the associated data followed by the canonical
  position plaintext. Its separate HMAC key is derived from the ring key by HKDF-SHA-256 with an empty salt and info
  `rezics/list-cursor/v1/siv`. Decoding recomputes this salt from the decrypted plaintext and associated data;
  a mismatch answers `invalid`. Account cursors retain the random salt. Both kinds retain the same token format.
- The `search` profile allows at most 8 after-keys, each string at most 2,560 UTF-8 bytes and all strings together at
  most 3,072 bytes; integer keys must remain safe integers. Serialized position plaintext is capped at 3,584 bytes,
  and tokens at 4,864 characters. The frozen `LIST_CURSOR_BOUNDS` export publishes both profiles' limits.
  Encoding above any bound throws `TypeError`; decoding answers `invalid`. Both anonymous and account search
  cursors carry the passed issue time and a fresh random salt, expire when older than 15 minutes and are `invalid`
  if issued more than 60 s ahead. Adding `'search'` to the authenticated associated data separates the profiles:
  neither decodes the other's tokens. Route and query caps stay unchanged, and oversized tokens are refused before
  decryption; default tokens keep their existing bytes, bounds, plaintext and salt rules.

Keys come from the same `tokens` ring as the other tokens, read from `KERNEL_SESSION_KEYS`; there is no separate
variable and no fallback. Rotate by prepending a new `kid:base64url` entry: it becomes current, and older entries
still decrypt. Retire a key by removing its entry, which makes every cursor issued under it `invalid` at once,
including public cursors, so a client restarts from the first page. Key retirement is the only invalidation of an
otherwise valid anonymous cursor for its original binding. Keep a previous key at least 15 minutes, the account
cursor lifetime, before retiring it; public cursors also reset when that key is retired.

Every new list uses `encodeListCursor`. An existing list moves when its owner next touches it. `encodeCursor` stays
only for lists that have not yet moved.

## HTTP schema compilation

Elysia handles validation, coercion and exact-mirror normalization. Its identity cache reuses compilations
of the same schema object. When exact-mirror constructs a fresh `$defs` wrapper for each recursive union member,
the Elysia patch also reuses matching closed graphs during that one mirror build. Elysia's own schema
fingerprint excludes opaque refinements and codecs from this additional reuse. Ordinary schemas go directly
to the built-in compiler. The mirror can be built on the first request.

TypeBox resolves a repeated anchor by walking its resource. The TypeBox patch shares these lookups within
one compilation, keyed by resource, base and target URI. Interpreted checks and later builds read current data.

Review the [Elysia release channel](https://registry.npmjs.org/-/package/elysia/dist-tags) and
[TypeBox releases](https://registry.npmjs.org/-/package/typebox/dist-tags) independently on dependency updates.
For a candidate upstream fix, omit that package's patch and check its reproducer with the candidate installed.
[Mirror compilation](../test/http/response-mirror-compilation.test.ts) covers repeated response members,
references, formats, codecs and normalization. [Reference building](../test/scripts/typebox-reference-build.test.ts)
bounds resource walks and checks external context and mutation. Retire a patch, its root manifest entry and
its lockfile reference together once its unpatched package satisfies those cases.

The OpenAPI adapter also corrects numeric enum types and restores nullable literals after `@elysia/openapi`
folds a union into a type array.
A JSON Schema `enum` or `const` still rejects null unless it includes that value. On an OpenAPI plugin upgrade,
check [numeric and nullable literal unions](../test/openapi.test.ts) and remove this correction when the plugin handles
these forms in requests, responses and referenced schemas.
