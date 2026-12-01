# Contribution progression

The contributor can read their level, their XP toward the next threshold and the reason for a change. Progression
owns contribution XP, thresholds and their correcting entries. XP is non-spendable. Incentive chooses when the
first-post rule applies and records its independent result. Achievement owns unlocks, Economy owns wallet
postings, and Library owns reading progress.

The private `contribution` track version 1 starts at level 1 with zero XP. The first eligible published post
earns 100 XP and reaches level 2, the cap of version 1. The grant names the original source event and the
admitted action ID. The same account, action and source return the same entry ID after a lost response.
Conflicting terms, a reused source or a second grant for the account cannot create another entry.

A trusted correction names the account, original grant entry, its own action ID and a typed reason. It appends
one entry reversing all 100 XP, leaving level 1 and the original grant in the activity. Exact correction replay
returns its original entry ID and a conflicting correction is refused. Replaying the grant after correction
returns its original receipt while the current level stays at 1. Rules and thresholds are pinned to their
version. Any later version requires an explicit policy for its relationship to version 1.

The owner ports require a caller with current authority. Composition proves the authoritative source and current
admission for a grant. An optional guard can lock and check native facts on the same transaction as the XP write.
The trusted reconciliation read finds a historical grant by the same account, action and source, including after
correction or admission loss. Before reading progress or activity, composition admits the authenticated recipient
and supplies that account ID. The owner activity includes typed reasons, recorded times and deltas. Source links or
source metadata require a separate current Content disclosure decision.

## Storage and cost

`progression.xp_entry` has at most two rows per account and track version, keyed by
`(account_id, track, version, kind)`. A composite foreign key makes a correction reference the exact grant
in that same account and version. Unique entry, action and source identities provide point retries. The track
and its activity are computed together from one indexed snapshot over at most two rows. Writes use one indexed
insert. A guarded grant also bounds the guard and commit in the same checkout. Collisions and historical
reconciliation each use one indexed action read. Concurrent exact requests converge at the uniqueness constraints.
A caller that loses the insert response recovers it with the same account, action and source. There is no aggregate
rebuild or retained pagination state.

Both the owner's physical read and each write checkout have a finite deadline. As unrelated account histories grow,
rows returned and statements remain constant, with logarithmic index lookup work and storage bounded by two entries
per admitted contributor for this version.

The focused owner check in `test/progression/track.test.ts` covers crossing one threshold, replay under concurrency,
changing operands, other-account isolation after seeding unrelated histories, and correction. Verify source custody,
live admission and mounted disclosure at the Incentive integration boundary.

## Check-in XP tracks

Check-in awards use one versioned non-spendable track for Global and a separate one for each exact Space. An award
adds 25 XP. Every 100 accumulated XP advances one level from Level 1. Scope balances are independent and carry no
entitlement or exchange value. Incentive supplies authenticated attendance and a qualified, independently adopted
source. Progression reads only the awarded scope and never expands its audience.

`check_in_xp_entry` keeps the durable award and original adoption reference. Account, scope and UTC day identify
one possible daily award. Account, scope, Subject and candidate preserve once-only credit through re-adoption and
retry. `check_in_xp_total` serves each scope by exact Account and scope. The entry and its aggregate increment
commit together. Progress reads probe that aggregate, the current-day entry and the latest exact-scope award.
Global and Space each register an immutable version-one XP policy. A scope with an award keeps its recorded
policy version for progress and subsequent grants. An empty scope uses its current policy. Account erasure
removes the aggregate and awards by bounded indexed pages.

A trusted Space correction holds the existing Space XP admission and records one negative entry for the exact
account, Space and original award. It reverses the balance once while keeping the award and its daily and candidate
identities. An exact retry returns the retained receipt. The correction has the same account and scope as its
original award through a composite foreign key, which removes the correction during the existing bounded erasure.

Recent activity returns at most 12 newest events in one exact account and scope. An award uses its recorded UTC
day. A correction uses its own UTC recording date, so a recent correction to an old award can appear on its own.
The query seeks at most 12 rows from each of the indexed award and correction sources before merging them. The
recipient view carries the date, signed XP and a closed correction reason.
