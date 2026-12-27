# Collection source owner contract

[Filtered lists](../filtered-lists.md) owns complete indexed observations, current disclosure, direct/prepared
admission, freshness, useful pages, canonical identity and cost. [Library and Collections](README.md),
[Dynamic Collections](dynamic-collections.md) and [Deletion](../deletion.md) retain native owner authority. This document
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

[`collection-source-order.ts`](../../services/kernel/src/library/collection-source-order.ts) owns the exported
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

[`native-source-custody.ts`](../../services/kernel/src/library/native-source-custody.ts) is the closed lower
Library seam. `createNativeLibrarySourceCustody({pool, clock?})` exports these exact calls:

- `capturePage({identity, frontier, limit, allowance, deadline})` returns `pending` with raw dependency rows,
  a persisted `NativeSourceFrontier` and work, or typed `unavailable`.
- `finishCapture({identity, frontier, allowance, deadline})` returns `complete` with opaque
  `NativeSourceCapture` and work only after the native receipt transaction commits, or `unavailable`.
- `readAndHold({client, at, identity, captureId, holdId, allowance, deadline})` returns `held` with opaque
  `NativeSourceCustody` and work, or `unavailable`. `client` is the actual Core `CommandTransaction` query
  capability, including its private live attempt registration, or the actual same-home live
  `OperationalTransaction` in work-step mode with its exact single owning account and installed pool. `at` is
  the live attempt's `AuthoritativeTime`. No cast or structural client creates that registration.
- `revalidateHold({client, at, identity, captureId, holdId, allowance, deadline})` has exactly the
  `readAndHold` input and result types. It verifies only already committed retained custody for that exact
  binding; later Source generations or writer counters do not grant a fresh read or invalidate that custody.
- `releaseHold({client, at, identity, captureId, holdId, allowance, deadline})` returns `released` with
  work, or `unavailable`. Releasing the same real hold again is idempotent under its exact owner fences.

`NativeSourceIdentity` contains `route`, `collectionId`, `accountId`, native `incarnation`, source
`generation`, `scope`, `ownerEpoch`, `receivingEpoch` and `effectKey`.
The ordinary `curated` and `private_builtin` variants are unchanged. Commerce and Semantic consumers may use the
additional exact variant `{scope:'active_explicit_output', outputGeneration:string,
publicationTransactionId:string, publicationPosition:string}` with all of those common fields. The account is the
actual current curator, never an Account synthesized from a Collection ID. Output generation is a native UUID;
publication transaction and positive position identify the native publication receipt and its same-transaction
Core write basis. The owner rereads native xid, selected head, exact member count and source/writer fences; these
locator fields do not certify completeness. No consumer type or public-catalogue capture is imported by the owner.
This variant covers active curator-owned output only. Frozen output after curator removal still needs an exact
existing ownership binding from Semantic/Commerce; it remains explicitly unavailable and retains public custody.
These are lookup hints, never evidence or admission. Receiving owns the meaning/currentness of its epoch and
planned/accepted record; the native seam requires exact equality to the committed capture's binding.
`NativeSourceCaptureWork` carries the existing `WorkAllowance` and unchanged absolute deadline. Every result,
including insufficient allowance and missing evidence, carries the consumed `WorkReceipt`.

The native incarnation is the existing Collection ID plus its exact native creation epoch, as used by native
metadata. A capture is bound to the active Collection, its native curator, the active unfenced account and the
current active, unmoved partition epoch. Source and account must occupy that same native partition; this seam
cannot promise a cross-owner hold. Ordinary caller/source/subject authorization remains with the consumer's
existing Access boundary. Neither these metadata nor a successful custody read grant disclosure permission.

A raw page scans at most 100 native rows, before eligibility filtering. Its frontier contains the capture ID,
actual driver, native `after` and stable `tie`, current session parent where needed, total `scanned` and persisted
`version`. The owner verifies every frontier field before advancing it. Curated occurrence order uses native
ordinal plus member ID, including retained occurrences. Other ranges cover live and retained entries, personal
labels, every assignment (including excluded/unreserved assignments), sessions and their unit/change children,
copies including retained copies, and account-owned published logs. Active explicit-output capture instead starts
at the output driver and scans only `(route,collection_id,output_generation,subject_id)` in native UUID order.
It visits every selected original, including originals a consumer later excludes, without scanning private inputs.
The persisted scanned total must equal the receipt's exact expected native member count before finalization or a
fresh hold; native tuple exhaustion alone or caller counts cannot establish a complete empty capture. Child pages stay anchored to one already
scanned native session; they never search other owners to discover dependencies. Publication tombstones without
an account or subject carry no dependency. No subject normalization or eligibility classifier runs here.

