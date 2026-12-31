# Publish reviews into Search and repair coverage

Follow the [review source](review-discovery.ts) into [census coverage](review-census.ts) and [lifecycle
repair](review-discovery-lifecycle.ts). A candidate can be indexed before a complete public count is available.

## Public review discovery

`createReviewDiscoverySource` exports the Search producer contract: `ReviewDiscoverySource`, `IndexedReview`,
`ReviewDiscoverySummary`, `ReviewDiscoverySnapshot`, `ReviewDiscoveryHydration`, `ReviewDiscoveryPageKey`,
`ReviewDiscoveryPage`, `ReviewDiscoveryIncompletePage`, `ReviewDiscoveryHomeObservation`,
`ReviewDiscoveryContinuation`, `ReviewDiscoveryPopulationPage` and `ReviewDiscoveryCount`. Search keeps the existing
thread ID as the document identity. `sourceVersion` is an enumerable opaque value on candidate, read and hydration
records; it is equality evidence for refresh ordering, never disclosure authority or content identity.

The `rv1_` value is SHA-256 over the current source identity, author, board, target, placement and title, opening
revision ID, thread and opening-post security revisions, native thread/board/opening lifecycle fields, latest unique
per-review receiving journal position, and each observed dependency home with its own epoch
and position. The latest journal position is allocated by the review-partition receiver from an authenticated original;
replaying the same original does not allocate another position. Positions from different homes remain keyed by home and
are never compared as a shared clock. Native home observations also make an unincorporated scope or Access change
change the version or make readiness incomplete. Current `readSubjectThread`, `accessCheck` and
`readSubjectReference` results remain authoritative. A delayed invalidation can change the equality version, but it
cannot restore old content or make a concealed review public.

Each current candidate comes from native thread, board, opening-post and lifecycle rows. Anonymous
`readSubjectThread` checks the current containing board, Realm placement, source fence, review lifecycle,
author standing and opening post. The separate Semantic subject read checks the pinned subject and anonymous
`subject:read`. Protected or stale candidates are omitted; only current hydration determines whether a Search refresh
adds or removes the document. Count remains unavailable until a bounded native census has examined the complete
candidate frontier and every anonymous authority and source dependency still matches its native cut. A ready count
contains the public total and its census generation; stale or partial coverage stays unavailable. Realm
discussion-popularity counts continue to exclude reviews.

The one-result first page used by Search's readiness probe reads the raw candidate prefix and, when
it is empty, the root home's cut in the same SQL statement. An empty raw prefix has no candidate
dependency homes. The opening still checks the root write state and pending lifecycle invalidation.
A separate native snapshot reobserves the same cut before publishing the empty page. Population
admission can use that opening alone for current status when the raw prefix is empty. The status
supplies no page, position or coverage witness. A nonempty prefix retains the original dependency,
owner hydration, cut and continuation checks.

### Retained census installation

Expose a public total only after complete anonymous eligibility coverage for the current generation;
every incomplete or stale witness keeps count unavailable, and an empty candidate frontier cannot certify zero.

`createReviewDiscoverySource` additionally returns `NativeReviewDiscoverySource`, with
`maintainCensus(partition): Promise<ReviewCensusStep>` and
`censusCoverage(partition): Promise<ReviewCensusCoverage>`. The types and `createReviewCensus` are exported from
[`review-census.ts`](review-census.ts). Candidate installation is private groundwork; its exhausted frontier becomes count-ready only
after current Access, ancestry, Semantic, citation and source dependency observations close over the full population.
Search's existing `count`, page, query-count adapter and final hydration retain their contracts. Web remains the owner of the existing
review reader, personal score/write-review controls and action/recovery experience; that experience is pending.

Each maintenance call consumes at most one existing coherent native page. It commits the signed continuation, cut,
generation and private contribution deltas together. A resumed factory uses the same stored key; duplicate workers
CAS the installation revision and cannot apply the same delta twice. Each replacement subtracts the previous
contribution in the same generation before adding the current observation. The retained episode keeps original
board/place, target Subject, opening revision and real `sourceVersion`, even after a later generation or physical
source removal. A changed cut starts a new generation without deleting old cleanup identities. No review body or
author presentation is copied into this store. Normal producer pages never include the private episode envelope.

