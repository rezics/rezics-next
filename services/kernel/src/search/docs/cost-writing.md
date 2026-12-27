# Indexing, relay and erasure costs

[Kernel Search](../README.md)

## Install and validate released templates

- Touches: one PUT and one exact keyed GET per required released template, using bounded native response bodies
  and immutable literal comparison. No document, Source or SQL reads are involved.
- Bound: O(fixed template count and bytes), independent of native document/script population. The first failure
  stops that invocation. An installation retry repeats the fixed set. After verification, a missing stored script
  triggers reinstallation on the next request. An unpublished Subject alias only requires another generation lookup.
- Growth check: `test/search/query.test.ts` installs with 64, 512 and 4,096 unrelated native documents and scripts,
  retaining exact paths, request bodies/bytes, completed native receipts, failed readback and independent retries.
  Its native first/middle/last controls cover acknowledgement/readback failures, lost responses, actual substitution,
  mutation isolation and legitimate existing releases. Original query and generation suites run after genuine recovery;
  `test/search/template-installation.test.ts` retains the independent negative native acknowledgement boundary.

A new serving process first verifies the fixed set with one exact keyed GET per release. Matching scripts
need no cluster-state write. A missing or mismatched script invokes the full installer. A transport failure
withholds the request. A metered Book window reserves only the fixed installation set, so it goes directly
to the installer. Lost scripts and failed installations always require that full set on retry.

Installation validates every required released version with one native PUT followed by one exact keyed GET.
Only HTTP 200 with the complete native `{ "acknowledged": true }` receipt admits readback. Readback must be HTTP
200, identify that version, report `found: true` and contain the exact released language, source bytes and compiler
options representation. OpenSearch's `StoredScriptSource` emits string sources verbatim and omits empty options;
these releases use strings without options. No whitespace, escaping, params or total-count semantics are normalized.
Installation passes a fresh request clone so transport mutation cannot change later installs or expected readback.
Any incomplete, contradictory, failed or lost receipt makes the invocation unavailable. Genuine partial native
installs may remain; the next ordinary invocation repeats and validates the whole fixed set without discovery,
an installed-version registry or internal retries. This proves adapter installation only; population, Source and
permission readiness retain their separate gates.

