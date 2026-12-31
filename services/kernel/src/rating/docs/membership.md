# Recount after membership and eligibility changes

[Kernel Rating](../README.md)

[Voter Realms](../voter-realms.ts) and [eligibility](../eligibility.ts) drive [segment jobs](../segment-job.ts). [Publication](figures.md) exposes pending work separately from a ready figure.

[Segment delivery](../segment-job.ts) first records the current transition and affected populations in a
bounded checkpoint. It reloads the voter from the original event on every attempt. A controller transfer
also reloads the exact transfer instant, so a later controller or membership change cannot replace that
snapshot. A page releases its voter transaction before delivering the aggregate. A lost reply replays the
same page and source position. A rejoin or waiting Realm starts its pending count before the old removal
releases its count. The same source continues the successor until settlement.

The [population reservation](../population-reservation.ts) and pending count commit together at the
population home. Ordinary transitions derive an opaque token from the transition and population.
The deletion dispatcher uses a separate random token. A completed reservation prevents an old start
from incrementing the count again. Neither command supplies an account principal.

## Voter Realm membership

`rating.voter_realm` belongs to the voter's route. Membership events update it in one command in the voter's
partition. The first 100 joined Realms occupy the capped set, including rows still `adding` or `removing`.
Later joins are `uncounted`. Deleting a capped row promotes the earliest-joined uncounted Realm to `adding`;
equal join timestamps are ordered by Realm id. A pending removal continues to occupy its slot. Duplicate joins
preserve the original join time, and a rejoin during removal retains its slot and join time.

A new capped membership starts `adding` with a NULL cursor. Leaving a `counted` Realm starts `removing` with
NULL cursor and limit. Leaving an `adding` Realm with no cursor deletes it immediately; otherwise removal
starts with a NULL cursor and its former add cursor as the limit. Leaving an uncounted Realm deletes it.
Joining during removal sets `rejoin`; leaving during removal clears it. On completion, removal deletes the row
and promotes one waiting Realm, or, when `rejoin` is set, restarts it as `adding` with no cursor or limit.
`finishVoterRealmRemoval` is called by the pager in its final page command.

Vote writes read at most 100 non-uncounted membership rows in their own transaction. Their events list Global,
every `counted` Realm, `adding` Realms only for keys at or before their cursor, and `removing` Realms only for
keys in `(cursor, limit]`. Keys are ordered by `(question_id, target_id)`. A NULL add cursor means no keys have
been applied; a NULL removal cursor or limit means no lower or upper bound respectively. These bounds preserve
exactly the applied prefix when a member leaves during adding. The pager reads at most 100 current votes by
`(question_id, target_id)` keyset in the voter's partition. A stable transition ID and voter Realm cursor
identify the applied prefix. Adding continues from that prefix. Removing reads only the remaining range
through the saved limit. Finished removals either restart as adding
with a fresh transition id or delete the row and promote the earliest waiting Realm. `rating.population_pending` on
the Realm's route counts active jobs, and aggregate reads report `updating` while that count is positive.

All membership decisions, paging and vote changes must serialize in the voter's partition. The voter's events
reach the aggregate effect in partition order; paging must apply its pages in that same stream so each vote
counts exactly once per population. Membership effects use source-event receipts so a retry after a later leave
cannot resurrect a membership. Their command emits `com.rezics.rating.voter-realm.changed.v1` in that partition.

Membership changes write at most two membership rows: the affected Realm and one promotion. Capped and waiting
partial indexes bound the membership read and promotion independently of other voters and the waiting set's
size. Vote writes add at most 100 membership rows to their existing bounded reads.

## Voter eligibility

`rating.voter_state` keeps one row per voter with `eligible`, `leaving`, `ineligible` or `returning`, a transition id,
and the last applied `(question_id, target_id)` cursor. Existing voters are backfilled as eligible. Vote commands
ensure the row exists and emit no populations while the voter is leaving or ineligible; a returning voter counts
again while its pages run so newer vote revisions can be applied idempotently alongside the page events.

Suspension starts a `leaving` transition and reinstatement starts a `returning` transition. They use the same durable
[native page service](construction.md#deliver-committed-events) and `com.rezics.rating.segment.page.v1`
event as Realm membership jobs. Each page reads at most 100 votes by keyset from the voter partition.
Eligibility and controller transfers reduce that limit as the capped Realm set grows. At 100 Realms each
page fits 13 votes, keeping both the source event and its replay receipt within 64 KiB. Each vote carries
Global and the Realm populations admitted by their `counted`, `adding` or `removing` cursor. Removal
subtracts those populations and return adds them. The page checkpoint commits with the event, so replay resumes from
the stored cursor without applying a page twice.

A suspension retains definitions, votes and Realm memberships for reinstatement. Before replaying a
membership or segment receipt, the voter home checks the Access deletion and the History seal.
A superseded job stops without reading the old payload. Its runner still finishes the pending counts.

## Account erasure

The Rating purge belongs to participant `community`. The original Access tombstone and its fenced,
deleted account admit a [native dispatch](../erasure-dispatch.ts) at the voter home. Each turn
reserves or releases one population, removes one bounded page, or delivers the saved page.
An opaque identifier makes each population count transition replayable. The source transaction
saves the exact removal and command time with the vote deletion. Only an empty progress event
enters the outbox. The next page waits for the prior delivery and its acknowledgement. A lost
response leaves the lease retryable and the removal intact. After shared votes, the worker
deletes [personal answers and definitions](personal-questions.md#erasure), then remaining
`voter_realm` rows. The voter remains `ineligible`. The dispatch retires after every pending count
has been released.

The voter transition and the classification
actor tombstone must both finish. Each nonempty voter page remains outstanding until its target
commands, totals, figures and ranks have committed. Deleted-account membership and eligibility
replays cannot restart the transition. A delayed page after controller retirement requires the
persisted final source transition and every sender acknowledgement.

The [native worker](../erasure-worker.ts) leases one due terminal page. It clears local ballots and
identity-repair frames and receipts in batches of 100 after the Access fence. Committed repair
obligations already passed to Semantic in the original commit. For each active target home it locks
the same permanent account seal used by projection writers. A co-located store can certify up to 16
adjacent homes at a time. An unavailable home keeps its cursor. A changed routing generation
invalidates the completed prefix. No account checkout is held while target work runs.

The actor-leading probes include votes, removal receipts, classification contributions, shared
question and caption authors, and delivery keys. The worker records a positive observation before
foreign removal. The tombstone's own eligibility receipt alone is routine control state. Retraction
uses the counter stored with the vote and subtracts an eligible ballot from its actual aggregate.
Removal receipts survive interrupted figure publication. Shared definitions and captions lose only
their author links. A closed seal prevents delayed deliveries from recreating a vote or actor link.

[`readRatingErasureDone`](../erasure-status.ts) requires the whole prefix and current native source
evidence. Community rechecks it in its acknowledgement transaction and separately verifies both
History families. Access may retire the deleted subject's counting keys after the same Rating
recheck. An operator transfer for another living subject still needs that subject's own delivery proof.
