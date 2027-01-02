# Record votes, Likes and poll answers

Inspect the actor’s [reaction slot](reactions.ts) before the [projected count](reaction-projection.ts). Keep
votes, Likes and poll choices separate when replaying an event or erasing an account.

## Reactions

### Likes and votes

Each actor has independent vote and emoji slots for each thread, post or Subject. A vote on the ordinary
reaction endpoint never changes a Like. A Like never changes the vote or Subject rating. The single
`viewerReaction` field prefers the vote when both exist. It is visible only to the acting person.

`PUT /v1/likes/{targetKind}/{id}` accepts `subject`, `thread` or `post` and a closed body with optional
`audience` (`private` by default or `public`). It sets a Like or changes the existing audience, preserving a
historical Love. `DELETE` clears only Like or Love. Both commands require `reaction:set`, the usual target
checks and a structured `Idempotency-Key`. Both return 204. A change to the audience alone has zero net
effect on counts and the [Liked Collection](../../../../docs/capabilities/library/liked.md).

`GET /v1/likes` requires current owner account access. Filter by `audience` or check a single `targetId`
when opening the Like control. Supplying `accountId` instead always requests a public profile, including
for the owner. Only active, unfenced accounts with `publicViews.collections` enabled can show public
Likes. The account erasure fence also closes disclosure. Profile requests resolve targets as a guest.
Both views use current Subject summaries and current discussion or review disclosure, including exact
reply ancestry. They recheck account visibility and membership after resolving targets.

