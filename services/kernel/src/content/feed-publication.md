# Deliver feed activities and recover positions

[Native feed delivery](feed-delivery.md)

Use the same authority on initial delivery, continuation and repair. A stored delivery position cannot authorize an item.

## Activity, delivery and current authority

The default Content registration adds committed thread/review/reply creation, discussion opening publication,
Realm subject adoption, and currently public Collection listing/member/update effects to the same shared effects
runtime. Subject and Realm category reasons for a discussion come from the opening's first published revision. A catalogue-valid event must match its exact outbox event,
partition, epoch, position and actual event index. Subject references retain the native
maximum of 128. Realm content carries its native Realm as a follow target. Activities contain
only source/target/object locators and time, never bodies, titles, grants or permission
flags. Semantic publication locators retain Realm and publication IDs so a withdrawal
or replacement cannot revive an old event. Following Collection events remain activity only; the adopted
public Collection discovery variant uses Search's independently eligible public metadata source.

Content keeps [inventory and inbox access](feed-activity.ts) inside the feed. Library and Content
share the [four activity reasons, routed locators and page limit](feed-activity-target.ts).
Inventory and recipient pages accept 1–128 entries. The composition's native token ring
seals inventory and inbox positions. Durable work can resume after the HTTP session
expires and rechecks retention and source identity each time. The HTTP composite cursor
supplies the viewer and session lifetime.

Library's [follow source](../library/follow-activity.ts) supplies
`pageRecipients(target,{cursor?,limit?},deadline)` returning `{recipients:[{accountId}],next}`,
and `checkCurrentFollowSupport(actor,{targets},deadline)` returning
`[{target,status:'following'|'not_following'|'unavailable'}]`. A request containing only Realm
targets accepts up to twenty. All other requests retain the three-target limit.
Subject, Collection, Realm and Realm category are supported. A category subscription belongs to one configured
Realm. Its first-publication activity requires an exact opening reference to a current adoption in that Realm.
Community defines [category membership](../community/realm-categories.ts). Characters require
`wd:Q95074`, Concepts require `skos:Concept`, and Works include `schema:CreativeWork` and types whose released
bases include it. A discussion can reach all three subscriptions. Multiple members of one category supply one
reason. Following still presents the discussion once.

For one published opening, Content intersects at most 128 distinct references with current adoption heads by
Realm and Subject key. An empty intersection skips Semantic. Otherwise one active release observation supplies
the type vocabulary. Each participating Subject home reads the referenced states and visible, nonredirected
types in one snapshot. The same pass matches all categories, followed by at most three exact Community identity
reads. This yields at most 131 inventory writes and fanout starts per opening publication event, including
the original 128 Subject reasons. Replies and later edits create no category activity.

At disclosure, Content checks the stored category identity against the opening's place. Reasons for the same
opening share one membership observation within a single hydration or final check. Each observation reopens
Realm authority, intersects the exact keys, reads at most two Semantic batches of up to 100 originals each,
verifies their current disclosure, then rechecks matching heads and the Realm revision. Only a still-adopted,
readable original can support its own category. Final checks also reopen the exact opening revision and renew
follow support. Losing one reason leaves independently valid reasons eligible. The [native publication journey](../../test/content/feed-subject-publication.test.ts)
covers mixed categories, cross-Realm exclusions, delivery and withdrawal.

Recipient keysets advance on examined inverse candidates, including stale/ineligible accounts. The indexed positive inverse
and its current terminal/epoch/readiness are candidate support only. Every positive
disclosure independently reads current actor-home follows, explicit negatives, lifecycle
and identity. Redirected support is positive only with a complete bounded native witness;
unknown or oversized support is unavailable. No truncated authority page grants access.
The native identity reader accepts 100 originals; an alias witness exceeding that bound
is unavailable rather than truncated. A recipient cursor whose current terminal/epoch
changed restarts its bounded inverse walk; idempotent inbox writes absorb repeated candidates.

Each new [inventory insert](feed-activity-record.sql) commits its delivery ticket in the same transaction.
An effect replay leaves existing rows untouched, including inventory created without a native ticket.
The indexed and delivered notifications carry empty data and no target or recipient subject.
[Fanout](feed-work.ts) reads at most 16 due tickets at a time and advances past unavailable homes
by due time and ticket. Every turn gives each active delivery one page, up to the existing workflow
queue concurrency. A page reads at most 128 inverse candidates, releases the source home, and
delivers to one viewer home per transaction. Work is O(targets × recipients) for a complete walk,
O(128 log R) per recipient page.