Installation writes follow the existing native candidate projection transaction: they fence the owning home and
do not allocate a domain publication position. They release the checkout before native owner hydration. The final
CAS reobserves core home metadata and native lifecycle progress; it cannot certify missing authority coverage.
`installed: true` means the candidate keyset was exhausted at its captured cut. A current matching cut and durable
eligibility contribution total are also required before `coverage` reports `ready`. An empty candidate frontier
stays preparing; a complete zero requires at least one native candidate to have been checked and excluded. Ongoing
source repair invalidates the generation without advancing the domain position.
Three-scale physical acceptance remains a separate verification obligation.

## Maintain the census

Maintain the retained census hourly in bounded resumable partition turns; keep coverage preparing until native authority closure is complete.

Review invalidation children use their native source partition key on the partitioned `effects` queue.
Original-envelope validation, durable workflow IDs and replay remain unchanged.

The default Content supervisor registers `content.review-census.sweep` and its persistent hourly schedule.
In each group of at most 100 homes the scheduling step checks installations
and active home state on a native read snapshot. For a new active home with
no move it seeks the first raw Review key in the home's 16 routes using
`thread_review_discovery_population_idx`. One key is sufficient even when
the Review is hidden, deleted or otherwise excluded. With no key, defer
installation to a future sweep, even during invalidation. This creates no
durable partition workflow, position, generation, proof of public absence
or negative cache. The next sweep performs the seek again. A Review arriving
after selection still uses normal publication and invalidation. Explicit
maintenance can still install an empty page. Pending invalidation keeps
the original initialization path for populated homes and continues to
withhold every public census result. Existing installations keep their own
continuation, reset, cut comparison and cleanup rules. The [growth check](../../test/content/growth-review-discovery.test.ts)
includes a 100-home selection with a growing population on one of them.
Opening and continuation seek the raw Review prefix on this index first.
Only these keys may consult the first Post and latest lifecycle change.
Read each through its own point lookup, retaining a Review with a missing
Post for the ordinary disclosure decision. Both the cursor and exhaustion
still count the withheld candidates. The growth check places unrelated
discussions before the matching prefix and probes the middle and end of
the populated route as well.
Each sweep runs at most eight partition children concurrently. Each child processes at most eight durable pages,
including cut resets, then yields to the next scheduled turn. It stops on exhaustion, preparing or unavailable;
exceptions use the bounded durable-step retry policy. Every page constructs the anonymous native source with the
configured reference signing keys and a fresh deadline. Restarted workers resume the stored signed continuation,
generation and CAS revision rather than a workflow-local key. No census-maintenance step changes public readiness.

## Verify the projection at read time

Every source read, hydration and page also reobserves the examined native thread, board and opening rows in its
final owner snapshot. A source-lifecycle mismatch returns changed (legacy pages return cut-changed), even when a
projection repair did not advance a domain position. Removed rows cannot compare equal; unchanged opening revision
IDs cannot stand in for lifecycle equality. The version includes live/availability/visibility and deletion state.
This adds one exact-key source query for at most 100 examined candidates, without reading bodies or refilling pages.
The census commit rechecks those source versions and their current dependency directory inside its CAS transaction,
so a repair between the producer's final snapshot and installation cannot commit stale contribution eligibility.
A changed commit observation resets the generation and signed frontier together, invalidating earlier page deltas.

Include a native projection revision for every observed home in the signed cut and source version, so
repairs invalidate exhausted generations without allocating domain publication positions.

`review_census_source_frontier` advances in the native writer transaction for changed Review thread/opening rows,
Review boards and retained dependency directory rows. Its route is the changed row's home; a shared Board invalidates
each captured cut that observed that Board home without enumerating its Reviews. No-op writes do not advance it.
Coverage and maintenance compare these keyed revisions even after exhaustion, reset a stale generation before the
next installation page, and retain earlier cleanup episodes. Older cuts without projection revisions require a
restart. This closes native source repair equality only; anonymous authority closure and public totals remain pending.

### Cost retained census page

- **Touches:** one coherent producer page and its real Content/Access/Semantic owner calls; one installation point
  before that page; one locked installation point, bounded previous-contribution points, retained episode inserts,
  contribution replacements and installation CAS after it. The existing coherent cut, including native projection revisions, is reobserved before writes.
- **Bound:** the page retains at most 100 episodes and 256 home observations. Installation adds at most 16 SQL
  statements and four transaction controls to the existing coherent-page operation. Previous contributions use
  exact `(route, thread_id)` keys; episode conflicts and foreign keys use exact `(route, thread_id, source_version)`
  keys. This bounds the store's work only. Nested authority examined rows/bytes and complete invalidation coverage
  still need derivation and Performance review before any public count ceiling or completeness claim.