The owner partition has partial indexes on actor, reaction time and target, with and without audience.
One page seeks 20 candidates and a lookahead, newest first with target ID breaking ties. Changing
the audience keeps the reaction time. One [Resource batch](../../../../docs/architecture/scale.md#resource-identity)
resolves the targets, including a bounded lookup of all containing Threads before exact Post disclosure.
A private, no-store response contains `entries` and a sealed `nextCursor`
bound to the account, view, audience and partition epoch. Follow the cursor even on sparse pages.
Entries contain the target kind, ID, title, containing thread where applicable and audience. Neither
votes nor reactor identities appear. Erasure deletes up to 50 slots per page. The next seek includes
the previous target ID to catch a second assignment that fell across the page boundary.

## Write a reaction

[Content's enabled choices](contract/bounds.ts) supply the thread, post and Subject set checks and the choices
in current feed advice. The client publishes this dependency-free module for Web. A choice in that list still
requires the target's own access checks. Arrow layout, Realm scoring weights and the wider stored vocabulary
have no role in granting a write. Clearing a slot does not require its old kind to be enabled.

Thread and post reaction sets and clears check current read access before consulting a receipt, even on an
exact retry. If Access denies `board:read`, `thread:read` or `post:read` in the target chain, the caller receives
`404 not_found` with `not_applied`, just like a missing target. Denial of `reaction:set` on a readable target
returns `403 forbidden`.

Reactions admit Subject, Thread and Post [Resources](../../../../docs/architecture/scale.md#resource-identity).
Viewer reads bind both family and ID, including a mixed Thread and Post page. The actor's native key
permits a vote and an emoji slot per UUID. A set checks those two slots in the same statement and
refuses a conflicting family. A clear selects only the requested family. A Subject merge must roll
back if it cannot install the survivor's slot. Aggregate totals retain their native target-ID key.

The retained Content slot implementation understands upvote, downvote, like, love, laugh, insightful and sad.
A Subject reaction requires an admitted actor with `reaction:set` on the Global Context (route 0)
and a readable Subject at the same authorization time. After semantic setup,
`setupContent` installs this standing grant for every active account. Its independent `content.setup` installation
runs once across restarts, including after platform governance revokes the grant. Suspension ends standing for that
account. A grant on an individual subject does not authorize reactions. Unknown or unreadable subjects return not
found. A merged subject id resolves to its survivor, and the slot is written on that survivor. Subjects have no board, Realm
participation or board Access step.

The feed-local selected Subject reaction composition and its operation costs are owned by
[Feeds](feed-reactions.md#selected-subject-reaction-composition); it uses these native writers and aggregates.

Already-satisfied reaction set/clear commands retain native no-effect receipts, so retrying their original key after a later choice acknowledges the original outcome without changing the newer selection or emitting an event.

Exact post GETs include the current viewer slot and projected per-kind counts through the same readers as thread
GETs, enabling a bounded point reconciliation after an uncertain reaction. This adds one actor-home slot seek and
one target-home count read (at most seven kinds) without changing native commands, the relay or ranking.

## Project totals and memberships

Subject reaction changes use `com.rezics.content.reaction.changed.v1` with `targetKind: subject`. The relay maintains
the existing per-kind counts and total in the subject's partition. It also maintains one `content.subject_reactor` row
per reacting account and slot in that same partition and transaction. Clearing a reaction or erasing an account removes the
reactor row through the relay.

Each target stores the latest projected kind and source watermark independently for each actor and slot, retaining a null
kind after clearing. Deltas come from that projected slot, never the event's previous kind; a late event for another
actor in the same source partition still contributes. Slot, per-partition counts, totals and subject reactor changes
commit atomically, with aggregate kinds locked in a fixed order. Replays and stale actor events change nothing.
Installation freezes native slot writers and rebuilds this derived state once, recording each source partition's
cutover. Older events are already represented, including cleared slots.

The [registered reaction effect](reaction-projection.ts) runs on the ordinary effects queue. Each original
retains its source home, workflow, receipt and cutover point read. The worker admits eight deliveries, with one
active per effect and source partition. Concurrent deliveries for the same slot, target kind and ID can gather for up
to 4 ms during those source reads. A full group starts immediately. Each source releases its checkout before
the target transaction. Failed sources reject independently. Other targets can commit in parallel.

The target transaction holds its partition active through commit. In actor ID order the highest incoming
epoch and position for each actor compete with the stored slot. Only accepted rows can change counts or Subject
membership. Each source and kind receives one signed net change, including a zero change when its watermark
advances. A missing counter starts with the newly added votes. The total for each kind receives the sum of
the **actual** counter changes and the newest accepted version for that kind. Fixed source and kind order
prevents opposing switches from taking the same aggregate locks in reverse order. A failed write rolls back
the complete target group. Each participating workflow can complete its own receipt only after commit, and a
lost acknowledgment returns through the same actor comparison. The direct log reader settles each bounded
wave before advancing its checkpoint. The actor's immediate read still comes from the native slot.

Board activity is a separate monotone value from its source watermark: a delayed post creation can advance activity
even after a revision from the same or a later envelope. Such an update retains the newer source revision and
watermark and touches only that exact board/thread candidate.

## Merge Subject reactions

A `com.rezics.subject.merged.v1` event starts one idempotent DBOS job for the merged subject. The job reads its
`content.subject_reactor` rows in actor ID keyset order from that subject's partition, up to 100 IDs per page. For
each actor it runs one command in the actor's partition and resolves the current final survivor with `resolveSubject`
at that command's T, so a later chained merge is followed. A source slot moves with its kind and audience when the actor has no
corresponding survivor slot. The survivor wins collisions independently for votes and emoji reactions. Every slot change emits
the ordinary reaction change event; the relay updates counts and reactor rows, and the merge job never writes counts.

The last actor ID in a page is the cursor. Each page step stores its result in the DBOS job state, so a restarted job
continues after the last completed page. Re-running an uncheckpointed page is safe: an actor whose slot already moved
has no source slot and produces no second change event. A final empty cursor check follows an exact multiple of 100.

## Read a versioned Liked set

Subject reactions are stored in the reacting account's partition. `readLikedSubjectPage` lists its current subject
likes and loves in subject id order, and `readLikedMembership` checks a bounded batch of subject ids. These readers
return raw stored ids: a subject can be unreadable, terminal or not yet reconciled after a merge. Commerce's Liked
binding owns disclosure and canonical identity; these functions are internal content reads, not public reads.

`readLikedVersion` returns the actor's raw source version. Page and membership reads return that same version
alongside `subjects`, in exactly one statement on the caller's client, even for an empty page or membership batch.
The version is a native `bigint` parsed from PostgreSQL int8 text; a stored copy is its canonical decimal string.
A missing `content.reaction_liked_version` row reads as baseline version 0. It never means
empty, complete or allowed. The version says nothing about emptiness; the page says that. A version alone is never
a permission or a completeness claim.

One reaction row trigger bumps each affected actor when its like/love subject set changes, including a change
between like and love. It runs inside the reaction transaction for every writer, including subject reaction merge
writes. Changes to subject terminal state, merge-pending identity or account state never bump: the raw set did not
change. Unrelated reactions and timestamp-only updates do not bump. Bigint overflow fails the reaction write and
rolls back its transaction.

Read the version and reactions from a snapshot that includes the version trigger. A missing relation
is an error. Never pair earlier facts with baseline 0. While an account is live, its version never
resets or expires. [Terminal erasure](account-erasure-reactions.ts) fences late writers and clears the
account's reactions first. Only the final short page can [delete its version](account-erasure-reactions-version-delete.sql).
A full last page still needs an empty follow-up page.

| Read | Cost |
| --- | --- |
| Liked subject page | One actor-partition statement, using the partial index for an index seek plus at most `limit + 1` index entries and heap rows: O(log n + limit), independent of other reaction kinds and accounts. |
| Liked membership | One statement and one primary-key seek per requested id, for up to 256 ids: O(k log n). |

## Subject reaction costs

### Subject reaction merge page

- **Touches:** At most 100 reactor IDs in the merged subject's partition; at most 100 actor commands, each with a
  constant number of statements in one actor partition; at most two reaction change events per actor.
- **Bound:** O(100) commands and rows per page; `ceil(R / 100)` actor pages for R reactors, plus an empty cursor check
  when R is an exact multiple of 100. Page work is independent of R.
- **Growth check:** [`test/content/subject-reaction-merge.test.ts`](../../test/content/subject-reaction-merge.test.ts), `one merge page`, at 256, 1024 and 4096 reactors on
  the merged subject. Rows and statements per page stay constant.

### Subject reaction slot

- Touches: account admission; one subject readability probe in the subject's partition; one slot upsert or delete in the actor's partition; at most one change event.
- Bound: constant rows and statements. Blocks O(log R) in the actor's partition.
- Growth check: [`test/content/growth-reactions.test.ts`](../../test/content/growth-reactions.test.ts), `Subject reaction slot`, at 64, 512 and 4096 reactions on the subject.

### Subject reaction relay

- For N concurrent eligible deliveries in one group (1–8), pay N source cutover probes and one target transaction.
  The target takes one partition lock, at most N contribution locks, up to 2N source/kind rows, seven total rows
  and N Subject memberships. It uses BEGIN, the owner check, the slot comparison, at most one aggregate write,
  at most one delete and one upsert for membership, and COMMIT. A separate target pays its own transaction.
  Durable dispatch and completion remain per original. The projection cost is O(N log R) in R reactors.
- [Native effect coverage](../../test/content/reaction-effect-batch.test.ts) verifies simultaneous delivery,
  independent targets, source cutover, failure, replay and competing receivers.
  `test/content/growth-reactions.test.ts` covers 64, 512 and 4096 reactors.

Different arrival times or workers can split the group. A lone delivery can pay the full 4 ms gather
interval. Count workflow dispatch, source commands and durable receipt updates per original delivery.

## Community polls

A discussion author can publish one poll with a question and two to sixteen ordered choices. A choice has its
own ID and carries either a text label or an exact Semantic Subject ID. Two Characters with the same name
remain distinct choices. The current reader-bound Subject projection supplies labels, covers, and links.
Concealed or redirected references supply no ID, presentation, or count. The response omits a total.

The opening and poll commit in the same `POST /v1/threads` command. The reading page signals the poll with
`hasPoll`. `GET /v1/threads/{id}/poll` returns visible choices and counts, current actions, and the caller's own
ballot. Current board and thread disclosure apply. One eligible account has one ballot per poll. `PUT
/v1/threads/{id}/poll/ballot` requires the observed ballot revision and may select, replace, or withdraw a choice.
The caller can withdraw a concealed choice without receiving its ID. Exact replay returns the acknowledgement
under current authority.

The author or current moderator can close the poll through `POST /v1/threads/{id}/poll:close`. An optional
deadline closes the window at the authoritative attempt time. Polls, options, ballots, and tally shards share
the thread home. Cast and close take conflicting native locks. A ballot changes at most two counter shards
in the same transaction. Reading a tally examines at most sixteen options and 512 shard counters.

[Account erasure](community-poll-erasure.ts) waits for admitted writes before removing each ballot and
its count at the poll home. Once the actor's custody keys are exhausted, [source recovery](account-erasure-poll-recover.sql)
seeks up to 50 ballots by account, route and thread, including withdrawn choices. It locks placement before
reading that range. With incomplete coverage the active account partition can drain its own 16 routes.
A full page resumes immediately. A short or empty local page retries after one minute. Only a covered
scan can finish this phase. [The recovery case](../../test/content/community-poll-erasure.test.ts)
keeps a foreign ballot pending through the local drain.

The private choice stays in the ballot row. History applies its native minimization rules to the ballot receipt
and event. Permanent opening erasure clears the question and option targets. Restorable deletion preserves the
poll for a later authorized restore.

### Realm poll directory

`GET /v1/realms/{realmId}/polls` lists open or closed polls whose discussion, opening, Board, Realm
are currently public. The caller must also retain Realm read authority and an exact `gate:community_poll_directory`
platform grant. The response has no tally, choices, voter data or total. A sealed viewer-, Realm-, status- and
limit-bound cursor resumes the directory when the bounded source window includes another visible result. The
existing Thread remains the voting and closing destination.

### Cost for the Realm poll directory

A disclosure change resolves the immutable opening Post ID from one Thread key. The directory refresh reads
that exact Post key and updates at most one poll. Indexed work stays logarithmic in relation size even for
discussions without polls. [`test/content/moderation.test.ts`](../../test/content/moderation.test.ts) grows sibling Posts at three scales.
[`test/content/community-poll-directory-http.test.ts`](../../test/content/community-poll-directory-http.test.ts) checks removal, restoration and Thread visibility changes.

- Touches: one Realm-scoped poll-index range, current opening and Board disclosure for the bounded candidate page,
  and current Realm and platform authority.
- Bound: one keyset page with at most 20 results and 41 raw keys. No tally, document body or earlier page is read.
  Closed time and deadline use the poll's native opening rules.
- Growth check: compare first, deep, denied and sparse pages while growing unrelated Realms and withdrawn
  sources at three scales. Native growth evidence remains pending.
