# Withdrawal, account closure and physical cleanup

[Kernel Search](../README.md)

Withhold a revoked result immediately. Use the original worker and real copy locators to remove it from active, rebuilding and retained generations.

## Deletion lifecycle

[Deletion](../../../../../docs/capabilities/accounts/deletion.md) governs user-owned data; [first public scope](../../../../../docs/products/scope.md)
includes Search, facets and discovery. The public subject index is a disposable projection, never a second
authority for personal or private source state. [Semantic](../../semantic/README.md) owns subject/contribution truth,
[Content](../../content/README.md) owns content and moderation, and [Accounts](../../access/README.md) owns account erasure.
Those source owners enforce soft deletion, the 30-day restore window, legal holds and least-data purge, including
private-data removal and retained public-contribution de-identification. A hold preserves source evidence, not public
disclosure. Search neither starts a second restore clock nor preserves hidden data as evidence.

Search's account-erasure inventory follows the actual stores and producers:
The version-1 `search` account-erasure wakeup is registered in the existing work module before the optional
indexing-config return. It validates native envelopes, rereads the exact Access obligation, persists Search's
account-home progress and enqueues the participant on the effects queue. Missing configuration stays pending even
when indexing is disabled. This is not final participant closure. The
[implementation contract](../../../../../docs/capabilities/search/publication.md#account-erasure)
requires owner inventory with source-disposition and receiving receipts, plus the existing identity
participant's durable writer guard. The delivered native Source page and terminal-proof ports are consumed
from their canonical module paths. `SubjectSource.read/count`, Semantic local erasure and callback
coverage hooks cannot supply those proofs. The worker performs native copy work independently; the final ACK
requires the actual sealed all-home Source terminal proof in addition to page custody, retained-copy cleanup
and native writer drain. The proof reader needs only the pool and optional clock; full Access/route configuration
is used only by the page factory, bound through the existing kernel Access composition.

`stepRetainedObservationErasure(pool, {partition,registration,observation,incarnation}, search, context)`
is the native finite cleanup primitive for inventory-located observations. It validates the original retained
UUID, closes observation admission, yields while a use lease remains, then removes one lease, PIT or execution
per step. A shared PIT can transfer custody to another inventoried member on the exact same target.
Only the last member removes the PIT. It needs the exact native receipt. Missing configuration or ambiguous cleanup
retains custody. Prepared generations enter `erasing` before their duplicate payload is scrubbed, preventing
late recapture of that immutable generation. The observation's own payload is removed child-first, including retained repair effects and page intents
before their execution parent. Reusable
registration definitions and other observations survive; owner inventory must separately locate any applicable
definition or sibling copy. `removed` describes this one observation, never sealed population or account erasure.
Expired leases do not certify unknown first-apply requests: source receiving and the writer guard still own
their reconciliation. This primitive supplies no retirement or alternate ordinary writer.

Retained PIT cleanup validates the exact native `pits[].pit_id` and `successful:true` receipt before releasing
custody. HTTP success alone, a generic 404, a missing receipt or another PIT's result leaves cleanup unresolved;
OpenSearch reports shard cleanup failure inside an HTTP 200 response. This local receipt is not a participant ACK.

Search stores distinct record classes:

| Class                        | Actual custody and erasure disposition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Physical subject copies      | `document.ts` copies labels and aliases into `names`, descriptions, `name_sort`, selected public statement values and nested facts/qualifiers, subject IDs, security revisions, public Collection counts and published rating figures. Account-agent names and public personal facts really enter these documents; no actor column does not imply no personal data. Replace/remove each exact affected document in active, rebuilding and grace generations, including copies no current API returns. Keep eligible public contributions with de-identified attribution (`Deleted account`); erase private, unlisted and already-deleted material and account-personal copies. Source owners decide and minimize truth; Search repairs their exact derived copies. |
| Pending external writes      | Source snapshots, prepared bulk bodies and requests already dispatched to the engine can outlive T. Resolve the real write/winner and drain or reject ambiguous late effects in every applicable generation before acknowledgement. An old source version can write again after native delete-version pruning; a lost checkpoint CAS cannot undo it.                                                                                                                                                                                                                                                                                                                                                                                                               |
| Platform generation metadata | Physical index identity, aliases, mapping metadata and `core.consumer_checkpoint` partition progress describe platform generations, not an account's payload. Retirement removes an old physical index before its checkpoints. Account cleanup cannot delete a whole index to erase one account or infer completeness from checkpoint completion.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Existing coverage metadata   | `db/search/schema.sql` has `index_prefix_control`, `index_incarnation` and `index_home_coverage`, including bounded population frontiers and attempt/home observations. These are existing platform maintenance metadata, not an account ownership inventory. Their presence supplies no erasure certificate, all-role locator or foreign-write drain; this contract does not revive the retired home-certificate ABI or its CAS-only proof. The default worker's participant inventory is the live OpenSearch subject generations (UUID and name); empty settings are actual no-data, and discovery Account copies stay on their own purge path.                                                                                                                  |
| Stored templates             | Versioned query scripts installed by `query.ts` are platform configuration, not saved personal queries. Released template IDs/source remain immutable and installation does not expire older scripts; no per-account script purge applies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| In-process/request state     | Source snapshots, hit hydration, request/filter plans and outgoing bodies are transient; the service retains at most four generation freshness readers and four kind-digest snapshots by LRU (presentation cache cardinality, covering the three live generations), and definitions cache schema patterns. Eviction drops cache ownership only: pinned KindSnapshot objects and in-flight generation readers keep working. Search has no account payload cache to enumerate. Current request disclosure must apply T, and worker snapshots/bulk bodies remain pending external-write obligations until settled, rather than becoming a new durable private fact store.                                                                                             |
| Cursors                      | Search/rating continuations are stateless encrypted, principal/request/generation-bound tokens held by the caller. There is no server-side stored cursor payload deletion job. Disclosure and continuation fences still apply at use.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Shared Collection visits     | Search keeps a commitment, lease, checkpoint, watermark and optional PIT reader in `collection_visit` at partition zero by episode. `collection_visit_result` adds terminal, original, occurrence and sort bytes per terminal. Sort keys can reveal normalized titles and scores. Expiry blocks use and the [worker](../collection-visit-drain.sql) drains children before releasing the slot. The commitment omits raw requests and cannot enumerate an account’s copies. Require source-role locators, late-write fencing and exact PIT disposition before attesting erasure. Idle cleanup alone supplies no account receipt.                                                                                                                                    |
| Shared title windows         | A [title window](../collection-title-window.ts) uses one slot in the same table. The episode holds an incoming-page commitment, checkpoint, watermark and up to 101 tuples of terminal, original, occurrence and name-key digest. The checkpoint can reference a denied support. Treat the identifiers and digests as sensitive. This window has no child order, title text or PIT. A replaced page loses its episode. Expired rows use the same worker. Replacement and expiry give no account-wide deletion receipt.                                                                                                                                                                                                                                             |
| Shared artifacts             | Receipts, outbox events, editorial provenance and DBOS workflow/step payloads belong to shared-store minimizers under [Deletion item 4](../../../../../docs/capabilities/accounts/deletion.md#account-erasure) and their native exact-locator contract. Search producers must enroll exact personal-copy locators atomically; Search cannot attest those shared payloads erased, scan their JSON or replace their owner's minimizer.                                                                                                                                                                                                                                                                                                                                                     |

Semantic excludes the original personal agent from Search as soon as Access commits the account erasure.
The ordinary writer, rebuild key pages and Source receipt observations use the same indexed decision.
Verification can move a backlink to an independent catalogue subject, so the lookup uses the original
derived agent ID. Eligible contributions keep their public terms and unrelated statements. Relation targets,
credited names, descriptive item values and qualifiers omit attribution to the erased agent.
A partition counter tracks visible excluded originals for count reads. Statement projection checks only
the native item IDs in its admitted window, in batches of at most 256. The physical cleanup and receipt
contract below still applies to every affected generation.

### Visitor PIT disposition

A visitor relevance build owns an independent `collection_visit_pit` row by episode.
The [claim](../collection-visit-pit.ts) records the opening lease, prefix, cluster UUID,
physical index and UUID, shard count, then the exact native locator, due time and eventual
close ticket. Keep this inventory private. It survives result reclamation. The
[shared debit](cost-filters.md#visitor-relevance-readers) precedes any possible open.
A dispatched request with no reliable locator stays charged. Its late response can still
attach to that original after the request or header has expired. Unknown custody requires
reconciliation even after the engine's nominal five minutes.

Attach before validating the opened shards and scoring. Without adoption the locator is
due at the opening lease deadline. A failed attachment can release an unretained claim
only after exact deletion. [Apply](../collection-visit-apply.sql) moves the due time together
with the results, watermark and reader. Each renewal must use the same cluster, physical
generation and locator. Refuse a different returned locator without adopting or deleting it.
This relies on stable engine routing and same-context renewal. An engine that creates
independent successors would need separate proof and funding.

Seal or withdrawal makes the original due immediately. Abandoned readers expire with
the build. A [worker ticket](../collection-visit-pit-due.sql) fences further use while
cleanup retries independently of result pages. Require the original cluster and HTTP 200
with [the exact deletion receipt](../erasure-pit.ts) even for an expired PIT. The
[refund](../collection-visit-pit-settle.sql) matches episode, ticket and locator, then
removes custody and releases the debit atomically. Keep unresolved openings and closes
in place across restarts. Account disposition still needs role discovery, late-effect
fences and full participant proof.

### Native account participant

The default Search worker registers two [native tombstone effects](../erasure-delivery.ts), even with
public indexing disabled. For a fresh relay slot, [admission](../erasure-admit.sql) checks the original
outbox position and payload, the terminal account, its authentication fence receipt and its versioned Access
obligation. Both effects retain their requests in the same account-home progress row. The relay opens the
Search locator, persists the obligation and [closes its own receipt](../native-handoff.sql) in one transaction.
A rollback leaves no claim or completion. Previously committed open receipts and unproved SDK copies retain
their independent obligations. An old header cannot schedule itself.

The native worker selects the oldest due obligation and leases it for fifteen seconds. An attempt token
fences rescheduling. A process loss leaves the last committed cursor recoverable by another worker.
Personal cleanup latches applicability and removes the terminal account's recent state under its fence.
A permanent contribution barrier precedes indexed pages of at most ten terms. The owner verifies the
barrier and absence of both personal stores before accepting this part. The existing one-command,
one-partition rules and current Source checks still apply. Disabled Search cannot establish absence
of historical projections or prepared resources.

Final cleanup commits **before** calling
`acknowledgeErasure({ pool }, { accountId, participant: 'search', outcome: 'erased' | 'none' })`.
The Access command in the account's partition rechecks the immutable Source receipt and commits
the Search acknowledgement marker with its own decision. The permanent acknowledgement
is immutable and independent of effect dispatch, workflow history and checkpoint completion. `erased` means actual
cleanup; `none` means actual no-data applicability. Known incomplete or unknown cleanup, unfinished Source
minimization, unresolved custody or an external write keeps Search **pending** and permits neither false outcome.
This participant is one obligation of the shared coordinator, not proof of the whole launch gate, backup expiry,
restore, legal-hold or retention-engine implementation.

Every actual account role and provenance copy needs an indexed native locator owned by its producer: author,
editor, uploader, delegate, operator, member, acting human and any other actual role. The derived
`accountAgentId` is one actual locator; it proves neither all-role coverage nor verified-terminal and foreign
completeness. Discover affected subjects/dependencies only from the account's indexed raw keys and exact copy
locators. No name search, account-wide JSON scan, global subject scan, arbitrary delete-by-query, whole-index
account purge, central ownership graph or permanent soft tombstone substitutes for those producer relations.

Before completing an account, require the producer's all-role affected-Subject and dependency locators,
minimized-source completion and the foreign drain. Current source suppression alone cannot establish
physical deletion. The [late-write cases](../../../test/search/late-write-pruning.test.ts) require protection
against physical resurrection after pruning, even where every public read already hides the candidate.
`searchWorkModule` registers both tombstone effects and ordinary services. Receiving controls the indexing runner.
After Search assertions the native harness reaps its owned worker. The worker's drain and fixture teardown provide no proof of Search completion. Shared-fixture native cases run one at a time.
Permission-check SQL keeps one `deadlineLive` alias plus the `live` column policy-core reads.

The [native participant acceptance](../../../test/search/erasure-participant.test.ts) freezes default-module
registration (also with no Search configuration), actual Auth step-up approve/execute through `deletePersona`
using the same `PersonasOptions` as `createPersonas`, effects draining and real `readErasureStatus`. It uses one
owned kernel fixture, real credentials, Access, native subjects/Source and the full default worker in a separate
SDK process. It observes exact fixture-owned document locators across grace/active/rebuilding generations and
original public APIs, eligible public contribution/provenance minimization, an old native transport request and
native delete-version pruning, final acknowledgement and immutable replay. Missing producer capabilities remain
concrete prerequisites; a pending outcome alone is not a passing cleanup case. The broader all-role, verified
terminal, foreign dependency and private/unlisted minimization matrix remains unclosed until real producers exist;
no fake callbacks or manufactured locator/Source/ACK ABI fill it.

### Account participant cost

- Touches: native account obligation/event, producer-owned affected-subject and copy locators, each bounded live
  generation, native Source minimization/current dependencies, real sink visibility/drain and separate account ACK.
- Bound: keyset pages follow only the account's own indexed raw keys and explicit byte limits, children before
  parents. Release each database connection before another partition or engine I/O. Existing Source chunks accept
  at most 256 IDs; generation admission caps the live set at three. Total cleanup grows with actual account copies
  and external writes, never unrelated subjects. Bulk success, refresh, authentication denial and checkpoint/CAS
  completion alone do not discharge that work.
- Growth check: native all-generation/current-disclosure/replay/barrier cases first. Actual three-scale locator,
  cleanup and shared-store costs remain mandatory after the real producer exists; a timing-only or bounded-output
  result supplies no cost proof.

### Native maintenance

Recent retention uses the UTC hour from the Kernel clock. The worker seeks the oldest due home
and [deletes at most 100 still-expired keys](../recent-prune.sql) in that partition. A restart
continues at the first remaining key without traversing empty homes. Only the matching prior
hourly schedule is retired. Existing workflow history remains independently accountable.

A hidden Subject retains its exact source ID for paged trending withdrawal. The permanent block
and ten-term page commit before the worker removes the due key. For Knowledge, the native queue
retains only document and publication IDs. The worker asks Content for the current selection,
then consumes that exact attempt in the same transaction as any nominations. A replaced or withdrawn
selection cannot authorize disclosure. Review wakeups advance the current receivers in the relay
transaction. Late or duplicate events cannot rewind a receiver's high-water mark.

## Restore and physical retirement

Source delete, takedown and restore must publish the source changes consumed by `indexer.ts`. The relay re-reads
current state rather than replaying old bodies: a missing/hidden/redirected subject produces an engine delete, and a
visible subject produces a replacement document. Source restore advances the source partition position; the new
snapshot position becomes the external version for reindexing in every live generation. Earlier writes lose while
the engine retains that version; native delete-version pruning still requires the pending-write resolution above. Search does not restore documents independently of source eligibility. Complete
invalidation and default-worker convergence remain pending proof under the [outcome harness contract](../../../test/search/README.md).

Physical cleanup uses existing operations only; there is no separate Search 30-day personal-data purge job:

- Per-subject bulk delete/replacement is bounded by the deduplicated affected IDs in one default 64-envelope batch
  (`b <= 64,000` for command-produced logs), one action per ID per live generation. See [Document build, bulk and erasure](cost-writing.md#document-build-bulk-and-erasure)
  and [Outbox batch](cost-writing.md#outbox-batch); this is asynchronous projection repair, not a source purge deadline or a promise
  about immediate reclamation of engine storage.
- Discovery defaults to every five seconds. Older generations remain live for the default 15-minute grace measured
  from the active generation's activation timestamp, then retirement issues one whole-index DELETE and one SQL
  deletion of at most 4,096 checkpoint rows per generation. Engine work scales with that index's stored data; SQL
  work is the [Retire](cost-generations.md#retire) bound, not constant whole-index erasure. Failures retry on later discovery; absent
  activation timestamps and newer unfinished generations are retained. Rebuild admission caps generations at three;
  it does not impose an expiry on an active or unfinished generation.

## Retained copies and replay

Personal cleanup and the retained-copy directory run even without a Search engine. When configuration
blocks the next action, Search persists `configuration-unavailable` and schedules a durable check in 30 seconds.
It leaves the received frontier and independent Source proof untouched. Semantic custody can advance its own
terminal chain. Once configured, Search resumes the same obligation, including the exact physical inventory
and both Source checks. A scheduled check or completed personal cleanup cannot supply the Search ACK.

One worker turn consumes at most eight native copy pages under a shared five-second deadline.
Unready Sources, personal pages, live readers and other temporary prerequisites preserve their retry.
A fresh request sends no account identifier, payload, result or error to a workflow store. A new
successful turn supplies no evidence for historical SDK copies. The [native restart test](../../../test/search/erasure-participant.test.ts) follows one deletion from
disabled registration to configured acknowledgement. The [Source restart test](../../../test/search/erasure-source-restart.test.ts)
checks that reconfiguration preserves the requirement for a fresh receiving receipt.

Native retained-copy admission advances `search.retained_copy_directory.copy_revision` atomically with registration,
observation and prepared creation. Erasure traverses those actual homes and immutable registration ranges,
closes observations, drains their real references and scrubs independent prepared payloads. A changed admission
revision reopens the range, including empty/excluded captures and older incarnations retained under a reused name.
Deploy the retained-copy directory migration before the matching erasure readers and capture writers.
During this rollout the original scalar counter remains authoritative. Both reader versions see the same
revision, and both writer versions take the original target write lock. Complete the erasure reader rollout
before applying the admission-lane activation migration.

Activation gives each admission transaction one of 32 counter rows per target home. Each original native
insert increments that row in the same transaction, including an independent prepared header and the
observation that captures it. Reference acquisition, locator renewal, deletion and exact insert replay
leave the watermark unchanged. The directory sums the original scalar and committed increments on the
eraser's statement snapshot. Publication continues to fence actual copy admission and inspect native custody.

After activation both capture writer versions can enroll. A pre-directory eraser that missed the rollout
cannot read the renamed scalar and returns pending. To reverse activation, roll back the activation migration
while the directory readers still serve. It drains admission, folds committed increments into the original
scalar and restores the original writer lock and trigger atomically. An independent writer already holding
a child table makes the cutover retry without a partial change. Roll back the directory migration only after
rolling back the matching readers and writers.

The native Account Discovery purge remains separate; its local cleanup no longer acknowledges all of Search.
Personal recent/trending cleanup records its own progress; only the all-copy worker can send the final ACK.

Physical reconciliation uses current Source through the same ordinary Search writer, then its publication
fence/drain/adopt extension before compaction. Search writes each affected live target before waiting for
terminal proof to drain the page. Consecutive historical roles can reuse a single-key physical effect after
compaction and release. Each target must still have the same settled native writer transaction, current
owner and incarnation. Search compares that writer's fresh projected action and version with the
search-visible engine result and rechecks settlement. A changed or missing witness takes the ordinary repair
path. Each historical role still supplies its own held Source page and receives independent verification.
Fence strings are persisted locators and are revalidated by that
native guard. Active, building and retiring physical UUIDs remain required. Unregistered native generations,
incomplete population, missing deployment configuration, producer or native guard remain pending. The existing native Search writer supplies its extended guard through
`SearchErasureRuntime.writerGuard`; no callback can certify completion.