- **Growth check:** [`test/content/review-census.test.ts`](../../test/content/review-census.test.ts) exercises native exact-target writes, resumed installation,
  duplicate completion, revision replacement, retained cleanup keys, empty installation and fenced reads. The
  independent 256/1024/4096 installation/transition/count measurements remain pending.

### Cost installation coverage

- **Touches:** one installation primary-key read and the existing native cut observation; no candidate page,
  contribution history, body, member enumeration or author presentation.
- **Bound:** at most five SQL statements and two transaction controls, one installation row, at most 256 keyed
  home observations and 256 exact projection-revision points, one indexed pending-work probe and one native frontier point. Changed, missing and fenced
  observations cannot report installed coverage. An installed cut still reports missing native eligibility coverage.
- **Growth check:** the focused census test distinguishes preparing, stale, empty and unavailable without reading
  retained episodes on a coverage request, and rejects exhausted cuts after native source/directory repairs or an
  older cut without projection equality; three-scale physical coverage measurement remains pending.

## Choose the required continuation proof

`read` and `hydrate` accept at most 100 IDs from one partition.
[Search’s partition reader](../search/review-discovery.ts) supplies the initial position as `cut` to
`page`. A continuation without the cut returns `cut-required`. A different position returns `cut-changed`
with no rows or exhaustion claim. A partition cut detects late local publications. It cannot prove stable
eligibility across other homes.

`pageWithCut` is the coherent continuation API. It signs the full last-examined `(route, thread ID)` key, population
frontier and all source/dependency home epoch and position observations. It raw-seeks every review identity, including
concealed or withdrawn candidates, and captures dependency rows before owner reads. It reobserves the same finite home
set after final hydration. A changed cut returns typed `changed`; pending invalidations return `preparing`; missing or
fenced native capabilities return `unavailable` with the named capability. Passing a bare key returns
`preparing` with `missing: population-cut`. New eligibility behind the raw frontier changes the source-home cut and
requires a restart. Installation, an empty eligible page, the durable census frontier or a local partition position
alone never certifies full population coverage.

Both page paths accept limits 1–25, seek at most `C + 1` rows for `C = 4L ≤ 100`, hydrate at most C candidates and
advance by the last examined full native key. Concealed rows count against C and are never refilled. Empty and sparse
pages preserve that progress; a continuation is returned only when an unseen raw row exists. `pageWithCut` reads at
most `D = 512` dependency rows and retains at most `H = 256` distinct homes. Exceeding either bound is typed
unavailable. The population index supports the ordered raw seek, the latest-change index supports the keyed journal
probe and the pending-work index supports the fixed existence check. No all-partition scan, count sweep, history walk,
request-time replay or second candidate store is added.

Keep Search's `page(..., cut)` contract compatible and require signed `pageWithCut` for coherent continued-population coverage.

### Cost current reads and hydration

- **Touches:** at most L ≤ 100 candidate identities, D ≤ 512 dependency rows, H ≤ 256 keyed home observations, one
  before and one final observation, two bounded pending-work probes and two bounded frontier reads. Each public
  candidate gets one Content owner read and one Semantic subject owner read. Concealed candidates return no document.
- **Bound:** fixed producer work is at most 9 SQL statements and 6 transaction controls before owner calls. Define
  `ContentOwner = (Sc, Kc)` for the bounded `readSubjectThread` plus its Access callees, and `SubjectOwner = (Ss, Ks)`
  for `subject:read` authorization plus `readSubjectReference`. Then SQL statements are at most
  `9 + L × (Sc + Ss)` and transaction controls at most `6 + L × (Kc + Ks)`. The existing owner methods retain their
  deadline, row and ancestry bounds. Dependency lookup is keyed; observations use partition keys; pending work and
  lifecycle version use their partial/latest indexes.
- **Growth check:** [`test/content/growth-review-discovery.test.ts`](../../test/content/growth-review-discovery.test.ts) measures current hydration after committed lifecycle
  changes at 256, 1024 and 4096 native reviews.

### Cost partition-cut pages

- **Touches:** one ordered eligible seek of at most C + 1 candidates, dependency rows for at most C selected
  candidates, two cut observations and at most C current owner hydrations.
- **Bound:** fixed producer work is at most 9 SQL statements and 6 transaction controls, plus
  `C × (Sc + Ss)` statements and `C × (Kc + Ks)` controls. L ≤ 25, C = 4L ≤ 100 and D ≤ 512. This preserves the
  established Search call shape, but the root-only continuation cannot certify cross-home population coverage.
