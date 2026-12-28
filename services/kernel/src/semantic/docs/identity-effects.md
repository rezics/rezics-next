# Native effects and fixed participant custody

[Kernel Semantic](../README.md) · [Identity publication](../identity-epoch-contract.md)

A native effect checks and locks job/original/destination mapping gate in the SAME home transaction as the write.
Global pre-read is insufficient. Installation serializes against legitimate old-epoch first apply: if apply commits
first, include its effect in retained rekey input; if gate installs first, reject/redrive that apply atomically.
Wrong destination, native transaction, scope, owner or obsolete epoch rejects. Release each home before visiting
another home or engine. Persist cross-home OLD withdrawal/NEW addition intent and both receipts; neither half
can disappear at an empty frontier. A stale delivery rereads current source, account eligibility and mapping.

Mapping work covers direct redirect/revision/account backlink and indexed member/link maintenance. Existing
`moveMergePage` links/outbound/members/done phases and `reverseAccountAgentLinks` provenance are behavior evidence,
not this protocol's publication condition. Retain bounded frontiers instead of synchronous degree exhaustion.
Affected changes keyset-merge at most two flat immutable streams plus constant exceptions, with one shared durable
step allowance including overlap, duplicates, lookahead, rereads and retries. Never fetch the full allowance from
each stream or inspect row 101 free. Equal keys are consumed together; exact before/after includes terminal/self,
split/repoint and explicit restored original. No personal reference becomes a move input.

At first absence the native gate/guard uses at most one indexed handoff-state probe/write in the effect
transaction, with native unique insertion/locked recheck. A lock-timeout or skipped row is contention, not proof
that capacity is full or an effect is complete. Capture that work and any trigger/index/FK work in native Cost.

Each producer atomically commits its effect/frontier/native receipt and exact job/version/scope completion
observation. After releasing the home, control resolves that ACTUAL record by transactionId AND component and
takes receiving custody. Lost ACK redelivers the same receipt. Receipt or function `complete` alone is not proof.
No arbitrary callbacks, caller booleans, request-selected participant or default noData ACK is legal.

## Native STORE and effect boundary

The [native adapter](../identity-adapters/index.ts) exposes `identityEpochStore()`.
Follow the [store contract](../identity-adapters/identity-epoch-contract.ts) through these operations.

1. Ordered native control resources and a first-resource job home; a durable routed job ID, native bigint target
   epoch, immutable intent and existing receipt reference; partition-local published basis and reservations; exact group cardinality and affected-original index.
   Durable JSON serializes bigint as canonical decimal strings, never Number. A job contains no client result vector.
2. `bindReceipt(pool, authority, {intent, receipt}) -> Promise<IdentityReceiptBinding>` performs current native
   authorization before any indexed receipt lookup. Fresh coherent cap collection precedes claim/history writes.
   The binding home is the actual actor/account route, with the unchanged `identityReceiptKey` tuple. It commits
   pending intent digest, generation and exact proposed job/home/epoch, releases, and returns committed custody.
   The proof exposes `partition` (binding home), `generation`, `transactionId`, `jobHome` and immutable `job`
   (`jobId`, bigint `epoch`). Callers route admission with `binding.jobHome`; opaque in-process verification
   rejects caller JSON. The locator does not grant Access.
   `admit(tx, {intent, receipt, binding}) -> CommandResult<IdentityJobRef>` runs at that first ordered group home.
   Calling `bindReceipt` again after reservation independently verifies the committed native job and publishes the
   immutable accepted pointer at the binding home. `prepareAdmission` composes those three released stages.
   A pending replay recovers that same reservation before collecting a fresh basis. A failed provisional basis
   can advance generation only after real irreversible first-absence/close receipts at every planned home;
   all generations and closure custody remain retained under the same receipt/digest. No elapsed-time expiry.
   The old transaction-only signature requires genuinely colocated receipt and group homes. It verifies
   real ordinary authorization (or the exact persisted platform decision), receipt/intent equality, complete group
   membership and the cap before writes. Pending plus wakeup are atomic. The final user DTO receipt cannot be
   manufactured as successful by this internal admission result. Typed failure codes are `identity_group_overflow`,
   `identity_epoch_busy`, and `identity_participants_incomplete` for the conditions named here.
