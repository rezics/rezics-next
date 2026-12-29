# Deletion, restoration and private copies

[Library](README.md)

Check which record a command changes, what remains independently retained and whether exact Undo is still available. Terminal account erasure overrides ordinary recovery.

## Deletion and restoration

Follow [shared deletion](../../../../docs/capabilities/accounts/deletion.md). Account erasure starts at T independently of
ordinary Undo. Entry Undo and Collection restoration need exact original meaning and current authority.
For local versus shared cleanup see [terminal participation](erasure-participant.md) and
[retention](retention.md). There is no general Library legal-hold route or release authority here.
Saved dynamic rules follow the same terminal minimization policy.

Delete commits a tombstone at kernel command time `deletedAt`; `restoreUntil = deletedAt + 30 * 24 hours` in UTC.
An authorized undo is allowed only while kernel time is strictly less than `restoreUntil`: day 29 succeeds, the
exact day-30 boundary fails even if purge has not run. Client clocks, workflow start times, receipt times and a
legal hold never extend that interval. The ordinary delete route never physically purges payload. No early-purge
route or parameter is currently exposed. If one is added, it must require a separate explicit platform purge
permission on the exact target; ordinary owner/delete authority is insufficient. That permission/action binding is
missing, so existing delete routes must not be reinterpreted as early purge.

Takedown is a disclosure hold, not a delete: withhold the least covered field or the record when a smaller
withholding does not satisfy the notice, retain other fields as allowed, and do not schedule purge solely because of
the notice. A legal-order purge is a distinct platform-authorized operation. The shared policy also says legal holds
suspend automatic purge without restoring disclosure or extending an ordinary record's undo deadline; first-public
Library does not implement that hold workflow.

For the rows below, entry, copy, label, assignment and published-log writes require the current owning account and
their operation scope (`library_entry:delete`, `copy:delete`, `library_entry:update`, or `published_log:delete` as
applicable). Collection and member writes require the curator's current Collection resource permission
(`collection:delete` or `collection:update`). Each command binds the actor, action, stable target identity, canonical
input and applicable target revision or generation; member restoration also checks the saved occurrence identity
and current Collection order/capacity. Current account, scope and resource authority are checked before receipt
lookup. An authorized same-key replay has one effect; current authority missing on replay conceals retained payload.
A stale revision or changed identity conflicts without overwriting a newer fact.

