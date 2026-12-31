# Private storage and erasure inventory

[Library](README.md)

Check every new private table, old generation, workflow key and materialized copy against [terminal participation](erasure-participant.md). An empty active read says nothing about old locator custody.

## Scheduled maintenance

The [Library worker](work-module.ts) registers [native page services](native-maintenance.ts) for
retention, cutover, shelf rebuilds, type and member preparation, bulk expiry and Collection source
discovery. A current worker retires only an exact matching SDK schedule. An originals drain leaves
schedules alone. `library.maintenance_schedule` holds one UTC cutoff, due time and lease per lane.
It contains no account, Collection, cursor, error or page output. Long passes coalesce elapsed ticks.
A trusted wake advances the due time of an installed lane and cannot choose the source or cursor.

One turn reads one indexed page or advances a bounded native checkpoint. A retry keeps the failed
cursor in memory. On lease loss a replacement reopens the interrupted pass at its original cutoff
and seeks from the beginning. Committed application progress and current owner locks determine what
remains. The [follow count scheduler](../../../../docs/capabilities/library/follow-count-maintenance.md)
uses the same lease table with its own ten-second cadence.

[Canonical Source jobs](canonical-source-queue.ts) use the fenced owner route, account and Collection.
An upsert commits with the owning operational transaction. One due key receives a disposable attempt.
A wake during that attempt sets pending, including a committed native successor. An expired claim
can be replaced. Only the current attempt may delay, rearm or delete its own key. The
[terminal root page](erasure-maintenance-roots.sql) and [final probe](erasure-probe.sql) cover the
entire account prefix, including claimed jobs.

## Retention inventory

Both [withdrawal stages](deletion.md) preserve user payload beyond the owner deadline.
The shared index records each episode. Native records retain the original withdrawal
coordinates used to consume that episode or re-admit it after staff recovery.
`library.private_withdrawal` holds private Fic drafts, reading days, feedback,
hosted positions and passage bookmarks after removal from their live keys.
The [terminal page](erasure-owned-private-withdrawal.sql) and owner probe cover
these snapshots, including episodes already hidden from owners.

[Reading feedback](../../../../docs/capabilities/library/reading-signals.md) retains only the current
owner answer in `library.reading_feedback`. Replacement or deletion subtracts the old
shared contribution in the owner transaction. [Erasure](reading-feedback-purge.sql)
deletes up to 16 records in one page, issuing at most 16 counter updates and wakes,
then drains the source fence. The owner probe includes this table. Counter rows hold
versioned totals per Subject and source partition. A declaration pointer retains an
opaque routed revision and delivery position. It discloses nothing without a current
shared source and a verified author. Owner events omit answers. Delivery and shared
receipt custody remain subject to the limits below.

The [native projection service](native-projection.ts) accepts only fresh Library reading, listing and follow
deliveries from the Events relay. It inserts `native_projection` at
`(partition_no, consumer, position, event_seq)` with the outbox epoch in the same transaction as the open
`core.history_event_consumer` receipt. The original payload remains in `core.outbox`.
`native_projection_lane` serializes each consumer and partition with a pending count, due time, retry count
and disposable attempt token. Empty lanes retain no event coordinates, payload, account or active lease.

Each page reopens the exact original and receipt. A local cursor survives transient page retries.
A replacement can replay committed pages from the same event using the projection's native idempotence.
Only successful processing can atomically delete the coordinate, release the lane and close the exact
receipt as coordinate-only. Missing originals, revoked attempts and failed pages leave delivery open.
Old SDK inputs, outputs and receipts retain their separate shared-history obligations.

Each [private Fic record](../../../../docs/capabilities/library/fic.md) lives in `library.fic` with its current
reader-entered draft and version. The `library.fic_post` reverse lookup holds only IDs. Explicit
withdrawal archives the complete draft and then releases the active parent and reverse lookups in one command. The replay result retains
only record ID and revision. The [owner probe](erasure-probe.sql) covers every parent. The appended
[erasure page](erasure-owned-fic.sql) removes up to three parents and 96 references, then the next
empty pass drains any remaining account source fence under the existing capture and Collection guards.
A removed or withdrawn recommendation does not erase the reader's own record. Its ID grants no access.

