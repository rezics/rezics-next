# Collection source owner contract

[Filtered lists](../search/filtered-lists.md) owns complete indexed observations, current disclosure, direct/prepared
admission, freshness, useful pages, canonical identity and cost. [Library and Collections](README.md),
[Dynamic Collections](dynamic-collections.md) and [Deletion](../accounts/deletion.md) retain native owner authority. This document
specializes Collection obligations for shared Search/Zone composition, not a new Collection model or filter language.

## Source composition

The source consumer composes native Collection authorization, scoped identity observation, canonical generations and
complete current membership under the installed Work allowance. Every preparation and continuation admits the
current source. Positive membership also checks original support and the ordinary original/terminal Subject guards.
Unknown scope, incomplete generations and unavailable public capture remain retryable `dependency_unavailable`;
public output requires its own native public capture and never borrows private Library custody.

Raw curated-ordinal reads expose only native member identity, ordinal, revision and deletion episode. Their frontier
settles the last examined raw key even when later membership or disclosure excludes it; exact-sized pages require a
further seek to prove exhaustion. Raw rows provide neither canonical uniqueness, current viewer disclosure nor a
complete query observation. Charge them to the same Source allowance as every other axis. Shared native scope,
identity, Collection, SQL and preparation contracts retain their own authority; no raw prefix, declaration or
prepared handle supplies a permission or completeness shortcut.

## Raw native ordinal callable

[`collection-source-order.ts`](../../../services/kernel/src/library/collection-source-order.ts) owns the exported
`NativeOrdinalKey`, `NativeOrdinalFrontier`, `NativeOrdinalRow`, `RawOrdinalCollectionPrefix` and
`ReadRawOrdinalCollectionPrefix` aliases. `CollectionSource.readRawOrdinalPrefix(input)` accepts the existing
`CollectionSourceCall` plus `after: NativeOrdinalKey | null` and integer `limit` from 1 through 100 raw native rows.
It returns `Promise<RawOrdinalCollectionPrefix>` with kind `raw_curated_ordinal_prefix`, readonly native rows,
frontier, raw exhaustion, and the existing `CollectionSourceObservation` and `WorkReceipt`.

The key aliases the actual `MemberPage.after` tuple `(ordinalKey, memberId)`. Rows pick the actual member's
`memberId`, `subjectId`, `ordinalKey`, `deletionId`, `deletedAt` and `memberRevision`, preserving their optionality.
The frontier records actual raw progress, including deleted and excluded rows. Raw exhaustion does not establish
canonical uniqueness, disclosed-result completeness, or current source/identity readiness. The existing shared
`WorkAllowance`/`WorkReceipt` budget is charged before filtering; full excluded/order/population observations and
current original, terminal and canonical semantics remain mandatory.

This is an internal owner primitive for preparation's already adopted `id | ordinal` ordering and canonical
identity, not a new public sort, filter engine or retained mechanism. Consumers alias these owner types without a
reverse dependency. The factory's new method uses the same explicit `dependency_unavailable` implementation;
this declaration adds no execution, native evidence or readiness.

## Existing-owner native capture and custody

A Library capture binds the exact Collection incarnation and source generation to its writer
controls. A consuming command holds the evidence it actually used. See the [native capture
and hold protocol](../../../services/kernel/src/library/native-source-custody.md) for frontiers,
publication receipts and transaction boundaries.

## Native capture retirement