| Record and mutation | Concealment, references and Undo | Native behavior and limits | Purge requirement |
| --- | --- | --- | --- |
| Exclusive `entry` / `DELETE /v1/libraryEntries/:subjectId?revision=…` | The owner account hides the state fact immediately from all ordinary views. A permitted reference is only stable identity and deleted state. Undo restores the same owner/subject incarnation, exact state and accepted profile pin with a newer CAS revision. Copies, sessions, labels, follows and curated occurrences survive independently. | Native clear retains the complete snapshot under its actual command transaction. HTTP Undo restores it only into an empty slot before the original deadline; current owner admission precedes receipt replay. Automatic due delivery remains separate. | The skeleton identifies one person's reading state, so erase the entire private fact/incarnation and profile pin. |
| Holding `copy` / `DELETE /v1/copies/:copyId` | The owner account hides the holding and its private purchase answer, location, source, note and dates immediately. A permitted reference is only its stable identity and deleted state. Undo preserves copy ID, values and pins with a newer revision; it does not mint another copy. | [`entry-store-copy-delete.sql`](entry-store-copy-delete.sql) marks the matching revision with a deletion ID and 720-hour deadline. [Restore](personal-routes.ts) requires the exact deletion and revision. Reject expired, stale or occupied slots. | The owner/subject holding is personal; erase the whole row and its private fields/pins, leaving no account-to-subject skeleton. |
| Curated `collection_member` / member DELETE | The authorized curator hides that occurrence, note and count/multiplicity contribution immediately, preserving duplicate siblings. A permitted public reference is only occurrence identity and deleted state; private occurrence existence stays concealed. Undo uses the same member ID, target, note and original placement only if current Collection order/capacity permits it. | [Member removal](collection-store-collection-member-delete.sql) updates the parent once, saves the old order key and marks each selected occurrence with its deletion ID, parent revision and 720-hour deadline. [Restore](collection-routes.ts) checks the deletion and revision. | Minimize a public occurrence to its safe occurrence/parent/subject tombstone; erase a private occurrence whose skeleton is personal. The visible member count/multiplicity changes at hide, never again at purge. |
| `collection` / Collection DELETE with revision | The curator or currently authorized Collection editor hides metadata, members and every derived disclosure immediately. A permitted public reference is only Collection identity, kind and deleted state; a private Collection remains indistinguishable from an unknown ID. Undo preserves Collection ID, visibility, ordered occurrences, notes and pins, advances Collection revision/order basis, and never revives an independently deleted child. | The native DELETE now returns its committed deletion transaction ID and revision; `deletion_id` binds the immutable episode, and the authorized exact restore route consumes the existing native DAO. The original 720-hour deadline remains fixed. The default worker now removes never-public local graphs in bounded child-first pages. Public and previously-public graphs remain retained: no delivered native destination-disposition API proves that their source can be erased after withdrawal. Public pair/count withdrawal remains source-stamped through the existing listing workflow. | An ordinarily deleted public Collection is no longer an active public contribution. Erase title, description and personal attribution; retain only a safe structural tombstone and permitted relations/counts, including safe occurrence skeletons. Erase a private/unlisted Collection graph wholly, including previously-public personal remnants. |
| Label definition / label delete in the label contract | The owner hides the name and every assignment-derived fact immediately by current parent liveness/revision. A permitted reference exposes only allowed tombstone identity. Undo restores the same label ID/name and only still-valid assignments within the window, with a newer CAS revision. | `label-store.ts` provides native metadata CAS/delete/undo with original 720-hour deadlines and live-name uniqueness. Private point and catalogue reads now hold current account and active home admission through selection. Recreation uses a new ID and can conflict with historic undo. | Erase the whole private definition and its personal assignments through bounded exact-episode pages; keep no permanent named tombstone or live-cap charge. |
| Label assignment / unassign in the label contract | The owner hides only this assignment immediately. A permitted reference exposes only allowed identity and deleted state. Undo restores the same assignment identity only if its definition is live and current name/capacity constraints permit; it never revives an unrelated definition. | Same-row IDs/slots and `label-assignment-store.ts` provide reservation admission and deleted-parent reclaim. Mounted bounded pages re-admit after enrichment against the current account and the selected home epoch. Restore must reacquire live capacity; reclaimed children never auto-revive. | Erase the whole private assignment and its fact-index link; its owner/label/subject skeleton is personal. |
| `published_log` / `DELETE /v1/publishedLogs/:logId` | The owner retracts the public snapshot immediately using the current revision. A public reference exposes only `{id, deleted:true}`. Undo is bound to the exact deletion id and revision, preserves the original published values/times and note, and never recopies current session state. The original 720-hour deadline is fixed across retries and restores. | A retained in-place episode stores the deletion id, revision and deadline while keeping the original snapshot private for exact Undo. The registered Library worker discovers due episodes through the partition-leading due index and minimizes payload in place. Account terminal purge removes all remaining log rows in bounded pages. | At ordinary expiry, remove the owner, session, note, state and personal times; keep only the public log id and deleted marker. Account terminal erasure removes the row and cannot be reversed. Retraction advances fact visibility once; purge does not repeat the visibility decrement. |
| Session, units, change history, progress head / start, record, complete, abandon | The account owner reads these through existing progress commands/pages while the account is active. Completion and abandonment are factual transitions, not deletion. Entry deletion leaves them available to the owner and a session may continue to support a subject in Everything. Unit removal is an existing progress record with history. Addressed correction and final private retirement follow [occurrence correction](../../../../docs/capabilities/library/occurrence-correction.md); retired sessions are excluded by indexed live readers. There is no independent history-row Undo. | Retirement preserves private audit rows until account erasure; it does not use abandonment as deletion. Account deletion is terminal at T and must conceal the private graph; there is no account restore to reopen it. The registered account-private eraser exhausts bounded unit/history pages before each session, including retired occurrences; history remains unbounded in total. | Under account erasure, erase private units/history before sessions and heads. A removed progress unit follows existing correction history until account erasure; do not invent a separate history-row delete API. |
| Follow / follow, unfollow | The owner controls only their outgoing follow. Unfollow is a subscription state change, not deletion or a reason to remove another person's inbound preference. It has no deleted tombstone or undo operation. Account deletion is terminal and immediately ends the owner's access to outgoing state. | `follow-store-apply.sql` retains unfollowed rows; the account-private purge consumer for every state/reason is absent. | Erase every outgoing private follow state/reason and account-to-target relation; do not remove another account's inbound follow preference. |

