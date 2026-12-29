# Trace one operation to its growth check

[Performance capabilities](../performance.capabilities.md#growth-harness) ·
[Kernel performance contract](../../../services/kernel/performance-contract.md)

Choose a real operation, such as reading a discussion or recovering a private
Collection. Follow the route through every producer that can inspect, reject,
write or publish something on the caller’s behalf. A handler returning one
page can still scan a tenant’s history. Establish [who can finish](../../architecture/scale.md#bounded-operations)
before choosing a counter. For example, a visitor searching an unlisted Collection can be denied
the curator's preparation path. Move the only match just beyond the direct budget. Identify the
visitor's next authorized step and trace it to delivery. A cheap refusal would pass a cost-only check.

## Hot-path bounds

1. Identify the input, authority, exact key or cursor, deadline and original
   operation. Name the index and prefix, selected neighborhood, page and
   byte limits, and all nested callers. Account for authorization, lookahead,
   rejected rows, rereads, aliases, locks, retries, cascade work, receipts,
   rollback and subsequent projections.
2. Derive the work **before** measurement using [architecture’s growth variables](../../architecture/scale.md#first-release-growth).
   State what is constant, what requires index descent and what grows with
   admitted input or changes. Include per-step and total costs. If every candidate needs inspection
   and a step examines at most `b`, even an ideal visit takes at least `ceil(n / b)` steps. Check
   that against round trips, expiry and storage. Include competing visits and pending cleanup.
   Apply the [service and recovery bounds](../../architecture/scale.md#can-the-algorithm-keep-up) to
   the same input. A bounded worker can fall behind even while every request succeeds.
3. Link each operation to its native check and expected behavior. Exercise
   denial, genuine absence, hidden data, deep continuation, replay and
   interrupted recovery. Keep unmeasured paths explicit. Verify the same
   result and disclosure at every scale.
4. Follow the [growth harness](../performance.capabilities.md#growth-harness)
   for production-shaped measurements. Check rows, blocks, statements and
   relevant counted units for every producer. Keep independent worker and
   maintenance costs visible. Recheck the complete caller after a producer
   changes.

The coverage categories are `read-bound`, `write-bound`, `access-bound`,
`validation-bound`, `projection-bound`, `cleanup-bound` and
`job-progress-bound`. Use the operation owner’s actual scenario titles and
fixtures. For [composed discovery](discovery.md) use the released contracts
for all applicable surfaces.

### Price a data model

Apply the [storage decisions](../../architecture/scale.md#choose-the-data-model) at the point where
the plan branches. Vary each source of amplification separately.

- **Graph read.** One root has 25 neighbours. Each has one further neighbour. Keep the same
  two hops and change only placement, from one home to a different home for every node
  on the same database. Dispatch per home would cost `1 + 25 + 25 + 25` expansion and
  visibility statements. [The batched traversal](../../../services/kernel/src/semantic/docs/relation-visits.md#graph-read)
  spends at most four. Charge [relation proof](../../../services/kernel/src/semantic/current-relations-cost.md),
  summaries, authorization and transaction controls separately. Expand every slot by editing it.
  The result can stay identical while the cost of proving it changes.
- **Ordered membership.** A million Books match a common term. Place the best match last in
  Collection order. Compare a private sort with reading a shared order and probing membership.
  Reverse the skew by putting one member at the end of the ranked catalogue. Price misses,
  the first unconsumed row and changes to both orders, including concurrent withdrawal.
  In the [name-order example](../../capabilities/search/filtered-list-cost.md#complete-collection-visits)
  the seek is bounded. The same page still fails the full read budget. Draw every trip between
  stores in call order, including the proofs repeated after each return.
- **Book write.** Compare one label with the same Book plus a word count and one existing
  Concept. Follow [the command](../../../services/kernel/src/semantic/subject-birth-opening.ts)
  through each trigger, receipt, History copy and [both search publications](../../development/performance/product-serving.md#score-one-offer).
  Price index entries changed, repeated writes to the same head, and support for erasure.
  Separate rows inserted from WAL, page splits and time holding the writer. Repeat the same
  command key, then edit the label with a fresh key. Only the edit may move the name order.
- **Lifetime.** A shared positive signed 32-bit sequence starting at one and consuming 100
  IDs/s lasts at most `(2^31 − 1) / (100 × 86,400) ≈ 249` days, even if all rows are retired
  immediately. Check replay, aborted transactions and import bursts. A generation used only
  for equality needs to distinguish incarnations. A resume cursor also needs an ordering
  that cannot skip an earlier uncommitted change.

### Validate a Cost citation

The [table parser](../../../services/kernel/test/support/growth-cost-table.ts)
expects one `## Cost` section with four columns in order, `Operation`,
`Touches`, `Bound` and `Growth check`. For example, a citation can name
`test/support/growth.test.ts` and
`a primary-key point read passes constant rows and logarithmic blocks as the table grows`
as separately quoted code spans separated by a colon. Use the owner’s actual
file and title. The reader checks active `test` or `it` declarations with
literal or supported template titles. Comments, unrelated strings, skips
and unresolved dynamic titles cannot establish coverage. A `None:` entry
requires a reason of at least 20 characters. It explains an exception
without supplying native evidence.

```sh
bun run --cwd services/kernel check test/support/growth-cost-table.test.ts
bun run --cwd services/kernel check test/content/cost-table.test.ts
```

The [parser cases](../../../services/kernel/test/support/growth-cost-table.test.ts)
include `a Cost table whose every row cites an existing check passes` and
`a citation of a missing file or of a name the file does not contain is refused and named`.
The [Content check](../../../services/kernel/test/content/cost-table.test.ts)
also matches named producers to declared cases and explicitly expects a
missing check for `Report effect projection`. Passing that mapping would
still leave this gap.

## Current publication places

A reader requests `GET /v1/publication-places/{placeId}/threads` under one
[discussion or review policy](../../../services/kernel/src/content/discussions-contract.md#realm-subject-discussion).
Start with the [current source map](../../../services/kernel/performance-contract.md#content-publication-source-map).
Charge raw candidate preparation and current disclosure, including reached
Access, Realm and Semantic work before filtering. Inspect the
[discussion read connection](../../../services/kernel/test/content/subject-discussion-read-connection.test.ts)
and [publication controls](../../../services/kernel/test/content/publication-place-controls.test.ts)
for the result and authority. Require native growth evidence for the actual
producer and caller.

Exercise newest, oldest, active and hot orders, both directions of the
creation-time index, rank refresh and deep, empty and withheld pages.
Verify projection updates and authorization separately.

## Follow costs across module boundaries

[Architecture](../../architecture/scale.md#modules-and-boundaries) separates a
domain’s decisions from the adapters performing real work. An isolated test
can verify the decision and preserved inputs. Follow that with the installed
native path, including failed attempts and nested work. Adapter composition
keeps the existing producer declarations unless it introduces additional work.

### Work

Trace enqueue, registration, selected admission and retirement from
[Work composition](../../../services/kernel/performance-contract.md#work-domain-composition)
to [the selected executor](../../../services/kernel/src/work/docs/selected-runtime.md#selected-execution-producer).
Server and worker assembly use the native SQL, SDK, authorization and receipt
adapters. Include Rating and the Search account-erasure and erasure registrations.
Check [domain decisions](../../../services/kernel/test/work/domain-composition.test.ts),
[selected runtime](../../../services/kernel/test/work/selected-runtime-native.test.ts),
[transaction fences](../../../services/kernel/test/work/sdk-transaction-fence.test.ts)
and [retirement fences](../../../services/kernel/test/work/sdk-retirement-fence.test.ts).
Observe status, steps, cascades and payload through the
[retention sequences](lifecycle.md#work-retention-and-recovery).

### History

[History composition](../../../services/kernel/performance-contract.md#history-domain-composition)
binds the [native executor](../../../services/kernel/src/history/docs/identity.md#selected-native-executor-binding)
at startup and through the same preload for commands and tests. Follow the
Work registry, selected runtime, durable locator and Access history calls to
the History application. Keep prepaid identity, recorded identity history,
Zone consumption, purge, agent verification reversal and receipt-key cutover
in scope. Compare [native composition](../../../services/kernel/test/history/native-composition.test.ts)
with [command custody](../../../services/kernel/test/history/growth-command-custody.test.ts)
and [consumer advancement](../../../services/kernel/test/history/growth-consumer-advancement.test.ts).

### Library

[Library composition](../../../services/kernel/src/library/composition.md#module-layers-and-measured-boundary)
binds native and foreign adapters for Source capture, member preparation,
Search owner-query preparation, publication, presentation, Entry and
progress. Verify actor, original deadline, private working versus activated
public state, repeated ordered occurrences, original and terminal
disclosure, and filter-leaf classification. An unbound Access decision
defers to the native owner. An explicit denial still refuses. Prepare
journal dates before the owner transaction.

For [captured selections](../../../services/kernel/src/library/cost-publication.md#captured-owner-query-and-bulk-selection-work),
charge descendant work to the supplied ledger. Keep the original pool and
deadline, SQL and bind bytes, failed dispatches and separate commit and
rollback reservations. Include these receipts with the public output’s
own SQL. `CollectionSourceObservation.sourceIdentity` carries the verified
identity from current-owner reads. It supplies no extra query or independent
proof of native growth. Compare [domain composition](../../../services/kernel/test/library/domain-composition.test.ts)
with [Collection costs](../../../services/kernel/src/library/cost-publication.md#collection-operation-costs)
and [private Following](../performance.capabilities.md#private-follow-edge).

### Access

[Original-work admission](../../../services/kernel/performance-contract.md#access-domain-composition)
must keep the actor, request and deadline through allow, deny and identity
recovery. Include the work vectors for Content avatar, Community Realm claim,
Semantic identity, Library original work and Kind input, Search Kind preparation
and the Kind audience. Compare [declared decisions](../../../services/kernel/test/access/domain-composition.test.ts)
with [native membership growth](../../../services/kernel/test/access/growth-native-membership-work.test.ts)
across prior approvals, intervals and unrelated accounts.

### Semantic identity

[Identity epochs](../../../services/kernel/src/semantic/docs/cost-identity.md#identity-epoch-domain-composition)
compose Library custody, Search currentness, Rating review, Content
lifecycle including batch cover reads, hashing, routing and fact storage.
Bind Content cover reads even without identity participants. Preserve the
request identity and deadline through lease transfer, shared relay and
preparation reservations. Check terminal closure under the actual
non-owner database role with row-level security.

Follow [the declared limits](../../../services/kernel/performance-contract.md#semantic-domain-composition)
for 512 item facts, two review keys, two locators, a 16,384-byte review
operand, 100 originals per page, 100 pages per segment and a frontier of
eight keys, 2,048 bytes and 100 step rows. Compare
[domain decisions](../../../services/kernel/test/semantic/domain-composition.test.ts)
with [the epoch coordinator](../../../services/kernel/test/semantic/growth-identity-epoch-coordinator.test.ts)
and [item identity](../../../services/kernel/test/semantic/growth-item-identity-version.test.ts).

## Find the current growth inventory

Ask Git for the inventory at the revision under review. Both prefix and
suffix naming occur. Start from the Cost citation and include relevant
non-growth fixtures, HTTP assertions and recovery cases separately.

```sh
git ls-files '*cost-table.test.ts' '*growth*.test.ts'
git ls-files 'services/kernel/test/library/*growth*.test.ts'
```

Run the narrow selection through the owning workspace with paths relative to
that workspace. Use groups of up to twelve files. Kernel and Auth keep tests
in `test/`, importer and conversion in `tests/`. For example, the following
selection checks the History example above.

```sh
bun run --cwd services/kernel check test/history/growth-command-custody.test.ts test/history/growth-consumer-advancement.test.ts
```

Use the [lifecycle selections](lifecycle.md) for importer, conversion and
Auth, including the separate connected Imports driver. An inventory finds
available files. Only matching executable assertions and native results can
establish coverage.