During registration of a stored curated `collection-source`, Semantic opens its own capture. The first outer
finish spends one of the 100 raw keys. The registration member range therefore requests 99 keys, even on its
final empty seek. Only a full page stays on that driver. The persisted scanned count equals the page width
times the version while still on member, so an existing one-key frontier keeps its width. A smaller caller
defers to a funded Source turn. One committed page ahead replays under both original fences. If the first
reply was lost before the registration saved a cursor, the next open uses a fresh capture ID.

The [member page budget](../../services/kernel/src/semantic/identity-scope-member-page.ts) reserves native
custody and the locked forward transfer together. Each attempted UUID pays for both consumer guard points,
conflict and index writes. The Source receives all eight dimensions, including failed dispatch. The command
association has its separate maintenance debit. Duplicates advance the raw cursor and exact original UUIDs
share a forward row within this registration. Two aliases of one terminal still require independent tickets.
The other drivers, final receipt, hold and ready checks retain their own steps.

After the native hold, a funded curated registration [selects up to five unresolved originals](../../services/kernel/src/semantic/identity-scope-enrollment.ts)
in dependency order. Each turn takes one prefix of unsent or previously bound rows. One Source command
records new directory destinations before any send. Each original still requires a separate locked directory
command and independent inverse and prearm evidence. Only the setup of the routed hint reads and the setup
of the fresh committed reads are shared. One Source command installs the confirmed prefix of tickets.

