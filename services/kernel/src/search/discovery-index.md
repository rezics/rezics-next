# Public discovery index

The mixed public index uses one generation and one ranking context for Subjects, Accounts and each admitted public
metadata kind. A candidate generation is identified by its generation number, database incarnation and physical index
UUID. Its registered kind set is frozen at allocation; replacement builds a new physical index and never reinterprets
an older generation or receipt.

**Decision:** A missing or preparing native producer omits only its own kind; a newly ready kind stays `preparing`
until a replacement physical generation publishes it.

## Producer readiness

The second-scope public metadata kinds are `collection`, `review`, `realm` and `template`. Their population producers supply
bounded raw-key pages, exact native observation positions and current keyed reads. Review population requires
Content's `pageWithCut` and retains its opaque continuation; the legacy key-only page cannot certify coverage. The
strict discovery codec keeps review `source_version` through durable actions and current equality. Search uses the
common generation and writer lifecycle; it does not create a second eligibility or reduction store.

The storage keys use `commerce` for `collection` and `content` for `review`, `realm` and `template`.
The Templates service owns [published head reads](../templates/discovery.ts). The [producer](../composition/template-discovery.ts)
requests at most 100 routed keys or homes per batch, using the public population index and advancing the raw key
even if owner checks withdraw every item. It joins the exact published revision by route and UUID on the same
snapshot as the partition position and Access account state. A template change event triggers an exact native
reread. Retaining the event key for a withdrawn row produces a deletion. Participation is outside this projection.