3. `initializeSubject(tx, original)` in the real revision-1 creation transaction. It records an exact initial-self
   mapping from actual creation; it does not infer self from a missing row, touch Search or advance a structural epoch.
   `writeSubject`, unlabeled account-agent birth and imports bind it after the revision-1 insert, under native
   `subject:create` authorization and the executor transaction identity. No per-read lazy write.
4. `findJob(tx, receipt, binding?)` requires current native authorization before replay/conflict disclosure,
   an explicit released binding proof for a foreign binding home, and the exact native job-home transaction.
   A locator or reconstructed JSON object grants neither custody nor Access. `readEpoch`, `readJob`, and
   `readMapping` remain native observation, not permission. `absent` is established
   native absence, `unavailable` names bootstrap/missing/moved owner, and `pending` names the affected job. Unaffected
   point reads inspect their indexed local mapping; they do not enumerate the affected group or all homes.
5. `pageChanges(client, job, after)` uses the immutable affected-original keyset and returns at most 100 changes with
   before/after terminals and a bounded continuation, including self rows/destinations needed for split and repoint. Pending jobs alone expose this keyset.
   It does not return personal references or a privacy-filtered representative vector. This is the concrete input
   shared by Search and Library; both consume the same job and page through the store themselves.
6. `admitHomeEffect(tx, effect)` locks/compares the persisted job/mapping gate in the SAME native home transaction
   as the effect. Structural effects bind job+original; follow-count effects bind original+destination+epoch.
   It returns void, never a cached certificate. Wrong native partition, obsolete mapping, stale epoch or out-of-scope
   job rejects. A global pre-read followed by a later other-home write is insufficient.
7. `publish(tx, job)` consumes durable native completion records for mapping and the fixed participant version.
   It reconciles participant ACK receipts with exact job/epoch/version/work scope before atomically publishing.
   `reconcileStepReceipt(pool, receipt)` first resolves the exact committed native producer record identified by
   `{job, step, version: 1, native: {partition, epoch, position, transactionId}}`, validates its work scope and
   observation, and takes control-home custody with idempotent ACK delivery. Missing/uncommitted/conflicting
   locators reject; the locator alone does not certify completion. It takes no caller booleans, result vectors, callback assertions, elapsed leases or noData claims.

Bootstrap must establish complete membership/cardinality/mapping and readiness for actual legacy originals and
redirects through indexed bounded work, capture/drain concurrent creation and structural admissions, and reject
uncovered writers at cutover. A missing aggregate, absent mapping or default epoch zero is not ready. Moved/missing
owners use native partition availability and routing; the job remains pending until actual ownership resolves.
`stepIdentityEpochBootstrap(pool, partition)` implements retained subject/member/dirty keysets, native export,
receiving custody and exact-head source ACK. `stepIdentityEpochBootstrapWork(pool)` is the actual default-worker
legacy scheduler over all 4096 topology slots. Fixture inserts are source data; only actual native receipts establish
legacy closure. Default installation may instead establish locked absence custody as specified below.

The home fence has a required ordering proof. Install the pending gate at each affected destination before mapping
or participant effects there. Installation serializes against old-epoch apply in that home: an apply committed first
is included in the retained re-key input; an apply after installation is rejected atomically. Cross-home removal and
addition retain page intent and per-home effect receipts, so crash/retry cannot forget either half. Before releasing
the pending gate, publication proves all retained changes/withdrawals have ACKs and installs the published mapping
fence. A stale old-destination delivery rereads CURRENT source, account eligibility and mapping on retry, rather
than relabelling a saved positive. Source-account terminal fencing is separate and still required. No amount of
identity epoch bookkeeping alone proves current source-account eligibility across released reads.

### Receiving effects and local custody

`IdentityEffect` has the adopted additive receiving alternative
`{kind: 'receiving', job, original, effectKey, receipt: IdentityNativeReceipt}`. The existing structural and
follow alternatives retain their original-home and published-destination semantics. A matching pending gate
can advance only its admitted job through the receiving alternative; ordinary follow calls acquire no new power.

