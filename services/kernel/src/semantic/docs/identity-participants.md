# Mapping, Search and Library participation

[Kernel Semantic](../README.md) · [Identity publication](../identity-epoch-contract.md)

## Bounded native mapping and fixed participants

Required `semantic/identity-epoch-mapping.ts` export `stepIdentityEpochMapping: IdentityEpochStep` receives only
`(pool, {jobId, epoch})`. It reads the persisted frontier and affected changes, commits one bounded unit and returns
`{job, frontier, state, work, receipt}` only after effects/frontier receipts have durable custody. Re-delivery after a lost
result reads committed progress. Continuation and workflow arguments/results follow the
[kernel's bounded job step limits](../../../README.md#bounded-job-steps). Group membership is stored in the work index, never workflow JSON.

Mapping maintenance covers actual direct redirects, revision/account backlink effects and indexed member/link
maintenance. A page is at most 100 raw rows; full inbound/outbound degree is paged, never scanned in one request.
Each native transaction visits ONE actual home. Release it before another home or Search engine, recording enough
intent and per-home receipts to resume a partially applied cross-home page safely. Do not keep one 4096-home
transaction. Existing `moveMergePage` uses phases links/outbound/members/done with 100-row SQL keysets and native
commands. It is behavioral evidence; its old numeric-UUID preference, bare projection events and old completion
condition do not implement the new admission or publication protocol. `reverseAccountAgentLinks` records/restores
only verification-scoped Context/property/source/statement/filter rows; its synchronous loop needs durable frontier
binding, not a full-degree request loop. Stored personal references are never move inputs.

`IdentityEpochParticipants` is the EXACT closed trusted composition object: version 1, `search-canonical-index`
and `library-private-follow-counts`, each `IdentityEpochStep`. Participant functions receive job reference only and
obtain affected originals/new terminals through `pageChanges`, plus their own persisted native progress. No caller
page/epoch override, arbitrary HTTP callback, request-selected participant, or default successful adapter is legal.
Each owns effect/frontier atomicity, monotonic native progress and durable ACK delivery. The returned receipt uses `IdentityStepReceipt`; the producer must persist its frontier, scoped completion
observation and effect references atomically with that native receipt. `reconcileStepReceipt` runs only after releasing
that home, rereads this actual record, and records control custody. The ACK is a persisted
job+epoch+participant-version completion record backed by exact per-home/engine receipts. Crash between local
commit and control ACK must redeliver the SAME receipt; a lost ACK cannot permit early publication. Local receipts
and retained work cannot be discarded before control has safe custody. The coordinator reconciles actual records,
not the function's returned `complete` field alone. Concrete ACK storage/delivery lives with STORE and producers;
no generic caller-facing `ack(true)` port is exposed.

The existing Search binding is `searchWorkModule` -> `startSearchIndexing` -> `createSubjectIndexer`, using
`semantic/search-source.ts`'s `subjectSource`, `subjectIndexName`/`subjectAlias` and per-generation `subjectConsumer`.
The indexer uses 256-ID source chunks and `refresh: wait_for` bulk before its ordinary partition checkpoint.
Those are actual subject index surfaces, not a complete epoch observation or a private/public disclosure grant.
Search must export a real `IdentityEpochStep` adapter for its canonical index and prepared rows. The concrete producer is
`search/identity-epoch-participant.ts`, `createSearchIdentityEpochParticipant({search,prefix,routeKey,receiving})`.
The composition root supplies `receiving` through `searchIdentityReceivingComposition`.
Its current native support/receiving boundary fails unavailable; the declaration is not complete coverage. It must bind the physical target,
incarnation and complete canonical observation at this epoch, keep one public terminal document and unique prepared
rows per generation+canonical ID, and preserve original support and last-eligible-original behavior. This ACK is
DISTINCT from ordinary projection checkpoint and privacy-reduction ACK. Source/public projection and current privacy
narrowing remain separately owned work; do not fork their public-filter contract or require a new engine/certificate.

Library must export a real `IdentityEpochStep` adapter under the existing fixed `library-private-follow-counts`
name for ALL Library canonical records; `library/identity-epoch-participant.ts` exports `stepLibraryIdentityEpoch`.
Library and Search bind live Source maintenance, producer roles and native commit through the
`identity-adapters/index.ts` public entry. Its native Source invalidation
and six-driver planner are bound. Empty-home coverage seals after a committed original scan; homes with collections still require Source manifests. It receives the same
affected-original/new-terminal stream, re-keys in <=100-row steps, and ACKs before
publication. Support is per (canonical target, follower); totals change only at 0->1 / 1->0. Derived pair/support/total
rows live in the canonical-target home; stored follows stay in the source owner home. Admission uses
`admitHomeEffect` in the destination effect transaction. A global epoch pre-read is not an atomic fence. Old-destination
applies reject, then reread current source+mapping. Crossing-epoch cleanup, delayed first positive and terminal account
purge must never resurrect a pair or total. Existing follow/listing helpers do not provide that proof; neither an
assumed noData ACK nor a new account generation or private-fact mirror substitutes for it. The required bounded
owner-candidate and structural-support directory is covered by this SAME participant, as specified below.

Required `semantic/identity-epoch-coordinator.ts` exports `resumeIdentityEpochJob: ResumeIdentityEpochJob` and
`waitIdentityEpochPublished: WaitIdentityEpochPublished`. The final binding serially drains mapping, invokes the fixed
participants, reconciles their committed ACKs and publishes once. It registers through existing `WorkModule.register`
and `WorkContext.addEffects`, `DBOS.registerStep/registerWorkflow`, `WorkClient.enqueue` with stable job workflow ID
and `return-existing`. The admitted-event effect and its coordinator segments use the existing governance queue so a backlog of
ordinary effects cannot delay the first coordinator enqueue. Each wake rereads the saved job and enqueues the
deterministic segment with `return-existing`; concurrent deliveries converge on that segment. Account verification and reversal wait for publication from the separate workflows queue. Existing
segments keep their stored queue and subsequent segments use the governance queue.
`composeWork` launches DBOS once. `KERNEL_WORK_MODULES` owns default binding and `startWorker` owns lifecycle. No scheduler/process/second launch or independently invented maintenance engine.
STORE and mapping import only native dependencies and these types; participant producers import STORE/types;
the composition root binds concrete participants and Search receiving; the coordinator receives them as ports.
Neither participant waits for or imports the coordinator.
Accounts and ordinary callers bind last, after their actual response contracts and native prerequisites exist.

The coordinator now exports these two functions and registers through the existing Semantic module. Control
reads `prepare_job`/`prepare_epoch` with pending custody: a preparing job owns the prepare reservation, and
acquisition mirrors that job into pending before promotion. Publication clears prepare and pending locators,
then revisits admission so every planned home, bridge and Source hold is released. Produce still runs inside
the original Source maintenance frame; Search and Library reconcile their own native receipts there. Lifecycle
owns platform-native inverse removal on the same control home; Identity does not borrow editorial write-basis
for finish-close. Accounts are pre-armed with each grant action on their token before identity installation,
and cancelled admission retains source rows until that Lifecycle removal. Each finite
DBOS segment contains at most 100 pages and enqueues its deterministic continuation with only job/segment locators;
it releases its queue slot rather than waiting for a child on the same bounded queue. Wait follows that workflow
custody but returns only after rereading the actual published job and control. The [mapping implementation](../identity-epoch-mapping.ts)
acquires its own receipts. Search and Library must independently establish native coverage and custody before ACK.

Ordinary `createKernel` / `server` / `worker` install those participants through
`composeSemanticIdentityParticipants` and `composeSemanticDomain` as `IdentityEpochParticipantPorts` on
`SemanticDomainPorts.identityEpoch`. Library custody and Search currentness remain that version-1 pair; Rating
review, Content lifecycle (batch cover reads and imported-tuple routing), hashing, routing and the fact store are
the other installed adapters. Inward subject, summaries and bulk HTTP resolve Content lifecycle through
`adapters/ports.ts`; they do not value-import the native cover adapter. Contract/core/application add no SQL. Cost
stays on this document's identity-epoch derivations. Compact tests pin fake-port load and ordinary composition;
native epoch growth remains later acceptance.

### Complete Library canonical coverage under the fixed participant

The SAME version-1 `library-private-follow-counts` identity participant covers every canonical directory,
candidate, support, first-apply registration, follow, total, pending/published fence and prior-effect custody.
All six member, entry, label, session, copy and output drivers are included, with working/ready bases, accepted
meaning and exhaustion evidence. Owner state chooses the highest live native `entry.owner_write_seq`, preserves
conflicts, unions labels and keeps sessions/copies distinct. That sequence increments in the SAME successful
set/clear/Undo transaction; Undo is a new write despite historic dates. The
[native owner write sequence](../../library/owner-write-sequence.md) owns the allocator, private counter/columns
and integrated set/clear/Undo callers on that same authorized command. Bounded legacy NULL migration, cutover
and canonical readiness require separate checks. A missing sequence cannot decide order. Successful equal-value set still allocates;
archive sequences never compete as live state and Undo allocates afresh. Timestamps, UUIDs,
`type_source_position`, per-slot revisions or invented legacy ordering cannot substitute. Clear and replay retain
their native meaning. The counter requires its own exact Library terminal cleanup after T fences writers;
Semantic reference exhaustion cannot certify that cleanup.

Directory discovery is structural `(original,scope)` existence/extrema, not one locator per fact. It covers never-
positive first apply and hidden/excluded/order support too. Its EOF requires drained native registrations and
custodied OLD/NEW work. Follow support is per `(canonical target,follower)`; totals change at 0-to-1/1-to-0 only.
Derived pairs/support/totals live in target home, stored follows in source owner home. Current account terminal
fences remain separate. Actual follow ACK with directory incomplete MUST refuse publication; an interrupted legacy
canonical_source_fact insert without a follow ACK does not establish this negative. No third identity participant,
follow-only ACK or transfer to the Library A5 erasure participant is allowed.

Apply the [publication invariants](../identity-epoch-contract.md#invariants) to every structural job.

Structural jobs cover merge, unmerge, repoint and account-agent changes. Overlapping changed groups serialize; disjoint changed groups can make concurrent progress under ordered control-resource acquisition.
The exact union of the affected groups, including their terminals, is admitted at **4096 originals maximum per
resulting group**, before pending epoch, revision, redirect, mapping, index, participant or outbox effects.
Two input IDs do not imply two originals. Unmerge binds the prior `undoJob` and the original to restore to self; its verificationReceipt is non-null only
for an Accounts reversal. Repoint moves one original to the named terminal. A split checks all resulting groups; overlapping membership counts once.
Overflow is `identity_group_overflow`. Missing/incomplete/moved ownership cannot become a small or empty group.
No structural effect overlaps a job that changes the same group; an overlapping intent receives `identity_epoch_busy` and retries with current truth. Disjoint groups remain independently admissible. The same immutable receipt and intent find the same job instead of allocating another epoch.
Conflicting reuse is the existing idempotency conflict. Authorization still precedes receipt lookup.

The control command commits the pending epoch, immutable admitted intent, affected-original work index and durable
wakeup before structural effects begin. It retains the last published epoch. No lease, workflow timeout, ordinary
projection checkpoint, elapsed time or failed I/O can mark completion. A crash remains pending; resumption starts
from the committed frontier and exact job identity. Publish once, only after mapping/index maintenance and both
fixed participants have actual durable ACKs for that job and epoch. Failure leaves truthful pending state.

Canonical lists prepare while pending; their signed cursors bind the published epoch and restart after a change.
An affected point reports pending while its required mapping is unready. Unaffected points and fresh creation remain
usable without waiting for the catalogue's list barrier. Mapping explicitly depends on one bounded current-control
observation and coherent epoch revalidation, with released source connections as specified below. Source privacy and eligibility are independent
of job completion: both the original and terminal need current native admission. A public terminal never exposes
a hidden original; an arbitrary representative cannot stand for all originals. Preparation must find the last
eligible original through maintained support, without a page-local deduplication claim or repeated home sweep.

Entries, labels, sessions, copies, follows and Collection occurrences keep stored ORIGINAL IDs, notes, dates, order
and multiplicity, with each original still addressable for editing. Only derived mappings, support and canonical
indexes re-key. New writes resolve the current terminal with native admission. Canonical state chooses the highest
native `entry.owner_write_seq`, retaining conflicts, unions labels and keeps sessions/copies distinct. The owner
partition counter increments in the SAME successful set, clear or Undo transaction; Undo is a NEW write despite
historic user dates and retained accepting pin. Epoch maintenance reads that sequence and never allocates it.
Use the [Library allocator](../../library/owner-write-sequence.ts). A timestamp,
UUID, per-slot revision, `type_source_position`, zero initialization or assumed ordering cannot substitute.

The fixed version-1 `library-private-follow-counts` step covers EVERY Library canonical record. Its historical
name does not restrict its ACK to follows. There is no third participant, identity job, queue, component shape,
transaction-ID shape or callback ABI. The same job/epoch/input descriptor and native receipt protocol applies.
Coverage includes:

- Canonical source facts for all six existing drivers: member, entry, label, session, copy and output; their
  working/ready generations, source/identity bases, checkpoints, candidate seeks and pending/exhaustion state.
  Existing physical `library.canonical_source_fact` keys are `(route,collection_id,generation,basis_digest,
  canonical_subject_id,stored_subject_id,driver,fact_id)`; `canonical_source_state` is keyed by
  `(route,collection_id)`. Their presence is storage evidence, not a working producer or readiness certificate.
- Owner candidate records keyed by owner/source incarnation and canonical subject, and their structural-support
  directory keyed by original and exact owner/source/driver/fact locator. Cover every supporting original, including
  a hidden original, negative/tombstone support and a never-positive first apply. The directory is an internal
  maintenance locator, not Access, membership authority or a new private-fact mirror. It must discover affected
  owners through indexed bounded work, never an identity-job scan of all Libraries or a per-request home sweep.
- Canonical entry state/conflict winners under the existing native owner write sequence, union-label support,
  independent session/copy support and curated occurrence/output candidate support. Preserve every stored original,
  occurrence, note, date, order, multiplicity, accepting pin and unrelated later write. A source's ready pointer
  alone cannot authorize a canonical candidate or prove all support was rekeyed.
- Follow source-replacement delivery, old/new canonical target pairs, per-target/follower support and totals,
  pending/published identity fences and independent current source-account terminal fences. Canonical totals count
  a follower once at positive support; only 0->1 and 1->0 transitions change the total. Negative first applies and
  delayed deliveries retain revision/fence protection. No ready zero is inferred from missing producer data.

Before dispatching a page, persist its COMPLETE expected effect manifest: each old canonical removal, each new
addition, owner-candidate replacement, directory OLD-key removal and NEW-key insertion, source-basis invalidation,
pending fence and eventual published fence. Include all preceding pages and retained half-effects. Identity work
uses exact old/new terminal and source locator, not just its endpoint vector or the observed count of follow rows.
Each home commits effects, manifest progress and exact native receipt together under the actual same-effect
gate/account fences. Release ALL source/Library clients before another home/control/engine checkout. The receiving
control command takes durable custody of every expected receipt; an empty manifest created without authoritative
directory coverage is incomplete. No blanket `noData`, callback return or missing-row-as-empty inference is legal.

FIRST APPLY is part of this invariant. Directory registration/support application and identity gate installation
serialize in the actual destination home, including first-absent gate insertion. If first apply commits first,
its directory and support are included in the retained input/dirty head and rekey manifest. If installation wins,
the stale apply atomically rejects and retries from current source/mapping/account truth, or commits durable
retry responsibility under the new epoch. A source command already committed but not yet registered must have
durable delivery custody visible to closure; it cannot fall between enumeration and directory publication. Directory
rekey is not complete until both OLD removal and NEW insertion, concurrent registrations, pending/published fences
and all first-apply obligations have receiving-owner/control custody. Saved empty pages do not close newer work.

The final Library ACK binds the SAME native transaction ID AND component, job, epoch, step/version and complete
scope. `publish` rejects `identity_participants_incomplete` when even ONE canonical-directory, candidate, support,
first-apply or prior-page effect lacks custody, EVEN IF every follow pair/support/total effect is complete. A
follow-only ACK is invalid for this scope and cannot be upgraded by relabelling its receipt or by the coordinator.
The minimized completion manifest retains proof of directory coverage and all prior effects through reclamation,
replay and terminal erasure. Local published fences may be installed while the owning job is pending; no reader
treats that local installation as permission to bypass its publication predicate.

Native negative schedule: retain a real owner with canonical candidates and a follow, admit the real job, complete
actual follow effects, then interrupt directory OLD removal/NEW addition or concurrent first-apply custody. Attempt
reconciliation/publication with the real saved producer receipt: it must reject and remain pending. Also race first
apply on BOTH sides of gate installation and crash between directory halves/source commit/control custody/ACK.
Full completion requires actual directory, canonical driver, follow, support, total and fence receipts and all prior
effects; resume the SAME job, idempotently redeliver lost receipts, publish once, then assert canonical reads and
unchanged stored originals. Completion must wait for directory and Core receipts even if Follow is complete.
Exercise interruption after follow settlement and before directory completion with the actual receipt layout.

For Members GET derived preparation, use [the Core operational transaction](../../command/operational.ts)
with its fenced owners and atomic durable intent. `noEffect` forbids domain writes. Access retains source
intent and operational records. Missing directory or first-apply work cannot count as `noData`.
