# Shelf storage and projection

[Library](README.md)

Use the [read contract](shelf-contract.md) for HTTP behavior. A page must use the complete generation for the admitted owner.

## Storage

This is a storage plan, not an applied migration. Every private primary key begins with `(route, account_id)` and is checked
against the account route. No new private directory, holder hint or Library row lives on subject partitions.

- `library.entry` adds `activity_at timestamptz`, nullable `finished_at`, `type_id uuid`, `type_source_id uuid`,
  `type_source_partition integer`, `type_source_epoch integer`, `type_source_position bigint`, and immutable
  `incarnation_id uuid` (the creation transaction id). Existing `transaction_id` remains the last user command identity.
  Type metadata correction changes neither that identity nor revision/update/activity time. Required new columns become
  NOT NULL only after cutover/backfill. Full type text is not an entry index key.
- `progress_session.last_changed_at timestamptz` becomes NOT NULL after backfill.
- `progress_head(route, account_id, subject_id)` has nullable `last_changed_at` and `last_completed_at`. `ensure` creates
  and locks an empty head, even without any progress. Deleting an entry retains it.
- `shelf_count(route, account_id, generation_id, bucket, type_id)` has nonnegative integer `n`. The reserved nil UUID is the all-types
  rollup and the only Collection key; it is never allocated as a type. Buckets are the five states, `all`, `collections`.
  One entry in state s/type y contributes `(s,nil)`, `(s,y)`, `(all,nil)`, `(all,y)`. A Collection contributes
  `(collections,nil)`. Zero counts may remain. Dictionary identities remain even if counters are rebuilt or removed.

Twelve entry indexes: for each K in `activity_at`, `created_at`, `finished_at`, use `(route,account_id,K,subject_id)`,
plus state, plus type_id, plus both state/type_id before K. K is DESC and subject_id ASC; finished is DESC NULLS LAST.
Backward scans serve the reverse direction. `entry_type_source(type_source_id,route,account_id,subject_id)` seeks holders.
`progress_session_active(route,account_id,subject_id,last_changed_at DESC,session_id ASC) WHERE state='active'` serves
one active-session probe. `shelf_count_types(route,account_id,generation_id,type_id) WHERE bucket='all' AND type_id<>nil AND n>0`
excludes historical zero counts before pagination. Existing old-list indexes remain.

### Exact private dictionary

Only full CURIEs cross HTTP. A private `typeId` is stable, account-scoped, one-to-one,
immutable, non-reused and not authority. An unknown, foreign or stale full value is `400 invalid_argument`; a retained
known zero-count value is valid and yields an empty page / zero shown counts. Lookup never allocates on reads.

All text is exact ASCII, without Unicode, case, prefix or IRI normalization. There is no per-identifier limit. The
release-wide 4 MiB validation bound is not a 256-character limit. Persist every byte in unindexed TOAST-able text.
Each of these tables is account-scoped with route checks and scoped foreign keys.

| Relation | Keys and values |
| --- | --- |
| `shelf_type_value` | PK `(route,account_id,type_id)`, unindexed full text, stored byte length and JSON-encoded byte length. Full text has no index, including expression/unique indexes. |
| `shelf_type_root` | PK `(route,account_id,digest)` with a fixed-size digest, immutable primary type_id and root node UUID. A digest is an accelerator, never proof of identity. |
| `shelf_type_node` | Unique `(route,account_id,parent_id,chunk bytea)` with chunk at most 256 ASCII bytes; scoped unique node UUID; nullable terminal type_id. A terminal and outgoing edges may coexist. |
| `shelf_type_reservation` | PK `(route,account_id,reservation_id)`, full input text, digest, progress node/offset, candidate UUID, account fence/generation. No full values in workflow inputs or results. |

`ShelfTypeKeys.lookup(client,route,accountId,fullType)` reads one digest root and compares its primary full value for
exact equality. A match returns its ID. A missing root returns null without allocation. A different value with the same
digest walks exact fixed-chunk edges from that root, then checks terminal/full equality. No collision bucket scan, digest
alias, raw-text B-tree key or prefix truncation is permitted. A value and its strict extension are distinct terminals.
Use a fixed digest (e.g. SHA-256) only to select the root; forced equal digests must preserve correctness.

`reserve(write,fullType)` first follows the same path. A root miss atomically publishes the complete primary mapping
under the unique root; concurrent losers reread and compare. A collision reserves native text, then walks/inserts edges
root to leaf by unique point keys. `continue(write,{reservationId})` stages at most 100 edges per maintenance transaction.
Shared staged nodes may exist without a terminal. Publish the final terminal and complete value mapping atomically;
never expose a half identity. Concurrent same-value attempts converge through root/terminal uniqueness, not a scan.
A candidate UUID conflict retries with a fresh non-nil UUID, with bounded attempts per continuation, never aliases or a
permanent length failure. Published mappings and root/terminal identities remain when counts reach zero. Reads encountering
unfinished reservations see no known value yet; writers finish resolution before entry/counter mutation. Revalidate the
account fence and source binding before publishing or using staged results. Observation objects with full values remain inside a native step; save a reservation reference before a step returns.
Workflow arguments/results contain only
bounded UUIDs, offsets and canonical decimal position strings; large input and source values stay in native reservations.

