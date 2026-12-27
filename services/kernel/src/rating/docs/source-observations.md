# Inspect a provider observation and repair its head

[Kernel Rating](../README.md)

Use [inspection](../source-observation-read.ts) and [explicit maintenance](../source-observation-maintenance.ts) for the immutable record behind [source statistics](provider-figures.md). An empty public list cannot prove that a provider slot never existed.

## Immutable source observation inspection

`GET /v1/subjects/{id}/source-statistics/{source}/observations` is a protected importer read requiring the existing
`source_statistic:write` action. Every response includes the exact current head, including an empty slot or a clear
tombstone, and the `expectedObservation` values accepted by the existing put and clear CAS writers. `?digest=`
selects that exact retained digest and returns it as `selectedObservation` without replacing it with today's head.
`?history=true` starts a signed one-row keyset page; `?cursor=` continues it. All rows descend by one immutable per-subject/provider internal `seek_order`; the raw bounded lookahead
determines `nextCursor`. The traversal key is storage position, never historical chronology. Known committed
`nativeOrder` remains exact; observations without that fact retain `legacy: true` and `nativeOrder: null`.
During one-time conversion, known native positions keep their relative order above unknown positions, whose
digest order supplies deterministic traversal without asserting original chronology. `payloadVersion` is explicit, and `provenance` labels the content digest as unversioned provider
provenance. The exported response schema is the actual route DTO for the generated Imports and Web clients.

Inspection always includes the current head; an optional digest resolves that exact retained observation,
while signed history uses one indexed storage traversal and preserves unknown native order.

History consumes one raw position even when concealed, returning empty items with continuation when
another raw position exists; a changed source observation returns a conflict for retry with the original cursor.

Current head and exact digest remain required: a concealed required tuple returns the existing indistinguishable 404. A stable concealed historical candidate is omitted before payload acquisition. Lookahead metadata is used
only for continuation and currentness, never as a returned resource or permission. An empty history page with a
non-null cursor is therefore continuing, not exhausted. There is no refill. Initial and final native metadata and
each tuple's own home, epoch and security revision must agree; a change to an optional candidate or lookahead
returns 409 without a new cursor. A final required-source takedown still returns 404. Dependency failures remain
failures; callers retain the supplied cursor for an identical retry or explicitly restart. The signed cursor uses
the native token envelope and binds caller, client, delegator, scopes, route, Subject, provider, Subject home and
Subject epoch, query shape and expiry. Provider tuple homes can differ from the Subject home and from one another.
History keeps its initial storage seek ceiling across every continuation. A removed cursor boundary returns conflict so the caller can retry the original frontier.
Temporary Subject identity unavailability returns retryable 503, while absent or concealed required Subjects
remain 404 and denied write authority remains 403. None of these failures returns a hydrated inspection DTO.

History cursors retain one initial seek ceiling; continuations reject missing retained boundary rows.

Fence each provider tuple in its own home and bind history cursors to the Subject home epoch.

The installed internal factory is `createSourceObservationReadCommands(dependencies).inspect(input)` in
`source-observation-read.ts`. Its exported `SourceObservationReadDependencies` takes `pool`, `routeKey`, native
`tokens` and optional `clock`; `SourceObservationReadInput` takes `subjectId`, `source`, the authenticated `caller`,
optional `digest`/`cursor`/`history`, and `deadline`.
It returns `Promise<SourceObservationReadResponse>`; `SourceObservationReadItem` and `SourceObservationPayload` are
also exported. The mounted route owns Access authorization and both current Subject resolutions; an internal
factory call does not replace these checks. Existing put/clear commands consume `resolution.*.expectedObservation`
and reauthorize the immutable intent on every attempt, including exact replay. A stale expected digest remains a
conflict. The mounted inspection rechecks the existing action and compares both complete Subject resolutions after
the factory has materialized and byte-checked the DTO. Generated declarations and OpenAPI must come from this
mounted schema before consumer delivery.

Consumers distinguish populated history (`items: [observation]`), continuing withheld history (`items: [],
nextCursor: signedBoundary`), exhausted history (`items: [], nextCursor: null`) and unavailable required resources
(the existing concealed 404). Failed reads return no inspection DTO and retain the original input for an identical
retry; callers can explicitly restart after a changed boundary. The current head is independent of all history
states. Web retains the existing Subject provenance and conflict-recovery interface; native transport tests do not
establish its phone/desktop experience or one-action recovery acceptance.

Inspection reuses current Subject and source-tuple fence reads before and after payload hydration. A guessed digest
cannot disclose an alias or retained payload outside the existing write authorization, current Subject identity and
facts-fence rules. The response is capped at 68,000 serialized bytes and each immutable payload is independently
checked against its stored digest and the 32,768-byte payload limit. The endpoint performs no write, receipt lookup,
provider request, ballot read or source-history sort.

## Explicit observation materialization

`prepareSourceObservationMaterialization(pool)` is an explicit operator preparation for retained development
data before the canonical migration. It installs temporary nullable seek storage, operational progress and
conversion indexes; these are not an alternative runtime model. Fresh schema and the canonical migration
require a nonnull seek key directly. Unknown `nativeOrder` remains nullable in both cases.

`materializeSourceObservations(pool, { route, subjectId, source, limit? })` performs one resumable transaction
for a subject/provider slot, examining at most 256 observations per step. The operator invokes subsequent steps
until `done`; every step commits its durable cursor. There is no lifetime history cap or full-history transaction.
Unknown native positions traverse in stored digest order first, followed by known native positions in original
order, assigning internal seek keys without asserting historical chronology. Original transaction IDs, facts,
figures, aliases, dates, licences and attribution survive. Current head/projection facts and readback are checked;
a clear head remains a clear, and empty remains empty. Runtime publication stays unavailable until that slot's
conversion completes. Erasure cannot be reversed by retained operator progress.