The inventory home grants a 90-second lease. Only the matching unexpired ticket may settle the page.
The sealed Library cursor includes a recipient identity and stays in the worker's memory. After a crash,
another worker can reclaim the expired ticket and restart the unfinished walk from the beginning.
Source-derived IDs keep repeated inbox writes idempotent. A stale completion cannot reopen finished
work or recreate expired inventory. When Follow coverage is temporarily unavailable during cold startup
or an inverse change, only the fanout and backfill pages add that failure to the normal command retry
policy. Both repeat the same page under the existing eight-attempt limit and exponential backoff.
Fanout records the attempt count and marks exhausted or permanent failures as `failed` until inventory
retention. No recipient, cursor or exception is copied into the ticket. A missing target, a moved home or an invalid
cursor cannot be reclassified as pending coverage. [Cold delivery, independent fanout completion and
withdrawal](../../test/content/realm-follow-journey.test.ts) exercise the native worker.

Library retains the exact follow-change receipt and renews its lease for each
[backfill page](../library/follow-activity-work.ts). Before reading recent inventory it delivers the
native follow-count replacement and confirms candidate coverage, closing the race between new-follow
backfill and concurrent activity fanout. Content [delivers one page](feed-delivery.ts) and returns
the next cursor and examined count to the worker in memory. Recovery repeats at most one event's walk.
Backfill delivers at most 2000 references from the same 30-day inventory. It examines at most
2048 references in sixteen pages of 128. After fifteen full pages the last page can
deliver at most 80 of its 128 candidates.
The inventory key remains the followed native original reason, including after a redirect;
the inverse destination is resolved independently and never substitutes that inventory key.

Following is a candidate inbox. Before returning each item, the feed checks genuine
current follow support, calls the original native current owner read, checks current
references/container chain, and checks follow support again. Thread keys are grouped
by the existing native disclosure executor's backend/container
snapshots rather than individually probing every thread. Reply reads retain their exact
native thread/post anchor. Thread/opening post/reply, board/Realm, publication head,
Collection visibility, and owner body/reference
authorization remain with their original readers. Removed, erased, hidden or revoked
objects are omitted according to that current authority. No projection supplies an allow.
One retained reference supplies one checked reason. The feed deduplicates canonical objects
within a page. All reasons from one source event have the same occurrence time and share
the activity ID prefix (partition, epoch, position and event index). When that group crosses
a page boundary, the opaque cursor remembers the one boundary event only if a reason for
it was returned. Consume the remaining reasons without displaying that event again, including
on empty pages. A withheld first reason leaves later reasons eligible. A rewind reuses the
original boundary and a new event for the same object is independently eligible. No reason
count or hidden target is exposed.

### Cost of checking current follows

The native feed adapter groups exact subscription reasons by their original type and ID within **one** observation.
For a page of Realm reasons, Library checks up to twenty distinct IDs in one viewer-home snapshot. Each
query binds the exact viewer route, account ID and a bounded array of target IDs on the follow primary key.
All other groups retain at most three reasons per query. The adapter verifies each returned identity before use.
An unavailable or mismatched batch withholds Following at its input frontier. A negative result removes only the
affected activities. The adapter neither substitutes a redirected ID nor retains an allow across observations.

Each page load checks support before opening candidate sources and again after reading authors.
A reason already withdrawn when the page opens consumes its original position without opening the thread or
Subject. The selected activities get a fresh check after enrichment and current category checks. Loss of
support at this later check removes the affected items and rewinds Following to its exact input position. Reopening selected keys for Home or a Collection
curator repeats the two load observations. The final context check also renews the selected Realm and
Realm-category reasons. Each observation with R distinct reasons from P candidates runs
one initial owner snapshot for a nonempty Realm-only page and at most ceil(R / 3) otherwise, with R ≤ P ≤ 20.
Each snapshot checks the partition and active account
and reads the bounded follow keys. Subject identity, alias and final actor-home checks remain additional Library
work per distinct Subject. The empty-target admission runs once. The complete page still pays for every raw candidate,
supported native disclosure and conversation observation.

[Realm Following checks](../../test/content/feed-realm.test.ts) exercise a full twenty-thread page on
one subscription, four distinct subscriptions on continuation, withdrawal during enrichment and failures in each
reaction query. Set `REZICS_DISCUSSION_TIMING=1` on the admitted Kernel command to record HTTP-handler timings
including response consumption. Setup, SQL tracing and correctness assertions stay outside the repeated Following
timing window. Each of six rounds replays the same feed and first discussion concurrently three times per case.
The second actor remains idle, votes on the displayed thread, or votes on one of six other threads on the page.
Votes cycle through set, change and clear with aggregate delivery held back. This closed-loop comparison measures
foreground interaction only. The registered relay has its own convergence and recovery checks.
The native delivery check remains in [Realm follow](../../test/content/realm-follow-journey.test.ts).

The [board distribution check](../../test/content/feed-board-distribution.test.ts) compares
twenty openings from one board with twenty openings from separate boards. Both requests use the same reader,
author, page width and cursor shape. An earlier page and an older item keep both measured intervals in the
middle of the feed. The repeated reads alternate their order. The pressure run then loads the same followed
interval and checks every reply of one full discussion page during all three vote patterns. Withdrawing one
of the twenty subscriptions during enrichment must leave exactly nineteen items. The next request must replay
those nineteen. Its continuation and the stable original interval must reach the same older item.

## Retention and recovery

