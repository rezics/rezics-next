# Maintain opening references in a Realm

A reader follows a Book to the conversations that linked it. The opening revision tells
us whether that exact Book was linked. The index supplies candidate Threads. Disclosure
checks whether this reader may see each one. Coverage answers a separate question about
whether any candidate could be missing.

| Symptom | Start here |
| --- | --- |
| The opening no longer links the original, or a reader lost access | [Check one candidate](#check-one-candidate) |
| A new or restored Realm is missing older references | [Inspect the census](#build-the-structural-census) |
| The opening has committed but its references are missing | [Recover the delivery](#recover-an-undelivered-opening) |
| A Subject merged while references were arriving | [Check identity repair](#identity-continuation) |
| The user filtered by a managed option and an opening link | [Inspect the intersection](realm-discussions-contract.md#cost-of-intersecting-managed-choices-and-opening-links) |

## Check one candidate

[`realm-subject-disclosure.ts`](realm-subject-disclosure.ts) exports `prepareRealmSubjectDisclosure(dependencies, input, context)`.
The [source](realm-subject-source.ts) supplies original keys. The evaluator only checks the supplied
keys. A result from `listSubjectThreads` cannot establish census coverage.

[`content/contract/index.ts`](contract/index.ts) owns the consumer capabilities and aligned evidence shapes. The native facade keeps
`RealmSubjectCandidate`, `RealmSubjectDisclosureInput`, Pool/Access dependencies, actual actor/deadline/work context,
and `finish(): Promise<readonly RealmSubjectEvidence[]>`. Evidence is positive with `before`, `final`, `expiresAt`
and lossless native anchors, or absent/withheld/unknown without echoed keys. Signatures and freshness are internal
observations, never permissions. [`reads.ts`](reads.ts) returns a positive, absent or withheld result with a
nullable signature, anchors and one final native source observation. It reads source/ancestry/Board metadata only.

Exact evidence pins the original Subject and requires its native reference to remain terminal.
A redirect never substitutes a different Subject. Missing native capabilities and dependency failures produce
unknown, never complete empty membership. Absent means only this exact readable opening lacks the requested
link, kind or Realm placement. Only the census owner can establish coverage across all candidates.

A batch contains 1–8 candidates, copied at entry, under one actual actor, fixed deadline and additive caller
work root. Preparation observes current authority. One `finish` repeats it against the same signatures and
rechecks the exact source. Calling finish again within its deadline returns the same promise. An expired or mutated-principal handle returns unknown without another round. Every home is
released before another is checked out. There are two disclosure rounds (three thread snapshots and four board snapshots), at most 33 native post ancestors per
source round, one current revision, one board, one Realm binding, and one original terminal Subject.
Read only metadata. Exclude bodies, history ranges, board enumeration, refill, global generation and
table scans. Native statements, transaction/partition work and existing Access producers debit the supplied root.
A missing producer refuses the attempt. The deadline is capped at the caller root's existing deadline.
`expiresAt` caps evidence at 1,000 ms from preparation and the fixed deadline. Consumers must not reuse it afterward. Public Realm
bans include the actual actor and authenticated delegating principal. Protected grants, account fences,
source/parent revisions, takedown and restoration retain native read authority at both rounds.

[Composition](../composition/content.ts) binds current Realm and exact Subject disclosure
through `createContentRealmApplication`. Search charges the caller's work budget. The
[application cases](../../test/content/realm-application.test.ts) and
[composition cases](../../test/content/realm-composition.test.ts) cover unavailable authority,
settled observations and refusal before I/O when a capability is missing.

## Build the structural census

[Semantic](../semantic/README.md) resolves each original Subject independently. Content owns
opening references, placement, census, disclosure and live delivery. Keep unresolved originals
with null terminals. Only a confirmed absence permits this state. A transient failure leaves
the delivery or census step pending.

[Candidate writes](realm-subject-candidates.ts) compare the Thread's source epoch and
position before applying an opening revision. A delivery installs a fence even when the
new revision has no references. An older delivery cannot overwrite it. A census worker
can insert a missing key or refresh the mapping and type of its own prior insertion only
until the first live fence. A later empty revision therefore defeats an earlier census
observation of the same Book. The initial Realm generation alone proves no coverage.

Retain tombstones through the replay floor. Candidate keys and outstanding deliveries
contain structural identifiers. The native owners still supply authors, text and grants.
An out-of-band deletion bypasses this protocol. Never manipulate candidates to repair
a directory. Recover the original source and re-establish coverage before using an
empty index as evidence of absence.

`createRealmSubjectCensus` captures an immutable upper thread key and native cut per source
route (all 65,536 routes, including empty routes). Durable thread/opening snapshots and original
ordinals export one reference per step and survive crashes. Both kinds use current opening
references. Reviews retain their exact original target. Later reads can supersede the captured cut, while live fences defeat delayed baseline writes. Maintenance
must cover every captured route, subsequent writes, identity dependencies and foreign repairs.
No census-completion flag or empty eligible page can establish population readiness.

Prefix/match inspect at most 32 raw candidates per call. Prefix retains the complete ordered
terminal/original/thread frontier and deduplicates terminal Subjects across continuations.
Sparse rejected rows advance that frontier. Withheld/unknown disclosure refuses enumeration.
Match preserves input positions and returns unknown on raw-budget exhaustion, withheld on
incomplete disclosure, and not_published only with complete current readable coverage.
Each call uses the caller's additive ScopeWork root. Native rows and SQL are charged before
disclosure. Capabilities declare per-invocation WorkDimensions maxima and charge actual work
to the same root. Prefix adds at most 32 candidate evaluations, two disclosure current checks
and two maintenance current checks. Match additionally adds at most 32 Subject checks.
Allow at most 34 home checkouts for match, three for prefix, five statements/checkout,
32 candidate rows plus two fixed rows/checkout, 4 KiB/candidate plus 1 KiB/checkout. Census
steps use one source keyset of one thread, two opening/revision points, one board point,
one prior candidate read, two Semantic observations of one original and one candidate write. Revisions hold at most 128
originals. Each write updates one exact key under a Realm generation lock and a shared native home lock.
An active discussion change also updates its [ordered link control](realm-discussions-contract.md#cost-of-intersecting-managed-choices-and-opening-links)
on that home. A change between scopes can touch the old and new control. Homes are
released before another home or disclosure work. Generation/revision/native home epoch, Realm/place, reader
and disclosure dependencies are rechecked after pages. Changes refuse the page. Deadlines
and exact LeafOptions reach both capabilities. Bigint positions and epochs remain lossless.
Production lifecycle registration belongs to live maintenance.

## Apply opening and identity changes

[`realm-subject-lifecycle.ts`](realm-subject-lifecycle.ts) is the Content producer for the existing candidate writer and census. The default Content
effect validates each original CloudEvent against its registered schema and exact outbox slot, then releases
the source home before reading the committed opening thread, first post, head revision and board. Revision events
also require the original command receipt and prove that the revision row was recorded by that transaction.
Internal semantic and community events do not require an idempotency receipt. Event `subjectIds` and the
`subject_thread` projection are never membership evidence. Opening revisions for discussions and reviews are read
from their native rows. Replies do not contribute opening links.

The effect fences the exact thread with its source partition epoch and position, writes the current opening links
through `createRealmSubjectCandidates`, and marks removed links inactive. The writer makes duplicate events
idempotent, ignores an event older than the thread fence and rejects a delayed census baseline after any live write.
Post and thread takedown, restoration and post restoration reread the exact current native target before changing
candidate state. The existing default worker owns delivery and keeps a source event open until this effect and its
durable handoff succeed.

An identity event can finish before the first insertion of a linked original. Live and census
producers capture the existing mappings in one Realm read per batch. They read the Semantic
mapping and applicable original type before and after writing. If another producer has already
installed a different mapping, the slower write fails. A changed Semantic observation leaves
the live delivery or census ordinal pending for retry.
The same rule applies before advancing an identity page. A pending identity job or unavailable
home also retains work because a home can recover without a Subject edit. Only a confirmed
absence keeps an unresolved structural original. Withdrawals use the existing Realm row
without reading the retired original's Semantic home.

Captured-cut work runs on the Content maintenance queue. The minute schedule advances at most 16 route pages per
invocation, with at most 32 census steps per route page. Its singleton route cursor and each census route's cut,
generation, keyset and ordinal survive retries. Identity changes [record one native repair](realm-subject-identity-record.sql)
per source event and continue in 32-candidate pages. An unfinished page, an unavailable mapping or a lost native home leaves
maintenance unavailable. A scope event is only an invalidation wake and never advances census coverage.

[`realm-subject-scope.ts`](realm-subject-scope.ts) observes the current Realm head and lifecycle together with monotone invalidation generations. Board creation or board takedown
advances the owning Realm's board-set generation, invalidating observations that include either discussion or review
threads without descendant candidate fanout. Realm lifecycle or revision events advance the Realm generation. Reader bans and grants remain current disclosure checks and cause no population-wide fanout.

[Content registration](register.ts) mounts the effect. [Content work](work.ts) starts the native identity
page service and the bounded census schedule. `createRealmSubjectLifecycle` exposes the maintenance and scope
capabilities consumed by `createRealmSubjectSearchSource`, which supplies the exact current disclosure port to
`createRealmSubjectSource`. Missing native maintenance coverage, current Access authority or disclosure remains
unavailable. A structural census alone never claims a ready population. The factory, lifecycle and disclosure owners
remain the sole owners of their writer and reader contracts.

### Recover an undelivered opening

A committed opening can precede its first relay receipt. Even when the directory is
empty, a single undelivered publication can change the result.
The [Content baseline](../../db/content/migrations/20261225185305_content_baseline.sql)
replaces one Thread-home ticket in the source transaction on publication, opening
revision changes and changes to native availability. Replies do not create tickets.
The [maintenance observation](realm-subject-maintenance.sql) requires full placement,
an exhausted census, no unresolved identity work, no open lifecycle receipts and no
pending opening in this Realm. The standalone directory checks both ends. Search
requires complete evidence before enumeration.

1. Compare the direct opening with the selected managed listing and Subject directory
   as the same reader. Check for an outstanding source ticket and active, co-located
   Thread, policy and Realm homes. An incomplete result cannot prove absence.
2. The existing minute census workflow calls `createRealmSubjectLifecycle(...).repairPage(deadline)`
   even after the route sweep finishes. A trusted maintenance invocation can run the
   same turn. [Reserve](realm-subject-repair.sql) up to eight Threads and one lookahead
   under a durable cursor before visiting owners. Freeze the greatest Thread for each
   pass. Failed, superseded and quarantined keys remain eligible next pass. Each turn
   reserves up to three seconds for selection and three seconds per Thread within a
   thirty-second deadline. The response counts attempted keys and exceptions. Recheck
   readiness independently.
3. Delivery and recovery use the [same native read](realm-subject-lifecycle.ts) and
   [placement check](realm-subject-owner.sql). Fence the current partition epoch and
   position, then reconcile all current references and [active remnants](realm-subject-retire.sql)
   on the Realm home. A full removal window keeps the ticket. Only after the complete
   refresh can the Realm [record an edit](realm-subject-settle.sql) and the source
   [retire the exact ticket](realm-subject-acknowledge.sql) under unchanged placement.
   A crash or a second native edit leaves work for replay. Reopen the original selection
   after repair. Delivery never rewrites first publication, board activity or grants.

### Lifecycle operation bounds

#### Live source event

Read one indexed outbox event, the original receipt for opening revision events,
one native opening and ticket, one policy and three home controls. The delivery
transaction fences the Thread and creates the Realm generation if needed, even
for an opening with no links.

The active index supplies at most 128 retained and 129 obsolete keys. Retire at
most 128 and keep the source ticket if a lookahead remains. Merge current and
retired IDs into up to three sorted batches of 100 distinct originals each.
For each batch, capture the prior mappings on the Realm home. Read Semantic
mapping evidence and applicable original types only for current active links.

The [writer](realm-subject-candidates.ts) takes one generation lock and checks
the Thread fence once per batch. It locks only the selected prior rows, verifies
their mappings and immutable creation and first publication keys, and skips
unchanged rows. One [set write](realm-subject-opening-write.sql) applies all
remaining rows. Increment the generation revision by the number changed and
adjust the unresolved count by the signed difference in active missing mappings.
A short write rolls back the entire batch. The Realm work uses a four-statement
prior read and a write transaction of at most ten client statements per batch.
Each changed active discussion can still update its ordered link control on
the server. The census uses the same writer for one ordinal at a time.

Release the Realm home before checking Semantic evidence again. Only complete,
verified batches can release a ticket. A newer fence stops the older producer.
An interrupted turn can replay its completed batches without double-counting.
The schedule can revisit at most eight Threads per
minute before contention, unavailable owners and partial removals. A sustained
delivery backlog above that rate will grow. The schedule is a recovery path.
The ordinary receiver runs for each event.

The [native adapter](adapters/realm.ts) uses Semantic's [shared physical pool
reader](../semantic/docs/canonical-identity.md). A multi-home mapping read takes
two independent observations of the exact sources, controls and owners. One
source home or a reader without a physical snapshot uses Semantic's ordinary
home reads. Isolated deployments must supply their own home-aware reader.
Both paths retain the 100-original limit, timeout and pending-state rules.

The [recovery case](../../test/content/realm-subject-identity.test.ts) exercises
a full opening, a disjoint replacement and an interruption after the second
set write. It checks bounded statements, exact revision and unresolved counts,
withdrawal, first publication and eventual ticket retirement.

[Default delivery](../../test/content/realm-subject-lifecycle.test.ts) covers revision
withdrawal, stale replay and native takedown or restoration. [Committed-source
recovery](../../test/content/classification-linked-coverage.test.ts) exercises multiple
reservations, intervening edits and recovery without a relay.

#### Identity continuation

Only the opening producer fences a Thread. Identity work checks the current native opening
and only updates a matching active original under the Realm generation lock. The old mapping,
type, source version and opening revision must still match. A lost update keeps the cursor
pending. The original, first publication key, live status and sibling links stay intact.
Terminal and epoch identify the mapping together because epochs belong to control homes.

The lifecycle effect verifies the original event and commits its repair before
acknowledgement. Replaying the event preserves the native cursor and completion flag.
Each service turn [selects one pending event](realm-subject-identity-pending.sql)
in descending key order. At the end of a pass it seeks again from the top. The local
scan position advances even on failure, so a blocked home leaves other work eligible.
A restart can revisit any unfinished event. The service reports only activity or
failure under a fixed name. Subject identifiers and candidate cursors stay in Content.

[Read the original and cursor](realm-subject-identity-read.sql) at the event's
current home. Read up to 32 indexed candidates for that original and the current
opening and Board for each matching Thread. Check the mapping and original type
twice before [advancing the exact cursor](realm-subject-identity-advance.sql).
An empty candidate page completes the event. A failed verification or concurrent
advance leaves the next attempt to read the committed state.
[Identity repair](../../test/content/realm-subject-identity.test.ts) covers
interrupted passes, concurrent mapping changes and withdrawal during repair.
[Account label delivery](../../test/content/realm-subject-lifecycle.test.ts)
checks native recovery and replay without a separate SDK workflow.

#### Captured census continuation

A page reads one route cut and cursor. It advances at most 32 Thread keys or opening
ordinals with at most 32 original candidate writes. A scheduled turn commits up to
16 pages, including empty routes. Its next route is durable. [The census case](../../test/content/realm-subject-lifecycle.test.ts)
delivers a live edit across the captured cut and retains its decision through completion.

#### Ancestor scope observation

Read one Realm and its generation by key. An invalidation inserts one event and updates
one generation independent of the number of Threads. Replaying the event key cannot
increment the same generation twice. [The scope case](../../test/content/realm-subject-lifecycle.test.ts)
removes a Board and invalidates an observation containing both discussions and reviews.
