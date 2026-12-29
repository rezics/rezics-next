# Retire private fields in shared history

Follow the [shared-history producer](shared-history.ts) through its source, receipt and receiving copies. A
producer’s local coverage is only one input to [participant completion](erasure-contract.md).

## Preference history coverage

`createPreferenceCommands.setPreferences` declares its subject as a command producer. Before reading or changing
preferences it calls `declareCommandHistory` with its native subject, separately from automatic identity evidence.
The real Access permission preparation projects its verified actor, principal, human actor and delegated assignment
into the current transaction. It never derives a human from an automated account's current operator. Reconstructed
Actors, request JSON and a previous retry's proof cannot supply custody identity. The ownership, scope, version and
conflict rules stay in the existing command and Access formula.

The default `shared_history` WorkModule consumes the tombstone through native effect admission. Its opaque random
job UUID, immutable barrier and cursors remain in PostgreSQL; it creates no generic DBOS erasure execution.
Each [local work unit](../history/adapters/shared-history-work.ts) visits one physical partition, reads at
most eight account-prefix locator keys and invokes one physical minimizer. Unconverted artifacts record a technical
local gap while independent artifacts continue. Sealed empty prefixes have local `none` proof; previous applicable
artifacts retain local `erased` proof. Neither proves global absence. Consumer, work and committed Auth proof changes
redrive the affected pending job; changed registry generations redrive one job per unit.

## Register consumers and producer families

`HistoryRegistry.registerOwner` binds versioned native readiness for each closed artifact type.
`registerCoverage` declares which artifact types a family covers. It cannot establish absence.
[Zones](../history/adapters/zone-consumers.ts) registers command receipts and outbox events and declares
its family sources. Its durable work remains a separate gap. Preference and Library entry-retention purge receipts have no downstream response

consumer and both are registered for the existing receipt minimizer. The Library entry-purged event has no
projection subscriber; its exact effects dispositions are checked independently. Account-updated events await
Search's actual generation-specific consumer inventory. Other command owners must bind their actual consumer proof.

`stageHistoryWork` and `receiveHistoryWork` in [`work/history-enqueue.ts`](../work/history-enqueue.ts) retain exact opaque request/digest and scope
custody at origin and destination. Destination guards, locators and SDK `enqueueInTransaction` use one client after
releasing the origin. `settleHistoryWork` is the owning native handoff port, not a workflow-status observation.
Retired markers prevent re-enqueue after SDK deletion. Historical executions without registered owner readiness or
complete pre-serialization scope/budget enforcement remain pending, including Library's retention root/segments and
existing generic effects. Scoped execution production and stale application writers still require owner conversion.

[`history/adapters/receiving.ts`](../history/adapters/receiving.ts) exports `readHistoryReceivingReceipt` / `verifyHistoryReceivingReceipt` and
`readHistoryOwnerCoverage` / `verifyHistoryOwnerCoverage` with opaque WeakMap process capabilities. Exact receiving
proofs bind the barrier, physical locator, full role union and current partition epoch; verification locks the proof
and source on the account-home final command. Source loss alone produces no proof. Outbox slots with effect consumers remain pending receiving-copy binding
even after business completion; generic DBOS inputs/results are not erased by completing an effect. Family coverage uses a separate durable selected-family aggregate, never local job completion or an ACK.
`HistoryRegistry.registerFamilySources(family, version, sources)` declares the complete current/former producer
catalogue (at most 100 entries). Each entry fixes an artifact type, native producer name and producer version.
The declaration and `registerCoverage` cannot enroll historical sources or certify an empty prefix.

## Prove physical coverage

The default module in [`history/adapters/work.ts`](../history/adapters/work.ts) preserves the existing local worker and adds native family progress.
It captures the finite configured local `core.partition` domain and its routing generation. Each operational segment
visits one native home and reads at most 100 **raw**, unfiltered locator keys. Empty prefixes require the same native
source enrollment as occupied ones. It checks every configured producer's immutable original erasure version/time,
source cut, definition digest and current home epoch; a missing former producer is an exact family-specific gap.
Selected copies require the existing actual receiving proof, physical minimization/retirement and full role union.
Known foreign producers do not block an independent selected family; unresolved provenance stays pending.
The bootstrap reads at most 100 existing native history jobs per unit, with insertion admission covering late jobs.
Cursors survive restarts. Request reads perform only bounded exact aggregate/root/version key reads.