Each viewer retains only the newest 2000 references and only the last 30 days, whichever
is stricter. Delivery serializes per viewer and trims the overflow immediately; reads
always apply the age cutoff. The default hourly retention schedule uses the existing
shared schedule provisioner and bounded indexed deletion of 128 inventory and 128 inbox
rows per transaction. One step makes at most sixteen such transactions. The first
step elects the oldest due home from the two expiry indexes. If the oldest home is
fenced, moved or missing, or the first step uses its budget, the sweep visits deterministic
windows of sixteen partitions. Each writable home with due keys gets one transaction
per round. Repeat only windows that filled a deletion page, after all other windows
in the round. A later hourly sweep revisits skipped homes. The [maintenance sample](../../scripts/placement/README.md#feed-maintenance)
reports backlog separately for writable and blocked homes.

The workflow reconstructs its place from completed steps and their boolean results.
A retried window probes committed keys again. A transaction without deletions emits
no expiration event. Target inventory is also age bounded. No request performs cleanup
or archive backfill. Destinations lead to the owner's full history.

The existing Content account-erasure authored phase drains at most 128 of that account's
own private inbox rows before advancing. Terminal lifecycle fencing prevents delayed
deliveries from recreating them. These rows contribute only to Content's existing
outcome; they never acknowledge foreign or Library erasure. Worker steps retry through
the existing runtime and resume after failure. Owner/source movement or unavailable
identity remains unavailable until native recovery; it is never declared empty.

The default-composition regression is `services/kernel/test/content/feed.test.ts`, using
real server/worker, discovery, canonical owner work, native follow changes and disclosure.

## Home dimensions

The exact Realm and kind selections apply to Discovery, Continue and the Following inbox. Following threads and replies
use their disclosed native Realm placement. Adopted Subjects use the current publication in that same Realm.
The selected Realm's authority and head are checked before and after enumeration, including empty pages. Kind, Realm
and rating question apply to the same candidate.

Discovery intersects each bounded public catalogue window with the selected Realm's current publication population.
It preserves the catalogue's name order and its existing `6D+3` work ceiling. Continue applies the same Realm membership
and exact kind to the owner's eligible-progress population. Its 39-key ceiling and examined-key cursor remain in force.
Both cursors bind the selected Realm observation and kind.

[`openRealmSubjectPopulation`](feed-subject-scope.ts) supplies adopted publication heads for the selected Realm.
The native Subject keyset retains unconsumed lookahead. Every read binds the Realm head, partition and discovery epochs,
and publication generation. Publication-head writes advance that generation in the same transaction. Prefix and terminal
reads recheck the retained observation and current Realm authority. Unrelated Realm changes leave the observation current.
Discovery intersects its retained public catalogue with this scope. [Continue](../library/continue-query.ts)
checks membership of its own eligible progress candidates and closes the observation before returning a page.
Structural membership alone does not establish Subject disclosure, public Search freshness or owner progress readiness.

Home accepts exact `realmId` and `ratingQuestionId` request selections. Realm selection
uses the existing Following order and examined positions, including sparse continuation;
Discovery and Continue intersect their original complete populations before page selection.
An unknown or unreadable selected Realm returns `not_found`. Question selection still
resolves the current native question before enumeration, then qualifies each candidate in
the existing bounded Discovery, Following and Continue windows with an immutable readable
review witness for that exact Subject, review, thread or post. Kind, Realm and question
membership are conjunctive on the same primary candidate. The encrypted cursor binds the
question's current revision, the complete selection and current viewer authority; a revised
or unreadable selection cannot resume the old page. Qualification consumes no votes or
aggregates and never widens a lane's candidate or frontier budget. A [pending review search](reviews-contract.md#review-backed-question-witnesses)
keeps the lane ready at its original position with a progressing `next`, even on its last source page.
Failed lanes remain omitted and can be retried. The default sources are Subject introductions, recent Following and Continue.
Public Collection, review and Realm discovery use the native producers above.

Home Realm choice reads retain the resolved Realm identity on point-read failure so a failed
revalidation disables that selection; platform closure remains distinct from access denial.

Selecting an already active stream at its first page leaves the feed and history untouched. While switching
between Home and Following or filtering by type, keep the applied stream, filter labels,
rows, personal facts, sort and outline together. Retained rows and outline are inert when they belong to a
different request. The reader can switch back before a response arrives. Only the latest request can install
its page. A timeout or temporary dependency failure keeps the page and offers a retry of the requested selection.
A changed Realm, question, locale, account or disclosure decision retires the affected content and actions.

Home holds a [bounded reading window](../../../../apps/web/src/features/feed/home.md#feed-browsing) per mounted
reader. TanStack Query runs cancellable reads outside the reusable public page cache and hydration payload.
Concurrent continuations share one completion. An accepted continuation replaces the current descriptor
without adding a Back step. Explicit continuation moves focus to the first new row. Automatic continuation
preserves the viewport and focus. An in-app return reads the opener's current source again.

## Content reaction summaries