Usual digest hit/miss touches constant indexed rows/statements plus O(input bytes) hashing, comparison and storage.
Forced collisions touch O(ceil(input bytes / 256)) point edges, independent of the number of unrelated identities.
Lookup may walk those edges in the read snapshot; allocation uses bounded resumable transactions. Eventual completion of
long valid values is required, including across retries. Input-size work is separate from database-population growth.

Library owns dictionary lookup, staging and the [terminal participant](erasure-participant.md). Erase
values, roots, nodes, reservations, counts, heads and source metadata in bounded child-before-parent batches.
Fence stale workers against recreation. Account purge requires completion across participants and shared stores.
Only account deletion ends the namespace. Ordinary entry or type deletion retains identities and keys.

## Helpers and call points

`ShelfWrite` carries the real command client, route and account id. `ShelfHeads.ensure` runs before the entry statement:
one no-op upsert locks the head and returns both nullable timestamps. `ProgressActivity.touch` runs after a successful
session statement: first upsert/lock the head with GREATEST(old,T), also completion when appropriate; then a NEW statement
raises the existing entry's activity/finish maxima. The second statement sees an entry committed while the first waited.
It never inserts an entry. The head lock serializes entry/progress writes; session lock precedes head then entry then
sorted counter keys. The all-types `all` counter locks first. Negative counters abort.

Entry create resolves source and exact private identity before the command, outside receipt input; it records source
stamp and immutable creation identity. Under the head lock, activity is max(T,head change), finish is max(head completion,
T when completed). State changes retain type/source, raise activity and raise finish only on entering completed. Counter
transition runs only for changed placement. Delete removes entry/counters, retaining sessions/head/dictionary. Every
session start/record/complete/abandon raises its own last_changed_at with max(old,T), then touches head/entry. Complete
also raises completion/finish. An accepted no-net-effect record counts; a CAS miss throws before touch, rollback restores
all state, and receipt replay skips the body. No `now()` or `Date.now()` supplies domain time.

`ShelfReadDependencies` supplies actual pool, resolved Access, existing tokens, KernelClock, separately injectable
page/summary/facet readers, exact type lookup and async codec. `admitShelfRead` takes pool/access/clock plus actor/deadline,
checks progress scope and calls real `admitGroup({pool,access:()=>access,actor,group:'reading_progress',
clientAction:'progress_session:list',deadline,clock})`. The existing route admits `personal_library` once. No stub returns
successful invented data. Concrete implementations import contract types; the final wiring owner alone replaces stubs.

## Queries

One fenced, owner-admitted `REPEATABLE READ READ ONLY` snapshot covers source-independent dictionary resolution, partition
epoch, page/summary/facet work and cursor validation. A public type must resolve BEFORE cursor decode. SQL and binding
receive the same normalized `ShelfQuery`, distinct from public `ShelfListQuery.type`. Retained known-zero filters still
resolve to their original private ID. FULL retains existing authorized bounded subject enrichment.

All SQL is in its own typed `.sql` file. `ShelfDateReader` supplies candidates, `ShelfActiveReader` supplies the independent session batch and the dispatcher
returns the complete `ShelfPageReader` result. Six page adapters (three date keys × two directions) each select four fixed
state/type-id predicate statements; no generated SQL strings and no optional-filter OR. Each branch has LIMIT, producing
at most O(limit) candidates. A bounded merge sort over branch results is allowed; a population scan/sort is not.
DESC seeks K < boundary or equal K with subject_id > boundary; ASC mirrors both. Finished dates include the null group
last in DESC, first in ASC; within it seek by subject id. Compare exact stored timestamp text cast to timestamptz,
never JavaScript Date. One separate active-session statement probes the partial index once per emitted entry and returns
the BASIC fields and the private accepted pin for ordered shelves. Keep pins separate from response rows. After
releasing the owner transaction, load retained definitions in discovery batches before the final admission and
partition check. Revalidate the complete ordered page after FULL facts and again after viewer facts. Each recheck
repeats authorization, owner reads and final admission. Reuse only this request's original presentation for the
same session ID and pin. Reject changed pins, sessions, row values, order, lookahead or score question and preserve
the original cursor. Summary uses at most thirteen exact counter keys, never COUNT of entries, sessions or members.

Facet discovery first reads at most limit+1 positive private keys, counts and stored encoded lengths. It then chooses the
emittable prefix and fetches ONLY those full values, by primary key. The serialized response (including escaped values,
counts, envelope and next token) has an 8 MiB budget, large enough for any one valid release-bounded identifier. Reserve
space for the maximum token/envelope before choosing the prefix. A page may be shorter than its row limit. If more remain,
next seeks strictly after the last EMITTED UUID, never after an unreturned discovery row. No empty page with next and no
truncation. Discovery cannot eagerly transfer a hundred huge values before applying the budget. Store full and encoded
lengths when allocating; emitting a full release-bounded value always makes progress. Cursor tokens carry only UUIDs.

