# Delete an account and confirm completion

Compare the [recorded status](erasure-status-read.ts) with the [participant work](erasure-dispatch.ts). Resolve
blocked or late items before trusting a terminal outcome.

## Deletion

Access follows the [platform deletion policy](../../../../docs/capabilities/accounts/deletion.md). It owns no user-authored content,
so nothing in Access is soft-deleted in that policy's sense; its records describe identity and authority
([schema](../../db/access/schema.sql)).

- **Records.** Person deletion, automated-account deletion by its operator's manager and organization close all
  cross the terminal account barrier in [lifecycle.ts](lifecycle.ts) and [lifecycle-fence.sql](lifecycle-fence.sql).
  Grant and role-grant revocation and membership removal change authority rather than delete a user-owned record
  under the policy, even where SQL physically removes a row ([grant-revoke.sql](grant-revoke.sql),
  [role-grant-mutate.sql](role-grant-mutate.sql), [lifecycle-membership.sql](lifecycle-membership.sql) and
  [`close_membership_authority` in the schema](../../db/access/schema.sql)). A new grant or membership restores
  authority, subject to current authorization ([grant-commands.ts](grant-commands.ts), [grant-create.sql](grant-create.sql),
  [role-grant-mutate.sql](role-grant-mutate.sql), [lifecycle-member-insert.sql](lifecycle-member-insert.sql) and
  [lifecycle.ts](lifecycle.ts)). A former handle redirects for 30 days: `HANDLE_REDIRECT_TTL_MS` in
  [lifecycle.ts](lifecycle.ts) sets the forwarding deadline. [Public lookup](public-identity.ts) stops forwarding
  at that deadline. The former spelling stays reserved to its holder.