Saved Collections use the existing in-place `collection` deletion episode, CAS and shared owner window;
Undo leaves `rule_filter`, `rule_sort`, `rule_release_digest` and `rule_revision` unchanged. Terminal cleanup in
`collection-retention.ts` and `saved-collection-retention.ts` clears those private columns, drains
`canonical_source_reference/head/generation/scope` and `canonical_source_fact/state`, and erases
`collection_publication_staging_evidence/seal/staging` before unselected
`collection_source_output_member/head/publication/output` generations, at most 100 child rows per page.
Publication operation/source/episode references use the participant's existing publication phase; members
preparation results/headers/owner associations use its existing appended owned-graph phases.

Shared curated [title orders](cost-collection-reads.md#maintaining-shared-titles) retain a curator locator,
source, format and installation commitments, progress and recoverable normalized name bytes. A private
32-byte input proof is replaced and erased with the key. Withheld inputs use the missing-name sentinel
and an empty proof. The order stores no original label column, native generation slot or viewer state.
A different source, identity, format or installation, lost title evidence, change reset, withdrawal or
erasure invalidates the order.
The [worker](collection-title-index.ts) and locked [Collection cleanup](collection-retention.ts) can both
[drain](collection-title-drain.sql) the first 64 remaining `collection_title_key` rows, then the first 64
`collection_title_interest` records per page, then the `collection_title_index` parent. A drain cannot be
reawakened. Cleanup precedes the public custody decision. The owner-leading [erasure probe](erasure-probe.sql)
keeps all three stores pending until the foreign-key root disappears. A missed appointment delays removal.

The [shared publication](collection-title-publication.ts) retains one structural epoch, lineage and covered
position in `collection_title_publication`. A partial fan-out holds a single catalogue Subject, its stamp,
original ceiling and random build cursor. It stores no title, account, Collection locator or reader input.
Exhaustion or replacement clears the cursor. An empty directory permits conditional deletion of the singleton.
No publisher row pins its last build.

[Curated turnover](native-source-custody.md#native-capture-retirement) may detach an old
public working scope from the active index. Its full primary key, identity, frontier, committed revision and
native receipts remain in custody. Exact release retries and the bounded erasure walk include detached rows.
An empty active index supplies no evidence of public disposition or account erasure.

Only actual committed active-PUBLIC output A enters `collection_retained_output` at `(route, collection_id)`:
its generation, source generation, cardinality, member fence and original native publication proof contain no account,
rule or private fact. It preserves A's original ID and subjects; pending B never supplies membership. Frozen
headers/members/head reject writes. After native custody settles, A's output account attribution and original
private publication reference are removed, then its Collection curator is cleared. Private/unlisted/deleted and
unpublished saved views have no retained set and drain through the existing physical parent disposer. Native
capture retirement includes saved working sources under terminal fences. `identity_scope_plan/effect/seal` retain their generation/capture authority until the real control handoff.
Real capture/identity/receiving holds remain pending and keep their authority intact; local exhaustion never acknowledges shared Core/DBOS history,
receipts, work payloads or foreign Source disposition. Terminal reads hide nonpublic views and public authorship
immediately. live native custody keeps physical deidentification pending while rules and unrelated
private references drain, using only a proven selected output for the account-free retained locator.

The owner directory adds private structural records, erased after native family hooks stop and before
`fact_source_head`: `owner_index_label_repair` at `(route, account_id, label_id)` (raw100 indexed children),
`owner_index_state` at `(route, account_id, pin, collection_id)`,
`owner_member_support` at `(route, account_id, subject_id, family, pin)`, `owner_member_index` at
`(route, account_id, subject_id)`, `owner_index_pin` at `(route, account_id, pin)`,
the existing `builtin_collection_reference` at `(route, collection_id)` (owner-prefix cleanup), and
`owner_index_control` at `(route, account_id)`. The owned graph deletes references first, then these new directory records in child-before-parent order,
at most 100 exact keys per page. State labels are immutable released presentation metadata; supports retain
structural original/pin scopes without session/copy/assignment IDs, revisions, notes, timestamps or fact bodies.

The native `library_owner_index` service seeks one due `fact_source_head` by
`(owner_index_due_at, route, account_id)`. A fact write opens the next ten-minute UTC slot for an idle head.
Each committed page rechecks the current owner obligations under the head lock. Pending work resumes immediately
from the existing family, label, chronology, Continue or pin frontier. A stalled frontier waits for the next
slot. A transient failure records only `owner_index_failures` and the due time under the Work step retry policy.
A crash leaves a thirty-second lease. A replacement changes `owner_index_attempt`, so an old pin read
cannot settle the new claim. Every application checks the current account, partition and claim, including
after an immutable release checkout. The owned graph erases all scheduling fields with their existing head.

Automatic pages and their canonical Source handoff create no SDK rows. Explicit `library.ownerIndex` maintenance
still takes one fenced owner locator and wakes any successor on the native head. Its SDK input, output, errors
and earlier sweep history remain subject to shared-history custody. No discovery or detail GET creates progress.
Source coverage does not acknowledge identity publication, whole-query privacy, complete Library erasure or
shared-history erasure. The fixed ALL-Library epoch participant still must incorporate these exact structural
namespaces and concurrent first applies before canonical readiness.

The account-owned native rows below live on the owner's route unless stated otherwise. Account deletion has no
account-wide Library cascade. The registered default participant purges bounded local fact and owned-graph pages
from these applied tables, but it remains pending when an exact producer locator, remote disposition or custody
proof is missing. See [the terminal participant](erasure-participant.md) for the exact native roles
that still block acknowledgement.

The applied private `owner_write_counter` (`seq`), live/archive `owner_write_seq` and `entry_clear` registers are
also terminal inventory. The existing `entry_deleted` owned-graph phase drains archives and registers together in
indexed pages of at most 100 rows, preserving durable numeric phase identities. The worker deletes the counter
after dependent private facts; deleting entries and archives removes their embedded sequences. T fences their state writers immediately. This counter is neither an account
lifecycle generation nor a public activity total. Existing `fact_source_head` removal remains last after delete hooks.

Include each owner candidate/support directory and inverse, pin-set/sibling
support, private change positions and retained old/new/parent-range repairs, dependency registrations, bootstrap
frontiers/CAS controls, ordered prepared results, operational derived records/intents and identity first-apply/
OLD-removal/NEW-addition/fence/ACK custody. Native specifications must name each actual table/key and exact native
transactionId+component/job/epoch/version/scope and workflow/input/output locators, including all prior pages and
concurrent registrations. No invented table name or follow-only completion counts as whole-role coverage.
Fence every producer/apply at T; erase child work before parents and heads/counters after hooks cannot recreate them.
Core/DBOS intent artifacts belong to actual shared-history custody, not a Library JSON scan or extra intent store.
Missing native producer, redrive, reclamation or store-owner ACK proof stays pending; empty Library rows do not
establish shared payload erasure. Public complete A retains fixed membership/current disclosure; pending B cannot
complete from private facts. The [owner plan](../../../../docs/capabilities/library/owner-observations.md#shared-operational-identity-and-disclosure-producers)
owns the design. Record the exact native locators for every implemented store.

| Native data | Local disposition and dependencies |
| --- | --- |
| `collection`, `collection_member`, `collection_listing_history` | Ordinary record deletion retains the full in-place episode. The installed Library terminal participant uses owned-graph pages; saved Collections follow the terminal disposition above, including formerly-public local history after actual custody settles. Curated public-source disposition and remote listing locators still require their native owners. No whole-account acknowledgement follows from local cleanup. |
| `collection_reading_choice` | Owner-keyed pages erase remaining private marks during terminal cleanup. Physical occurrence deletion cascades to its mark. Transfer and public tombstone minimization clear it by exact member ID. A minimized tombstone also loses its destination. |
| [`reading_day`](../../../../docs/capabilities/library/reading-days.md) | The [owner probe](erasure-probe.sql) includes check-ins. [Erasure](erasure-owned-reading-day.sql) deletes up to 100 owner dates per page, then drains the source fence. Journal dates follow their sessions. |
| [`reading_match`](../../../../docs/capabilities/library/reading-matches.md) | Withdrawal removes the active listing and keeps its revision to reject delayed opt-ins. The owner erasure phase purges both active choices and revision records in pages of 100. |
| [`resource`, `resource_target`, `resource_head`](cost-personal.md#portable-resources) | Retirement preserves the draft in `retained_draft` and releases incoming lookup keys for its components. Resource IDs, revisions and allocated target IDs prevent reuse until owner erasure. The owner probe covers all three tables. Erasure deletes target keys then resources in pages of 100 and finally the generation. Organization records belong to the organization when a member leaves. |
| `entry`, `entry_deleted`, `copy`, `follow` | The worker removes live and archived entry episodes, copies and follows in bounded owner pages. Their shared receipts/events/work payloads and any foreign copies still require owner minimization and exact producer custody. |
| `progress_session`, `progress_unit`, `progress_change`, `progress_head` | The worker removes sessions, units and history before owner heads, including orphan heads. All pages use bounded owner or exact-session keys. |
| `personal_label`, `label_assignment` | The worker removes assignments before personal labels, including deleted assignments and inactive reservations. |
| `shelf_type_reservation`, `shelf_type_node`, `shelf_type_root`, `shelf_type_value`, `shelf_count`; `type_preparation_header`, `type_preparation_progress`, `type_preparation_slot` | Fence preparation/publication; erase all staging, partial/orphan tries, zero-use values, pins and counters. Progress/slots precede headers/values; nodes/roots precede values. No whole-graph terminal worker supplies this ordering. |
| `builtin_collection_reference`, `builtin_state_reference_source`; candidate/support data | The worker removes current source references before their parents. Candidate/support representations with no applied table or locator are not treated as existing stores. Late repair and shared custody remain blockers. |
| `canonical_source_state`, `canonical_source_fact` | The shared local cleanup removes canonical facts/state in bounded pages for never-public erased graphs. It preserves public source evidence pending the actual Source and destination-disposition ports; it neither evaluates a private query at T nor certifies retained public output. |
| `collection_source_output`, `collection_source_output_head`, `collection_source_output_member`, `collection_source_output_publication`, `collection_retained_output` | Exact output locators are `(route,collection_id,generation)` and member suffix `subject_id`; selected and retained heads use `(route,collection_id)`. Terminal saved-view cleanup drains unselected generations and retains only proven active-PUBLIC A through the account-free native disposition above. Live native holds preserve their source authority; foreign receiving and shared-history disposition remain pending. |
| `subject_collection`, `subject_collection_version`, `subject_listing`, `subject_collection_source_fence` | These destination rows may be on other subject homes. The participant retains its source Collection and stays pending until actual destination withdrawal and late-first-apply custody are available; it does not scan remote routes. |
| `bulk_target`, `bulk_effect`, operation and selection locators | [Local target cleanup](erasure-owned-bulk-target.sql) covers owner-addressable targets. Account for every retained manifest, request, outcome and receipt. The terminal worker rechecks target-home receipts and seeks any remaining bulk effects by account under the placement fence. `pageBulkOutcomes` needs a known operation. Never search JSON or history for ownership. |
| `published_log` | The worker erases published and retracted snapshots and personal links/payload at T; no active log contribution is retained. A nullable source pointer is not terminal erasure. |
| Shared receipts/outbox/editorial/work artifacts and cleanup state | Producers record exact receipt/event/workflow/payload locators; each store owner minimizes actual private payload and acknowledges completion. Remove nonminimal staging/checkpoints only after dependent phases finish; keep minimal terminal completion independently of DBOS retention. Dispatch or age-based history deletion is insufficient. |
| `fact_source_head` | The worker removes the head LAST after local fact-source children; native fact-delete hooks can recreate it before then. Its existence is not candidate completeness or permission. |

Keep native phases bounded, indexed and child-first with durable receipts and cursors. Empty local reads
cannot prove completion across remote listing pairs. See [listing cleanup](listing-freshness-contract.md#bound-cleanup-and-delivery).

Entry state changes in `library.entry_state_change` are capped at 64 rows per account/subject across incarnations.
The account-leading subject/incarnation/revision index serves private pages; account-fact purge deletes those rows
with each subject. Crossing a record deadline leaves archived rows intact. The terminal probe
requires that no history rows remain before account erasure can acknowledge completion.

Library cleanup does not run broad SQL over shared stores. `core.receipt` can retain command request/response payloads; `core.outbox` must keep tombstone and projection events deliverable until durable custody is established; `core.consumer_checkpoint` is a shared stream position, not per-account state. `editorial.write_basis` and DBOS status/input/output/step/event/message histories follow their owners' retention and minimization rules. Existing age-based workflow history collection does not establish Library erasure. Exact event, receipt, workflow and payload locators, account-specific cleanup and some consumer-custody acknowledgements are still missing; do not delete shared stores by broad principal or JSON scans. No claim extends beyond the demonstrated native locators. Logs, caches, exports, replicas and backups remain explicit custody gaps.

Logs, caches, exports, replicas and backups have no complete Library-specific inventory or enforced account-erasure deadline. These are explicit custody gaps. A tombstone, `state = 'deleted'`, or exhaustion of Library-native rows does not support a blanket physical-erasure claim while those gaps remain. See the [Access deletion policy](../access/erasure-contract.md#account-deletion-policy) and [Access retention inventory](../access/retention-contract.md#retention-inventory) for the shared authority boundary and shared-store coverage; the detailed Library table/locator inventory remains here.

## Hosted reading checkpoints

Saving, clearing and restoring a checkpoint each create one command receipt (4007–4009) and
one `com.rezics.library.hosted-reading.changed.v1` event. Both retain the original owner and
authorization roles. The [receiving owner](hosted-reading-history.ts) checks the client, actor,
delegation and digest of the exact command before retiring its response. A restore binds the
consumed trash episode. The event retains the revision needed to verify a clear. A missing or
different original, an unexpected listener or a prior minimization with no receiving proof
keeps the copy pending. Rereading the current checkpoint cannot prove this history.

## Progress record receipts

[Session records](command-support.ts) guard the owner and every verified Access identity before receipt lookup.
A fresh `progress_session.start` or `progress_session.record` commits a [receipt locator](../command/docs/history.md)
(kind 4006 for start, 4005 for record) and a
`com.rezics.library.progress_session.updated.v1` locator at event sequence zero. The event has separate consumers
and also covers other session commands.

The Website uses the original response to confirm the current edit or retry its exact key. Progress history
and exports read native facts. No durable continuation requires this response after permanent account deletion T for
the [direct percent start or edit](progress-record-receipt.ts) below. Keep authorized replay through ordinary session
retirement. Neither a refused request nor a missing session releases this copy.

History must hold the original barrier and one account with exactly the owner, actor, principal and
acting-human roles. Lock the exact receipt and matching transaction's write basis in the same partition,
epoch and position. Require the registered Website client without delegation. Verify the committed digest
for that identity and command. A start has exactly the subject, optional version, mode, unit and null total,
with revision one and no amount. An edit has only the session ID, prior revision and exact decimal amount. The active
native result binds the same transaction and account, a session on its route, a subject and optional version.
Accept a single scalar `percent` value from 0 through 100 with at most two fractional digits and no total.

An addressed measure can return the same result. Leave addressed, multi-measure, clear, sparse, recovery,
other-unit, other-client and automated or delegated records pending. These facts identify the credential
and intent. They cannot prove physical interaction. Reassess before adding another consumer of the same
bare request. Minimize only this response and commit its proof atomically. An absent response cannot
establish a new proof.

The original response must identify the same session as the owner's single event. Minimize the event only
after the matching response has been minimized with a current receipt proof. Verify the exact position, epoch,
transaction, role union and effects checkpoint. An unknown consumer leaves the event pending.

## Ordered preparation expiry

The ten-minute [Members pass](members-preparation-work.ts) runs one ordered cleanup page
and walks the [queued ranges](members-preparation-idle.sql) with the same UTC cutoff.
The two ranges exclude ordered rows before limiting each seek to nine. Drain up to eight
queued headers per batch. The ninth marks continuation after the last handled key.
A queued residual revisits its own retired header on the next bounded turn. A failed
header remains indexed while later owners can proceed. Only the common cutoff survives
a restart. Locators, epochs, child keys and driver errors stay out of the SDK.

[Discovery](members-preparation-ordered-idle.sql) reads at most two live headers idle for at least 24 hours
and two retired headers. To reach later owners even if those accounts remain suspended, a second index
orders all ordered headers by an episode hash used only for scheduling. [Reversing the ten-minute tick
bits](members-preparation-expiry.ts) rotates the start across the index. Each aligned block of 2ⁿ ticks
visits every n-bit interval once. Two seeks of four keys each wrap at the end. Filter the first four keys
for due work **after** limiting the scan. One statement examines at most twelve header keys and probes
at most eight active partitions. Hash order establishes neither identity nor permission.

Release discovery before each native work-step transaction. The page shares one five-second deadline
across at most eight attempts at distinct episodes, with a share of the remaining time for each.
Core holds the current partition and active account. Lock the owner control, then
[lock and recheck](members-preparation-cleanup.sql) the exact mode, episode, observed epoch and native
expiry. A successful touch before expiry can defeat an old selection. Only the live-to-retired transition
decrements the shared count and clears the reader and lease. Already retired rows remain eligible.
Drain at most [100 keys](members-preparation-results-drain.sql) per transaction and
[delete the empty header](members-preparation-drain.sql). The four body statements cover the control,
retirement, drain and header check on each native attempt. A crash, failed attempt or partial drain leaves
the residual work indexed for the next tick. No fixed completion time follows from the idle deadline.
[Terminal disposal](erasure-participant.md#members-preparation) remains independent.
