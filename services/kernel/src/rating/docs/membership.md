# Recount after membership and eligibility changes

[Kernel Rating](../README.md)

[Voter Realms](../voter-realms.ts) and [eligibility](../eligibility.ts) drive [segment jobs](../segment-job.ts). [Publication](figures.md) exposes pending work separately from a ready figure.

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
`(question_id, target_id)` keyset in the voter's partition. Each active transition has a stable transition id used
as its DBOS workflow id; the voter Realm cursor is the page checkpoint. Adding advances from its applied prefix,
while removing reads only its remaining range through the saved limit. Finished removals either restart as adding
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
segment workflow, page step and `com.rezics.rating.segment.page.v1` event as Realm membership jobs. Each page reads
at most 100 votes by keyset from the voter partition. Each vote carries the populations where that key currently
counts: Global and the Realm populations admitted by their `counted`, `adding` or `removing` cursor. Removal
subtracts those populations; return adds them. The page checkpoint commits with the event, so replay resumes from
the stored cursor without applying a page twice.

An account tombstone uses the removal transition with source deletion enabled. Each page records the shared vote and its
populations in the removal event before deleting those vote rows in the same voter-partition command. Once the final
shared page is empty, the worker deletes [personal answers and definitions](personal-questions.md#erasure),
then remaining `voter_realm` rows. The voter remains `ineligible`. A suspension retains definitions,
votes and Realm memberships for reinstatement.

The rating tombstone purge is participant `community`'s rating part; `readRatingErasureDone` reports its completion.