## Retained independent copies

A copy is an independent owner-local identity, even when several holdings refer to the same edition.
`copy.deletion_id`, `deleted_at` and `restore_until` retain one exact deletion episode in that existing row;
`partition_no` is generated from its route. A fresh DELETE requires its numeric revision. Its exact native receipt
keeps the existing original Copy result; HTTP remains empty `204` and derives `Library-Copy-Deletion-Id` from that
receipt's transaction ID and `Library-Copy-Deletion-Revision` from its original revision plus one. An omitted guard
can only replay an already authorized old receipt. The closed `POST /v1/copies/:copyId:restore` body is
`{ deletionId, revision }`, using `copy:update` and `personal_library`, without a new role or scope. The shared
caller problem catalogue in `http/problem.ts` defines `copy_restore_stale`, `copy_restore_occupied` and
`copy_restore_expired`. Missing/foreign identities remain concealed. DTOs expose no retained state or accepted pin.

Delete advances the revision and live fact head once. The live read/list/raw-source SQL excludes retained rows.
Undo restores the same original subject, accepted pin, kind/status,
user values and creation/update times, with a higher revision and a fresh transaction ID. Current original and
terminal disclosure still apply, but an absent/retired current profile cannot reject the original accepted pinned
value. Exact authorized receipt replay precedes deferred source/profile failures and produces no new fact/receipt/event.
Native current admission and the owning account fence precede receipt lookup. Terminal account deletion cannot be undone.

`copy_retention_episode` enforces the original strict 720-hour deadline; equality is expired, and retries never renew
it. Live partial indexes lead with `(route, account_id)`; `copy_retention_due` leads with
`(partition_no, restore_until, route, copy_id)`. The existing all-state owner/created index remains authoritative for
`purgeAccountFactsPage(kind: 'copy')`, which erases both live and deleted holdings under the existing terminal barrier.
There are no copy children, a second ownership graph, retained payload table, or permanent private tombstone.

The single Library WorkModule installs `library.copyRetention` and its exact-episode durable consumer on the existing
maintenance queue. Its real ten-minute DBOS schedule starts a partition-major sweep. Discovery uses an indexed native
keyset, at most eight raw keys and 4096 serialized bytes. Each physical owning-partition transaction holds the current
native owner fence and rechecks exact copy/owner/episode/revision/original deadline against native time. Early, stale,
consumed and restored episodes do nothing. A segment performs at most eight discovery pages, then persists a deterministic
continuation with its original cutoff and raw-key cursor. SDK checkpoints/recovery provide committed progress; a crash
after physical commit safely replays to a no-op. Retained physical purge does not raise the live fact head again.

Disposition of all added state: the three episode columns, generated partition and four partial indexes disappear with
the owning copy row on ordinary due purge or earlier terminal cleanup. The existing `account-fact-purge.ts` / `account-fact-purge-copy.sql` source purger remains the
owning callsite; this adds no participant or acknowledgement. `fact_source_head` must still be erased last in complete
terminal orchestration. Shared copies include `core.receipt` results for create/update/delete/restore (original Copy
values, never pins), ID-only copy updated/deleted outbox envelopes and write basis, plus DBOS inputs/checkpoints for
partition, cutoff, exact due locators and boolean purge results. Locators for shared receipt/event/work copies and their
require their store owners’ disposition. [Owned graph cleanup](erasure-owned-graph.ts) covers local
rows. The [terminal participant](erasure-participant.md) must withhold completion until every shared
receipt, event, foreign copy and workflow locator is accounted for.
The complete copy row, including subject/owner references, all three profile pins, private values and episode metadata, is personal
in every state and is removed whole. Existing safe public Collection references contain no copy values.