- **Growth check:** the same three-scale test checks sparse page progress and current hydration.

### Cost signed coherent population pages

- **Touches:** one ordered raw seek of C + 1 rows, D dependency rows, two population observations over H homes, two
  indexed pending-work probes, two indexed frontier probes and at most C current owner hydrations. Continued pages
  also reobserve the prior signed cut before seeking. The durable lifecycle receiver still delivers identity-only
  work in fixed pages of at most 100 keys; the source does not infer receiver or Search drainage from Content work.
- **Bound:** an initial page uses at most 8 fixed SQL statements and 6 transaction controls; a continued page uses at
  most 11 and 6. Add `C × (Sc + Ss)` statements and `C × (Kc + Ks)` controls for owner calls. C ≤ 4L ≤ 100,
  L ≤ 25, D ≤ 512 and H ≤ 256. These are whole-journey bounds, including empty and concealed candidates; no
  refill loop resets the deadline or work budget.
- **Growth check:** `test/content/growth-review-discovery.test.ts` checks the 256/1024/4096 native populations,
  committed lifecycle invalidation, current reads, physical rows/statements/controls, bounded frontier memory and the
  ordered population index without a sort.

[Population assembly](../composition/discovery-adapters.ts) requires `pageWithCut`, including the
full-key frontier on continuation. A preparing source or changed cut cannot become a complete population.
Search owns [journal receipt](../search/review-discovery-receiving.ts), exact target writes, committed
receiving progress, the generation writer and the default supervisor. Check those before claiming convergence.

## Review discovery lifecycle and Search handoff

Retain identity-only invalidations, including concealed and disappeared reviews, and require current
native refresh before Search applies each receiving partition's ordered progress.

The actual shared callsites are `createContentWork` → `registerReviewDiscoveryWork` and the default
`registerContent` → `createContentWork`. They register `content_review_discovery_source` for the closed
`REVIEW_DISCOVERY_SOURCE_TYPES` original-event list and `content_review_discovery_dispatch` for the native
`com.rezics.content.review-discovery.opened.v1` and `com.rezics.content.review-discovery.progress.v1` events.
Both consumers use only the original log coordinates and type for durable delivery. A fresh Subject creation
can close at admission when the exact original is present and neither a work row nor a retained Review
dependency exists. A future Review supplies its own thread original.

The existing post-revision HTTP handler spreads `RevisionInputSchema` into `revisePost`; that handler and native
`revisePost` callers are the shared title-revision callsites. A review opening still accepts an optional `title`
under its existing author, optional revision precondition and authorization. The title and body revision commit
in the same transaction and emit the existing original revision event, including for a title-only edit.

Thread creation, opening title/body revisions, opening publication, soft deletion, restoration, takedown and
erasure invalidate their retained review identities. Replies have no opening-post dependency and therefore produce
empty source progress. Native subject lifecycle/identity events, account standing events, Realm lifecycle,
Realm bans, subject publication verdicts, resource grants and source-fence takedowns feed the same pipeline.
A gate event never supplies a public review document. Native reviews that began protected are present in the identity dependency directory and can become
public on a later gate refresh. Withdrawn and physically missing reviews retain their directory entries so removal
is delivered. Originals naming a thread directly invalidate that exact identity even when it disappeared before
the directory backfill. Board, pinned subject, author, opening post and immutable Realm ancestry supply dependency keys;
old keys remain useful for removing stale hits after native identity changes. Keep these dependencies
without a second public census or eligibility projection. Source tuples use the existing native
`semantic.source_candidate` relation and an exact `(route,source,external_id,field_group,subject_id)` index.

An original must match the retained `core.outbox` envelope, including data, subject and event index. An unavailable
or minimized original throws; it does not acknowledge missing work. Source work stores original partition, epoch,
position, event index, ID and type, plus identity scopes and a versioned continuation. It stores no old review text,
permission snapshot or author presentation. For one dependency gate, the serializable admission command checks
the exact retained directory key. An empty range records the completed source and its terminal progress in that
command. A review inserted concurrently also supplies its own thread-created original. A gate with retained
identities opens the usual work. The opening owns version 1. Each subsequent progress event names the exact
version committed with the cursor. Dispatch advances at most one matching version, ignores a superseded event
and stops at a verified terminal event. A future version or mismatched completion flag leaves the delivery open.
Every page reads at most 101 dependency identities, delivers at most 100, then CASes its source continuation.
Receiving commands are grouped by native review partition. Source, receiving and continuation transactions
release their checkouts between operations, including with a one-connection Pool.
A crash after any receiver commits repeats those identities before the source cursor moves. Unique original/review
keys make that replay idempotent. Different original positions are all retained; reordered native events therefore
request current hydration instead of restoring an older payload. Source-fence work additionally persists the subject
cursor and never walks all records belonging to a provider. Public exposure changes conservatively invalidate the
entire identity directory because a group may gate any ancestor; this is bounded identity work, with no review body scan.