`core.history_family_enrollment` is the remaining **producer-owner native input**, not a public assertion port.
For each family, account root, configured physical home and current/former producer, its owner must enroll:
`{family, account_route, account_id, partition_no, artifact_type, producer, producer_version,
definition_digest, barrier_version, barrier_at, partition_epoch, source_cut}`. `source_cut` is a least-required opaque
locator (1–256 bytes) for that owner's actual sealed historical source inventory. The owner must first capture all
original/receiving role associations, retained deidentified dispositions and late-writer/handoff intents under its
native fences. The receiving worker validates the root, sealed native prefix and source versions and consumes the
actual copy proofs; it never manufactures this owner enrollment from registry declarations, current rows or Source
terminal proof alone. Native enrollment does not replace the consumer's independent Source proof.

Semantic and Zones must declare their actual current and former sources and enroll sealed inventories,
including empty prefixes. Leave enrollment absent whenever a physical store or cross-home writer fence
cannot be certified. Other families need their own registry entries and enrollment.

The opaque result binds the copied original root, selected family and durable proof identity. On the **same real
account-home final command**, verification locks the genuine current aggregate, source definition, original erasure,
account fence and native routing generation through commit. Native role/receiving/enrollment/physical-copy changes
invalidate the account fence; routing, epoch/restore, source definition and registry changes invalidate the domain.
A newly associated account invalidates the entire copied artifact's role union. Spread/cloned capabilities, wrong
roots/families/homes and changed versions refuse. Sealed native roles and minimized payloads remain irreversible.
No global, Search or Semantic final ACK is called or emitted by this path. Final shared-history ACK remains unavailable.

Cost: one physical home and at most 100 raw locator keys per operational segment, with at most 64 role keys per
selected artifact and a fixed producer catalogue bound of 100; native index seeks are `O(log R)`. No request performs
an all-home, account, role or body scan. Source and home coverage is finite operational work. Final reads lock only
exact root, definition, registry, domain, fence, home and aggregate keys. Measure growth for the whole operation.

## Enroll grant history