Platform and engine switches take effect at each current disclosure. The producer continues to consume publication
changes while a kind is disabled so restoring it needs no special replay. New installations still require a mixed
generation that includes the template frontier. See [Build, catch-up and publication](#build-catch-up-and-publication).

Decision: keep the shared discovery source contract in the declared `kernel-search` service entry; a separate package would require its own conformance vectors and two production consumers.

The composition root `createDiscoveryProducerEntry` constructs the owner-native Account, Collection, review,
Realm and template sources alongside the existing rated Subject source. It returns the public `DiscoveryProducerEntry` from
`search/index.ts`; the HTTP query service and default worker both consume that same entry shape. Search adapts those
sources for current reads and generation population. Registration alone is not generation population evidence.

The owner adapters use localized labels for Collections, Reviews, Realms and Templates.

The retained generation runner maintains up to six independent producer frontiers for Accounts, semantic Subjects,
Collections, reviews, Realms and templates. An absent producer or one reporting `preparing` or `unavailable` is omitted from its
candidate and current-reader slot. The omission appears with the available kind directory. A producer that becomes
unready during native work invalidates that work; an in-flight generation whose allocated owner is later omitted
retires rather than looping as unsupported kinds. Wrong owners, duplicate registrations, changed witnesses and
incomplete registered coverage remain errors. Each admitted producer advances only after its exact actions are visible
at the captured physical UUID. Existing active generations and relays remain available while a replacement prepares.
Native census or source-fence capability remains typed unavailable; neither counts nor empty scans certify it.

Only owner-approved public metadata may enter these documents. Realm rating figures, private Collection membership
and Collection predicates remain outside the public index. Current summaries continue to hydrate from their owners.

## Restoring an imported Subject census

Use the [database restore procedure](../../../../docs/development/database-restore.md) for a recovered database.
For a direct catalogue import, finish native identity and erasure work first. Keep writers and Search workers
stopped on the isolated target. Configure the target's `DATABASE_URL` and run
`bun run --cwd services/kernel search subject-census` from the repository root. The read-only audit reports
scanned and eligible Subject totals, partitions and mismatches. A mismatch exits with status 1. It can explain
a `DiscoveryCensusError` after Search exhausts a partition and finds more current keys than its owner reports.

For confirmed drift run `bun run --cwd services/kernel search subject-census --recover` and repeat the read-only
audit. The [Semantic owner](../semantic/search-census.ts) scans each active home in routed pages of 256 rows
under one repeatable snapshot. Its raw inventory and erased-visible ledger must agree before it can correct
the visible count from current visibility and redirect heads. Each changed home commits independently under
its original owner epoch, position and counters. A failed run can resume by repeating the audit and recovery.
Resolve changed owners or inconsistent inventory and erasure evidence at their source before proceeding.

After a clean audit, start the isolated native workers. Allow a pending initial generation to finish or rebuild
a previously served index with the command below. Confirm the new allocation, replay and public disclosure
before reopening traffic. The census command never changes checkpoints, identity gates or publication state.

## Build, catch-up and publication

An active generation created before template indexing keeps serving its existing kinds. To publish a replacement,
apply the Templates and Search migrations and run the updated worker. From the repository root, use
`bun run --cwd services/kernel search rebuild` with the [Kernel deployment configuration](../../README.md).
The [operator command](../../scripts/search.ts) first rebuilds Subjects, then requests a mixed generation and
observes the worker through publication. Check the command's `discovery` output and confirm the active kind
directory includes `template`. Re-enabling an existing template engine does not require another rebuild.

Allocation first binds the replay consumer, registered kinds and physical incarnation. Each supported native owner
population is exhausted independently by bounded keyset pages ordered by full `(route, id)` keys. A page frontier is
stored only after the shared exact-version writer settles its actions against the captured physical target. Native
positions are observations, not a substitute for enumerating every eligible key.

A fresh all-Book page can retain its intents in one home-bounded write, then settle their individual attempts
as a group after the refresh and closing physical check. Any prior copy returns the page to keyed high-water
and replay handling. This path has no first-birth proof. Index reads keep each empty-credit probe within 100
keys and [split saturated relation reads](../semantic/search-source-cost.md) under the original owner cut.
A verified winner at the exact immutable version with a different body retires the unpublished candidate.
The worker then builds on a fresh allocation while an active predecessor stays in place. A missing winner,
invalid identity or conflicting version remains a failed write.

Relays reread current owner truth for event keys and retain the actual source position as the external version. The
writer records a per-kind keyed deletion high-water, validates the target UUID and allocation incarnation, and writes
only to the target's write alias. A stale event cannot restore a deleted key at the same native position.

After population, checkpoint replay and owner reconciliation can advance concurrently. Reconciliation replays every
native metadata population before checking indexed identities against current owner truth. Native replay finds newly
eligible identities absent from the target. The indexed pass removes withdrawals. Each advancement selects at most
128 durable owner/partition frontiers and settles them in groups of at most eight. Every page remains bounded by its
native producer and commits its own cursor only after the exact target actions settle. A failed group drains before
its error is retried. Batching shares registry and capability-witness setup across the group, while each frontier
retains its own producer evidence.
Decision: Search discovery batches at most 128 durable owner/partition frontiers per advancement, with population concurrency 8 and final certification concurrency 16, preserving every producer evidence check and post-action cursor.
Initial population batches can commit empty first pages together after fresh capability checks. Each producer checks
for raw candidates in its exact homes. Review also compares fresh native cuts across two snapshots. A home with raw
candidates or an inconclusive observation uses the ordinary page and its continuation.
For a cold generation, an untouched frontier can settle initial population and certification in the same
checkpoint. Account and Semantic supply raw key absence beside their census in the native snapshot. Existing
producer cuts and physical generation custody cover the remaining owners. Every early certificate retains its home
and owner position for final full-inventory checks and replay. A first birth or authorization change can reopen its
home through those ordinary checks.

Eight alternating PostgreSQL 19.0 pairs settled 500 empty owner frontiers against the same cut. Median SQL executor
time went from 13.693 ms to 5.236 ms and median WAL went from 469,548 to 202,938 bytes. Each raw Account
or Semantic check used 100 index-only probes for 100 requested homes. Four native tests passed with 131 assertions.
They cover the 4,096 replay checkpoints, the active population inventory, concurrent home cuts and fences, and
64 mixed homes through early certification, first Account birth, replay, removal, and physical recreation.
[Allocation](../../test/search/discovery-empty-checkpoint.test.ts) ·
[Core snapshot](../../test/search/core-reconciliation-snapshot.test.ts) ·
[Finalization](../../test/search/discovery-finalization.test.ts)
Initial empty frontiers within a selection of at most 100 homes can share one complete search under physical
generation custody. A hit or inconclusive result leaves the ordinary eight-frontier waves in charge. Counts,
positions, ownership epochs and
Account and claim revisions are checked before and after that search. A hit in the union requires keyed reconciliation.
Core census and Account/claim witness callbacks share one live physical-pool read-only repeatable-read snapshot for
each wave's before observation, and a fresh snapshot for its after observation. Both owner censuses and the
Account/claim witness still run, with one census query per native Core owner where supported. All nested reads
settle before failure or release, and neither snapshot crosses external Search I/O. A concurrent native cut or
fenced home remains unqualified, as exercised by
`test/search/core-reconciliation-snapshot.test.ts`.
A changed observation restarts that producer's native pass. For Collection, Review, Realm and template, a complete initial
native page with no keys, records or continuation can settle both passes in one turn at or beyond the stored
population position. The wave proves zero indexed hits for the exact owner, kind and partition under physical
generation custody. A fresh owner read must agree on position and epoch before Search commits the observed position
under the bound generation. A hit or inconclusive shared search receives ordinary raw and keyed reconciliation. The durable `native_complete` flag
distinguishes raw completion from indexed-hit exhaustion. Reconciliation repeats when native positions or owner
revisions move. Publication requires every
producer population to be complete, replay to be current, all reconciliation partitions to be certified and the
physical UUID to remain unchanged. Only then does an observed alias switch make the candidate active; the former
generation becomes retiring after that observation.

Once all admitted owners have certified their homes, a moving Core head schedules an early recheck of up to
100 affected homes, including while replay catches up. Each metadata owner supplies its own position. Up to 128
reopened frontiers can take an ordinary reconciliation step in that turn. A newly eligible identity missing from the
index reopens its native population. After repair, publication reads replay freshness again and checks a fresh
inventory of all 4096 homes. Each block of up to 100 homes can share one bounded read per metadata owner.
An unavailable shared read returns the block to the ordinary owner waves. If Content observes a change between its two empty-key Review snapshots, Search
requests one fresh pair under the same maintenance deadline. A second refusal leaves publication pending.
The inventory check can reopen changes in several independent blocks during the same turn. Publication waits
for the resulting frontiers and a fresh full inventory.

The finalizer can advance six existing certificates together after all native readers observe the new head
and the Account epoch, Account revision and claim revision still match. One batch checks at most 64 positions
in total, starting after the oldest certificate at each home. Each position must contain exactly one intact event
in the original epoch. A Semantic locator completion needs its completed delivery and the original event in
that epoch. The source position can be at or before the oldest certificate. Within the suffix, only an earlier
[canonical delivery proved by the same scan](../../test/search/discovery-finalization.test.ts) qualifies.
The receipt accepts the Core envelope's 19-digit sequence and the plain decimal position used by explicit locator
scheduling. A Search writer notification needs a position recorded by the ordinary Subject
publication gate on a different physical target. The gate records its consecutive fence, cursor and release
positions in the same commands that move it. Copy drains, index writes and erasure jobs supply no such proof.
Semantic canonical-generation announcements, handoffs and delivered notices also qualify when the event has
its exact native home and payload. These commands maintain notification progress and Realm rating order.
Search still requires a current replay checkpoint and fresh observations from all six owners. A suffix from
position zero must contain every intervening event in the certified owner epoch.
The update locks the exact generation, active home, caught-up receiver and original certified owner rows.
Homes beyond the current suffix allowance remain eligible for the next turn. A proven suffix can wait for its
own replay checkpoint with the existing certificates retained.
An incomplete proof leaves the affected home on its existing reconciliation path.

[Semantic prepares the fixed statements](../semantic/discovery-write-preparation.ts) for this advance and for
[Book withdrawal publication](discovery-copy-intent.ts). Search keeps the physical checks, client and dispatch.
Both operations bind their evidence inside the update. The Book writer prepares publication before settling
the copy and still publishes after an idempotent settlement so a lost publication can recover.

Empty native partitions register replay with the Core checkpoint sentinel `(epoch NULL, position 0)`. Nonempty
partitions retain their actual epoch and position; subsequent relay advances use the ordinary checkpoint CAS.

The maintenance runner verifies the active population inventory when it observes a generation or changes its required
owners, and every 30 seconds thereafter. Between inventory checks, a maintenance turn seeks the incomplete and
uncertified partial indexes. Reopening certification invalidates the retained inventory immediately. The scope is
one active generation in one runner. Allocation adds all home rows in one transaction, and retirement removes the
whole generation. The request-time capability and currentness checks still use their own native observations.

## Retirement

The old generation continues receiving relays until it is no longer active. Retirement stops its relays, verifies and
deletes the exact physical index incarnation, then reclaims bounded copy locators, population rows and checkpoints.
Account erasure retains its late-item acknowledgement protocol through retirement. Generation observations establish
index readiness only; current owner authorization and disclosure checks remain authoritative.

The actual default worker path is `worker.ts` → `createKernelWorkModules` → `searchWorkModule.register` →
`startSearchIndexing` → `startDiscoveryIndexing` → `advanceDiscovery`. The worker root injects
`createDiscoveryProducerEntry`; its returned producers feed the six independent population, relay and
reconciliation frontiers. Publication requires complete populations for each registered producer, caught-up replay,
current keyed reconciliation, the current registry, the captured physical UUID and durable native frontiers to agree.
Current owner hydration alone does not make an incomplete generation ready.

Current Subject and Account disclosure run independently within one four-home admission bound. Each owner
retains its own admission, hydration and final checks before Search returns candidates in the original order.

Community's native `realmDiscoverySource` returns the complete `RealmDiscoveryDependencyReadiness` through the
Search Realm adapter's `source.dependencies`. Search retains the entire ready result, including opaque
`generation`, `cut` and capability fields, in `discovery_generation.capability` with the observed physical UUID and
allocation incarnation. Population, relay, reconciliation, activation and final disclosure recheck that binding.
Collection pages also retain their native partition epoch; Review caps each request at Content's native `REVIEW_DISCOVERY_PAGE_LIMIT`, retains the signed `pageWithCut` continuation and
rejects a changed cut instead of retrying it indefinitely. Installed machinery and matching counts confer no coverage.
Pending Review lifecycle invalidation and a race on the first Review page defer population without changing the
installed capability. Neither outcome advances the frontier. Current readers still apply the native readiness probe.

Decision: replace the physical candidate on a native capability or epoch change, retaining the active target while the
replacement prepares; never reuse external-version or deletion evidence across epochs, even at equal positions.
Abandoned candidates retire immediately; a previously active target retains the ordinary retirement interval.
Collection, review, Realm and template reconciliation positions are compared only to their respective native readers. Core
partition heads continue to certify Accounts/Subjects and relay checkpoints, not metadata domains.

Each worker step snapshots configured producer readiness. Requests resolve the same availability against the active
generation; only admitted kinds receive current readers and final capability checks. Omitted states bind into the kind
directory and cursor digest. An availability change uses ordinary worker advancement to allocate a physical
replacement; requests keep the active generation in service while that replacement prepares.

For producer i, complete preparation costs `sum(P_i * C_i(B_i))` plus actual action bytes, writes and durable state;
the 128-frontier selection and eight-page concurrency change elapsed time, not that sum. A reconciliation restart adds
another native raw pass and indexed cleanup; an epoch replacement adds a fresh physical population. Neither term is
absorbed into a retained-count cap. Final certification still examines all 4096 partitions. It reads Account witnesses
in bounded groups of 100 and checks the native current position for every admitted metadata producer in each home,
using native empty-key batches where available and at most 16 partitions in flight. Empty reads and terminal pages
still count.
Unchanged keyed replay verifies the exact visible winner before advancing.

Review's `C_i` includes five Content snapshots, two ancestry walks (`d <= 33`, `2d+25` local statements), Semantic
reference transactions, nested Access/preparation/citation and optional question work, and full admitted body bytes
before excerpting. Route-range plus ANY requires examined-row and physical-prefix measurements. Native all-pool
1x/4x/16x measurements, including unrelated growth, sparse/all-rejected candidates, maximum bodies, nonstandard
citations and replay, remain outstanding. Source counts and output limits describe bounds only.