The native representation follows OpenSearch 3.10.1's
[`StoredScriptSource`](https://github.com/opensearch-project/OpenSearch/blob/8f41a7a09efd4fc25dfb52f8fa392a1bb930c260/server/src/main/java/org/opensearch/script/StoredScriptSource.java)
and [`GetStoredScriptResponse`](https://github.com/opensearch-project/OpenSearch/blob/8f41a7a09efd4fc25dfb52f8fa392a1bb930c260/server/src/main/java/org/opensearch/action/admin/cluster/storedscripts/GetStoredScriptResponse.java).
Native controls also substitute compiler options while preserving the released source and retain an already
installed `subjects-search-v1` across failed installation and repeated recovery. Older versions remain untouched;
they do not expand the fixed required installation set.

## Consume one engine response

- Touches: `opensearch.ts` reads the original native HTTP response stream once, with one reader and abort
  controller per request. Request/query/bulk serialization and engine operation counts are unchanged.
- Bound: At most 4 MiB of observed response bytes may enter the retained buffer before UTF-8 decoding and JSON
  parsing, including chunked and error bodies. An honest oversized Content-Length can refuse at headers; every
  received chunk is still counted when the length is absent, invalid or smaller. A one-chunk reply uses its native
  bytes directly. Fragmented replies grow one buffer geometrically up to the byte ceiling as data arrives.
  Processing is O(bytes), and refusal cancels
  the producer and releases the reader. The deadline covers
  headers and the entire body. Internal constructor tests may lower the ceiling but cannot raise or disable it;
  no public request or environment setting changes this budget. HEAD and empty responses retain undefined bodies.
  Malformed successful JSON fails unavailable; bounded native 4xx JSON retains internal `OpenSearchError` diagnostic
  metadata, while printable messages omit response payloads and native failures have no credential-bearing cause.
  Gateway failures (502/503/504), network loss, abort and oversized responses remain unavailable.
- The ordinary single-copy Book publisher can verify an oversized singleton with a dedicated
  version-constrained, non-realtime document GET after the existing refresh. It parses at most
  4 KiB of retained response metadata, checks index, ID and version, then compares each chunk
  against the locally serialized write. The successful raw-source response needs no aggregate
  response buffer. The request deadline, cancellation and bounded error decoder still apply.
- Growth check: [native transport acceptance](../../../test/search/opensearch.test.ts) checks actual byte counts and
  one native request at three unrelated engine populations, exact/boundary+1 bytes, split multibyte UTF-8, length
  faults, error bodies, deadlines, cancellation, cleanup and subsequent native recovery. Successful query/bulk/search
  responses come from the check's real OpenSearch node. The frozen
  [oversized-response acceptance](../../../test/search/bounded-opensearch-transport.test.ts) covers the production
  ceiling. This is transport accounting, not proof of whole-engine physical work, heap peak, Source composition
  or private-data safety; original operation/candidate limits still apply.

## Relay discovery

- The [event relay](../../events/README.md#consumer-lag) reads at most 4,096 head positions per discovery turn.
  For each consumer it rechecks up to 128 changed or pending homes by key, or uses the complete partition scan.
  An ahead home contributes one outbox point at its next position to determine oldest-first order.
- The complete scan examines O(4,096 + A) rows with at most 4,096 ahead homes and sorts O(A log A).
  The incremental scan uses O(K) checkpoint and outbox points for K candidate homes. Neither path scans outbox history.
- Growth check: [test/relay-effects.test.ts](../../../test/relay-effects.test.ts): “effects relay discovery stays within
  its bound as outbox history grows”.

## Outbox batch

- Touches: `projectBatch` reads one partition head by PK, generates at most 64 consecutive positions after the
  checkpoint, and reads every event at those positions through the outbox PK; no read from position zero. Grow H/N/P,
  fixing b, envelope count and selected payloads.
- Bound: `O(64+b)` rows, `O(64*L(H)+b+L(4096))` blocks, one log statement; parsing/deduplication is linear in b,
  and sorting is bounded batch data rather than history.
- Growth check: [test/growth-events.test.ts](../../../test/growth-events.test.ts): “Batch log stays within its bound as
  H grows”; “Full batch log reads only the batch's outbox rows at every partition history” uses histories `[32, 256,
  2048]`.

## Checkpoint snapshot and advance

- Touches: `ensure-checkpoint.sql`, `read-log.sql` and `compare-advance-checkpoint.sql` insert one
  `(partition_no,consumer)` row if absent, lock it with SKIP LOCKED, then compare-and-set after projection. One
  partition only; the snapshot transaction releases before source/engine calls. Grow N/P/H, fixing one consumer and b.
- Bound: Constant rows read and `k <= 1` row changed; `O(L(P))` blocks per probe/mutation. For an enrolled Subject consumer a nonempty batch uses two native statements to read the locked cut and compare-and-advance after apply. An empty cut uses one. A missing or contended checkpoint adds an enrollment and a second read. Discovery can keep the read transaction open through a validated no-effect advance.
- Growth check: [test/growth-events.test.ts](../../../test/growth-events.test.ts): “Batch checkpoints stays within its
  bound as C grows” and “Batch log stays within its bound as H grows”.

## Source snapshot

- Before listing, normalization or engine writes for a chunk, `indexer.ts` validates the returned observation
  against that exact request: its home must equal the requested/envelope partition, its position must be a bigint
  within the existing external-version safe integer range and at least the captured batch's final envelope position,
  and every returned record must have a unique requested key in that home. Subject state, visibility, redirect,
  security revision and projection payload must satisfy the existing Source contract, including records that would
  produce deletes. A missing requested key in a valid observation is absence; missing or malformed evidence and
  observations predating captured work reject and leave the checkpoint unchanged. The adapter never guesses a
  position, drops extra records or turns an unavailable read into an empty snapshot. Source advancement between
  chunks is valid: each chunk retains its own observed version, while the checkpoint acknowledges only captured
  envelopes. A later invalid chunk may leave an already visible prefix; the same consumer retries normally.
  This is request/observation custody, not permission by UUID, foreign Source provenance, complete query privacy,
  physical index incarnation safety, erasure or identity proof. The native Semantic Source and current-disclosure
  producers retain their own obligations; sink response validation remains in the shared receipt writer.
- Request hydration uses `request-source-snapshot.ts` for both `checkHits` and facet value labels. Each observation
  must name the actual requested home and a native nonnegative bigint position. All returned IDs must be unique,
  routable and exactly requested by that call; extra keys, duplicate bodies and malformed metadata reject even
  when the record would otherwise be hidden or rejected. Custody, visibility, routable redirect and nonnegative
  safe-integer security revision are validated for the entire observation before current facts are used. Terms,
  statements, facets and overflow markers must have their existing Source shapes. A valid observation may omit
  requested IDs: only that is ordinary absence. Request validation imposes no indexer envelope obligation or
  external-version upper bound on the native position. `SearchUnavailableError` crosses `sourceRequest` as retryable
  503 `index_not_ready`; a later invalid observation fails the whole response, without publishing a partial page.
  The service's overflow/rating observer validates before examining any facts too.
- Request cost: for `k` distinct routable keys grouped into homes, each helper makes exactly
  `sum(ceil(keys_in_home/256))` Source calls, zero for empty input. Chunks in one home are sequential; home concurrency
  remains bounded (eight by default). Validation keeps an O(k) requested-key set and examines the bounded returned
  payload without another Source, SQL or engine operation. Hits retain input order and duplicate candidates; facet
  labels retain first-requested order. Missing and rejected candidates remain in the actual read charge, while
  existing full Boolean rechecks deduplicate and charge every required relation probe in batches of at most 256.
  No per-hit read, enumeration, count restoration, permission mirror or identity authority is introduced.
  [Request boundary coverage](../../../test/search/disclosure.test.ts) uses real Access writes and native semantic
  observations, cloning executed snapshots only for corruption controls. Fixed-key native hydration measures
  SQL plans, examined rows, statements, blocks and wire bytes with the shared growth harness at 64/512/4096 unrelated
  records and history; it counts actual calls, keys and rejects. Native fixtures use the existing descriptive genre
  facts: the base semantic Source has no relation probe method. Controlled overflow with that missing port fails
  closed; the existing overflow suite separately counts every adapter probe without claiming native Source authority.
  These adapter controls do not establish
  whole-query privacy, Source runtime or default composition closure. The frozen wrong-home negative and the
  original real-source batching suite remain independent acceptance input.

- Touches: Indexing calls `SubjectSource.read(partition, ids)` in chunks of at most 256 deduplicated IDs in one
  partition. For `u` requested anchors, `c = ceil(u/256)` calls are made, with zero calls for `u = 0`; the ordinary
  64-envelope/1,000-event command bounds give at most 64,000 event anchors and 250 source calls per batch. Every
  call is its own native repeatable-read snapshot and returns that chunk's partition position. The snapshot pairs
  the partition position with subject state, labels,
  aliases, descriptions, adopted Global descriptive statements and relation facets. Only outgoing relation
  properties declared as facets for the subject's current type contribute to the existing `statements` and nested
  `facts` fields; nonfacets and incoming edges do not. Each declared relation property contributes at most 128
  distinct visible values, with an overflow property marker when more values exist. Descriptive values keep their
  prior behavior. Relation qualifiers can remain stored data, but role/episode qualifiers are not relation-facet
  predicates; a qualified relation filter is invalid, while descriptive qualifiers keep their existing meaning.
  Semantic's visible-at-build witness pointer stays internal and is not a Search field. Semantic's source, witness,
  fence and SQL costs are owned by the linked design rather than restated here.
- Bound: For `u` distinct requested anchors in one partition, indexing makes `c = ceil(u/256)` source calls,
  at most `c` listing reads and at most `c` actual bulks; all are zero when `u = 0`. Every index/delete action uses
  exactly the partition position from its own chunk snapshot as its external version. Chunks are processed so each
  bulk is refresh-visible before checkpoint advance; no DB client or transaction spans engine HTTP. A later chunk
  failure prevents checkpoint advance, and normal replay handles any visible prefix. The separate shared
  visibility-409-winner proof is not implemented by this chunking. Counts and native facts retain their input and
  history costs. Relation membership probes are capped at 256 per call. The relation projection is bounded by 128 distinct values per declared property, not the source's
  full relation degree; a missing value from a truncated sample never proves absence. A temporarily underfilled
  snapshot is also not evidence of complete absence. Treating nonoverflow snapshot absence as complete requires the
  integration proof described above. Semantic source and durable rebuild work still require their real-source
  verification; this README does not claim that composition or its measurements are complete.
- Custody cost: one temporary requested-key set and returned-record map for this chunk, `O(k + records)` key work
  for `k <= 256`, plus linear validation of the existing record payload. Invalid observations perform no listing,
  normalizer or engine work for that chunk. Validation adds no SQL, Source or engine calls, count, enumeration,
  partition scan, proof store or queue. The original 64-envelope batch limit and each native chunk's version remain.
  [Native adapter custody tests](../../../test/search/indexer-source-batches.test.ts) hold the two requested keys fixed
  at 0, 8 and 96 unrelated command envelopes, drain history through ordinary 64-envelope relays, and assert exact
  requests, zero invalid-observation projection calls, unchanged checkpoints, real visible documents and successful
  same-consumer retry. A 257-key case retains the visible prefix after a later wrong-home empty read, then proves
  real 409 replay and a source advance between retry chunks. The frozen
  [wrong-home test](../../../test/search/source-snapshot-custody.test.ts) independently covers the empty-read defect.
  These boundary fault injections do not manufacture Source authority; the unchanged real-source batching suite
  below supplies actual Source operations, Access, per-chunk statements and count oracles.
- Growth check: Search projection coverage: [test/search/relation-overflow-mapping.test.ts](../../../test/search/relation-overflow-mapping.test.ts),
  “the document keeps all 128 sampled relation values and omits empty overflow markers”. Semantic verification
  requirements (not completed measurements): [test/semantic/relation-facet-source.test.ts](../../../test/semantic/relation-facet-source.test.ts),
  “a snapshot includes visible adopted outgoing relation facets but no nonfacet or incoming relations” and “a bounded
  witness probe suppresses hidden evidence and schedules finite rebuild convergence”; [test/semantic/growth-relation-facet-source.test.ts](../../../test/semantic/growth-relation-facet-source.test.ts),
  “relation facet source and point probes stay bounded as relation degree grows” at `[64, 512, 4096]`, one warmup
  and three repetitions, and “relation facet witness rebuild stays bounded per durable page as degree and history
  grow” at `[64, 512, 4096]`, one warmup and three repetitions. Existing snapshot cost coverage remains
  [test/semantic/growth-search-source.test.ts](../../../test/semantic/growth-search-source.test.ts): “Source snapshot
  stays within its bound as P grows” and “Source snapshot stays within its bound as a subject's history grows”,
  both at `[8, 64, 512]` with three repetitions; [test/search/indexing.test.ts](../../../test/search/indexing.test.ts):
  “cost per batch is one snapshot read and one bulk request at every batch size” describes the existing <=256 case
  and proves request counts only. The ControlledSource/provider-boundary suite is [test/search/indexer-source-batches.test.ts](../../../test/search/indexer-source-batches.test.ts): “one admitted event envelope with more than256 subjects converges through bounded source chunks and checkpoints only after every visible write” and its “later transport failure and genuine retry” case. The real Semantic source regression is [test/search/source-batching-native.test.ts](../../../test/search/source-batching-native.test.ts): “native event anchors use exact chunk snapshots through later transport failure and replay”. Control-plane acceptance recorded all eight tests in that native file passing, including the six target-size cases. These call-count assertions are not end-to-end growth measurements; Semantic native SQL growth checks remain separately scoped.

## Document build, bulk and erasure

For a single new Subject on the scheduled rated relay, [birth custody](../subject-birth-custody.ts)
attempts an insert-only enrollment in the original home. An existing writer, closed
admission or publication fence requires a rolled-back decline before ordinary
enrollment or recovery can run. No Source read or sort preparation precedes the
committed enrollment.

For one parsed envelope with at most 16 present events, one original and a
registered creation in slot zero, the indexer offers the observed envelope
once to its own scheduled writer. A copied observation cannot enter this path.
The native owner reserves the first writer at the active home cut only after
it verifies the pending checkpoint, epoch, created key
and complete ordered event IDs. A visible Book can commit its dispatch intent
after a second check of that envelope, checkpoint, reset revision, gate,
allocation, writer and fresh Source floor. The event carries no type or visibility
proof. A non-Book or newly hidden Subject therefore pays for a positioned
cancellation and another Source read under ordinary enrollment. That call
omits the birth offer. If cancellation rolls back, recovery must first revoke
the enrolled token or satisfy the usual 30-second replacement rule. If only
the cancellation reply was lost, the retained row already excludes first
absence. Multi-envelope births use positioned commands. Existing writers, ready-to-send retention, replays and repairs retain
their ordinary custody rules.

[Initial writer custody](../../../db/search/migrations/20261225185303_search_baseline.sql)
inserts the holder once. The reservation entry point reads and locks the exact
pending checkpoint and ordered outbox slots before publication admission.
Its insert carries the origin, position, reset revision and statement time.
The positioned entry point leaves all four fields null. The caller's payload
cannot select the mode. Both retain the publication fence, gate generation
and first-absence check. A reservation compares the returned key, writer
token and transaction to its attempt. A conflict rolls back the gate too.

Each phase retains its own serializable transaction, active owner fence and
explicit commit. A still-pending reserved Book can
[confirm visibility](../../../db/search/migrations/20261225185303_search_baseline.sql)
under the same reservation after the physical write. Confirmation reopens
the complete original envelope, predecessor, reset revision, owner, writer
and publication gates. It requires the same initial dispatch with no previous
visibility, structural close or repair. The durable positive observation owns
its own transaction. Its active cut may equal the original external version.
Only the relay can advance its own checkpoint after this commit. No other
consumer receives a new position.

The normal path still uses three database submissions per phase, plus engine,
Source, listing, intake and checkpoint calls. The saving is the partition
update, outbox notification and its work across all consumers. There is no
change to generation registration, the enrollment repair revision or the
positive rank effect. See [interruption and recovery](../identity-epoch-participant.md#native-ordering-and-non-resurrection).

A physical Subject target has [16 repair revision rows](../../../db/search/migrations/20261225185303_search_baseline.sql).
Every enrollment, ordinary update, fence and recovery that invalidates a possible winner
advances the revision at the original home modulo 16 in the same transaction. A new
home gate and original writer each pay their own increment. Unrelated reservations
four homes apart can now commit independently. A [reservation using an older
snapshot](../../../test/search/subject-writer-repair-authority.test.ts) still has to
restart if a peer changed its own revision row. This separates a possible shared
write conflict from the mandatory ordering of custody at one home. Same-home
contention, shared index pages and other serializable dependencies can still cause retries.

A native PostgreSQL diagnostic on C pinned both serializable snapshots before
either reservation. Across 192 pairs of distinct homes, 48 shared one of
four revisions and 12 shared one of sixteen. Direct revision increments
restarted exactly 48 and 12 transactions respectively. With 4,096 existing
gates and statistics from an empty writer table, a second update to save
the observation acquired a relation-wide predicate lock. At sixteen
revisions, 192 pairs needed a retry. Inserting the complete row reduced
this to the same 12 as the clock alone. With 4,096 settled holders both
versions needed 12 retries. The paired regression checks the absence of a
second write and of a relation-wide writer predicate before commit.

With populated holders, median native reservation execution across two
mirrored passes fell from 532 to 409 microseconds and mean WAL from 1,559
to 1,416 bytes. The complete sparse publication witness still locks 32
rows including four global clocks, up from 20 with four physical revisions.
In a separate width control its median execution rose from 76 to 122
microseconds. These costs exclude the listener, Source read, engine and
other consumers. A saving of about 0.12 ms per eligible Book cannot by
itself multiply end-to-end throughput tenfold.

Validate the current physical allocation before dispatch and again after bulk.
For an ordinary original, up to 32 already waiting Subject probes on the
same physical target can share a fresh allocation read. The first ready turn
goes immediately. During a burst, collect until 24 ms after the last send or
the size bound. Freeze before sending. A request arriving during transport,
including a post-bulk check, requires another read. Every writer compares
the returned UUID and alias with its own admission before proceeding.

On Discovery, up to eight ready distinct homes can share a dispatch.
The [dispatch window](../discovery-book-dispatch.ts) starts immediately from idle.
While busy it seals at capacity or 50 ms after the last group sealed.
The 100 ms refresh clock is independent. Every item retains its own winner check.

For `n` [eligible Discovery Book births](book-publication.md#pending-book-publications-and-fresh-ranks)
with an indexed keyword and word count that settle on the first attempt,
intent and settlement advance the repair revision `2n` times under the same
lane locks. Settlement alone records the `n` rank transitions.
This saves one history entry and one update
of the 135-integer term frontier per copy. Four such copies fit the detailed history
of one lane when no other transitions intervene. Copy writes, SQL submissions,
physical receipts and checkpoint work are unchanged. A
[lost readback](../../../test/search/discovery-book-birth-publication.test.ts)
requires the ordinary retry work.

Dispatch compares the writer token, transaction and admission cut, then retains the
original external version and document digest. Settlement revalidates the compact
native acknowledgement against that action. Store and consume those same bytes
in two ordered updates inside one transaction so repair observers see the original
transitions. Register the corresponding Collection rank effect under its publication
lock before the final home fence. A lost settlement commit requires the exact committed
transaction, kind, cut and visible version. On an uncertain transport the dispatcher
retains custody until ordinary recovery proves the outcome. Only the existing
checkpoint owner can acknowledge the batch.
[Native custody tests](../../../test/search/subject-guard-drain.test.ts) exercise the
committed intent, pre-send rollback, post-send loss, allocation loss, settlement
rollback and lost commit response.
