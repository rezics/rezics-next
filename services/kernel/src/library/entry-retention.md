# Entry identity, clear and Undo

[Library](README.md)

Match the exact incarnation before accepting a revision. Keep the retained archive distinct from the live slot, independent logs and profile identity.

## Write fences

An optional `exactSubject: true` on `library_entry.put` binds the URL Subject ID to the command
receipt. The current readable profile must resolve to that same ID during admission. A redirect or
missing source returns `not_found` before a fresh write. Omission preserves ordinary alias resolution.
The [Web Edition review](../../../../apps/web/src/library/records.md#return-to-a-shared-edition) uses
this constraint when a reader confirms a selected publication.

A successful revisioned write to a historical NULL-incarnation entry stamps and returns its new
incarnation before storing the receipt; the exact caller body remains the digest. A fresh entry may add one
type-preparation create receipt and one no-effect revalidation receipt; only creation and entry emit events.
Session writes resolve accepted releases by their stored digest through Library's composed identity-disclosure
capability and validate against both original and current profiles. That no-effect revalidation may issue its one
`shelf_writer_owner` `ON CONFLICT DO NOTHING` initialization statement; it does not write an entry or deletion row.
Before a stale native delete guard is checked, owner sequencing also ensures the corresponding `progress_head` with its
`ON CONFLICT DO UPDATE` statement. Its exact rejected-command inventory is these two statements; the conflict rolls
back the transaction and no live entry or retained deletion row is written.

## Entry deletion identity and restoration

**Adopted requirements.** Keep `library.entry` as the live owner/subject slot with its existing primary key
`(route, account_id, subject_id)`. Each successful clear moves the complete typed persisted row into a separate
private `library.entry_deleted` row. Its primary key is `(route, account_id, deletion_id)`, and `deletion_id` is
the successful native delete command's `transactionId`. This is an opaque exact locator, not authority or a routed
subject/account ID: derive `route` and `account_id` from the authorized owner, never from the locator. Do not add a
live-slot foreign key or cascade, a subject uniqueness constraint, a generic trash/version-history engine, or an
archive union in ordinary reads. Every deletion occurrence remains independent; a refill creates a new live
incarnation and never changes retained rows.

The archive keeps the full pre-delete row: `route`, `account_id`, `subject_id`, `requested_subject_id`, `state`, the
source `revision`, `created_at`, `updated_at`, original `transaction_id`, `activity_at`, `finished_at`, `type_id`,
all `type_source_*` stamps, non-null `incarnation_id`, and the accepted `library_profile_pin` with its existing
`library.library_profile_pin_valid` validation and the existing pin nullability rules. The required snapshot also
retains the original `owner_write_seq`; the live state's sequence is archived unchanged, separately from clear's newly allocated register sequence.
The retained schema also has `deletion_id`,
`deleted_revision`, `deleted_at`, `restore_until`, and generated
`partition_no = route >> 4`. The due index is exactly
`(partition_no, restore_until, route, account_id, deletion_id)`. The source revision remains `r`, the deletion
revision is `r + 1`, and a successful restore inserts the saved values at `r + 2` with a fresh higher
`owner_write_seq`; reject deletion without mutation when `r > 2,147,483,644`. Restore inserts only into an empty
live slot and consumes only the selected deletion after
the insert succeeds. Occupancy or stale/expired state conflicts and leaves that archive row available. User dates,
pin, stored subject/alias and source stamps survive unchanged; lifecycle time, the restore transaction and ordering
metadata are new command facts. Undo does not copy the archive's old sequence into live state. Clear advances the
owner counter without adding a live tombstone. Its private `entry_clear` register competes in current canonical
state reduction; archive/deleted rows do not. Clear alone contributes neither live family support nor presence.
The register contains only `(route, account_id, subject_id)`, positive `owner_write_seq` and `transaction_id`, with
no live-slot/archive foreign key. Keep the latest register per original until terminal account erasure, including
after Undo payload expiry, because an older aliased state may still require suppression. Splits retain that original
ownership; set and Undo win with fresh order. Notes, labels, sessions, copies and occurrences retain their own facts.

`entry-clear-state.ts` supplies the shared sequence reducer for owner truth, filters and native state Source groups.
An unsequenced live value stays unproved; a winning clear needs no profile pin. State Source membership closes its
bounded canonical group before reducing, rather than accepting the first matching alias. All contributing originals
retain existing disclosure and Source/account/scoped currentness checks. Clear rows participate in the entry raw
family and native custody capture, while fixed-width presence reads continue to exclude them. Raw prefix limits
remain 100. Private generation coverage is versioned so older live-only generations cannot prove clear coverage. An unavailable or
mismatched historical release cannot be replaced by a current Subject type or shelf observation.

DELETE keeps status `204` and an empty body. Its minimal native command outcome supplies
`Library-Entry-Deletion-Id` and `Library-Entry-Deletion-Revision`; the latter is `r + 1`. Do not add an expiry
header unless its owner explicitly requires and documents it. A new
`POST /v1/libraryEntries/:subjectId:restore` has operation ID `library_entry.restore`, accepts only the closed
body `{ deletionId, revision }`, uses its own
`Idempotency-Key`, and returns the normal entry response. `revision` binds the deletion revision in the header.
Register it with `customMethod` as required by the [HTTP contract](../../docs/http.md#http-contract).
Restore uses the exact stored `subject_id` and current source-read eligibility; redirects affect eligibility only and
never rewrite `subject_id` or `requested_subject_id`. Reuse existing native scopes, gates and pin validation; add no
profile, permission or cache authority. Use the existing `library_entry:update` owner authority and `shareAccount`
barrier for restore; delete keeps `library_entry:delete`. The locator is not permission. Missing or foreign handles remain concealed; occupied,
stale or expired restores return `409`. A successful restore consumes exactly that archive row. An exact authorized
restore replay is acknowledgement of its committed result, never a second insert; a fresh key cannot restore a
consumed row. There is no unauthenticated receipt endpoint, latest-deletion search or trash list.

Current authorization and account fencing precede exact receipt lookup on delete, restore and replay. Remove the
ordinary live-row pre-read from DELETE admission so a same-key request can replay after refill or restore. An exact
authorized replay returns its original deletion ID/revision metadata without touching the current slot. A receipt
created by the pre-retention physical-delete path may still acknowledge `204` with an empty body, but cannot claim
archive metadata that was never written. DELETE receipts store only the descriptor needed for replay, not the deleted
entry or pin.
The retained-point lookup for undo is exact and owner-authorized; it is not a new public state reader. A missing
current profile does not prevent clearing or undoing the identical previously accepted pinned value, while a fresh
profiled value still requires current profile validation after receipt handling.

Take `shareAccount` in the command authorization path before receipt lookup for entry create, update, delete and
restore, so both fresh writes and authorized replay serialize with terminal account deletion. Due work selects at
most 100 raw archive keys before later eligibility filters and advances after the last examined key. The destructive
transaction rechecks the exact `(route, account_id, deletion_id)`, authoritative due time or terminal account time;
an absent or consumed deletion is a no-op. Purge removes only that retained snapshot, never a live row by subject,
and never applies a second live-counter decrement. Register it through existing shared durable work; do not add a
Library-local timer. Minimize actual Library receipt, event, outbox and workflow payloads at exact locators under
their shared owners' retention protocols. Open shared-store and external inventory gaps remain explicit; no broader
physical-erasure claim follows from empty Library tables.

Native worker fixtures compose Access and Library through the ordinary profile Kernel before registering
the full `libraryWorkModule`. It passes the same Pool, supplied domain clock and matching base64url
`KERNEL_ROUTE_KEY`; crash children preserve their executor and clock-file identity, remove their SIGTERM listener, and
settle the work runtime, client and Pool on startup failure or graceful shutdown.

Profile worker fixtures use `workerTestEnv` with deterministic workflow-reference keys and the Kernel's
dedicated receipt ring, overriding ambient route/reference/receipt credentials while preserving `DATABASE_URL`;
fixture actors are authenticated after provisioning and home catch-up so their five-minute identity is current at
first native admission, and plain Bun children install `installNativeHistoryPreload()` before Kernel/work composition.

For replacement-safe fresh writes, expose opaque `incarnationId` in entry reads and write results. A revisioned PUT
body and DELETE query carry `incarnationId` alongside `revision`; the spelling is consistent across both requests.
A fresh revisioned mutation on a current non-null incarnation requires its exact guard, immediately for both
new fills and actually stamped rows. A missing or mismatched guard returns 409 without effects even when a
replacement has the same numeric revision. A create without `revision` remains valid and allocates a real non-null
incarnation through the existing `newId` allocator; updates preserve their incarnation. Parsers keep the field
optional solely to authorize and find an exact historical receipt. Omitting the field retains the original
canonical request-input digest. Current native authority and owner fencing precede receipt replay; a receipt miss
then locks the exact live primary key and checks revision and incarnation before any business write.

A current legacy NULL row remains pre-cutover and keeps its existing omitted-guard compatibility; a supplied
mismatch never bypasses it. A real row lock serializes fresh commands with stamping, updates and replacement.
No owner/global readiness marker, feature flag, receipt rewrite or historical-input exemption supplies cutover
evidence. The bounded default repair below examines at most 100 raw live primary keys per page before
null/pending filters, with CAS on observed revision, transaction identity and `incarnation_id IS NULL`, preserving
values, revision, pins and timestamps. GET never stamps. This API slice does not certify all historical NULL rows
or retained-profile readiness as migrated.

**Current implementation.** Native fills expose and persist incarnation identity. Revisioned PUT and retained
DELETE enforce the locked current-row guard after authorized receipt lookup. DELETE atomically retains the complete
row with its original sequence and returns exact receipt metadata; Undo restores its identity and values with a new
owner sequence. Pre-retention physical-delete receipts still return empty 204 without invented headers. Automatic
purge, terminal account full-graph cleanup and shared evidence minimization remain separate lifecycle work; this
fresh-write guard slice makes no completion claim for them. First-public Library legal holds remain deferred.

**Native incarnation repair.** `entry-incarnation-cutover.ts` exports the private
`cutoverEntryIncarnationsPage({pool,clock?},{partition,after,limit})`. A partition is 0–4095 and a raw page limit is
1–100. The optional internal `client` dependency reuses the worker's existing DBOS client. Discovery checks the
current native partition and materializes at most the requested number of live primary keys in
`(route,account_id,subject_id)` order, including non-null and subsequently ineligible rows. No NULL-only index,
global count or owner enumeration is required. A full page resumes after its last raw key; an underfull page ends
that partition's snapshot traversal. Progress contains only versioned routing/key coordinates, never entry payload,
revision, transaction provenance, MVCC version, pin or user chronology, and the complete page result is below 4 KiB.
The raw seek and exact source lock live in `entry-incarnation-cutover-page.sql` and
`entry-incarnation-cutover-lock.sql`, executed through their native Reylo adapters.

The source checkout is released before separately entering Core `runOperationalTransaction` in `work-step` mode
for each legacy candidate. Current partition and account fences precede an exact PK/revision/transaction/NULL lock.
The captured transient `xmin` additionally rejects any intervening row change without copying its values. Only
after that lock succeeds does `newId(route)` allocate the opaque identity, applied through the existing
`entry-legacy-incarnation-stamp.sql`. The update changes only `incarnation_id`; native source hooks remain enabled.
It allocates no user sequence, receipt, command transaction identity, event or profile stamp. Non-null identities
stay byte-equal. Account T, absent custody and unavailable partitions remain pending under their existing owners;
repair supplies neither account revival nor a cleanup acknowledgement. An exact-source CAS loser is pending too.

The single default `libraryWorkModule` registers `library.entryIncarnationCutover.every-10-minutes` on the existing
maintenance queue, with UTC cron and no automatic backfill. Each segment performs at most 100 bounded page steps;
an unfinished routing frontier continues with deterministic root/sequence workflow IDs in existing DBOS history.
Native commit before checkpoint is replay-safe. Every new scheduled sweep starts at partition zero rather than a
permanent highwater, so moved/fenced partitions, CAS losers and behind-frontier changes can be recovered. This is
technical identity repair, not owner-sequence, profile, canonical-index or full Library readiness. New native fills
already allocate non-null IDs and updates preserve them; fresh-request guard enforcement uses the locked current
row as described above. Owner GET reads expose the actual stored guard and never stamp it.

Existing first-scope concealment, Everything support from other live facts, the 18 legacy outcome pairs, and
public/private policy stay unchanged.

A deleted fact or curated member must immediately disappear from **all** ordinary point/pages, entries, state Collections,
Everything and Continue, Search, ItemList exports, sitemap discovery/output, public membership pairs/counts and any
existing feed. Personal facts have no independent public projection. Everything keeps a subject only while another
live state, label, session or holding fact supports it; entry removal is not full erasure. Collection deletion hides
all descendants through the parent even while cleanup is queued. Export/search/web adapters must recheck source
liveness rather than trust cached positives. Deferred feeds are not new launch surfaces. Saved Collection rules
require the shared Source's current live-fact authority before their execution boundary can become available.

Only the currently authorized owner or an explicitly authorized deletion-state reader can read retained payload
for undo; ordinary owner reads also conceal it. References return at most `{id, kind, state: 'deleted'}` where the
viewer may know that identity. They never include deleted title, note, state value, label name, pins or private
fields, nor reveal a private record's existence to strangers. Unknown and hidden identities share not-found.
The shared policy's legal-hold rule does not add a first-public Library hold mechanism. Retained public reads still
apply the viewer-native `subject:read`, Collection authority and platform gates to each emitted subject.

Every delete, restore and replay checks current account state/scopes, resource authority and applicable gate
**before receipt lookup**; a cached success cannot authorize a revoked, suspended, other-account or anonymous caller.
Every ordinary page rechecks current source liveness and viewer authority. Reuse `command-support.ts`/`runCommand`,
`shareAccount` and existing Collection Access checks, not a fake positive Access or the active-only `trustedAccount`
runner as an invented account restore path. Bind the receipt to owner, target stable identity/incarnation, action,
expected record revision or generation when one exists, and canonical input. Authorized
same-key replay has one effect; stale CAS fails without mutation. Missing current authority conceals payload even
on replay. Retained deletion metadata must be reachable without the ordinary live-row pre-read.

Every new owner write must also pass `shareAccount` in its command transaction, serialized against the terminal account
barrier. After T, the barrier rejects new owner writes. Account cleanup runs as durable system work bound to the
deleted account and T; it does not impersonate an active human or invoke an active-only trusted-account command.

Undo checks uniqueness and CAS atomically. An entry replacement at the same owner/subject key, occupied member
ordinal after reorder, recreated label name, Collection integer-capacity exhaustion, or live assignment cap (32) returns conflict
without overwriting newer facts, repositioning silently or allocating another identity. It may be retried with a
fresh key/revision after the conflict is explicitly resolved within the window. Tombstones do not count as live
capacity; restore must reacquire capacity. Profile absence blocks only NEW profiled values: clearing and deletion
remain allowed, and undo of the identical old pinned fact uses its stored accepted release, not today's profile.
It grants no authority to introduce new values under a missing profile.

Cursors remain live across pages, not cross-page snapshots. Recheck source deletion/generation on every page and
invalidate changed ordered bases using the shared cursor protocol; old cursors or delayed positive observations
cannot resurrect deleted values or overwrite a restored newer generation. After account deletion, late positive
consumer deliveries must also recheck terminal account state so they cannot recreate private facts.
[Projection freshness](discovery.md#projection-freshness) needs source stamps, zero tombstones and
reverse cleanup. An asynchronous zero alone cannot provide immediate public count concealment.