The operator completes bounded conversion of retained slots before applying the canonical nonnull migration.
Runtime current, exact and history paths consume only persisted envelopes; no virtual head, mutable payload
reconstruction or lazy writer adoption remains.

## Operation Cost: source-observation inspection

- Touches: current-only uses two head metadata queries; exact uses four metadata queries returning at most four
  rows; history uses four returning at most six metadata rows. Each metadata statement
  also reads the Subject partition epoch through the fixed partition key, without adding a metadata round trip.
  Hydration uses one
  immutable batch (at most two rows). There is no mutable payload reconstruction.
  Up to three distinct tuples (current, candidate, lookahead), each potentially in a different home, receive
  initial/final repeatable-read snapshots. Each snapshot dispatches BEGIN, partition authority, exact fence facts
  and COMMIT: six snapshots add 24 local SQL, including 12 transaction controls, plus catalogue freshness work
  from compiled queries. Required concealment
  stops before hydration; stable historical concealment omits only its payload. Metadata, fence changes and
  dependency failures do not refill. Mounted work additionally includes authentication/account lifecycle and
  root write authorization before and after materialization, admission/runner work and both complete Subject
  resolutions (redirect, identity, Context/citation/disclosure and Access observations). These are independent current observations, not one atomic
  snapshot; their inherited owner bounds and participating pools remain additional to the local SQL count.
- Bound: all metadata/payload queries bind route, Subject and provider. Exact uses the primary key; history uses
  the unique `(route, subject_id, source, seek_order DESC)` index, selecting at most two physical ordered positions. A continuation checks its exact retained boundary by
  key in the same bounded metadata query. Each provider tuple is fenced and compared in its own home; the cursor's
  home and epoch are the Subject home and epoch. The native token binds caller, client, delegator, scopes, query
  shape, expiry and one retained seek ceiling. No full-history sort is permitted. Head, candidate and
  lookahead metadata are reobserved before return. Only disclosed head/selection payloads are materialized,
  with at most two item validations/canonicalizations/hashes after deduplicated I/O. The schema admits immutable
  JSONB at 32,768 bytes. Application payload and
  68,000-byte response checks occur after acquisition/materialization and are not peak-memory bounds. Growth captures
  actual materialized payload, retained item and serialized response byte lengths; admitted source counts are not
  measured byte ceilings. Account for
  decoded JSON/strings, canonical strings, UTF-8 buffers and hash inputs, retained item objects, repeated head/history
  response serialization before final gates, repeated head/history serialization and mounted HTTP serialization/copies.
  Oversize/unsupported historical payloads fail only when selected and permitted. No receipt body or credential is
  provenance. Full physical/byte ceilings still require
  inherited authority, catalogue, runner and materialization terms; output caps alone establish none of those.
- Growth check: `test/rating/growth-source-figures.test.ts` disables the worker and holds the selected Subject/provider,
  three represented tuple homes, admitted payload bytes and one-row page depth fixed while independently growing
  unrelated source heads, selected source history, Subject revisions and closed Access write denials at
  256/1024/4096. It captures participating backends, statement/control work, examined rows, buffers and physical
  prefix/residual plans, plus actual payload/item/response bytes. The existing source-statistic isolation growth
  suite owns registered write-command phases. `test/rating/source-observation-http.test.ts` uses real Access and
  fence commands to pin
  concealed raw continuation, exact known/unknown-order selection, caller/home/epoch/expiry cursor bindings, new-head
  continuation, payload/final-fill changes, caller/Subject revocation, same-cursor retry and existing CAS recovery.
  Full authentication, runner and peak-memory ceilings require separate measurement.

## Operation Cost: source-statistic list

- Touches: at most two current statistic rows including their bounded figure JSON, each provider's two anchored tuple-fact snapshots, a second local
  binding read and before/final Subject identity/availability checks.
- Bound: finite admitted-provider count (two), at most 20 bins/8,192 figure bytes, 65,536 response bytes; no totals,
  history scan, source fetch or cross-partition join. Both local reads use the fixed primary-key prefix; tuple,
  Subject, Access and runner work retain their existing bounds and participate in the native growth capture.
- Growth check: existing lifecycle/isolation growth suites retain their indexed current-row/fence scope; the
  connected provider/figure tests cover independent hydration and concealment. The figure growth suite fixes
  the maximum ten-bin payload while native heads/history grow at 256/1024/4096, captures participating pools,
  accounts actual response bytes and asserts physical prefix plans.

## Operation Cost: source-statistic publish

- Touches: one locked subject, one provider head/observation, optional legacy current row adoption, one immutable
  observation insert (at most 32,768 bytes), one current upsert (at most ten bins/4,096 figure bytes),
  one event/receipt and anchored tuple/Subject observations.
- Bound: constant rows/statements per command, one current head lookup by primary key, logarithmic index work
  as retained observations grow. Two providers share no head or statistic slot. Identical digests have no new effect.
- Growth check: existing source-statistic growth suites plus connected provider ordering cases; full measurement
  belongs to integration verification, not an imported-record history walk.

## Operation Cost: source-statistic clear

- Touches: one locked subject, one provider head/observation, exact tuple comparison, optional legacy adoption,
  one immutable empty observation/head update, at most one current deletion and one event/receipt.
- Bound: constant indexed work, including empty heads and stale tuple no-ops; no search for another binding.
- Growth check: lifecycle growth suite covers exact clear; connected provider tests cover tombstones, older
  refreshes and independent provider preservation.
