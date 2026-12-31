# Keep private follow counts current

[Private follow counts](private-follow-counts.md)

Maintain these counts under the [disclosure rules](private-follow-counts.md#disclosure-authority). Read the [verification status](private-follow-counts.md#runtime-status-and-verification) before changing a release decision.

## Per-edge replacement and source maintenance

Keep `library.follow` and its explicit/implied intent precedence. Add a source-side current delivery row keyed by
follower account and original target type/id: bigint `revision`, desired eligibility and oldest uncompleted change
time. Every changed explicit, entry-implied and membership-implied follow updates this row and the own outgoing
live counter in the same source command transaction, emitting the existing private invalidation. Replayed/no-op
commands advance neither revision nor counter. An explicit unfollow remains negative until a new explicit follow.

Eligibility is `following AND account.active AND NOT account.fenced`. A native reconciliation command reads current
account/follow state under the existing account writer barrier, updates desired eligibility and advances the edge's
revision when eligibility changes. Per-edge revisions survive partition moves as row data. Timestamps and transaction
UUIDs do not order replacements. Retain negative delivery rows until terminal erasure; no transition history is needed.

Every delivery attempt reconciles the current source, including a positive first application. Release the source
client before invoking the native target command. Acknowledgement clears pending work only if the acknowledged
revision is still current. A crash after target commit retries idempotently from the native pending index.
Native routing still rejects moved or fenced partitions.

The [follow activity consumer](../../../services/kernel/src/library/follow-activity-work.ts) advances one
committed follow change per turn. Before each [Content inventory page](../../../services/kernel/src/content/feed-delivery.ts),
it renews the native event lease, reopens the current follow and verifies its eligible inverse. Redirects change
the inverse destination while inventory stays with the original target. The worker retains the cursor in memory
and retries transient failures on that page. An interrupted event can repeat up to sixteen pages of 128 candidates
and deliver at most 2,000 references per pass. Viewer-home writes are idempotent.

Every active/suspended/fenced/terminal account state change commits its outbox event in the transition's own
transaction. The Library `library_follow_count_account` native effect admits suspension, reinstatement and operator
fence changes in the relay transaction. The event ID deduplicates replay. The event time ages the pending account
row. Its admission and the consumer receipt transfer commit before any page can observe the work. Terminal
deletion uses the separate Library erasure participant. Kernel records each relay consumer's oldest pending envelope time and observation time in
`core.consumer_lag`; `readConsumerLag` reads that row and `consumerReady` reports false for missing, stale or old
pending work. Readiness requires Library's oldest unprocessed item age and `consumerReady` for the `effects` consumer
to each remain within five minutes of the change. Suspension/reactivation pages only that account's own follows in stable
target-id order, at most 100 rows per page. Each source page reconciles pairs and advances its cursor in one source
transaction under the account writer barrier; target delivery follows after release. Carry the account item's oldest
uncompleted change time into pair work. Page completion never acknowledges target delivery. A new state transition
resets the cursor under the same barrier; no delayed page acknowledgement may overwrite that reset, including an
active/suspended/active sequence. A follow written behind the cursor has its own pending pair work. Do not use the
outgoing page's mutable `updatedAt` seek for maintenance. No account-generation counter is needed.

Disclosure is immediate, while totals may lag: a revoked manager loses access on the next request; a suspended or
deleted follower's contribution is subtracted within 60 seconds under healthy supported load. Beyond the five-minute
maintenance bound the response is readiness, not a stale scalar. Account/target visibility and authorization are
checked live regardless of maintenance progress; queue health is never a permission cache.

## Canonical aggregate and identity ordering

Maintain `follow_contribution(follower, original, revision, eligible)` pairs, a bigint support count per
`(canonical target, follower)` and a bigint total per canonical target. The support count is the number of that
follower's eligible original edges in the identity group. Pairs, support rows and total live together in the canonical
(terminal) target's partition. Keep pairs for ordinary subjects as a private derived index: verification can later
make the subject an account agent. These rows authorize neither a count nor an identity list. Collection/Realm
custody follows the target, never its manager; management transfer changes authorization only.

In one target transaction, lock/create the pair and its support row, accept only a higher revision and adjust support
by `newEligible-oldEligible`. Equal identical replacement is a no-op, equal conflicting replacement is an error and
older replacement is a no-op. Negative first applications retain their revision. Increment the canonical total only
on a support transition from 0 to 1; decrement only on 1 to 0; change it at no other time. Pair, support, total and
any command outbox changes commit atomically. A follower of two merged originals counts once; unfollowing one keeps
the other eligible edge. Index pairs by original for re-keying and by follower account for erasure, including negative
and never-positive rows; never recount a target's followers.

Resolve the requested subject in one step to its active terminal and current reciprocal account-agent binding with
`readPublicAccountByAgent`. Authorize against the actual account id, and retain the requested original `targetId` in
the response. Read one indexed canonical total, never sum original totals or union follower pages. Resolution and
count reading cost O(log N), independent of follower population and identity-group size (at most 4,096 originals).
Check the requested original's native visibility as well as the terminal's visibility; a readable terminal cannot
expose a concealed original. A change of binding during the read requires retry/readiness, never guessed ownership.

This applies to account-agent verification and reversal as well as ordinary merges/unmerges. Verification can merge
a derived account agent into a catalogue survivor despite the ordinary account-agent merge prohibition. Source
follows keep their original subject IDs. Re-key only the affected originals' derived pairs and support into the new
canonical partition, in durable pages of at most 100 rows, as a registered Library step inside
[Semantic's scoped identity epoch job](../../../services/kernel/src/semantic/docs/identity.md#durable-publication-and-caller-contract).
Total merge/unmerge work is O(pairs of the affected originals), with indexed probes per row. Reads never pay that cost.

The ordering obligation is:

1. The identity job marks affected old/new destinations pending before changing their mapping. Ordinary applies and
   identity re-key/erasure commands serialize at target admission; admitted applies finish before a re-key page can
   move their rows, and no new ordinary apply enters an affected destination while its epoch is unpublished. Count
   reads of affected targets return `503 dependency_unavailable` with `Retry-After`; other targets remain ready
   subject to the maintenance gate. This is not a global point-read outage.
2. A page durably retains its move intent before source removal, releases one partition before entering another and
   acknowledges destination commit before advancing. Remove old support and add new support with the same transition
   rules, preserving pair revisions. Durable page identities make crash/replay idempotent, including same-partition
   moves. Both partitions' totals may be intermediate only while the affected epoch remains unpublished.
3. Every terminal fence governing moved rows travels with them: install `terminal_follower(accountId)` at the new
   destination before any corresponding pair can be admitted there. Serialize moves and terminal withdrawals with
   the target-local account lock used by applies. A fence wins over every revision; fenced pairs are withdrawn,
   never copied as eligible. Retain the old partition's payload-free fence for old in-flight work. A concurrent
   Library erasure page must acknowledge withdrawal against the current job destination before its source cleanup
   can complete; a changed destination invalidates its old acknowledgement and requires a fresh withdrawal. Include
   never-positive work in this ordering, not merely rows that have already contributed.
4. The Library participant acknowledges all re-key pages and fence custody before Semantic publishes the epoch.
   After publication, the target refuses an apply addressed to the old destination/mapping, even if it has never
   seen that pair. Its retry re-resolves the destination and re-reads current source eligibility under the account
   barrier; it must never retarget a saved positive. A terminal/missing erased source cannot authorize a replacement.
   Fences and unfinished erasure remain effective across later merges, unmerges and retries.

Identity epochs govern routing/publication only; per-edge revisions order eligibility. No read-time group enumeration,
shared source-ordering protocol or cross-partition transaction is required. Native verification must prove the delayed
first apply crossing an epoch and a follower's terminal cleanup cannot recreate an erased relation.

## Kernel maintenance readiness

Provide a kernel queue-age facility keyed by projection name; follow counts are its first user. Other projections
with the same healthy 60-second and maximum five-minute rule can use it. It is operational health, not proof of a
simultaneously current population. The gate covers every installed source partition, including idle partitions and
ones with no previously delivered followers. An unrelated unfinished follow-count job may close this projection's
gate for all targets; unrelated projections have separate health.

Durable source work tracks pending pairs, unfinished account-state and erasure pages, and target acknowledgements
still owed. Coalescing, retry, leases and heartbeats preserve the oldest uncompleted change timestamp. Index
pending work by oldest time. A source page can finish while its target acknowledgements remain pending.

The [native page service](../../../services/kernel/src/library/adapters/follow-count-work.ts) claims a 15-second
database lease and renews it during work. Its first turn checks coverage immediately. Each subsequent sweep
starts on a ten-second cadence and coalesces elapsed ticks during a long pass. A turn seeks up to 32 installed
homes after the last partition. Four lanes each visit at most eight homes in order. A failed idle or page
observation falls back to individual work. A failed home leaves other homes free to advance. Temporary failures
use the shared command retry policy, then the next sweep can rediscover unfinished rows.

Between sweep pages the service gives up to four homes another turn. It seeks the next committed account-work
partition by index, returning to the beginning after the last partition. An idle worker polls every 250 ms.
The [scheduler](../../../services/kernel/src/library/adapters/follow-count-scheduler.ts) retains only partition
numbers, retry times and attempt counts. The native account reader also keeps one volatile
`(oldest_pending_at, route, account_id)` seek key per active home. It wraps after the last key
so an account awaiting terminal disposal cannot monopolize its partition. A restart recovers
from the native indexes and committed cursors. The health check always samples the oldest pending change.
Each home advances one target page, one discovery page, one owner page, at most sixteen account pages and
seventy deliveries before its health sample. A new worker renews coverage across every installed home.

Sample the oldest uncompleted change and sampling time per installed source partition, including an explicit idle
sample. For sample time `s`, oldest pending time `o` and request time `t`, use the conservative bound
`max(t-s, t-o)`; idle samples contribute `t-s`. Add bounded clock skew and the maximum 5-second source transaction
duration, so an uncommitted writer cannot vanish across a sample. Use authoritative database time; unknown/unbounded
skew, missing/unreachable/expired samples or missing topology members mean unknown health. Reduce through a fixed
health tree with bounded fan-out/depth, retaining minimum sample/oldest pending times. Parents expire with their
oldest child and cannot refresh a stale child's timestamp. Count requests read only constant-size root metadata,
never poll partitions or enumerate followers. Read the gate at start and end of the count read.

On a complete, co-located installation, the [idle sampler](../../../services/kernel/src/library/adapters/follow-count-health.ts)
can observe all 4,096 source partitions at the same instant. It locks the placement witness, restore domain and
health root, then takes a fresh statement snapshot. Every home must be open with source and target bootstrap
complete. All 4,369 tree nodes must have their exact membership, readiness, prior sample and no pending age.
Indexed probes must find no incomplete owner, pending pair, account work or unfinished local terminal source.
The sampler returns one boolean. It reduces the two fixed metadata sets in place, with one extra home as an
overflow guard and no page of Follow records. Its four SQL statements including transaction control update one
root without locking any partition head. On contention, incomplete coverage, outstanding work or failure the
ordinary sweep samples groups of up to 32 homes and maintains their individual evidence. The service reports
any failure after the other homes in the page have run.

The root stores the database statement time and a conservative sample time. Use the earliest of that statement,
the Effects observation and its oldest pending event when present. Missing Effects evidence prevents this path.
An account change or erasure can arrive after sampling under its original event time, so a later Effects poll
cannot erase its age. Keep the conservative time until all individual samples postdate the observation, or until
the next complete idle observation. A change of placement or restore generation invalidates the common sample.
The root still reports its own readiness and pending age, and readers independently check Effects freshness
and pending age against five minutes. An in-flight source writer still costs five seconds of safety margin.
A delayed commit cannot refresh either timestamp.

All borrowed count reads use the same Library connection lifetime: time, Collection, Account, Realm, management,
total, outgoing and both health observations retain the original request deadline for pool waiting and every query,
including effects-consumer lag. A late checkout dispatches no expired SQL; a failed read discards its borrowed
connection before normal release so timed-out native queries cannot retain or reuse pooled capacity. The shared
helper retains `withConnection` work accounting. Snapshot consumers keep their caller-owned connection and its
existing lifetime.

Decision: Follow admission uses the bounded borrowed-read lifetime and discards failed transaction connections without rollback.

Provision and measure healthy end-to-end completion within
60 seconds, including large-account fan-out; alert on violations. A recent heartbeat cannot redefine healthy.
Return retryable `503 dependency_unavailable`, `Retry-After` and no count when the conservative bound exceeds
300 seconds, health is unknown, bootstrap is incomplete or Access is unavailable. A known bound at exactly
300 seconds is still within the gate; it is already an SLO violation after 60 seconds. Routing failure, an affected
unpublished identity epoch, bigint revision overflow or an unsafe DTO total also fails readiness. Missing totals are
not automatically zero; only an initialized, ready total can report zero.

Bootstrap closes count readiness, enables every source writer hook before bounded backfill, applies by per-edge
revision and opens only after backfill and its pending work drain. Reject old prepared writers at the storage
boundary. Initialize new targets' totals in their native transaction. Install a new source partition in the health
topology as unready before accepting count-affecting writes. The runtime uses the installed native partition topology, a fan-out-16 depth-three health tree and indexed
source/account pending probes. No queue heartbeat alone supplies readiness.

The [native bootstrap page](../../../services/kernel/src/library/adapters/follow-count-source.ts) locks one owner,
captures a finite upper key and reads at most 100 originals in order. A bitmap scan followed by a
top-100 sort visited all 128 and 512 originals in two native populations. Asking for one
successor at a time could still sort the remaining suffix 99 times. Seek a single interval
in primary-key order with the same route and account at both ends. Even an incremental
sort can consume all 2,048 rows of the first owner. Discourage both kinds of sort
inside this bootstrap transaction only, charging the settings statement with the
other seven serializable statements of the first full page. Require the native
plan to examine one upper key and 100 inputs for a full first page at each scale.
Read up to 100 installed source keys in that same interval. This avoids a separate unique-index
descent for every already captured pair. Retained negatives can occupy extra slots in that second
range. Only an exact key match can skip an insert. The uniqueness check still decides each
remaining attempt. The same statement inserts missing source rows, increments the counter
by newly inserted positives and advances through the last examined Follow key even
when every insert conflicts. It never overwrites a newer replacement. The operational step commits a
read-only clock observation and then the serializable page with its owner cursor. A partial index on
unfinished owners locates the next page, including after a crash. The
[growth check](../../../services/kernel/test/library/follow-count-bootstrap-growth.test.ts) charges both commits
at 128, 512 and 2,048 stored keys.

## Cost bounds and operational limits

Let `A` be a follower's own stored follow rows, `E` pairs of affected originals, `D <= 4096` installed physical
partitions, `B` B-tree probe depth (O(log N)), and `H` that account's own retained private work/receipt payload rows.
Index depth can grow logarithmically; no operation enumerates unrelated rows. Health-tree topology is fixed and
bounded. These are work bounds, not elapsed-time guarantees under contention.

| Operation                       | Bound and locality                                                                                                                                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Follow                          | O(B) source pair/work updates plus O(B) target pair/support/total replacement; constant rows/messages, including implied paths. Retry is the same bounded replacement.                    |
| Unfollow                        | Same O(B); preserve source negative and target ordering pair, decrement at most once on the last eligible edge. No follower/target-wide recount.                                          |
| Account suspend/reactivate      | O(B) admission/work item; O(A B) eventual reconciliation, pages <=100, segments <=100 pages. Reset/retry may repeat own work, never unrelated accounts.                                   |
| Account deletion                | O((A+H) B) total Library participant withdrawals/evidence erasure, no extra account-wide count pass. Target fences are O(min(A,D)) payload-free account rows.                             |
| Count read, singleton or merged | One indexed total read O(B), constant rows, one management evaluation (zero for resolved account self), two constant-size health reads; independent of followers, group size and history. |
| Merge/unmerge                   | O(E) derived pair moves with O(B) indexed work per pair, paged <=100 rows inside the identity job; source follows remain unchanged.                                                       |
| Health sample/update            | One home uses O(B) pending probes and O(log D) parent updates. A complete idle sweep uses O(D) fixed topology rows, four index probes and one root update.                                |

Storage is O(current source and target pairs), support rows and totals, without transition history. Terminal evidence
is payload-free. Store revisions/support/totals as native bigints, decimal strings in durable JSON and safe integers
in responses. Pages follow the [kernel's bounded job step limits](../../../services/kernel/README.md#bounded-job-steps).
Count maintenance writes no SDK schedules, inputs, results or errors. Historical SDK copies still require
independent custody evidence.

## Terminal deletion and minimization

Account deletion is TERMINAL at fresh authentication plus typed confirmation T. Only
`com.rezics.access.account-tombstoned.v1` exists for deletion. There is no scheduled/cancelled event, restore API,
cooling-off window, `accountDeletionState` port or account-generation prerequisite. Suspension/reactivation remain
ordinary current account-state changes, never account restoration; they cannot undo explicit unfollow.

At T private/unlisted/deleted payloads are hidden immediately. Account-private purge starts AT ONCE through bounded
durable work, without platform action, a 30-day delay, projection-consumer completion or physical exhaustion before
the deletion HTTP response. The native tombstone event is the trigger; redelivery is idempotent. Serialize source
cleanup against ordinary writers' `shareAccount` barrier and fence late work before deleting its evidence. Purge
uses a narrowly bound tombstone-checking account lock; the active-only `shareAccount` helper cannot admit it. Cleanup
is not an ordinary active-account follow command; it needs the shared narrowly bound tombstone-consumer authority.

Deletion runs through the **Library participant** of the [terminal erasure workflow](../accounts/deletion.md#account-erasure),
not a separate count purge workflow. Each Library page arranges target withdrawal before deleting its source
follow/delivery records, including explicit-unfollow tombstones and never-positive pairs. Keep that source page and
its cursor durable until target acknowledgement. Cleanup has no extra recount of the account's Library and no
scan of all accounts/partitions. Duplicate terminal events resume indexed work idempotently.

In each target partition, the withdrawal transaction installs a payload-free `terminal_follower(accountId)` fence
before deleting pair evidence and adjusts support/totals by the same transition rules. Every ordinary apply,
including negatives, checks it in that transaction and drops fenced work without creating private evidence. A
target-local account lock serializes fence installation, applies and identity re-key work; a concurrent first apply
cannot pass an absent-fence check while purge commits. The purge command can still remove existing pairs under its
narrow terminal authority. The fence contains only the account id: no target id, count, cursor or follow history.
Keep it beyond arbitrary saved work/workflow history expiry. Source rereading alone cannot stop a packet already
in transit; terminal source admission and target fences together must prevent recreation, including across epochs.

Remove count-owned staging, receipts, checkpoints and DBOS arguments/results through account-leading exact locators,
including parked work and terminal errors, before Library completion. Source and target page acknowledgements and
checkpoints must survive crashes. Old test captures are handles to revoked work, never a bypass of native admission.
Shared receipt/outbox/DBOS owners must provide registered minimization/deletion custody; age-based workflow GC proves
no erasure. Completion names outstanding shared custody and backup expiry and stays incomplete while any required
payload remains. After exhaustion retain only payload-free terminal evidence, never a target directory or history.

The general retained set follows [deletion](../accounts/deletion.md): eligible public contributions remain de-identified;
private facts whose skeleton is itself personal are erased wholly. Follow data is private and is not a retained public contribution.
Individual record deletion retains its separate 30-day undo policy. Takedown withholds the least affected field/record
and never triggers purge by itself; legal-order purge requires platform authority. Neither rule delays terminal
account-private work or introduces restoration. Shared owners must reconcile replay promises with immediate
bounded payload erasure.
