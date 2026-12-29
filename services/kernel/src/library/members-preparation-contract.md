# Members preparation reservation

## Request-driven Collection order

[Ordered Collection reads](ordered-collection.ts) and queued reservations share the same [owner lock, live
count and LRU](members-preparation-quota.ts). Each owner can retain 32 live episodes across both modes.
Admission can retire an expired or superseded header, or the least recently read header when full.
Retiring a header clears its lease and reader. Only queued victims of a queued reservation enter its
History binding and cleanup intent. Each mode's maintenance can drain retired victims independently.

An ordered turn runs exclusively within the authorized request. Claim, settlement, coverage catch-up,
touch and retirement each use Core request mode with a verified principal, active partition, current
account fence, Collection read authorization and the native Source guard. An ordered header has no SDK
workflow, original or selected work step. Its digest locates the exact owner, Collection and canonical
basis. Compare the actual bytes, observation, source cut, generation, incarnation and 24-hour idle lifetime
before use. A continuation can only open its own completed episode.

One claim leases an unfinished header until the earlier of five seconds and the request deadline.
A failed request leaves no durable lock. The next claim after expiry rotates the nonce. Each
[settlement](ordered-collection-apply.sql) checks the locked version, lease and prior frontier, writes
up to 100 distinct terminal witnesses and replaces the checkpoint and coverage watermark atomically.
Every terminal must be newly inserted. Exhaustion seals the exact count and clears any physical reader.
A [coverage-only step](ordered-collection-validate.sql) requires an existing changed watermark, releases
the lease and preserves the reader, source position, sealed identity, result rows and LRU time.

Each witness retains the routed occurrence, original and terminal UUIDs plus 1–1546 private order bytes.
Only the occurrence shares the Collection's route. The [page seek](ordered-collection-seek.sql) recovers
the prior key by terminal UUID and uses the ordered index on key bytes and terminal UUID. Fail closed on
missing anchors. The caller revalidates witnesses and coverage before a successful finish can advance the
watermark and touch LRU. No stored permission, response fields or raw search phrase are needed.

A first page or build opens with a claim. A [sealed continuation](ordered-collection-ready.sql) reads
its exact live header without claiming or reserving work. Both this read and the later seek require the
current owner, viewer, Collection and canonical Source evidence in the statement. The seek additionally
matches the observed seal, coverage watermark and viewer to the opening. Missing or changed evidence
stops the continuation. Every change, including a touch after a successful seek, uses the fully authorized
closing command and compares the locked Source and header.

The caller's ledger pays for each dispatched Members branch including the transaction source guard.
With existing owner control, a ready first page reserves eight Members statements and two commands.
A sealed continuation reserves six statements and one command. The two read gates raise the row and
point reserves for this branch to `140 + 2n` rows and 57 points at page size `n`. The largest settlement reserves
one statement, `8 + 3n` rows, `12 + 7n` points and empty seeks, `n` candidate and witness keys each
and `96 KiB + 4096n` bytes for `n <= 100`. A seek reserves its requested limit even for a short page.
All Members work in one turn fits 16 statements, 512 rows, 800 points and empty seeks, 100 candidate
and witness keys each and 4 MiB. These are plan bounds. They exclude Core, Access and Search work.

## Queued reservations

The workflow, selected execution, History and registration rules below apply to queued episodes only.

[The interface](members-preparation.ts) now implements private episode reservation, read touch and exact step
admission over the native header and owner-control tables. Reservation rechecks the current active curated owner,
deduplicates exact canonical bytes, applies the 32-live-result quota and 24-hour idle expiry, and commits one
locator-only workflow intent with each new episode. Touch uses current `collection:read` authorization and moves
only the exact live episode's LRU timestamp. Step admission locks only its exact live episode under Core's active
partition and owner fences.

Reservation metadata does not establish Source currentness, result readiness, or disclosure authority.
`source_identity` and `source_observation` remain unbound until the funded Source child establishes current physical
authority. `readRetainedDefinition` recovers the exact canonical definition on the same live, fenced client,
checking its digest, namespace, shared expansion and immutable release bytes. Obsolete episodes return `null`.
`readWorkDefinition` requires the admitted Source phase and its current authority; a live reservation outside that
phase returns typed unavailable. Prepared-result readback independently checks committed completion, current Source
and disclosure before returning a page. Missing authority is never an empty page.

Decision: recover retained immutable meaning independently of Source admission; definition recovery never grants
execution, readiness or disclosure authority.

## Members preparation