## Type projection

`subject.revised` identity events enqueue `library.shelfTypeSync` by subject/revision; merge events by old/survivor.
Payloads are invalidation hints, never authoritative type/redirect truth. `observeShelfType` obtains the current owner,
opens one RR client at that authoritative source partition and calls `readPartition` AND semantic `readItemTypes` on that
SAME client. Capture `{partition,epoch,position}` with the type and current merge binding from that snapshot.
`ShelfSourceSnapshot.binding` remains stamped even when a merged/invisible source has no visible type observation. Position
is bigint throughout native comparisons/storage; only JSON/DBOS boundaries use canonical decimal strings restored to
bigint before comparison. Moved/fenced source ownership uses normal partition retry/routing, not a successful miss.

Resolve/check the merge in that same source snapshot, following only ONE hop. A source switch observes survivor data
separately in an RR snapshot at its own owner; never label survivor data with the old source's stamp. If the survivor has
also moved/merged, revalidate the binding through a later bounded retry rather than recursively following a chain in one
step. An invisible source keeps the last known type; an event without a type cannot invent one.

Each entry stores current source id/stamp, immutable incarnation id and last user transaction id. Within the SAME source
partition compare `(epoch,position)` monotonically; never compare positions from different partitions. Source switches
require expected current source/incarnation/transaction/stamp equality, a non-older observation of that same current
source binding, and a revalidated one-hop redirect with a separately observed survivor stamp. An old snapshot paused before apply cannot replace a newer applied stamp, even when event
workflow IDs differ. A false CAS triggers a bounded retry rereading current entry AND source binding/truth, not reuse of
an old snapshot against a new expectation. A same-source older/equal stamp is a no-op; equal stamps may repair a proved
inconsistent value only under exact expected-version CAS. Metadata correction updates private type/source/stamp and
counter deltas atomically, without entry revision, transaction/update/activity time changes or entry.updated emission.

Sweep all existing partitions in bounded visits, then holder pages through `entry_type_source`, ordered by the FULL
unique `(route,accountId,subjectId)` tuple. An account may retain several merged-away entries following one source; do
not drop its unreturned tail at a page boundary. Each candidate uses the expected-version CAS and counter transition.
A step has O(page size) statements when doing per-account transitions. Total cost includes existing-partition visits as
well as holders; no private directory/hint is added at the subject. Resume/retry revalidates source binding and stamp.

`library_shelf_type_verify` listens to existing entry.updated CloudEvents. Key `library.shelfTypeVerify` by immutable
`event.id` (`shelfTypeVerifyWorkflowId(eventId)`), not (account,subject). Read the CURRENT entry and observe its
incarnation/transaction/source/stamp, even when revision is no longer one; use bounded CAS/retry as above. Old work must
not overwrite a recreated entry or newer stamp. A later state change/recreation has another event id and can verify anew.
No event schema change is needed to access CloudEvent.id. Verification never emits an entry.updated loop.

## Backfill and generation swap

Backfill session change time from the latest stored start, completion or change. Rebuild heads, activity,
finish, exact type IDs, source stamps and counters in bounded keyset batches. Keep unknown abandon times unknown.
Stage long identities separately.

The [maintenance runner](shelf-maintenance-ops-contract.md) fences writers, projection and seeding across
account batches and the final generation swap. Check continuation, fence and generation identity on each
idempotent retry. Never expose a partial generation or scan an account in one transaction.

## Installed native writer ports

`createShelfTypeKeys()` is exported by `shelf-type-keys.ts` (also its default export) and the installed contract module.
Lookup is read-only. Allocation is admitted only through the producer's private same-command preparation closure;
caller-constructed evidence cannot open it. `createTypePreparationPorts` and `createTypePreparationContinuation` provide
the public closed helper declarations. The native maintenance runner composes the same dictionary core using its
private WeakMap page and reloaded same-transaction run/build guard; no boolean fallback exists.

`createShelfCounters()` is exported by `shelf-counters.ts` (also its default export) and the installed contract module.
Entry creation/state/deletion/restoration and active Collection creation/deletion/restoration call these ports in the real command.
The shared maintenance `enterShelfWrite` holds account share and the maintained generation gate before the
`shelf_writer_owner` counter serialization point and native placement rows. Only the shared gate owns readiness,
epoch and active generation. Empty initialization publishes the exact nil generation; existing entry/Collection/session history records a
pending initial-backfill intent and defers all deltas until the separate maintenance runner publishes completeness.
Each counter statement targets only the locked active generation and rolls back on missing negative, negative result,
bigint overflow or values outside the response's safe integer range. Accepted profile states outside the five shelf
tabs still contribute to both all-entry rollups; their stored state and profile pin are preserved.