Native acceptance covers independent identity, authorization, strict JSON/CAS, original pins/times, hidden-source replay,
strict expiry while parked, stale work after restore/redelete, rollback, commit-before-checkpoint recovery, the default
scheduler/queue and the terminal owner barrier. The growth fixture uses the shared capture and occurrence APIs at
64/512/4096 native unrelated live/deleted holdings and histories, including actual default worker/SDK work and bytes.

## Bounded automatic purge and shared authority gaps

For an ordinary record tombstone, personal/private payload is automatically due at `restoreUntil`, without a platform
action or a new user request. Terminal account deletion is the explicit first-scope exception: account-private Library
payload is due at T, with no 30-day wait or account restore lifecycle. Use existing shared command/effects, DBOS and
queue surfaces with owner-specific indexed page adapters. This does not request or depend on a generic deletion
engine, custody registry, lifecycle state machine or replacement of shared owner history. `work/retention.ts`
collects terminal DBOS history by age and does not erase Library records; `work.ts` registers listing effects and the pending terminal participant described below.

A native runnable intent must survive commit-before-enqueue. Source selection takes **1 <= P <= 100 indexed source
rows before later eligibility filters**, including retained/ineligible rows and lookahead candidates, or uses a
proven partial due/pending index ordered by `(dueAt, route, targetId, generation)`. Advance after the last examined
source key, including ineligible rows; retained, future-due or otherwise ineligible predecessors cannot starve later
due work. Retain separate parent and child cursors. Each writing page has
bounded bytes, at most 100 source rows/effects and a finite command deadline; effects, generation/phase/sequence,
checkpoint, receipt and continuation intent commit atomically. Workflow segments contain at most 100 pages. Crash
before commit retries; commit-before-enqueue/ack redelivery uses native receipts. No OFFSET, broad
account/principal/JSON/history scan, whole-account arrays/counts, default cascade or unbounded distinct-subject walk.
Existing maintenance session and history keyset readers are reusable surfaces, not a purge implementation. Prove
bounded actual rows, bytes, blocks and statements at the specified geometric populations; counting only changed rows
does not establish a bound.

Every destructive page rechecks the authoritative record tombstone or terminal account state/T and due time in its
writing transaction, including after a pause/retry. Ordinary record work also checks `restoreUntil` or an explicit
early-purge grant. Account-private cleanup is eligible immediately at T and needs no platform grant or synchronous
consumer wait. Shared hold support has its own authority. Exhaust session units and history before
their session and head, member rows
and acknowledged remote listing cleanup before Collection parents, and producer/reservation/dictionary references
before their parents.
Shared-policy skeletons retain only permitted identifier/type/relations/counts and tombstone; a private fact whose
skeleton identifies reading/ownership must be removed entirely. Completion requires indexed exhaustion and native
receipts, not an empty ordinary read, outbox checkpoint or DBOS success.

Missing production adapters and code paths (policy timing is settled by the shared contract):

- **Accounts and Library work:** terminal account deletion at T is the first-scope behavior. Accounts publishes
  `account-tombstoned.v1`; Library registers bounded partial fact cleanup with explicit pending graph evidence. Bind each page to the terminal account row and T under the
  authoritative account lock, and enqueue bounded cleanup durably without making account deletion wait. Do not add
  account restore, an account restore window, an account-generation counter or an account-restoration event.
  Ordinary owner writes must take the `shareAccount` barrier; purge work must not impersonate an active human or
  invent a `trustedAccount` bypass.
- **Kernel lifecycle/work and command owners:** use existing `shareAccount`, `runCommand`, `registerEffects`, event
  checkpoints, DBOS and queue registration. Library and other owners supply indexed page adapters and exact-locator
  minimization for their receipt/outbox/workflow payloads under existing shared retention protocols. No generic
  deletion-contract/checkpoint/page/registry engine or legal-hold authority is an implementation dependency.
- **Search/web/listing and subject-fact owners:** live generation/disclosure witnesses, active-only counters and
  bounded reverse pair cleanup/stamps covering every apply path. Existing listing freshness and shelf/bulk
  protocols are reused; missing shared subject-fact APIs remain explicit dependencies.