A lost reply leaves the same destinations on unticketed rows. An already committed inverse rolls back
the duplicate attempt before any new role, native component or event. Only a fresh paired receipt can
supply a ticket. A closed or superseded directory stops progress until the obligation is resolved.
The next turn always seeks the first null ticket. It may use a smaller prefix. A changed Source,
incomplete update or missing [native association proof](../../services/kernel/src/semantic/identity-scope-committed-receipt.md#durable-writer-association)
aborts the affected command. Ready still needs an independent held capture, no active claim and a locked
absence probe. None of this grants a visitor access.

`native_source_fence` holds only route-leading native writer counters. Every insert/update/delete of these
owner rows, including raw reorder/rebalance, retained deletion/restoration, Collection activation and participant
writes, advances the corresponding control in that same transaction. Direct native `fact_source_head` writes, including
final writer barriers and migration/participant changes, advance the same account control. Session child writes fence their native
parent account. Account lifecycle/authentication-floor writes also advance that account control, including
transient suspension and restoration between pages. Capture pages compare both Collection and account controls; finalization repeats the checks under
native shared row locks. The final receipt increments the actual active Core partition fence and commits with the
completed frontier. Consumption rereads the receipt and capture, verifies their same-transaction native provenance
and current owner position/epoch, and refuses a receipt from the consuming transaction itself.

`readAndHold` retains native partition, account, source and writer-control locks on the receiving command's own
client through adoption. No connection or callback crosses an owner checkout, and no process-local token or lock
establishes durable proof. The hold locator references only that committed native custody. Releasing it changes
only hold metadata, preserving facts, shared history and receipt provenance. An intervening native fact change
invalidates fresh capture/holding; it does not give this seam authority to withdraw or purge a public destination, or
acknowledge destination disposition. Releasing an existing hold tolerates later fact/source generations while
requiring its original capture binding, source incarnation/ownership and current owner/account fences, including the exact deleted source and actual terminal erasure scope.

`revalidateHold` rereads that exact capture, its committed same-transaction receipt and the already committed,
unreleased hold on the live receiving command client. It never inserts, recreates or updates custody. All original
identity, scope, generation, owner/receiving epoch and effect keys must still match the retained capture; current
source incarnation, ownership and partition must still apply. The account must be active and unfenced, or have
the actual terminal erasure obligation; the exact source may already be deleted. This retained-only exception
allows revalidation/release, never fresh reading or holding. Source generation and
Collection/account writer counters may have advanced. An absent, altered, released or differently controlled hold
is unavailable, as is a hold newly written by the consuming command. The returned opaque custody retains the old
binding: it grants no fresh Source read, complete/current observation, publication, permission, byte access, new
admission or ordinary purge authority. Each lookup uses bounded indexed native points and the original work
allowance and deadline. There is no cross-partition transfer or destination acknowledgement authority here.

Active curator-owned public/unlisted saved-dynamic output uses `active_explicit_output`. Native metadata exposes
`outputPublication: CollectionOutputPublication | null` with `generation`, `transactionId`, `position`, `nativeXid`,
`sourceGeneration`, `memberFence` and `members` (all strings). The selected COMPLETE head, its source generation,
immutable publication receipt and actual same-transaction Core `editorial.write_basis` must agree on reread.
The receipt's source writer fence must equal the current native Collection control; a restored head or unchanged
caller metadata cannot hide an intervening writer. A build also retains and checks its actual curator at every append and completion.
The publication hook uses Core's live command callback and executor transaction ID; a deferred native constraint
requires the actual Core fence/basis at commit, including same native xid provenance. It copies no request body,
private criteria, pins or author-approval JSON. Its source incarnation and actual curator are retained explicitly.

Native membership triggers maintain a separate exact row count and member fence; COMPLETE compares these with
its bounded append checkpoint and declared expected count. Changes to selected rows, keys or the head invalidate
the publication proof and advance native Collection controls. Pending B does not replace or fence unchanged A.
Every capture page and its committed final fence rereads current publication proof. Releasing/revalidating an
already held capture still uses the original retained receipt, allowing later selection/visibility changes without
new reading authority. Ordinary curated/private-built-in source paths retain their existing drivers.

Missing, pending, cancelled, stale or forged output remains unavailable. Historical output without this real
publication receipt is preserved without invented provenance. Frozen output after account T/curator minimization
still has no selected exact native ownership binding: capture remains unavailable and original output/header/
publication custody is retained pending Semantic/Commerce ownership and destination disposition. The published-log
range and Semantic public catalogue capture are never borrowed as output authority. Cross-partition owner holds
also remain unavailable. This seam imports no identity receiving,
scoped observation, coordinator, canonical Source store or Library participant. Scoped protocols and canonical
Source remain separate authorities. Export presence and local compilation do not establish native physical-plan,
full-row payload, acceptance, integration or main readiness; those proofs are deferred to controller checks.

## Native capture retirement

`createNativeLibrarySourceCustody().retireCapture` takes the existing `allowance` and absolute `deadline`, a live
Core `CommandTransaction` as `client` and its matching `AuthoritativeTime` as `at`, exact `identity` and `captureId`,
and the current `sourceGeneration`. Cleanup commands use `{kind:'deleted', deletionId, revision, purgeAfter}`
for the exact deleted Collection episode and its original 720-hour deadline at command T, or `{kind:'terminal'}`
for the actual current native account erasure obligation. Values are lookup hints, never authority.

After a capacity refusal the [canonical worker](../../services/kernel/src/library/canonical-source-reclamation.ts)
locks the active stored curated Collection on a fenced operational transaction. An explicit output blocks this
path. Active scopes and ordinary generations each have two slots. Each page checks both prefixes and the two
plan keys (a third row refuses), the stable Semantic registration and consumer fences. Any retained plan
including its old head, label evidence or live capture hold preserves custody. A selected predecessor needs
a newer registered capture on this Source. An interrupted, unregistered successor may go first. A newer
committed revision of the same capture permits only a stale non-head generation to drain.

Only never-public turnover uses `{kind:'superseded'}`. A single serializable attempt seeks the first remaining
exact native identity capture, including a first page committed before its frontier. It retires at most 80
released holds under the native declaration, clearing the matching frontier with the final receipt and capture.

Public visibility, an earlier public listing or listing history requires retention. The worker verifies each
candidate's existing anchor under the native controls, including committed proof for completed captures.
It preserves all native captures (including interrupted opens), receipts, controls, holds and public evidence.
A same-generation writer change can clear only the exact unfinished cursor without receipt, plan or hold.
The old native scan stays in custody.

Both paths abandon the obsolete generation by version, delete at most 100 ordinary references in primary-key
order per page and then remove the empty header. Never-public turnover can then drop the empty scope.
Public turnover instead matches the original identity, frontier, capture and revision and marks the scope
`detached`. Capacity, predecessor selection, current reads and writes use the active index. Exact historical
release retries and the erasure inventory still use the full key. Metadata retention grows with source edits.

Local work reserves 100 candidate keys, 1,024 rows, points and empty seeks each, 32 identity metadata rows,
48 statements and 256 KiB including rollback and one transactional maintenance intent. Each committed change
queues the same owner and Collection locator once. A blocked page leaves recovery to the existing sweep.

The result is `retired` or `progress` with `removed`, `blocked` with `live_hold`, `release_uncommitted`, `source`
or `public_custody`, or the existing typed `unavailable`; every result carries the actual `WorkReceipt`. None
means readable, permitted, ready or erased at a destination. Unreleased holds survive generation changes. Only
native releases committed before this command can be removed. Retirement deletes bounded released holds, then
the receipt and capture, under current partition/account/Collection/control locks. Never-public private/unlisted
due cleanup and the existing terminal owned-graph runner consume this operation before deleting local children.
Every retained explicit-output generation (including building, cancelled and superseded copies), its publication
receipt and public history remain retained pending actual Source and ordinary destination disposition. Existing
account probes enumerate output and publication owner indexes even after curator minimization; child-family
entries describe FK obligations, not independently observed rows or global no-data. Native source/control release
guards and ordinary/terminal Collection cleanup preserve these roots.
There is no new public endpoint, scheduler, shared custody wakeup or participant acknowledgement.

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

[Owner consumer requirements](owner-search.md#scoped-subject-search)
adopt Library/Collection conditions in existing `subject.search`, without another source or interpreter.
The sole [Search conditions](../search/conditions.md) authority covers universal mixed-kind requests; existing
`subjects:search` is its first producer. Integrate actual delivered shared grammar and source producers. Manual membership is eligible canonical occurrence EXISTS, including subjects
absent Everything; own private dynamics use native facts/pins, other readers complete authorized published output.
Authorize every resource even under true OR/NOT before candidates. The exact one-Library-scope preparation rule,
Everything basis equivalence, remaining preparation authority and native text cost obligations are in that
owner section; generic prepared-plan vocabulary below grants no wider request-time operational permission.

For [ordered owner results](../search/sources.md#ordered-owner-results), use the current
[canonical reference range](../../services/kernel/src/library/direct-collection-range.sql) of the
same stored curated Collection. Carry a partially consumed terminal across requests. Authorize
both endpoints of each support, including negatives, and bind a sealed result to the exact
source generation and change coverage. An ordered result never changes display order, notes
or membership. Visitors and sealed public outputs use direct reads only.

## Admitted access and publication

Admission covers filter + Collection source + order. Commerce owns direct owner index and prepared owner result
plans; public result plans compose with Search under the shared contract. These are responsibility names, not new
executable discriminants. Use page-derived bounded indexed seeks; otherwise retain bounded preparation on existing
infrastructure, with finite progress, quota and expiry; otherwise reject 422 before enumeration. Typed parameterized
ranges/qualifiers may execute shared semantics. Neither a LIMIT nor a small result bounds examined engine work.

Successful pages fill the requested size or prove genuine final exhaustion. Sparse matches behind many nonmatches
must reach useful output after finite preparation. If admitted work cannot establish a useful page, return explicit
preparation/readiness; do not expose short/empty success chains over rejected raw windows. Unknown remains unknown
under NOT. A failed old positive is not complete negative evidence, and a stored-ID point miss is not canonical
absence. No fabricated Search Hit or Collection-local Boolean interpreter supplies evidence.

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
[Deletion](../deletion.md) and the native owner contracts own erasure, individual restore and takedown policy.

## Canonical access and continuation

Use maintained canonical-ID indexes and unique prepared result rows. One public terminal document is maintained by
Search; Commerce canonical access retains actual original support for current disclosure. Stored `[a,c,z]` with
`a → z` cannot be normalized after paging to certify canonical `[c,z]`. Dedup within a page alone cannot establish
cross-page uniqueness. An arbitrary representative cannot discard the only eligible original of a large group.

[Semantic identity](../../services/kernel/src/semantic/docs/identity.md) owns the durable job and scoped concurrent publication. Disjoint changed-group sets may proceed concurrently;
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

Use the [shared acceptance matrix](../filtered-lists.md#shared-acceptance-matrix): harem light novels, Book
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

The [bulk owner contract](../../services/kernel/src/library/bulk-contract.md) owns persistence and delivery. Existing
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

The maintenance intent carries only the fenced account and Collection ID. Its workflow ID groups
requests by native source fence. An obsolete head for the same fence also binds the current scoped
capture and revision. Queue admission and reuse return ordinary unavailability without a Search
preparation marker or rows. GET, guest, other-reader, share and cursor requests never wake this task.

Library also [discovers shared curated Collections](../../services/kernel/src/library/canonical-shared-heads.ts)
without reader traffic. The existing maintenance sweep seeks the partial index of active public and
unlisted headers with a curator. Each minute it covers the previous two minutes of edits. A separate
ten-minute pass starts at the beginning for cold lists, missed edits and identity changes. Each pass
keeps its scheduled cutoff and the exact (updated_at, route, collection_id) cursor. Both follow the
latest committed header, so a batch of member changes needs no per-member task.

Each segment pays for at most five 20-header seeks, including inactive homes and current heads.
Each seek costs 328 native rows and 41 points. A batch with eligible keys pays another 800 rows and
160 points for the current scoped cuts. A full segment queues one continuation even if it skipped
every key. Each pending ID gets a separate bounded step. It reads working metadata, fences the
current curator and rechecks shared visibility, generation and capacity under lock. It prepays one
operational attempt including rollback and one intent using the same key as the owner wake.
The general sweep still advances stalled sources directly. Neither discovery nor a queue receipt
establishes readiness or viewer access.

A canonical segment takes at most 16 steps. During registration only a committed advance, including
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
