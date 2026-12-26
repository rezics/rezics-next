# Read the HTTP and worker cost bounds

The [operation table](../README.md#cost) cites each growth check. Use [command costs](command-costs.md) for
writes, retries and pagination, or [event costs](event-costs.md) for checkpoints, fan-out and effect
persistence.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Units and assumptions

Every operation needs a finite starting set, hops and results. Grow total and anchor-partition
populations independently, including Subjects and their histories, user content over time (`U × t`)
and media (`M`). Hold callback work, payload widths and configuration fixed unless the case names
one of them as its growth axis.

- `N` counts rows of the relevant kind across the database and `P` those in the anchor partition.
  `H` is that partition's outbox history and `C` counts consumer checkpoints.
- `k` counts events per command (at most 1,000 under `MAX_COMMAND_EVENTS`), `b` counts
  envelopes per batch (at most 64) and `j` counts HTTP session components (at most 32).
- In SQL accounting, `R` and `W` count examined and written relation rows, `A` counts application
  statements and `T` counts transaction control. A B-tree point probe can examine a constant
  number of rows while touching logarithmically many shared blocks. Mutations maintain the
  schema's indexes. A separate population formula such as `R = N + U × t + M` defines its own `R`.

The derivations use the application code, migrations, schema dumps and installed DBOS migrations.
Application SQL excludes invisible engine MVCC housekeeping. Authorization, mutation, projection
and erasure callbacks need bounds for their actual implementations. A separately anchored parent
or callback can add another partition. Keep payload and callback costs separate from core SQL.
Use the [performance contract](../performance-contract.md) for what to capture and how to grow each axis.

## HTTP ingress

Each request admits a capped wire body. The [strict JSON parser](../src/http/strict-json.ts)
decodes the JSON and tracks decoded member names per object scope using an iterative guard.
Time and memory grow linearly in the wire cap. Shared [ingress reservations](http.md#http-ingress-body-bounds)
bound the total charged bytes across the listener group. There is no extra parser depth limit.

The [body fixture](../test/http/body-limit.test.ts) checks exact wire accounting and overflow.
The [JSON fixture](../test/http/strict-json.test.ts) covers repeated decoded names and deep input.

## Admission

The [scheduler](../src/http/admission.ts) separates native work, bearer verification and health
(defaults 8, 4 and 2). Health keeps its own sessions. Normal or health waiters can displace a
queued bearer in the default 32-slot waiting room. Per-lane FIFO queues and funded returns keep
scheduling independent of the data population. Sequential Access preparation can reuse a normal
permit. A public route without a rate charge can validate metadata outside the queue.
Hold queue configuration and the selected job fixed while growing total and anchor histories.

Constant own DB R/W = 0, shared blocks = 0, and A/T = 0; CPU O(1) in N/P at fixed queue cap; admitted job
costs are extra, not limited by permits.

## Request access dispatch

[Request handling](../src/http/app.ts) resolves Access on first use from the mounted catalogue.
`actorOf` invokes the configured authenticator once for a bearer and zero times for an anonymous
request. The [route catalogue](../src/http/request.ts) indexes method and template at composition
and includes static aliases. Per request it makes at most three map probes and caches the matched
route. This is constant work at fixed key width even as the data population grows.

The wrapper issues no SQL except the single relation-free `SELECT 1` for `/health`. Account for
authentication, authorization, preparation and their own anchors and SQL separately. The fixture
holds routes and callbacks fixed while varying the total and anchor populations.

## Command actor admission

`readAccount` uses `access.account` primary key `(route, account_id)` independently before resource
checkout, once per live attempt shared across action checks. Grow R = N + U × t + M, unrelated accounts and
the same actor receipts/history; fix K <= 1000. Authentication retains its one account point read; anonymous
commands add none.

The normal path releases the account checkout before taking a resource connection. See
[direct Book preparation](../src/command/docs/execution.md#ordinary-command-terminal-lifetime) for
the eligible same-backend exception. Each authenticated attempt adds one read, one application
statement and zero writes or transaction-control statements for this observation. Indexed blocks
are logarithmic in the account population. Authorization still costs `O((1 + K) log G + matches)`
and changed command rows still pay their own index costs.

## Session header

Decode once per request; record merges then encodes. No relations/indexes; validate distinct partitions,
find/filter/copy j components and retain last 32; HMAC uses one key-ID map lookup. Grow total and anchor
content/history, then j; fix scope/key/payload widths and records per request.

DB R/W, shared blocks, A/T = 0; CPU O(j), constant N/P; unseal rejects tokens over 4096 characters before
decoding, j ≤ 32 on HTTP path. Direct merge accepts longer input and seal has no output-length cap.

## Cursors and seal

Encode/decode have no relations/indexes; canonicalize binding by sorting parameter keys, validate ≤ 8
after-keys, HMAC SHA-256, canonical base64url and constant-time MAC comparison; expiry uses local time, not
SQL. Grow total and anchor content/history; fix binding, key/scope and cursor byte lengths, then grow
parameter count/bytes separately.

DB R/W, shared blocks, A/T = 0; constant N/P with fixed inputs; CPU linear in token/scope bytes plus
parameter sorting (count × log count). Legacy cursor encode/decode share the 4,096-character sealed-token
bound; binding and after-key input bytes are not bounded.

## Opaque list cursors

Encode/decode have no relations/indexes and take no pool. Canonicalize the query by sorting parameter keys,
validate ≤ 8 after-keys of ≤ 256 bytes, route ≤ 256 bytes and canonical query ≤ 2,048 bytes; one encryption
HKDF-SHA-256 derivation and one AES-256-GCM operation per token, with imported ring keys cached. Default
anonymous cursors add one HMAC-SHA-256 over associated data and plaintext using a separately derived, cached
key; decode also verifies the synthetic salt. Decode checks the profile's token length cap and canonical
base64url before decryption. Default account cursors and all search cursors expire using the passed clock,
not SQL. The search profile permits keys of ≤ 2,560 UTF-8 bytes, ≤ 3,072 total string bytes, ≤ 3,584
plaintext bytes and ≤ 4,864 token characters, uses random salts for both viewer kinds and adds no HMAC or
data access.

DB R/W, shared blocks, A/T = 0; constant N/P and constant CPU: one encryption derivation and one AES-GCM
pass over bounded plaintext (at most 3,584 bytes for search); default anonymous cursors add one HMAC over
bounded associated data and plaintext, independent of list size and position.

The [cursor contract](http.md#opaque-list-cursors) distinguishes the default 4,096-character
limit from the Search profile's 4,864. The [cursor fixtures](../test/tokens/list-cursor.test.ts)
check both profiles and cross-profile rejection.

## Worker concurrency

The [queue declarations](../src/work/core/queues.ts) give each worker 37 configured slots
across nine queues. Governance has two, effects eight, locator effects eight, media two,
workflows eight, delivery four, import two, maintenance two and moderation assessment one.
Effects, locator effects, media and import serialize each partition key. This sum bounds the
configured queue concurrency per worker. It does not bound the number of queued jobs, direct
child workflows or database checkouts. Account for [pool size](worker.md#launch-and-stop) separately.

[Durable command steps](../src/work/core/retries.ts) retry `overloaded`, `contention`,
`deadline` and `fenced` refusals with a one-second initial interval, doubled on each retry,
and at most eight attempts. Other errors are outside this policy.

The [queue fixture](../test/work-queues.test.ts) uses an older title excluding `workflows`.
Its assertion checks that no queue lacks a concurrency setting. Use the queue declarations for the active limits.

## Workflow retention

Production selection is `createWorkflowRetentionSelector` against `dbos.workflow_status` using partial index
`workflow_retention_selector` on `(application_name, completed_at, workflow_uuid)` for
SUCCESS/ERROR/CANCELLED/MAX_RECOVERY_ATTEMPTS_EXCEEDED. The query binds exact application, exclusive
`completed_at` cutoff and LIMIT 1000, ordered by `completed_at, workflow_uuid`. Growth fixtures keep
selected work fixed while unrelated applications, nonterminal rows, recent completions, later long-lived
terminals and unrelated payload history grow; grow eligible backlog with the returned batch fixed at 1,000;
grow each variable family and payload-byte axis independently within owner limits; mixed-maximum and
sparse/deep selected identities; and measure a 1,010-row two-batch sweep. The `operation_outputs` fanout
series remains distinct. SDK `deleteWorkflows(ids, false)` is four exact-ID DELETEs plus BEGIN/COMMIT
control, owned payload/cascade rows, nested FK work and admitted payload bytes. Permanent fences stay.

Selector work is the returned batch plus logarithmic index descent. Empty batch: 1 application statement.
Nonempty: 5 application + 2 control. Two-batch sweep: 10 application + 4 control. Rows follow selected IDs
plus owned payload/cascades, constant in unrelated history, linear in each family and in payload bytes.
Nested FK work is four engine statements inside status delete. Eligible backlog beyond LIMIT 1000 is
unvisited. Up to 1,000 workflows per batch and 60 batches per run.

[Retention growth](../test/work/growth-retention.test.ts) isolates affected history and payloads.
[Recovery](../test/work/retention.test.ts) checks durable checkpoints and retained independent
resources. See [scheduling](worker.md#enqueue-and-retain-work) for the daily sweep capacity.

## Work-client status and step reads

`getWorkflow` reads status by identity. `listWorkflowSteps` uses keyed workflow status, input
and step output reads for a fixed page. The [growth fixture](../test/work/growth-work-client.test.ts)
keeps a 10-step page and fixed offsets while increasing workflow history at scales 64, 512 and
4,096. These reads have constant rows and statements and logarithmic indexed blocks. This
measurement makes no claim about arbitrary offsets or full-history retrieval.

The earlier service README at `e26bb4fbe7fde` described a linear history walk for a legacy
Realm leave alias. The current absence fixture requires unknown IDs and superseded aliases
to return `undefined`. A caller must use the stored workflow identity.