- **Restore.** There is no restore after the barrier: [lifecycle.ts](lifecycle.ts) requires an active account for
  tombstone, and [lifecycle-fence.sql](lifecycle-fence.sql) makes it deleted and fenced. As
  [Account deletion policy](#account-deletion-policy) states, fresh confirmation before the barrier replaces the
  policy's restore window for accounts. Account erasure starts at T and does not wait for any window. Access starts
  purging identity fields at that barrier; unresolved stores and deadlines remain in
  [Known retention gaps](retention-contract.md#known-retention-gaps).
- **Minimal purge.** [lifecycle-fence.sql](lifecycle-fence.sql) clears the identity/profile group and retains the
  account skeleton plus the residual fields listed in the [retention inventory](retention-contract.md#retention-inventory), rather
  than deleting the account row. The public skeleton is `{ id, state, kind }` under
  [Account deletion policy](#account-deletion-policy); [account-data.ts](account-data.ts) and
  [public-identity-page.sql](public-identity-page.sql) withhold the former identity, with the extra null/false
  projection fields recorded in [Known retention gaps](retention-contract.md#known-retention-gaps). Clearing personal fields while
  retaining the skeleton is the policy's minimal purge; it does not settle the residual retention gaps.
- **Purge bounds.** The barrier statement clears a constant number of fields in one account row
  ([lifecycle-fence.sql](lifecycle-fence.sql)). Owners purge in idempotent bounded steps.
  [Organization close](accounts-contract.md#close-an-organization) records each release list and schedules
  the next page when the checkpoint advances. See [Known retention gaps](retention-contract.md#known-retention-gaps)
  for outstanding retention and deadline items.

## Account deletion policy

Before deletion, explain the consequences and require fresh confirmation. Compare the current handle after NFC
normalization and case folding. Accounts without a handle skip that field. Deletion becomes permanent at the
barrier. Expiry limits only the authority to continue cleanup. Governance can renew that authority while the
account stays deleted. [Deletion](../../../../docs/capabilities/accounts/deletion.md#account-erasure) defines the participants and
completion conditions.

There is no self-serve export at launch. Before or after deletion, a person may request a copy of their data through
the platform's privacy contact. The deletion confirmation names that channel. Self-serve export is a later feature
of each data owner. The confirmation also describes the terminal barrier, retained contributions and attribution,
operator/ownership consequences, and lists every owned OAuth client. Owned OAuth clients are deleted with the
account through the [Auth schema](../../../auth/db/schema.sql)'s `auth_client_userId_fkey` cascade; this ends other
people's grants to those clients as well. [Retention gaps](retention-contract.md#known-retention-gaps) and [Auth gaps](../../../auth/erasure.md#what-can-still-block-erasure)
still require evidence before claiming completion.

A deleted account's public identity is `{ id, state, kind }` only. Contribution attribution on retained public
posts, Collections and follows is `{ displayName: 'Deleted account' }` or `{ displayName: 'Deleted organization' }`
with no account id (`contributionAttribution()`). Readers see “Deleted account” or
“Deleted organization”, never the old name, handle or profile, and never a person-or-automated label. The HTTP ID
form of the public identity tombstone remains a separate surface from contribution attribution. Posts and reviews
remain subject to [Content's erasure rules](../content/discussions-contract.md#subject-threads), and catalogue history to
[Semantic's history rules](../semantic/README.md). Where those documents do not state an account-deletion retention
rule, the owner decides; account deletion does not invent a content or catalogue erasure cascade.

Deleting an account purges all of its private Library data and its private, unlisted and deleted Collections.
Active public Collections stay, with their current notes, as frozen, de-identified contributions. Published reading
logs are erased. No replacement curator is appointed. Authority ends at the deletion barrier; the Library's tombstone
consumer cleans up asynchronously.
The [Library README](../library/README.md) documents the mechanism and the Library's own consumer. The deletion
confirmation states exactly what is erased and what stays as de-identified public contributions, next to the
privacy contact.

Statutory erasure requests are separate from product deletion. A missing export, a last-owner dispute, a suspension
or a pending bot handoff never delays the legal response. Product eligibility and cleanup authority are not the
privacy contact's response clock.

## Erasure consumers

### Shared-history acknowledgement

Accounts owns the shared-history participant that minimizes command receipts and outbox events and removes durable
work. Its final acknowledgement occurs only after every sealed locator page across all 4,096 partitions is covered,
all applicable artifacts are minimized or removed, and registered locator effects have completed under the
coordinator's open locator-work rule. It reports `erased` if any artifact ever applied; `none` is valid only after
complete sealed coverage and proof that zero artifacts applied. Missing coverage, pending effects, an incomplete
page or failed removal keeps acknowledgement pending and erasure incomplete; none is never inferred from an empty
page or a missing DBOS row. The native gate in `acknowledgeErasure` rejects shared-history acknowledgement without matching complete coverage, registry and committed Auth copies proof. Local Access acknowledgement is that command; pending shared-history custody stays a distinct participant until its sealed locator coverage is complete. The aggregate remains pending for any unproven producer or external custody requirement.

Live-copy discovery seal and inventory minimize bind Work and History on the actual Pool through [`erasure-operational-client.ts`](erasure-operational-client.ts) before any operational evaluation, then probe `access.live_copy_domain` against `core.partition` node, epoch and write state. Missing lineage throws `LiveCopyPendingError` (`Live copy domain requires native lineage reconciliation before activation`) and does not activate the home. Epoch rotation without that admission is refused; native fixtures fence `write_state` when they need a temporarily unavailable home. Tests install native History at the composition root and bind command-history evidence on fixture-authorized subject commands; agent-verification reversal composes default Work on the actual Pool and launches the identity executor in a child process. Access never imports composition.

Shared-history cleanup covers operational receipts, event payloads and durable execution copies. It does not erase
semantic provenance, whose owner retains its own attribution and evidence contract, or delivery custody for content,
media storage and caches, which remains the delivery-custody participant's responsibility.

## Freeze participant obligations

Every deletion of an active account commits exactly one `com.rezics.access.account-tombstoned.v1` event,
with `data.accountId`, in the deletion barrier's transaction envelope. This covers person deletion with or
without a committed continuation, automated-account deletion by the operator's manager, and organization close.
Registration expiry deletes only pending accounts, which cannot create consumer state.

Modules that retain per-account data register a durable effect on this event through
[`registerEffects`](../events/effects.ts), using the account ID to start their own purge. Work modules
contribute native receivers through `context.addNativeEffects` and SDK effects through `context.addEffects`.
[Native Access delivery](accounts-contract.md#retry-an-access-delivery) retains the exact original event
until the receiver succeeds. Organization close has its own durable checkpoint in the tombstone transaction.
Each owner persists progress and schedules bounded steps. Access never calls another owner's purge code.

The barrier also inserts one `access.erasure` row in the account's partition with T and the current participant
list version. Only the tombstone transaction creates this row. `ERASURE_PARTICIPANTS` is an immutable map of
versions to participant ids; version 1 contains `access`, `auth`, `library`, `commerce`, `content`, `community`,
`semantic`, `search`, `imports`, `shared-history` and `delivery`. Add a new entry for a new version; never modify a
recorded version's list.

Every listed owner registers an effect, including an owner with no per-account data. After its final purge step
has committed, the owner calls `acknowledgeErasure({ pool }, { accountId, participant, outcome })` in a separate
command transaction in the account's partition: `erased` attests to actual cleanup and `none` attests that no data
applies. This mechanical work runs as the platform and restores no initiator. Shared history emits
`com.rezics.history.erasure-acknowledged.v1` with the protocol version and outcome. Other participants, resolutions and coordinator progress emit only
`com.rezics.access.erasure-progressed.v1` with an empty body. Emitting an account identifier at this step
would create a fresh copy after custody closure.

When Platform enrolls Main, the first completion also requires the same version and original timestamp in the
Main receipt, the eight Main business owners, both shared-history proofs, Platform Access and Platform Auth.
Local business rows cannot stand in for a missing delivery. An unresolved late item at either site makes the
managed status pending and hides the completion timestamp until the item is resolved. The original completion
timestamp remains immutable.

Only `erased` may name optional `retained` exceptions, at most 16, each with `store`, `fields`, `purpose` and
`expiresAt: Date`. A store is one identifier or two identifiers separated by one dot; each component matches
`[A-Za-z_][A-Za-z0-9_]{0,63}`. Access keeps the store string literally as supplied and uses it as the exact key for
acknowledgement identity and resolution; it does not infer a schema or normalize the name. Field identifiers keep the
same one-identifier grammar and do not allow dots. Each exception names 1 to 32 fields, a purpose of 1 to 200
characters and a known expiry strictly after T. Store names are unique within an acknowledgement. A participant without
a decided expiry stays pending. Exception and field order do not affect identity. Each participant's acknowledgement
is immutable: the same outcome and exceptions do nothing; any difference, unknown participant or missing erasure is
refused.

The owner names exceptions in its acknowledgement and retention inventory, purges each store at expiry, then calls
`resolveRetention({ pool }, { accountId, participant, store })` as its own command transaction after that purge
commits. Resolution records one time, requires expiry to have arrived, is idempotent, and refuses an unknown erasure,
participant or store. Like acknowledgement, it runs as the platform and restores no initiator.

## Coordinate cleanup after the tombstone

The original erasure insert enrolls both Access duties. Standalone Platform claims one
due page by index with a 30-second recovery lease and rechecks the lease on release.
A missing native ACK leaves its own work due. Coordination keeps polling the effects
frontier and the original terminal record until completion. Main effects admit the
terminal `access.erasure` workflow and native progress in their own commit. A coordinator step, a new acknowledgement
and a changed late resolution all take the same account lock. They can set `completedAt` only after every
participant has acknowledged, every late item is resolved, the effects frontier has passed and the open
locator index has no entry through `workflow_until`. The last participant or late resolution can complete
the barrier in its own command. Repeating either action leaves the original proof and time intact.
Retention can remain outstanding. The PostgreSQL record survives DBOS history and command receipt expiry.

A coordinator with an undelivered frontier or open pre-cut locator posts a one-second successor. Once
the frontier is clear, the remaining participant or late-item owner can settle directly. A sixty-second
safety check still pays the global locator cut in case an earlier opening becomes visible in the meantime.
A failed locator remains charged through explicit resolution. A due time never proves delivery.

The coordinator and native worker each have a `dispatch_turn` counter on their existing account-home row.
Each workflow ID and argument contains only the random native progress ID. The
account identity is resolved inside the executing step and never returned in its result. Posting a successor locks that same row, checks the exact predecessor,
increments the counter and admits `:turn:<n>` to the same maintenance queue in one PostgreSQL transaction.
An aborted admission restores the old owner. A lost commit response cannot post twice. Redelivery targets
the current ID with `return-existing`. A stale predecessor releases its seat without superseding the current
owner. DBOS replays earlier saved steps and sleeps in order before the first fresh handoff.

## Register a late copy

`recordLateErasureItem(tx, { accountId, participant, locator })` runs inside the live command transaction in the
account's home that holds the participant's locator fence. The participant must belong to the recorded version.
The opaque locator is 1–255 printable ASCII characters, ids only and never personal data. Insertion is idempotent
on account, participant and locator, including an already resolved item. After the copy's minimization or purge
commits, the effect calls `resolveLateErasureItem({ pool }, { accountId, participant, locator })` as internal platform
work. Resolution is idempotent, refuses an unknown item, and restores no initiator. Both interfaces refuse an
account without an erasure record. Participants close their fence before paging and acknowledge once every located
item is handled; each effect reaching a closed fence handles its own copy through these interfaces.

Register locator effect names in `ERASURE_LOCATOR_EFFECTS`, beside `ERASURE_PARTICIPANTS`. The effects relay routes
only those effects to `locator-effects`, with the effects queue's concurrency options including
`partitionConcurrency: 1`. Workflow ids, partition keys, ordering and effect-run retries remain the same.

In its first durable step after T, the coordinator reads the fixed partition map and effects checkpoints in one
statement, storing only heads ahead of their checkpoint. Each retry probes those exact checkpoint keys. After all
reach their stored positions, it freezes a database millisecond timestamp marking delivery. It never scans outbox
history or polls from a request.

The relay commits one `access.erasure_locator_work` row per registered locator effect run before enqueueing any
workflow in its batch. Deterministic workflow ids and `ON CONFLICT DO NOTHING` preserve done/resolved rows on replay.
Each row's `opened_at` is the database millisecond clock when the relay commits it, using the same expression as
`workflow_until`. The delivered checkpoint frontier remains a delivery barrier: its timestamp fences every row
opened for an envelope delivered before the snapshot, including old failed work on a partition absent from the
frontier. Completion and status probe only the partial index of open rows with `opened_at <= workflow_until`, never
DBOS history. The B-tree minimum-key probe visits at most the first open entry, then compares it with the boundary;
it does not scan later open work. The state constraint makes excluding `done` and `resolved` exactly the open set.
The partial index and probe use that exclusion predicate so the planner does not mistake an unmeasured text equality
for a single qualifying row before the first statistics collection. The migration initializes empty-index statistics
before delivery begins.
Later traffic cannot hold the erasure.

## Confirm effect delivery

After `effect.run` succeeds, the durable `effect.locator.done` step marks only its own workflow id done. Failures,
cancellation, exhausted recovery and retention leave the row open, holding every subsequent erasure because custody
is unknown. A cancelled or exhausted run can resume under its own ID. DBOS leaves ERROR and SUCCESS
unchanged on resume. A successful fork cannot clear its origin. After the owner handles the copy, platform work may call
`resolveLocatorWork` inside a live command that emits its own event; its callback records the executor-minted
resolution transaction id atomically with that command. Kept rows contain no workflow inputs or event data.
`readErasureStatus` reports this condition through `outstanding.effectsFrontier` and keeps `state` pending.
Each relay batch adds one multi-row insert only if it includes locator effects; successful locator work adds one
primary-key update. The open-work probe has constant statements/rows and logarithmic blocks as kept rows grow.

Internal/test-only `readErasureStatus(client, accountId)` returns version, T, `completedAt`, participant outcomes
and retained exceptions with `resolvedAt` and `overdue`. `outstanding.lateItems` and
`outstanding.effectsFrontier` report unresolved work without exposing locators. `state` stays `pending` until
active cleanup completes, then `retention-outstanding` while exceptions remain unresolved, then `complete`.
It returns null for a missing erasure. Backup expiry remains an open external condition.

### Managed erasure progress read

`GET /v1/accounts/{accountId}/erasureStatus` (`account.read_erasure_status`) is a read-only platform capability,
declared with nonanonymous action/scope `account:read_erasure` and closed exposure `gate:account_erasure`.
The existing `platform.governance` role includes this exact action when the route is mounted. Ordinary platform
gate admission still applies. Deployment and client consent must explicitly allow the new scope; nothing grants
it to public, self, default clients or administrator wildcards. The path account id selects one native erasure;
authority is checked directly on the fixed Global Context, never on the deleted account and never through Global
reach to arbitrary targets. Existing actor, client scope, principal assignment, account floors and denials apply.

The exported `readManagedErasureStatus({ pool, access, clock? }, actor, { accountId }, { deadline })` returns null
only for a missing native root (HTTP 404). Success is exactly
`{ accountId, state, at, completedAt, pendingParticipants, retentionOutstanding, lateItems, effectsFrontier }`.
`state` preserves the native `pending | retention-outstanding | complete` enum. `at` is the original erasure
barrier, not the request time. `pendingParticipants` contains only pending names from the frozen eleven-participant
version; `retentionOutstanding` reports any unresolved native exception. No exception fields, stores, purpose,
locators, bodies, profile, reviewer or financial data are exposed. Unavailable, moved, unknown-version or failed
native sources produce typed 503, never a successful empty status. Responses are `private, no-store`.

The reader mints one authoritative read T and keeps the fixed request deadline for both exact Global formula
checks, before native data and before final disclosure (including missing roots). Each checkout is released before
foreign authority preparation. It reads the actual `readErasureStatus` root, participant outcomes, frontier and late
items in a read-only snapshot. It never advances the coordinator, writes ACKs, changes fences or confers completion,
manual retry, cleanup or retention-resolution rights. The original native/root completion proof and deployment
consent remain separate obligations; this read supplies no new proof of physical custody or backup expiry.

The erasure progress reader owns one absolute deadline across time minting, current actor and exact Global
checks, and its native snapshot. Late checkouts issue no SQL; uncertain snapshot phases discard their client, while
failed bounded rollback preserves the source error. The fixed eleven-participant projection and existing root,
frontier and late-item probes remain unchanged.

- Each purge is idempotent and bounded per step, so durable retries and replay are safe.
- Deletion never waits for consumers. Authority ends at T; consumer data goes asynchronously and durably.
- Each consumer lists its purge, trigger and retained data in its owner's retention inventory.
- Before creating per-account state, an owner command calls [`shareAccount(tx, accountId)`](account-share.ts)
  inside its own command transaction. It returns `'active'` or throws `LifecycleDeniedError` for a pending,
  suspended, fenced, deleted or missing account. It also refuses use outside a live command transaction.

`shareAccount` holds the account row `FOR SHARE` until the caller commits or rolls back. Tombstone locks that
same row `FOR UPDATE`, so a deletion starting during the command waits for its commit. A purge following the
barrier therefore sees the command's committed state. A command starting after deletion commits sees the
deleted account and refuses. The share lock supplements the owner's normal command authorization.

[`pageActiveAccounts(client, { afterRoute, afterAccountId, limit })`](active-account-page.ts) is an internal deployment
surface for repairs such as the Library counter rebuild with `--all`. It returns only `{ route, accountId }` for active,
unfenced accounts in `(route, account_id)` order, strictly after the cursor, with an integer limit from 1 through 100.
Start at route 0 and the zero UUID; release the caller's client between pages and re-check each account with
`shareAccount` inside the owner's command. Enumeration confers no command authority and has no route or action.

## Erasure record at tombstone

- Touches: one insert in the account's partition inside the existing tombstone transaction.
- Bound: one statement, one row; the tombstone's existing bound plus O(log A).
- Growth check: [`test/access/growth-commands.test.ts`](../../test/access/growth-commands.test.ts), "Tombstone erasure stays within its bound as m grows",
  including the added statement.

## Erasure acknowledgement

- Touches: one point read locking the erasure row, one keyed insert of the acknowledgement with at most 16
  exceptions (or lookup of the immutable existing acknowledgement). With a delivered frontier, a new receipt
  probes the open locator-work minimum and can issue one account-home completion update with one open late-item
  seek and a count of at most P acknowledgements.
- Bound: O(P + X + log A + log W), P the participant count, X ≤ 16 exceptions and W the open locator rows.
  A duplicate uses the command's no-effect fence without advancing history.
- Growth check: [`test/access/growth-erasure-coordinator.test.ts`](../../test/access/growth-erasure-coordinator.test.ts), accounts, completed erasures and other accounts'
  exceptions at three scales; statements and rows per acknowledgement stay constant.

## Retention resolution

- Touches: one keyed point update in the account's partition; its statement locks that acknowledgement and returns
  the existing resolution on replay without writing it again.
- Bound: O(log A), with at most 16 exceptions in the acknowledgement.
- Growth check: `test/access/growth-erasure-coordinator.test.ts`, the same three scales; statements and rows stay constant.

## Erasure status read

- Touches: one statement reads the erasure record, at most P acknowledgements and their exceptions in one snapshot,
  and probes the open-late-item partial index. An unfinished erasure with a delivered frontier adds one open locator-work
  existence probe bounded by `workflow_until`; completed erasures need no locator-work lookup.
- Bound: at most two statements; O(P·X + log A + log W), W the open locator-work rows. Neither outbox nor DBOS history is read.
- Growth check: `test/access/growth-erasure-coordinator.test.ts`, the same three scales; statements and rows stay constant.

## Record or resolve a late erasure item

- Touches: one primary-key erasure probe and one primary-key late-item insert or update in the account's home;
  recording shares the caller's locator transaction and resolution uses one platform command. A changed
  resolution after frontier delivery adds one open locator minimum and, if clear, one completion statement
  with an open late-item seek and a count of at most P acknowledgements.
- Bound: constant statements and rows at fixed P. Blocks grow logarithmically with unrelated accounts,
  erasures, open locators and late items.
- Growth check: `test/access/growth-erasure-coordinator.test.ts`, fixed record and resolve keys at three scales.

## Advance erasure completion

- Touches: one locked erasure key; once per erasure, one frontier snapshot statement over the fixed partition map;
  one keyed checkpoint probe per stored frontier partition; one open locator-work existence probe through
  `erasure_locator_work_open`; one open-late-item existence probe and the bounded acknowledgement count.
- Bound: constant statements and rows in account data and unrelated history; logarithmic blocks. The snapshot and
  stored frontier are bounded by the fixed partition map; open locator work uses one indexed probe.
- Growth check: `test/access/growth-erasure-coordinator.test.ts`, fixed undelivered, locator and late-item frontiers
  as outbox history, unrelated workflows, erasures and late items grow through three scales.

## Dispatch an erasure turn

- Touches a current-owner point lookup, a locked point lookup and one conditional counter update for
  each successor. Charge a separate SDK admission on the same connection including its argument check,
  operation receipts and retirement. Each native claim also checks the matching barrier.
- The two maintenance workers and their polling settings stay fixed. Each new coordinator turn has one
  patch, one claim, one completion step and at most one post. A native turn has the same overhead and
  at most 49 page steps. Both fit Work's 64 operation outputs per workflow. Charge retries separately.
- The safety interval allows up to 1,440 successful owner checks per day of continued waiting. An open
  frontier stays on the faster interval. These jobs only follow a tombstone or recovery.
- For a projected Main barrier, the owner check adds [one keyed observation](main-erasure-delivered.sql)
  of the current dispatch, root, source, lifecycle delivery and open late-item prefix. Once Platform
  accepts the positive revision, Main stops posting coordinator turns. No local Auth acknowledgement or
  global completion is written. New work changes the revision and wakes the delivery queue directly.
  The [local Access proof](native-erasure-proof.sql) shared with restore reads the matching barrier,
  original receipt and floor, native progress, blocked-page prefix and Access acknowledgement.
- [`test/access/erasure-maintenance.test.ts`](../../test/access/erasure-maintenance.test.ts) covers an aborted dispatch, a lost response, stale replay,
  paid and charged frontiers and last-owner ordering.

## Active account page

- Touches: one range read on `account_active_pages`, from the cursor, up to the limit; no heap row is read for a
  row it skips. The unchanged account agent backfill query uses the same partial index.
- Bound: constant statements; at most 100 rows; buffers logarithmic in active accounts plus the page.
- Growth check: [`test/access/growth-active-account-page.test.ts`](../../test/access/growth-active-account-page.test.ts), "active account page reads stay bounded as inactive
  accounts grow".

## Late erasure items and completion cost

- Recording or resolving touches one erasure primary-key probe and one keyed late-item insert or update.
  A changed resolution can run the completion probes below once after delivery. Statements and rows are
  constant at fixed participant count. Blocks are logarithmic as unrelated erasures and late items grow.
- Completion probes the open-item partial index, at most one checkpoint per stored backlog partition, the bounded
  acknowledgement range, and the open locator-work partial index. The one-time snapshot is bounded by the fixed partition map.
  Outbox history is never read. Statements and rows are constant with unrelated data and history; blocks are
  logarithmic for fixed frontier cardinality.
- Growth evidence: `test/access/growth-erasure-coordinator.test.ts`, three scales with the account and frontier fixed.