## Deliver an invalidation to Search

Search's exact consumer event is `com.rezics.content.review-discovery.changed.v1`, registered in `CONTENT_EVENTS`:
`{partition, through, ids, origin:{partition,epoch,position,eventIndex,id,type}}`. `through` is the receiving journal
position; `origin.position` is the lossless original native log position, never the receiving event's position.
The event is a wakeup; replay/catch-up uses `readReviewDiscoveryChanges(pool, partition, after, limit, through?)`
from [`review-discovery-changes.ts`](review-discovery-changes.ts). Start `after` at `0n`; limits are 1–100. Continue with `next` and the returned
fixed `through`. Empty and final pages advance `after` through that cut. Changes include every identity regardless
of present eligibility. Positions from different original partitions are never compared. The append-only journal
has no pruning or expiration that could silently lose an unacknowledged removal.

`refreshReviewDiscoveryChanges(source, page)` calls the predecessor's existing `ReviewDiscoverySource.read` once
for the deduplicated IDs. It returns current `reviews`, explicit `removed` IDs, the independent `nativePosition`,
and receiving `after/through/next`. Missing rows and concealed rows both produce removals; dependency, disclosure
or hydration errors throw without advancing consumer progress. Search must serialize or CAS application per receiving
partition and commit the refresh and consumer frontier together. It must not apply a cached refresh after a newer one.
Final result hydration continues to call the existing `hydrate`, even while the index is catching up. Accounts still
owns current author presentation; Web owns reading surfaces.

`readReviewDiscoveryProgress(pool, {route,id})` exposes source work's version, completion and explicit continuation,
including empty source-fence subject ranges. Completion proves that original's current dependency keyset was
invalidated. Concurrent reviews or new source references behind a cursor have their own native creation/revision
events. Receiving journal completion does not prove that original-event dispatch is drained, nor that Search has
applied its generation. Current hydration is immediate native disclosure; index convergence still requires Search's
consumer and upstream effects progress. No collaborator query, indexing adapter, global convergence certificate or
native/main promotion proof is fabricated. New external gate event types must be connected explicitly by their owner;
raw SQL fixture changes and gate changes without a committed original event cannot wake a worker.

### Cost original admission and dispatch

- Admission touches one exact retained outbox event, one source work key and one native command. Dispatch
  verifies one retained event and reads one versioned work row before advancing a page.
- Each original has at most eight identity scopes and requires no review scan or hydration at admission.
- The [lifecycle fixture](../../test/content/review-discovery.test.ts) replays the opening and continuation,
  interrupts the source update after cross-partition delivery and verifies the terminal event.

### Cost cross-partition invalidation page

- Touches: one source work key, one dependency index range (101 rows), at most 100 receiving identity writes and a
  receiving frontier per affected partition, then one version CAS. Every committed mutation emits a registered event.
- Bound: at most 100 receiving commands, 100 journal writes and one source command per page; receiver replay probes
  at most 100 exact keys twice. Source tuples add at most one indexed subject probe per page. Resource-key duplicate
  dependencies are bounded by the finite native ancestor keys. Work grows with affected identities, not all reviews
  or provider history; global exposure changes affect the complete directory.
- Growth check: the focused lifecycle test adds more than 100 disappeared identities across native partitions and
  unrelated dependencies, checks bounded examined counts, continuation, replay and explicit removal.
  Measure physical block growth independently.

### Cost changed-source catch-up and refresh

- Touches: one active partition, one receiving frontier, at most 101 journal keys and at most 100 current review IDs.
- Bound: one sparse index range and one existing native `read` batch; current owner reads retain
  `REVIEW_DISCOVERY_BOUNDS`. No count, reply/history traversal, index query or extra public page reader is introduced.
- Growth check: focused lifecycle tests pin a journal cut while newer invalidations arrive, advance sparse progress,
  and distinguish current upserts from stale removals. Native hydration and index application remain separate costs.