`identity-receiving-effects-types.ts` owns the closed selection, Source provenance, binding, record shapes. `identity-receiving-effects.ts` exports:

- `prepareIdentityReceivingEffect(pool, selection)` verifies a real pending native job, its immutable input
  original at each input's own released home, and the sole Source owner's committed provenance. It registers
  the exact binding and expected effect at control BEFORE taking the Source hold and committing an accepted
  receiving record/gate atomically. `sourceHold` names that real accepted native command component. Repeated identical preparation returns the same locator. Conflicting scope, incarnation,
  generation, owner, disposition or effect rejects. New scopes cannot register after the Library complete ACK.
- `lookupIdentityReceivingEffect(tx, effect)` resolves the exact committed local record by job, epoch, effect
  key, original, transaction ID AND native component. It checks the current native owner epoch and locks the
  owner/original gate. Its record binds the full job scope, fixed version-1 Library participant, Source identity,
  incarnation, generation, scope and OLD/NEW/first-apply/handoff disposition. `applied` is the exact persisted
  effect receipt/frontier or null. It is a scope receipt, never participant completeness or Access.
- The existing `identityEpochStore.admitHomeEffect(tx, effect)` receiving branch additionally invokes the
  selected Source owner's `readAndHold` operation on the same command client and T. It rejects an already applied effect; consumers
  recover its persisted `applied` receipt before attempting another mutation. Admission installs a fixed native
  callback check: a successful command cannot commit without its SAME-transaction scope effect receipt.
- `recordIdentityReceivingEffect(tx, effect, {frontier})` commits the scope effect/frontier with the owner's
  actual mutation and Source hold. It uses the fixed Library native commit, shared with the participant's native
  step record. The callback and subsequent lookup require that exact native consumer step, full scope and
  frontier in the same transaction; repeated native commit registration is coalesced on the live transaction. A different
  purpose in that transaction rejects. There is no caller complete flag or second participant.
- `reconcileIdentityReceivingEffect(pool, effect)` resolves the actual receiving effect commit, releases it,
  and takes exact control custody under the persisted job/plan/scope before acknowledging the Source hold.
  Lost control/Source ACK replies replay those retained receipts, including after publication. It creates no
  job-wide participant ACK. Existing `reconcileStepReceipt` and `publish` continue to require all expected
  effect custody and the separate mapping, Search and Library completion observations.
- `releaseIdentityReceivingEffect(pool, effect)` releases this job's owner/original gate only after a separately
  released control read proves real publication. The owner invokes this exact-key handoff before later work at
  that gate; one scope ACK cannot clear a pending sibling's OLD/NEW/first-apply obligation.

Native cancellation closes PREPARING jobs; receiving registration accepts only PENDING jobs. Cancellation and
registration serialize on the actual job record. A cancelled/cancelling/preparing job therefore cannot have a
receiving gate opened by this producer. Pending publication cannot overtake a newly registered expected effect.
No native Source hold is discarded on crash, timeout or failed transport. A moved source or receiving owner is
unavailable/stale until its native ownership protocol resolves; there is no relabelling to a new owner epoch.

All SQL and foreign keys stay local to one home. The ledger preserves the original transaction and frontier.
It retains control plans/custody, receiving records/gates and actual effect/frontier receipts, including native
transaction/component and existing native erasure-role locator capture for the retained transaction records.
Original-home gates, P=1 reservations, group cap 4096, raw-key limits and ordinary follow authorization do not change.

#### Receiving preparation, effect and reconciliation Cost

- Touches: one exact job, at most two retained input-generation original points at separately released homes,
  one selected Source/owner/scope/disposition, its native provenance/hold, one control plan/expected effect,
  one receiving owner/original gate, record and effect/frontier, and one control custody/native receipt.