Access captures current/new/former direct native grant occurrences before destructive mutation, with original creator
and resource type retained separately. The grant trigger reads the new initialization marker
to capture the actual first holder. The [Context delivery port](retention-contract.md#native-context-ownership-occurrences) enrolls creator and owner occurrences
through Semantic's actual Source sink; unavailable or unresolved occurrences remain `pending`. This is historical provenance, never current permission or certification of former-owner
absence. Existing historical rows have no backfill, and Access's own provenance retention/cleanup remains its
separate obligation.

## Purge an ordinary record

Ordinary record purge imports Semantic's actual opaque `RecordPurgeAuthority` and its native read/lock ports,
independently of account erasure. `prepareRecordHistoryPurge` captures the exact immutable source bindings and a
fixed request deadline in a private process handle; `minimizeRecordHistoryPurge` rereads and locks the native
source through one physical effect and its local progress. Hold, restore, generation/version changes, original
committed deletion/expiry and current home epoch remain the source owner's authority. Source read failures
propagate; only actual source ineligibility returns null. The native issuer in this checkout exposes contribution
references; Context/Zone source authority remains the Semantic owner's dependency.

[`history/adapters/record-resource-adapter.ts`](../history/adapters/record-resource-adapter.ts) accepts the agreed input union independently of authority:

```ts
type ResourceRecordPurgeReference =
  | Readonly<{ kind: 'context'; contextId: string; deletionGeneration: string }>
  | Readonly<{ kind: 'zone'; zoneId: string; deletionGeneration: string }>;
type NativeRecordPurgeReference = RecordPurgeReference | ResourceRecordPurgeReference;
```

It maps only the original contribution tuple, `{kind:'context',contextId}` or `{kind:'zone',zoneId}` to the
existing source key. The actual typed subject, Context or Zone ID determines the home via `routeOf`/`partitionOf`.
The compatible `core.record_history_purge` discriminator defaults existing rows to `contribution`; those rows keep
non-null subject/candidate/revision and optional document, with no resource ID. Context/Zone rows require a resource
ID and null subject/candidate/revision/document. The union CHECK rejects mixed or incomplete locators; operational
fields and the existing primary key are unchanged. Restart validates the stored key and home against that typed
reference before requesting authority. No source observation or stored locator authorizes a physical effect.

The required native extension belongs solely in [`services/kernel/src/semantic/record-purge-authority.ts`](../semantic/record-purge-authority.ts):
`prepareRecordPurgeAuthority(deps: Readonly<{pool: Pool; clock?: () => Date}>, ref: NativeRecordPurgeReference,
context: Readonly<{deadline: number}>): Promise<RecordPurgeAuthority | null>`, together with
`RecordPurgeSource.reference: NativeRecordPurgeReference`. Its existing `readRecordPurgeAuthoritySource` and
`lockRecordPurgeAuthoritySource` must retain the SAME opaque authority, native lifecycle/version/generation,
original committed deletion, expiry, hold/restore locks and current home epoch checks for each variant.
`prepareNativeRecordPurgeAuthority` delegates contribution, Context and Zone references to the delivered
Semantic issuer through its exact `NativeRecordPurgeReference` union. History has no resource authority shim;
native lifecycle ineligibility remains the issuer's decision.

Original source writers enroll with the exact export
`declareCommandRecordSources(tx: CommandTransaction, sources: readonly RecordHistorySourceReference[]): void`
from [`history/adapters/record-source.ts`](../history/adapters/record-source.ts), before history serialization. The closed reference is
`{kind:'contribution',subjectId,candidateId,revision,documentId}`,
`{kind:'context',contextId}` or `{kind:'zone',zoneId}`. A command declares at most sixteen distinct immutable
references, including old/new/current versions when each is copied. There is no deletion generation at original
copy creation. This port associates ownership only; it confers no permission, validates no native source and
asserts no completeness. Source owners retain native writer/lifecycle locking and source eligibility. Semantic
owns adoption in its actual writers. No original command is inferred from a body, account role or guessed UUID.

Receipt/outbox codec hooks and scoped durable staging record the actual generated locator with its original
transaction, fence position and producer version before commit, preserving existing account associations.
Durable receiving copies exact original associations after releasing the source checkout. Converted associations
have explicit partial coverage. An empty page or one converted command cannot certify historical absence, a
sealed original inventory or a finite source cut; unconverted older producers remain pending. The current
implementation does not seal enrollment or claim late-copy exclusion: later real enrolled copies remain visible
through the pending index rather than disappearing behind a completed cursor.

Commands with a genuine complete compact native set use the mutually exclusive alternative
`declareCommandRecordSourceSet(tx: CommandTransaction, sourceSet: SemanticRecordSourceSet): void`, also
from `history/adapters/record-source.ts`, once before serialization. The sixteen-reference port keeps its original bound.
The native set has at most the original command limit of 512 exact members, including old/current revisions
actually copied and native terms without candidate IDs. No array, truncation, repeated declaration, fabricated
candidate or per-fact callback supplies this set. The set is an ownership locator, never purge authority or a
claim about older writers.

History aliases the original opaque `SemanticRecordSourceSet` from [`semantic/record-source-set.ts`](../semantic/record-source-set.ts).
Its source-owned `semanticRecordSourceSetLocator(tx,set)` validates the same command synchronously at declaration,
before nested serialization. The [native locator](../semantic/docs/lifecycle.md#native-command-record-sources)
is `{partition,transactionId,incarnation}`. History stores one header per source partition and original
transaction. Its immutable set incarnation, the transaction and the source partition travel together on
each actual codec or SDK artifact association, including Work receiving copies. The two UUIDs stay typed.
Producer version 1 describes the artifact contract. It carries no set identity. Position finalization
matches the exact set and original partition. A conflicting incarnation, position or artifact owner
aborts enrollment. Purge retains one verified incarnation per deletion generation, source and original,
checks that same identity through physical minimization and includes it in the restartable receiving ID.

A declared set may still be building. History persists `metadata_state='building'` with null member count and
digest, then finalizes the generated command position before COMMIT in the existing order. This is unresolved
technical metadata, never immutable membership or completeness. Semantic's native seal-before-COMMIT guard must
seal the source set or roll back the entire transaction, including generated artifacts and History associations.
History neither seals Source nor registers a substitute guard. Source owns begin/append/seal and actual
old/current/contribution/document/native-term membership with the unchanged 512 cap.

After commit, the real `readSemanticRecordSourceSet` resolves `{locator,digest,members}`. Native reverse lookup
uses `pageSemanticRecordSourceSets` with the actual narrowed original reference (including document/revision),
a string frontier and `progress|complete`. All producer pool reads finish before History opens the live native
source transaction for exact `verifySemanticRecordSourceSet(tx,locator,digest)` and enrollment. Only verified
native snapshots enrich building metadata. Immutable digest and count then stay fixed; no member vector enters
receipt, outbox or DBOS bytes. Reverse-index EOF does not certify older writers, a Source cut, receiving-copy
closure or term purge authority.

## Bind the Semantic source set

The [History adapter](../history/adapters/record-source-set-native.ts) binds the
[Semantic source set](../semantic/record-source-set.ts). Declaration fails with
`record_history_native_source_set_unavailable` if the producer cannot be loaded. Use the native issuer for
record lineage, compact512 and term writers. Validate the source cut, physical inventory and receiving proofs
independently. Metadata alone cannot authorize removal.

Each segment reads at most eight exact locator keys and applies one physical minimizer. Known co-located receipt
responses with native no-consumer dispositions, the closed Library entry-purged outbox event after actual effect
consumer closure, and native work already retired with verified SDK absence can make local progress. Other
consumer families remain pending until their actual owner supplies record-compatible closure. Receipt identity,
request digest and the existing minimized-result 410/no-reexecution behavior survive. Existing irreversible
payload/retirement seals still apply, and living accounts acquire no fabricated erasure barrier or receipt proof.
Active work requires source-bound native retirement before SDK payload changes; this port does not treat a DBOS
status as authority. Foreign copies consume the unchanged Source-owned prepare/read/lock/completion/release
receiving-hold exports and original opaque types from the delivered [`semantic/record-purge-custody.ts`](../semantic/record-purge-custody.ts).
[`history/adapters/record-native-custody.ts`](../history/adapters/record-native-custody.ts) imports that native module directly, without a structural cast or issuer.
The deterministic receiving identity uses its native UUID target codec.
Source preparation/read ends before receiving checkout; native receiving lock, physical minimization, copy progress
and native completion commit together. The existing empty `history.minimized` event gives completion callbacks a
real command position. Restart rereads the native hold at the deterministic receiving locator. A minimized copy
with `record-source-native-release-pending` remains discoverable until Source verifies actual native completion
and releases its hold; no returned flag, lease or timeout releases it. Hold/current generation/home/version and
restore exclusion remain the Source module's responsibility under that same native lock.

Source inventory sealing and verification consume the same native custody module. A valid Source cut, native
member-to-set inventory, History original/receiving copy closure and actual consumer closure are separate
requirements. No Source cut or known EOF seals History's historical copy inventory. Older unsupported writers
and genuine term purge authority remain explicit pending scopes.

The existing default history worker redrives one outstanding native record job per unit from its durable source
locator and reissues Semantic authority after restart. It adds no DBOS purge queue, account/global/participant ACK,
aggregate coverage certificate or second cleanup algorithm. No record completion is issued while original/receiving
inventory, source cut, late-copy exclusion or native consumer closure remains unsealed.

## Transfer original and private history

[History/Work](../history/README.md) owns selected-original execution. Accounts supplies immutable erasure,
source/target/role custody and native progress facts. Original job/home/phase/cursors, registry, identity and fixed
deadline remain bound across replay; operational checkout, callback identity and job lease confer no authority.
Current native validation surrounds released child work, with committed progress and original receipt identity
required before settlement. The locked job transaction records its exact successor and marks the original
advanced in one commit. Settlement compares that recorded successor to the current job and releases the
scheduling lease. A failed dispatch with no recorded successor still consumes its original allocation.
When that spent position becomes due again, the locked admission moves only its next check ten seconds
forward before reporting the replay refusal. Other due accounts can run while the original keeps its
identity, deadline, allocation and cursor. The same deferral applies when a registry change has moved
the job past an unfinished admission. Workflow completion does not establish physical custody.
[Selected local copies](../history/docs/family-coverage.md#retire-a-selected-local-copy) retain their
own due obligations and separate attempt budgets after the original advances.

The local History selection prepays up to three serializable attempts, including the progress
write and rollback. Only a server-confirmed serialization failure or deadlock, followed by a
completed rollback, can start another attempt. Each validates the locked position, registry,
barrier and original deadline anew on the same checkout. One durable entry funds that loop.
No new job selection, lease, debit, child callback, SDK operation or settlement can run inside
the retry. An uncertain commit still requires native progress evidence.

Access uses History's public application and contract entries for identity-unit admission, source inventory and
receiving vocabulary. The native History adapter binds Access producer and receiver capabilities in
[`composition/history.ts`](../composition/history.ts); the shared runtime defaults, server, worker and the explicit preload hook install that binding before a History facade
runs. The original actor, request, Source and absolute deadline remain the operands carried through selected work.

The complete parent formula remains the disjoint inclusive sum:

```
AccountsLocalControl + SourceHistoryNativeAllReachedCalls
                     + LibraryAllReachedCalls + AdditionalOriginalTransferControl
```

`ORIGINAL_AXES` is candidate keys, native rows, identity metadata rows, native points, witness keys, statements,
bytes and empty seeks. All eight dimensions need finite nonnegative overflow-checked bounds. Local control and
`ADDITIONAL_ORIGINAL_TRANSFER_CONTROL` include discovery, BEGIN/settings/COMMIT/failure ROLLBACK, allocation and
FK reads/writes, original/job/registry/barrier checks, progress, settlement and before/after callback controls.
Returned columns, vectors and JSON require independent maxima. Zero candidate/metadata/witness axes apply only
to bodies that perform none of those operations, never to missing child declarations.

Source's whole-call operand includes every reached/repeated History, inventory, receiving, H/G/A, outbox,
released/current/final validator, settings, failed attempt, rollback and settlement body. Library's includes its
actual page, verifier, planner, locked-plan, exhaustion, seal and final fence bodies. Source and Library remain
missing terms here: there is no adopted whole-parent numeric ceiling. Static bounds and existing native execution
seams are required; prepayment, no-refill ledgers and runtime-price metadata are not authorization prerequisites.
Publishing an interface or a local numeric subtotal does not supply these missing owner implementations.

Only `agent_verification_reversal` with `com.rezics.access.agent-verification.reversing.v1` uses identity fx
originals. The existing source command binds real intent, sealed native inventory, SDK obligation, physical
receipt/outbox, undo job, source home/domain and full role union. Its LIMIT 65 sentinel refuses more than 64 account
keys before a separate full-key barrier read. Source commit/release precedes receiving. The fx ten-attempt local
ceiling covers only source/receiving/replay controls, including scalar columns outside bounded JSON. Complete
SDK/framework dispatch, receiving, replay and rollback remain a separate missing child operand. Unadmitted child
work stays unavailable; registration, SDK status, EOF and successful callbacks never prove physical custody.
Source, Library and Search retain their independent custody and SDK closure boundaries. No native pass is claimed.