A newer generation can release an ordinary slot while publication evidence remains in custody.
Before reclaiming a generation, check [holds, receipts and publication history](../../../services/kernel/src/library/native-source-custody.md#native-capture-retirement).
A withdrawn listing must still be traceable.

## Authority and source selection

One Library owner selects the same native truth:

| Source                        | Membership authority                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| Curated                       | Native Collection and occurrence truth, never reverse public listing or counts               |
| Private built-in              | Authorized owner's native state/label/session/holding facts and accepted pins                |
| Public/unlisted dynamic       | Actual complete published output, never live private predicate evaluation for another reader |
| Frozen eligible public output | Last completely published generation retained under the same Collection ID                   |

Preserve stored subject and occurrence IDs, ordinals, notes, personal-fact keys and pins. Canonical browsing shows
one card per canonical subject; editing preserves occurrences and multiplicity, including `[x,y,x]`. Raw ordinal or
stored-ID paging remains an owner primitive, not a canonical prefix or proof of filtered-page completeness.
Catalogue predicates use the one released grammar with shared datatype/unit/same-statement qualifier and unknown
semantics. Private facts stay in the owner's PostgreSQL partition and never enter public Search or a holder directory.

Authorize the current source before candidate work, through ordinary native resource eligibility and grants.
Unknown, deleted, unreadable private and denied sources remain concealed `not_found`, with no metadata/candidate
leak. Essential unavailable evidence is preparation/readiness, not a false empty source or silently omitted mount.
Known unreadable mounts disclose no ID, label, description, count, source position or cursor-visible metadata.
Suspension advances the authentication floor and fences existing sessions before revocation. A pre-suspension bearer
is rejected before any Source actor is created with HTTP 401 `invalid_credentials` and
`WWW-Authenticate: Bearer error="invalid_token"`; revoked credentials also use 401 where required. Auth issues no
valid native suspended bearer: correct-password sign-in returns 403 `ACCOUNT_SUSPENDED` without a session, while a
wrong password remains ordinary 401. Kernel's verified-suspended 403 `account_suspended` branch is defensive only,
not a native fixture persona. Do not substitute anonymous access for a suspended bearer.
Authentication follows [the owner admission boundary](owner-queries.md#viewer-self-binding-and-admission):
pre-suspension bearers are invalid credentials before routing, never valid suspended-bearer fixtures or anonymous fallback.

Every later call reauthorizes actor and source and checks actual current original AND terminal eligibility,
Access, consent, foreign targets and tuple fences. A Zone mount, terminal grant, prepared handle, indexed row or
earlier witness cannot replace these checks. Native read time is supplied by the actual owner/Core boundary,
not a client date or fabricated cast. Owners release a partition transaction before visiting another partition;
this does not promise a simultaneous cross-owner snapshot at network delivery.

## Scoped subject-search integration

For [Search within one Collection](../search/sources.md#search-within-one-collection), Library
authorizes every referenced resource before evaluating candidates, even under OR or NOT.
One eligible canonical occurrence suffices for a manual Collection, including a Subject
absent from Everything. Only the owner may use private facts and pins. Other readers of a
dynamic list need the selected complete publication.

On direct overflow, keep [Library preparation](owner-search.md#native-preparation-admission)
separate from a [visitor order](../search/sources.md#ordered-visitor-results). Library provides
read-only ranges to the latter. Use the current [curated references](../../../services/kernel/src/library/direct-collection-range.sql)
or the [published generation](../../../services/kernel/src/library/direct-collection-output-range.sql)
with its restored originals. Carry a split terminal across steps and authorize both endpoints of
each support, including negatives. Bind the order to the source generation and change coverage.
Searching cannot change placement order, notes or membership.

## Admitted access and publication

Apply the [shared admission rule](../search/filtered-lists.md#admission-and-useful-pages) and
[page costs](../search/filtered-list-cost.md#budgets). For sparse matches continue through
excluded raw ranges until a useful page or proven exhaustion. A missing stored ID cannot
establish canonical absence. Unknown stays unknown under NOT. Use the shared predicate
evaluator and current Search projection for every result.

Public dynamic output discloses a subject selection, not private facts/predicates. Private changes that leave
published output unchanged cannot alter public fields, counts or cursor bases. Owner writes are reflected on the
owner's next read. Catalogue membership uses the shared 60-second healthy target and readiness beyond five minutes
of actual source-to-searchable lag; privacy reduction has no lag allowance.

Current candidate checks are necessary but insufficient. Query-level privacy invalidation/acknowledgement must also
cover exclusion, order, fields, source metadata and cursor-visible information. Local reductions invalidate public
use in the authoritative transaction. Foreign source-fence, target, consent and Collection reductions invalidate
affected use immediately. Acknowledgement covers actual refresh-visible repair including dependent foreign repair.
Observe safety before execution and revalidate before disclosure; unsafe, changed, missing or pending state means
preparation/readiness. A checkpoint, local security revision, complete ordinary generation, returned-ID check or
omitted count cannot certify safety. This is an abstract seam, not a certificate store or safety-token ABI.

A withheld harem tag cannot affect NOT harem exclusion or order merely because the returned subjects pass Access.
Paused-indexer negative/order/count cases remain preparing until local and all affected foreign repair are
acknowledged. Unsafe engine totals/facet counts over unchecked populations are omitted, with no approximate/as_of
exemption and no zero/row-length fallback.

At terminal account deletion, only eligible active public contributions and completed public generations survive
with de-identified attribution. Completed A survives pending B; never evaluate private facts to manufacture output
at deletion. Private/unlisted/deleted data and published reading logs do not survive. Durable freeze/revoke and
bounded cleanup handoff cannot wait for consumers; stale delivery cannot resurrect withdrawn output or facts.
[Deletion](../accounts/deletion.md) and the native owner contracts own erasure, individual restore and takedown policy.

## Canonical access and continuation

Use maintained canonical-ID indexes and unique prepared result rows. One public terminal document is maintained by
Search; Commerce canonical access retains actual original support for current disclosure. Stored `[a,c,z]` with
`a → z` cannot be normalized after paging to certify canonical `[c,z]`. Dedup within a page alone cannot establish
cross-page uniqueness. An arbitrary representative cannot discard the only eligible original of a large group.

[Semantic identity](../../../services/kernel/src/semantic/docs/identity.md) owns the durable job and scoped concurrent publication. Disjoint changed-group sets may proceed concurrently;
only overlap is busy. Admission/publication/cursor currentness cover the ACTUAL source and its COMPLETE dependencies,
including excluded and order originals. There is no global active marker or universal page gate: unrelated identity
work cannot stall a finite unchanged source. Publish only direct redirects to active terminals after complete fixed
mapping/Search/ALL-Library maintenance; use the actual native control and mapping declarations without a local epoch
or capacity substitute. Relevant pending work returns readiness; changed relevant bases restart cursors. No request-time 4,096-home sweep or exhaustive alias walk is required. Bounded preparation
and maintained access must support listing and direct targets when only the last original is eligible, and complete
negative outcomes on finite ready input. Stored personal originals, notes, copies/sessions and occurrence IDs remain.

Unmaterialized PRIVATE state-view presentation chooses the lexicographically smallest CURRENTLY SUPPORTED immutable
release digest CONTAINING THAT STATE. Digest order is neither chronology nor compatibility. Discovery unions
supported sibling state identities; facts retain their own accepted pins/meaning. Materialized headers and public
complete generations keep fixed accepted meaning; owner rename wins. Support/reader selection must use indexed
seeks, never all-release/history scans. This is presentation policy, not a replacement native fact authority or ABI.

Keep existing cursor ownership and `encodeListCursor`/`decodeListCursor`. GET retains its default limits/policy;
Zone POST uses the Search profile for all viewers. Stable route/viewer/request binding is authenticated; mutable
meaning/source/generation/epoch bases remain in the encrypted position. Reauthorize every continuation. Unusable
Zone POST progress starts fresh current authorization, rather than treating stale progress as permission.
Direct Zone targets share the existing optional cursor query transport: complete common page 200, retained
preparation 202 `{next}` private/no-store, or unavailable/no-progress 503 Problem + Retry-After without cursor.
No partial document or new HTTP schema. Web follows at most four 202 steps then retains continuation on a
private/no-store preparing page. Progress is retained preparation, not cached authority or endless final-leaf replay.

## Native delivery and acceptance

The native contract composes the source factory, owner indexes, preparation, built-in discovery/materialization,
complete public activation, freeze/revoke, identity-epoch participation and default worker. Zone membership, page,
withholding, purge, account and scheduler outcomes use their owning native contracts. Typed schemas, immutable
loaders, cursor capacity and helper setup do not replace native outcomes.

Use the [shared acceptance matrix](../search/filtered-lists.md#shared-acceptance-matrix): harem light novels, Book
wordCount > 1,000,000 (exact threshold and absent count excluded), and combined, in public Zone/Collection, own library and
own library with own state. Reviewed released Concepts, words versus characters and source mappings remain producer
prerequisites, not invented identifiers here. Also cover owner-only NOT state X including no entry, same-statement
qualifiers/units, compact/expanded conformance, two-release pins, current grant/source/fact revocation, foreign repair,
sparse matches, crash/replay, canonical cross-page order, last-eligible-original direct targets, epoch readiness and
native cursor restart/session/cache. Full persona/API/default/growth and unrelated owner acceptance remain required.

Members keeps the approved C3 static equation: 16 body statements, 464 History registrations, and 429
receive/readback units, plus its existing Core/Access, transfer, executor, retry and cleanup costs. Runtime admission
opens History only from these bounds and needs no `NativeCollectionWork` parent. A complete Source child declaration
is separately required for the released Source body. Final completion separately requires the producer's current
Source and physical authority. A local price, complete header or worker success neither funds the whole call nor
establishes current completion. Keep complete-source SQL, closure/currentness, custody, retries and cleanup; the
equation and declarations are not executed physical evidence.

## Bulk selection capture and confirmation

An explicit selection or native Members query yields at most 1,000 exact effects, each written once to the
`library.bulk_target` manifest. A query names
its source Collection, canonical filter and optional native `id` sort. Capture uses the installed Collection
descriptor and Members readers, follows every continuation, and admits at most 100 pages/10,000 returned source
candidates before refusing an unfinished preparation. The 1,001st unique Subject or target occurrence refuses
preview. The source descriptor, viewer authority/exposure, exact filter/order and selected population digest bind
the preview; no browser page or cursor defines completeness. A pending Members page remains preparing, and missing
source authority remains unavailable. This adds neither a new Members preparation protocol nor public-source access.

Confirmation changes the native operation state and executes only persisted target rows. It never reruns the
filter, validates the entire population at a common cross-home cut, or adds later arrivals. Each native effect
checks its captured entry or occurrence revision/incarnation atomically. A changed target receives
`conflict/revision_mismatch`, displayed as “Changed since preview; skipped”; the remaining targets continue.
Current authorization remains mandatory for preview, confirmation, effects and recovered results.

Explicit subject targets are canonical and unique; occurrence selections preserve each selected member, including
duplicate subjects, and retain the occurrence revision. A query header stores source/filter/order, stable source
revision/exposure, capture digest and bounded counts; the target rows remain the sole effect manifest.

The feasible-50-original whole-query first-prefix branch requires at least 114 keys: 16 prefix keys, 49 raw keys and
49 fact keys. Before settlement it requires `50*8192 + sum(64*r for r=50..1) = 491200` rows. Both lower bounds exceed the
unchanged 100-key and 262144-row ceilings, so refuse the entire branch before useful staging. Do not reduce the
prefix or original count, raise a cap, omit nested cost or settle partially. Refusal leaves checkpoints/frontiers,
output disclosure, sealing and activation unchanged, preserving current output A. Keep the original client, owner,
absolute deadline, attempt bound and drain/release-once custody. Settlement, retries, every existing cost axis and
cleanup remain charged; declarations alone supply no funding. This source-derived refusal proves neither a native
run nor another branch. Preserve existing SQL, Collection semantics, closure/currentness and preparations.

The [bulk owner contract](../../../services/kernel/src/library/bulk-contract.md) owns persistence and delivery. Existing
action writers, operation keys, current authorization, original receipts and cleanup remain authoritative. Account
erasure remains composed through Accounts 27af; this operation does not grant an alternative erasure or disclosure path.

## Cost

### Direct and ready-result Collection pages

- Touches: named owner/catalogue index seeks, candidates including duplicate/rejected/lookahead rows, current
  Collection/source and original/terminal Access, complete disclosure dependencies, summaries and control/epoch reads.
- Bound: per-plan candidates/keys, native points, examined/removed rows, buffers, statements/connections, bytes,
  backend engine work and output slots. Compose within 16 reads and 128 TOTAL output slots. Each page/step supplies
  the internal cost object and separate shared harness evidence defined in [Filtered lists](../search/filtered-list-cost.md#cost).
  Owner-native specifications must bind actual counters; no executable counter ABI is invented here.
- Growth check: real API/native first/deep/sparse pages at three geometric scales, all owner pools, unrelated
  history/population and alias/duplicate axes. Performance supplies numeric allowances and captures; old 256-proof
  or constant returned-row checks do not establish replacement acceptance.

### Preparation and canonical maintenance

When the [direct Collection search](../search/sources.md#search-within-one-collection) exceeds its raw
window, an authenticated curator's initial search POST can wake the existing canonical Source worker.
The request must close its route and optional Realm selection first. Library then takes one request
command attempt with current Collection read authority and account fences. It locks the active stored
curated Collection, verifies the same owner, source, epoch and overflow, and probes at most two scopes,
generations and identity plans apiece. A full store needs a possible unpinned predecessor. Only the
worker can determine whether custody allows release.

The [native Source job](../../../services/kernel/src/library/canonical-source-queue.ts) coalesces
requests by fenced owner and Collection. A fresh source fence, capture or revision can wake the same
key even during a page. Each attempt reopens the current basis. A stale executor cannot settle a
replacement lease. Queue admission and reuse return ordinary unavailability without a Search
preparation marker or rows. GET, guest, other-reader, share and cursor requests never wake this task.

Library also [discovers shared curated Collections](../../../services/kernel/src/library/canonical-shared-heads.ts)
without reader traffic. The existing maintenance sweep seeks the partial index of active public and
unlisted headers with a curator. Each minute it covers the previous two minutes of edits. A separate
ten-minute pass starts at the beginning for cold lists, missed edits and identity changes. Each pass
keeps its scheduled cutoff and the exact (updated_at, route, collection_id) cursor. Both follow the
latest committed header, so a batch of member changes needs no per-member task.

Each discovery page seeks at most 20 headers, including inactive homes and current heads.
Each seek costs 328 native rows and 41 points. A batch with eligible keys pays another 800 rows and
160 points for the current scoped cuts. A full page keeps its successor in memory even if it skipped
every key. Each pending ID gets a separate bounded step. It reads working metadata, fences the
current curator and rechecks shared visibility, generation and capacity under lock. It prepays one
operational attempt including rollback and one intent using the same key as the owner wake.
The general sweep still advances stalled sources directly. Neither discovery nor a queue receipt
establishes readiness or viewer access.

Each native lease advances one bounded Source step. During registration only a committed advance, including
predecessor retirement, can fund one successor for the same fence. The successor starts without a
receipt. A stall with no advance waits for maintenance recovery. Search must reopen a current,
complete head before ordered preparation can begin.

- Touches: bounded input/frontier/result writes, actual source changes/dependencies, shared durable work/outbox and
  canonical mapping/index changes within the actual source/query dependency scope.
- Bound: each step admits keys/rows/points/bytes/statements/engine operations and retains settled work. Finite total
  work may follow relevant finite input and changed dependencies. No per-built-in witness mirror, whole-account
  synchronous fanout or permission-bearing result. No new service/scheduler.
- Growth check: three-scale native captures, interruption/replay, concurrent privacy reduction and terminal fencing;
  verify complete activation/catch-up and useful pages. Permanent preparing fails.

## Staged owner directory binding

The common owner candidate/support directory is discovery data, never permission or a personal fact. Logical empty
Everything is read-only and needs no header, grant or receipt. Nonempty common members and state descriptors require
complete current cross-owner publication and whole-query privacy bindings; structural candidates and source versions
are not substitutes. The general source factory and all common callers retain the shared factory, writer, bootstrap,
repair and release-pin contracts rather than a parallel runtime.

Evaluate retained text over a single structural owner directory. Native facts remain authoritative.
Require complete source and provenance, seekable rank, writer-aware registration and current disclosure
for the original and terminal identities. `search_text` covers public labels, aliases and descriptions
using the shared parser, analyzer, phrase semantics, ranking and defaults. See
[owner search](owner-search.md) for the physical and acceptance requirements.