- Bound: partition-leading full keys on every local query/FK; no history walk, foreign join, source-wide scan,
  permission mirror, extra engine or fanout. Each preparation/receipt operation selects one effect; descriptors
  are at most 3072 serialized bytes (4096 stored JSON bytes), effect keys/scopes at most 256 bytes, frontiers at
  most eight scalar keys and 2048 bytes. Source-owned capture/hold/release, native fences, callbacks, erasure
  locator writes and failed/replayed attempts are charged under the existing shared SQL/row/point/byte/deadline
  allowances. Capture carries the caller's allowance and absolute deadline. Local hold/release calls have a fixed
  per-operation ceiling of 512 native rows, 32 points, 16 statements and 262144 bytes, with no candidate
  scan, under the original command deadline. Each retry charges its own dispatched owner work. Preparation
  rechecks finishCapture under the same ceiling and a five-second deadline; no Source work is free.
- Growth check: retain the existing native64/512/4096 receiving-custody companion and changed-neighborhood,
  original-store/key/RLS/cap/privacy/replay controls.

## Receiving effect interface and native Source custody

The selected Source owner is `library/native-source-custody.ts:createNativeLibrarySourceCustody({pool,clock?})`.
Its closed `NativeSourceIdentity`, frontier, capture, custody and work unions are authoritative. Receiving uses
`capturePage`, `finishCapture`, `readAndHold`, `revalidateHold` and `releaseHold`; it defines no Source callbacks
or Source SQL. The actual owner implementation supplies these operations. Availability alone proves no
receiving completion.

The additive receiving declaration correction is `IdentityReceivingSelection.capture?: {identity: NativeSourceIdentity, frontier: NativeSourceFrontier}` and
`IdentityReceivingSource.native: {identity: NativeSourceIdentity, captureId: string, holdId: string}`. Existing
preparation, lookup, record, reconciliation and admission signatures and their native records remain. Preparation
without a native capture frontier is unavailable. Preparation resolves that completed frontier through the actual
owner finishCapture operation before trusting its transaction/component. Serialized brands, raw metadata and caller keys establish no provenance.
`IdentityReceivingCaptureInput` carries the owner's identity/frontier/work/deadline and a raw limit;
`IdentityReceivingCaptureResult` is exactly the union of the owner's capturePage/finishCapture results.
`captureIdentityReceivingSource(pool, selection, input)` makes one bounded call, returning a resumable frontier
or the completed native capture. It binds the owner's effect key to job/epoch, participant/version, full scope,
original/effect/disposition and native identity. Capture dependency rows remain the Source owner's truth and
are not ordinary destination-disposition authority.

Receiving preparation takes the fresh Source hold with strict `readAndHold`. Admission uses `revalidateHold`
on the same native command client and authoritative time as the local receiving lock and mutation.
Reconciliation releases the effect home before control custody, then releases
control before the Source hold. It must prove the exact native effect/frontier and control custody before release;
a job-wide participant receipt cannot replace these records. Native physical/privacy/cost proof remains required
after integration, including OLD/NEW/first-apply/handoff outcomes. No unavailable result counts as coverage.

The selected owner's additive `revalidateHold` has the identical input/result to `readAndHold`.
`identity-receiving-effects.ts:holdSource`, invoked by `admitIdentityReceivingEffect`, resolves the already
retained `(identity,captureId,holdId)` and validates its exact native receipt through that operation, including
the applicable current owner/account fences even when the live generation changed. Unavailable stays unavailable;
there is no fallback to fresh `readAndHold`, raw metadata or serialized custody. Retained custody grants no
new read, complete observation, ordinary destination-disposition or general admission authority. Only the exact
accepted receiving record and its local gate admit this effect; native effect/frontier and control custody are
still required before release.

The scoped producer's closed request/result declarations are exported by `identity-scope-types.ts`.
Source keys distinguish native Library and public catalogue identities. Public capture is the opaque native
`PublicIdentitySourceCapture` declared in `identity-scoped-public-source.ts`; it is never a Library capture.
Each delivery names the Source scope and immutable admission receipt. Receiving records are lookup locators,
not completion verdicts. Registration and bounded repair may return pending. No pending result establishes
coverage, publication, permission or a current reader observation. The indexed pre-arm protocol closes the
claim-to-Source boundary before the first pending claim; asynchronous arm delivery cannot establish it.