The native reservation schema, request operations, exact step-admission boundary and bounded producer use their
actual released Source and physical authority; reservation metadata never establishes a ready member result.
Prepared-result readback rechecks current Source and disclosure after the producer commits. Native end-to-end and
growth evidence remains owned by the receiving Semantic and Search walks after integration.
[The interface](members-preparation.ts) implements private native episode reservation, read touch and exact step
admission. The [runtime inventory](cost-preparation.md#members-costs-and-unavailable-authority) distinguishes installed owned
bodies from missing foreign authority. Runtime admission (`runtime: true`) opens History from documented static
bounds without a NativeCollectionWork parent; production Source and native authority declarations remain unavailable
for useful prepared pages. Native metadata reservation and the request seam remain available. Duplicate admission, actual-read touch,
selected native association, bounded repair and independently fenced result reads retain their own native bodies.
Neither source presence nor a compiler result is native product acceptance or a freeze. Existing positive native
outcomes remain required when the complete producer topology fits the contract.

The authorities are [owner predicates](../../../../docs/capabilities/library/owner-queries.md), the [Members GET
exception](../../../../docs/capabilities/library/dynamic-collections.md#model-and-identity), [filtered lists](../../../../docs/capabilities/search/filtered-lists.md)
and [deletion](../../../../docs/capabilities/accounts/deletion.md). Their numeric ceilings are authoritative; the numbers in acceptance
examples instantiate them rather than introduce tunable constants. Reservation metadata establishes no owner-query
execution, canonical readiness or partitioned identity.

## Native authorities

Use the actual [Core operational API](../command/docs/operational.md#operational-transactions) and
[executor](../command/operational.ts), including its [native correctness cases](../../test/command/operational-transaction.test.ts)
and [growth cases](../../test/command/operational-transaction-growth.test.ts). The
[shared FilterDocument and admission](../../../../packages/filter/README.md) own structural meaning and saved
expansion. Canonical JSON uses the existing `canonicalize` dependency, as in Collection command digests.

The fixture consumes [shared native personas](../../test/support/personas.ts), the mounted production Collection
APIs and real Access. Fresh deletion forwards once to the actual
[shared deletePersona helper](../../test/support/account-deletion.ts), with its versioned options, the owned pool,
native Auth and real owner Persona. Its registered test client includes mounted-action and actual
[LIFECYCLE_ACTIONS](../access/lifecycle.ts) scopes, so ordinary fixture people consent legitimately to account
deletion. No local approval/deletion protocol or second Auth/kernel executor is introduced. Native authentication
and suspension follow the [viewer admission authority](../../../../docs/capabilities/library/owner-queries.md#viewer-self-binding-and-admission)
and [actual verifier](../access/authenticate.ts).

## Local API and authority

The compatibility `createMembersPreparation({pool, workClient, access, clock?})` call delegates to the instance
installed by Library composition. That application constructs reservation, ordinary planning, prepared reads and
completion with its supplied native Source/owner-filter implementation and reservation capability; the native
constructor also receives current Library authorization and identity capabilities explicitly. The call accepts the
real shared Pool, WorkClient and Access,
and optionally the trusted KernelClock. It returns:

- `reserve(verifiedActor, collectionId, definitions, {deadline?}?)`: deduplicated preparing episode metadata and
  the exact newly committed locator intent, or `intent:null` when every episode already exists.
- `touch(verifiedActor, locator, {deadline?}?)`: true only when this current authorized read can touch that exact
  live, unexpired episode. False means obsolete, never ready. It must not create a header.
- `admitStep(operationalTx, locator)`: a Boolean exact-episode check/lock inside the registered step's existing
  work-step operational transaction. No Actor, disclosure authorization or retained permission is accepted.
  True is usable only until that transaction ends. It is not permission for an apply in another transaction.

Definitions carry the actual FilterDocument, admitted `id` or internal curated `ordinal` order and an immutable accepted release digest/value.
Validate and expand with shared parse/admit rules; no private interpreter or alternative DTO is selected.
The exact canonical basis is `canonicalize([1, principal.id, collectionId, expandedFilter, sort, releaseDigest])`.
Preserve its bytes alongside SHA-256. Digest equality alone never establishes definition equality. The indexed digest hit must compare
the retained exact bytes; unequal bytes fail closed with existing unsupported_query, never share an episode or
scan a collision bucket. This avoids putting potentially large canonical JSON in a PostgreSQL B-tree key. No semantic
commutativity rewrite is implied: shared expanded array order remains significant. Limits and cursors are absent
from this key; continuation and different page sizes share an episode. Release meaning changes do not share it.

The namespace is the current native `principalCommandIdentity(verifiedActor).principal.id`. Requested-by is
native attribution/delegation evidence, never an HTTP owner selector or an instruction to substitute the curator,
operator or an inferred human. The current API's account principal remains the verified Actor's account id;
Access revalidates its actual delegation evidence on each attempt. Anonymous private reservation is concealed
with native not_found. Foreign and insufficient-scope private Collection requests use that same existing shape;
a native pre-suspension bearer on the mounted members GET returns `401`, JSON Problem code
`invalid_credentials`, and `WWW-Authenticate: Bearer error="invalid_token"`. Auth cannot issue a valid suspended
bearer. Missing, invalid or revoked required credentials retain native `401`; the HTTP insufficient-scope rule
remains `403 insufficient_scope`. The internal admitted-module private-read denials above retain `not_found`.

The initial positive fixture uses a same-owner curated Collection created through mounted production POST and admitted by current
`collection:read`, on the owner's route. The native fixture proves its mounted members GET succeeds and releases
its read snapshot before reservation. It proves no logical Everything/state or foreign-source admission.
Reservation must recheck the exact current active curated header and owner binding inside the fenced transaction;
the earlier successful read and an explicit grant alone cannot substitute for current Collection liveness.
Use the existing private-read concealment: `accessCommandAuthorization` receives `not_found` as its denial,
including when its native command-admission preparation refuses a terminal owner.
Reservation and touch use the same `collectionReadEligibility` producer as the mounted reader, for the exact current
Collection resource. Private evidence returns false and retains the curator grant path; no synthetic eligibility or
prior read substitutes for that evidence or the transaction's current-header check. The original native
authorization, intent and growth assertions are retained to verify this shared binding.
A batch covers distinct definitions for that ONE Collection. This is sufficient to specify two reads and an intent
with multiple locators without claiming all common-page reads are supported. This initial interface does not
narrow the required full common-page capability. Cross-Collection/source batches
need the common-page owner's actual resource/page Access binding: Core accepts one authorization resource that
must belong to the operational partition. There is no invented synthetic resource, owner-account read action or
public source bypass here. Full cross-resource composition remains a named followup before common-page exposure.

Request implementation must use exactly `runOperationalTransaction(pool, options, body)`: request mode, native
principalCommandIdentity, accessCommandAuthorization for `collection:read` on `{route,id:collectionId}`, the same
partition, `accounts:[principal.id]`, the existing WorkClient and the shorter request/consumer deadline.
No authorization callback/permission flag is exposed by this interface. Core mints authoritative time without a
held connection, prepares Access, begins SERIALIZABLE, finalizes current authorization, takes active partition and
account SHARE fences, executes body, finalizes Access and commits. The implementation cannot rearrange these gates.
Reserve and touch do not pass the feature's `KernelClock` as Core's command clock. Core-minted attempt time governs
Access and request deadlines remain wall-clock budgets; `KernelClock` supplies only the `last_read_at` lifecycle
instant used for idle expiry and touch. Freezing or advancing idle time must not backdate Access against a newly
created grant or extend the request deadline.
Work steps use Core mode `work-step` with exactly the locator's owner account and partition; retake active account
and partition fences before the episode lock. No step authorizes disclosure. Every later read still needs current
source/subject/foreign/tuple/identity safety checks, including exclusions and order.

## Episode, intent and quota lifecycle

The native header relation is `library.members_preparation`. Its route-leading primary key is
`(route, owner_account_id, collection_id, episode_id)`. episode_id is a newly allocated routed native UUID on
insertion, an opaque generation identity, never a semantic epoch or time-derived reuse key. Header fields include
exact canonical_basis, basis_digest, state (`live` or `retired`), last_read_at and workflow_id. The live digest
unique key is `(route, owner_account_id, basis_digest) WHERE state='live'`, with exact-byte equality required
after the hit. A collision refuses admission rather than aliasing definitions. Expired headers are retired before
replacement. Retired payload remains retained cleanup work; it is not implicitly erased by changing state.
An episode may be reused only while its reserved Collection incarnation and source generation still match; a
changed Source retires the old episode and reserves a new one under the same filter basis.

One indexed `library.members_preparation_owner` control row keyed by `(route,owner_account_id)`, with `live_count`, serializes live
quota and the LRU order. Its live count is maintained atomically, never reconstructed from all result/history rows.
Lock control before deciding admission. A bounded indexed LRU frontier orders live headers by
`(last_read_at ASC, episode_id ASC)`; UUID order breaks equal trusted timestamps. Insert increments count, retirement
or expiry decrements it exactly once; replacement retires then inserts in that same transaction. A committed
actual read's explicit touch moves last_read_at forward under trusted time. Repeated preparing reservations perform
the initial read plus one exact uniqueness probe, with no second enqueue, LRU rewrite or additional retirement.
An owner with unrelated retired history must have the same examined neighbourhood. Owners do not share quota locks.

Use the live-result quota and idle expiry from [Preparation cost](../../../../docs/capabilities/search/filtered-list-cost.md#cost).
At equality with the idle deadline an episode is expired. Expiry/touch serialize against the same owner control;
a stale touch never extends or replaces an expired episode. The request retires only the required least-recently-read
HEADERS, deleting no result row and performing no arbitrary result/history cascade. Queued cleanup locators belong
to the SAME bounded batch intent as new admissions, with durable cleanup continuation if a page cannot drain them.
No permanent abandoned-history exception is created. Idle maintenance must eventually retire and drain untouched
expired episodes through the bounded producer, even without another request. The ten-minute sweep fixes its
cutoff once and seeks two ranges of the state/time index: live headers at least 24 hours old and all retired
headers. Each page drains up to eight locators in (last read time, route, owner, collection, episode) order. A
ninth locator establishes that another page is needed. Only a segment with work beyond its eighth page enqueues
a continuation. Selection grants no cleanup authority. The step rechecks current native time and lifecycle
under its owner and episode locks. During rollout, recorded partition pages replay their original dispatches.
The first unrecorded page starts a global pass so a partition cursor cannot skip due work.

The native body uses uniqueness `INSERT ... ON CONFLICT DO NOTHING RETURNING` to decide which episodes were CREATED.
Only the creating transaction may enqueue. A collision must recheck exact basis/current episode; transaction retry
reexecutes Core and cannot enqueue twice. For a mixed batch, return all distinct current episodes but enqueue only
new episode locators and newly retired cleanup locators. Keep the losing/duplicate path free of manufactured writes.
All created episodes in one batch name its single deterministic workflow id, based on the lexicographically least
new episode UUID: `library:members-preparation:${route}:${ownerAccountId}:${episodeId}`. Every created episode has
exactly one committed owning intent; batches may share one intent. Recreated episodes always allocate a new UUID and
therefore a new workflow id. A terminal old DBOS id can never suppress work or retain old inputs for its successor.

After actual native reservation, call `registerPositionedOperationalHistoryWork(tx, binding, intent)` exactly
once INSIDE that same transaction. It owns the SDK enqueue; no separate `enqueueIntent` follows it. Bind only
NEW native returned episodes, their exact reserved incarnation/generation and canonical basis/digest, plus bounded
retired locators. `intent:null` performs neither registration nor enqueue. `input` has exactly
`{accounts:[owner],route,episodes:[{collectionId,episodeId}],cleanup:[{collectionId,episodeId}]}`; deduplicate and
sort both locator lists. The locator-only input is at most 4096 bytes; binding plus intent is at most 196608 bytes.
It contains no filter, title, fact, result, cursor, bearer, pin payload or cached allow. All registration and enqueue
SQL uses the same actual client; no relay table, SDK deduplication option or second held connection is permitted.
Reserve genuine resolve/verify/receive transfers while the original transaction is live, and consume them only
after successful source COMMIT/release under their unchanged deadline. A registration locator proves no commit.
The default WorkModule registers this workflow through the installed selected runtime for later steps; original
request transfers are never serialized, renewed or reconstructed for it. Native tests inspect real SDK status/input.
Auth's process-global runtime stays separate; there is no second Auth/kernel executor or fake actor.

A step locks only the exact selected header under its current active account fence. Missing, retired, expired,
replaced or wrong-owner episodes refuse before mutation. It never upserts an absent row and cannot borrow a
successor's definition or mutate it. Account terminal T prevents both fresh reservation and late apply; an old
committed intent is not permission. An already acquired native account SHARE completes before T; deletion waits
on that lock. Tests observe pg_blocking_pids and actual locks, never infer order from elapsed time.

## Erasure inventory

All private header canonical bases/digests, owner control/LRU, episode bindings and later result/frontier rows
belong to Library A5. Exact inventory is owner route/account, Collection and episode, then independent bounded
child keys. At T, refuse reads/touches/new headers/step applies immediately. Drain result/frontier children,
then headers and control, through indexed bounded work. No retention exception or permanent private tombstone is
adopted. Existing read/command/receipt/outbox/grant/write-basis/partition positions remain unchanged by reservation.
DBOS status/input/output/step/message copies belong to Accounts shared-history. Record exact workflow/payload
locators atomically with their actual durable copy; its registered minimizer erases owner attribution/locators
when required while preserving only permitted completion skeletons. Registration and same-original postcommit handoff have owned bindings; independent final producer authority
remains required. An enqueue alone is not the copy inventory or ACK. Library's
own drained inventory/ACK is not whole-role NoData, overall erasure completion or backup expiry.

## Cost and required native evidence

The private [parent composition](members-preparation-budget.ts) transfers the complete eight-axis declaration
from the caller's existing ledger before invoking any child. Its declaration includes the Members body (at most
16 statements), constant operational History registration (464), receiving/readback (429), executor controls,
all History transfers, and explicit Source, Access, selected-runtime, transfer-control and cleanup declarations.
The declaration builder uses History's actual exported prices; all other owner prices remain explicit. The caller's
retry and rollback declarations include repeated History bodies and failed prefixes under the native deadline policy.
Shared `NativeCollectionWork.transferChildren` holds every child before checkout, inherits the original deadline,
retains dispatched charges and closes all children before returning unused capacity. A preparation key transfers only
once from that parent. Native callers still need the actual Pool binding and final current Source and physical authority.
This composition is a private allocation seam, not native integration or a release of any missing owner declaration.

Decision: use the shared native child-transfer allocator, require explicit Source and native authority, and preserve
the existing request retry policy rather than adding a retry-count cap.

Decision: Preserve existing Members lifecycle assertions and add no duplicate native story; make the shared native
output fixtures contract-correct by granting the actual owner family scopes and promoting a private dynamic
Collection to public before explicit generation tests.

### Approved C3 composition

The 16 statements are the Members-owned body allowance per preparation step. They are not the whole request cap.
Before first I/O the preparation original must prepay one finite parent containing that body, the separately
constant History registration (464 statements), receiving/readback (429), every resolve/verify transfer,
Core time and Access preparation/finalization, transaction controls, selected executor controls, retry/rollback
prefixes and cleanup. Include every work dimension in the same parent; no catalogue, owner or history-size term
may enter it. Transfer each child before checkout, register once per preparation key, never refill and never
introduce a second payer. Local subtotals do not create this parent. Until the full declaration is installed,
new runtime admission returns typed unavailable; retained locators and expired request transfers grant no authority.
Source kinds lacking declarations or final physical authority retain their typed unavailable outcome.

### First preparation admission and duplicate

Native result application includes all four retained result indexes, duplicate probes and parent FK checks.
Retirement uses the retained subject primary key. Its local declaration covers up to 100 key
reads and deletes, primary lookups, all four result indexes, the bounded prefix seek and failed/empty paths,
within the existing Members body allowance; it does not borrow a foreign child or add a payer.

- Touches: existing ready lookup/direct prepare decision and its released snapshot; then Core time, all Access
  preparation/finalization, SERIALIZABLE partition/account fences, owner control/LRU/uniqueness, retained intent and
  both DBOS enqueue statements on actual backends. No source input key is read by reservation.
- Bound: the existing preparation-step statement allowance per ATTEMPT, in addition to the existing one-read or
  composed read allowance in [the shared budgets](../../../../docs/capabilities/search/filtered-list-cost.md#budgets). This grants no extra
  allowance. Retry is bounded by the [native request command deadline](../command/command.ts) (shorter request wins),
  not a count cap. No maxAttempts option, hidden rollback/control statement, local executor or subtraction. If the actual baseline
  exceeds the authority, send captures to Performance before freeze. Each backend has one total connection,
  released before the next phase; the separate contenders in the race are separate requests.
- Growth check: named native `first202`, `duplicate`, `quota-full retirement`, `forced-one-contention-retry`
  cases at 64/512/4096 independently against retired owner episodes/results and unrelated history. Count every
  Core/Access/control/rollback/DBOS statement; rows/statements constant and blocks logarithmic per backend. The
  successful retry must have the same actual statement sequence as an ordinary successful first admission at
  that same scale. Its rows and blocks per statement follow the existing series rule across scales. Force native
  `40001` at a fixed actual statement for a deterministic aborted prefix, including a real COMMIT-failure schedule.
  Each aborted attempt comprises its actually executed prefix through failure plus ROLLBACK. Charge Core time,
  Access, every control/body/DBOS statement and rollback within the existing per-backend, per-attempt ceiling.
  Per-statement rows/blocks in that prefix must not exceed that statement's success baseline and must remain
  constant across scales for the same fixed abort point. A successful attempt need not equal an aborted prefix;
  aggregate totals, subtraction and extra allowances cannot prove this boundary. A COMMIT-failure rollback that
  exceeds the ceiling requires actual capture review before freeze. Grow retired history without increasing live
  quota; do not relocate the hot owner. Read and intent captures remain separate.

The shared growth port now exports `statementOccurrences(Capture)`, which associates each captured statement
occurrence with its backend, error, plan indices and measured rows/blocks, and `checkGrowth` retains raw
`occurrenceRepetitions` for every measured run. Bind future forced-contention evidence to those actual exports;
`statementAttributions` remains aggregate-only and cannot stand in for per-attempt proof. The current occurrence
records do not carry an explicit Core logical-attempt/phase marker, and `occurrenceRepetitions` exposes normalized
statement text rather than the original SQL capture. That leaves no safe existing signal to distinguish the
read-only time transaction, intervening Access preparation, SERIALIZABLE body and rollback/commit for each logical
attempt, or to assert exact SQL text at a planless failed occurrence. Do not infer grouping from normalized SQL,
invent a local marker or alter the shared harness in this specification. Keep all named growth cases and the
fixed-statement/real-COMMIT schedules required above; their per-attempt proof remains an explicit shared-capture
prerequisite, not a numeric pass. If later shared capture exports explicit Core phase/attempt boundaries and the
original SQL text alongside occurrence-to-plan evidence, compare successful retries against same-scale first
admission and charge each failed prefix plus rollback independently.

### Retired header and late work

- Touches: exact owner/episode indexed point plus bounded cleanup frontier and active account fence.
- Bound: the [single kernel bounded-job authority](../../README.md#bounded-job-steps) plus any stricter filtered-list ceilings; retained cleanup must
  settle finite work. No request-time per-definition result/history scan, synchronous cascade or missing=ready.
- Growth check: independently grow expired/retired episodes, successors, queued stale intents and unrelated histories
  at the same three scales. Selected-episode work stays constant and every cleanup continuation is charged. Native
  negative header scheduling is allowed only after a real positive reservation. The result-payload population,
  indexed frontier/cleanup continuation and copy-minimizer bindings require the independent bounded producer;
  their absence is explicitly not numeric success. No full query/source maintenance claim follows from this slice.

Required native cases live in `test/library/members-preparation-intent.test.ts`, with real shared personas, native
Auth, mounted Collection create/read, actual Access, one owned PostgreSQL and WorkClient. They independently reach
reserve, touch and fenced admitStep. Body/enqueue faults use real PostgreSQL trigger failures. Quota and composed
cases inspect real headers and DBOS inputs and forbid result deletion SQL; populated retained-result nondeletion
still needs the later native result producer rather than fabricated ready members. The deletion schedules use
the shared fresh Auth deletePersona helper and actual row-lock observation. The preT schedule first reserves a
real live episode, then requires admitStep to return true for that locator in the held operational transaction
before deletion can commit T. An absent-episode false result cannot satisfy that positive boundary. Fixture success,
reached missing method, actual pass at a revision and promotion are separate evidence. A red specification cannot
certify the numeric bounds.

The native fixture's successful mounted create/read is a prerequisite for each case, not a substitute for its
reservation assertions. Report setup failures separately from literal `reserve`, `touch` and `admitStep`
unimplemented failures. A compiler pass or an infrastructure retry establishes neither fixture success nor a
native behavior pass. Trusted clock advancement changes idle lifecycle time only; request deadlines still use
Core's actual deadline clock and must not be extended by advancing or freezing that fixture clock.

Remaining implementation dependencies: reservation schema/indexes and bounded native producer/registration;
Library A5 cleanup and Accounts actual-copy minimizer handoff; full Members adapter including unsupported-source
admission and HTTP 202 behavior; shared common-page cross-resource Access composition; full owner query/index,
logical Everything/state, Continue/Liked, publication, source eligibility, canonical identity and readiness.
This metadata contract closes none of those followups and guesses no pending epoch vector, control partition or P.

Decision: metadata-only reservation preserves its native contract; `runtime: true` opens History from documented static bounds and does not inherit authority from a locator. NativeCollectionWork remains the Library SQL observer for identity, catalogue, Search and publication.
