# Qualify or retract a public discussion

[Kernel Community](../README.md)

A [source change](../../content/discovery-mutation.ts) can invalidate a Realm rank. Compare [current source evidence](../discovery-source.ts) with [the projection](../discovery-projection.ts) before [disclosure](discovery.md).

## Public Realm discussion discovery

[Popular and Trending](discovery.md#public-realm-discovery) rank originally public discussion
starts over complete UTC days. The public reader can show the selected Realm avatar. Counts stay
private. Only the original creation can confer qualification.

Content supplies the native `realm-discovery.changed.v1` catalogue entry and per-thread contribution.
[`prepareRealmDiscoverySource`](../discovery-qualification.ts) verifies explicit public Realm state and
independent anonymous `realm:read` at the originating command T. Access evidence and exact routed anchor reads finish
before the thread command opens its home. Realm `discovery_epoch` changes durably with visibility/state/host changes;
metadata-only head edits retain it. A return from protected visibility starts a new epoch. An original private
creation can never acquire qualification on replay, publication or delayed delivery. Epoch initialization does not
scan old content or infer historical publicity. The source's original epoch never changes.

The exact source read/apply preparation contract is exported by Content's `discovery.ts` as `DiscoverySourceFact`,
`readDiscoverySource` and `prepareDiscoverySourceApply`, with `DiscoveryDelta` defined by the closed native schema.
It supplies source version/state, not current rank eligibility. The aggregate must independently validate the current
Realm binding and epoch; original-public evidence alone cannot authorize current disclosure.

Content's `discovery-mutation.ts` now supplies the outer native preparation/fence/acknowledgement/effect/outcome
phases for point deletion/takedown, the existing bounded author-erasure page, post restoration and appeal reversal.
`DiscoveryOperationReference` is exactly `(route, intent, generation)`; `readDiscoveryOperation` and
`readDiscoveryOutcome` read the committed source preparation and guarded native outcome. `commitDiscoveryFence`
accepts only that reference and reads its actual preparation before entering Realm home. `projectDiscoveryOutcome`
reads actual terminal source evidence, assigns absolute versioned contribution or board state and resolves just its
exact fence. It accepts no success assertion. Outbox envelopes are verified by the registered Content effect.

`readRealmDiscoveryGate(client, realmId)` supplies `{realm_epoch, generation, settled}` for one exact routed key.
`readRealmDiscoveryChanges(pool, {realmId, afterGeneration, limit, deadline})` is the additive internal consumer
interface. Its exported `RealmDiscoveryChangeValue` is the closed union of thread absolute `DiscoverySourceFact`,
board `{boardId, sourceVersion, published}`, epoch, and gate `{settled}` records. Each
`RealmDiscoveryCommittedChange` contains `realmId`, `realmEpoch`, decimal `generation` and `previousGeneration`,
the actual native executor `transactionId`, and `value`. `RealmDiscoveryChangePage` contains `changes`, the consistent
native `head` gate (or null for an absent Realm), and `next`. Generation frontiers are internal decimal strings,
never public cursors. Limits are integers 1–50. Invalid input throws. The reader checks native partition ownership
and deadline, then reads at most that many committed records in ascending generation and the head in one released
repeatable-read home snapshot. `next` is the last returned generation only while more committed work exists;
otherwise null. Missing log work below the head is unavailable, never invented empty success. Partition moves,
fencing, transport failures and deadlines remain native errors. This mechanical read supplies no person permission.

The append-only `realm_discovery_change` log is keyed `(route, realm_id, generation)` and has no expiry or pruning.
New Realm generations start at zero. Every actual mirrored thread/board change, exact fence install/resolution and
epoch transition appends a record in its original Realm command and advances the Realm generation by exactly one,
with the preceding committed generation recorded explicitly. Multiple records in a command have consecutive
predecessors and the same executor transaction id. Epoch transitions never reset this frontier. Repeated versions,
authorized replay and repeated fence operations append nothing. All producer commands lock the native Realm row
before mirror/fence writes. Deferred native SQL triggers append after the executor callback supplies its actual
transaction id; failure rolls back the original mutation too. A fact plus exact gate resolution commits atomically.
The native changed event is only a Realm/epoch wake hint. Committed log reads are the evidence.

The forward migration neither scans old threads nor invents historical log records or predecessors. A pre-log
Realm whose generation already advanced without retained log evidence stays unavailable on that missing range;
consumers must never guess a baseline from its mirrored rows. New deployment activity uses the zero-based log.

The consumer must read this genuine log through its real pool, require its local `appliedGeneration` to equal each
record's `previousGeneration`, enforce original/current epoch rules and native source-version deduplication, and
assign absolute states. Repeated old records are no-effect; gaps or conflicting predecessors remain unavailable
and retry the native read. It preserves its exact checked input across that released read and its own home write.
A step consumes at most 50 records. Epoch events reset eligibility without scanning sources. A board changes only
its eligibility and at most 31 buckets; thread caches retain original identity/day/absolute contribution even while
board eligibility is false. Old-epoch cleanup and expiry are independently bounded; neither log records nor timers
confer permission. No sourceVersion is a generation, and no raw delta change is a count to sum.

Pending or mismatched generations are unavailable. The projection applies native facts to its bounded
buckets before advancing its generation; disclosure requires equality with the current settled native gate,
matching epoch, current rollover and independent current anonymous Realm/lifecycle/publication checks before
and at final disclosure. Mirrored thread/board facts contain no person identity, bodies or public count. The
aggregate never calls source abort, changes source phases or resolves fences. Aggregate and public API ownership
remain separate from this producer.

Same-home container lifecycle writers are covered by database guards on the source:
Realm visibility and state changes advance its epoch and discovery generation atomically. Metadata edits retain
them. Every same-home lifecycle command must call the delivered `bindRealmDiscoveryCommand(tx)` in its native
command body, before commit, so the deferred epoch log uses that executor's transaction ID. An unbound writer
cannot commit an unlogged state change. `readRealmDiscoveryEpoch(tx, realmId)` rejects another partition.
The container lifecycle owner must retain the Context pointer and original Realm binding, use these ordinary native
state writers and check lifecycle and publication before and at final disclosure. A removed container has
no Global fallback. Readable orphan resources remain distinct
from removed resources. A restored container starts a new epoch; old contributions do not revive.

Preparation, fences and outcome acknowledgements each release their connection before the next home. Source
application and ABORTED recovery compete on the same source operation row, so an aborted generation cannot later
apply and an applied winner cannot clear as abort. Terminal fence tombstones survive delayed installation. Only
terminal unprojected source operations are recovered, 50 indexed due keys per partition step in the existing native collection
step. Unknown/live source outcomes remain pending; there is no timeout-based fence clearance or new scheduler.

Source qualification, epoch changes and source invalidation touch exact routed keys with constant rows/statements
plus bounded native Access work. The projection handles at most 31 day-bucket keys per affected
board, durable bounded pages for multi-board changes and O(changes log R) rank maintenance.
Measure the [ranked reader and worker](discovery.md#public-realm-discovery) separately.
