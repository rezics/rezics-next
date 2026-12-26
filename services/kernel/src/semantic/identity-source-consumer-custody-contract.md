# Account identity source consumer custody

Before retiring the original account identity evidence, inspect
[composition and owner costs](docs/consumer-retirement.md),
[the native History guard](docs/consumer-history.md) and
[receiving and original funding](docs/consumer-receiving.md).
The [publication contract](identity-epoch-contract.md) owns the job and participant protocol.

`identity-source-consumer-custody.ts` owns the original Account identity source consumer
receipt. Its exported reference binds the exact receipt, accepted current job, original
native source component and digest, History barrier and erased logical field. Position
is bigint; original epoch is never replaced by the current owner epoch. This receipt is
neither permission nor a History artifact. Accounts owns the independent current erasure
root, original source minimization and all generated-copy associations and receipts.

## Native preparation

Verification resolves the actual `readAccountIdentityUndo` source and accepted job, including
after the account's terminal fence. Reversal reads its original Accounts source and calls
`lookupIdentityBinding` with that exact original input. Its prior `intent.undoJob` is never
used as the current job. Missing hints stay pending; preparation never admits or binds a new
receipt. Accepted claim key, digest, scope, sources, generation and binding transaction are
resolved from the actual native claim under its current owner. Logical requester and decider
are checked against the native source's actor and editor roles respectively; subject is the
source account. These names introduce no History role or permission.

The producer releases each home before probing job/control and the three fixed mapping,
Search and ALL Library receipts. It reconciles their exact native receipt, scope and complete
frontier through `identityEpochStore.reconcileStepReceipt`. Publication is a prerequisite,
never discharge. No point receiving record proves all receiving consumers have closed.

After releasing foreign checkouts, the original source home independently rechecks the source,
claim and current owner and commits one immutable **retained** obligation in
`semantic.identity_epoch_source_consumer_custody`. Its natural key is
`(partition_no,receipt_key,source_digest,barrier_account_id,barrier_version,barrier_at,erased_role,binding_generation)`.
`receipt_key` is the existing JSON `[kind,account,receipt]`. Native source epoch/position/
transaction, accepted job/epoch, scope and binding transaction are fixed columns, not JSON
evidence or new receiver UUIDs. No intent, reason, requester, decider or private payload is
mirrored. This is a custody receipt for the existing source, not another source registry.

Preparation, each checkpoint and finalization use the original command executor.
A newly accepted technical receiver first registers its Account finalizer, which
checks the receiving transaction and technical receipt. Reused technical receipts
and subject discharges need no such callback. The single Source callback then
binds the actual producer roles once, locks the active home at the checked epoch
and inserts an `identity-receiving-custody` native commit
for the executor's transaction and next position. Its returned coordinates supply
`erasure_source_commit` in the same statement. A missing fence or conflicting
receipt aborts the command. The custody insert or terminal append then uses that
same transaction ID. Both commit rows and the progress event remain subject to
the original deferred checks. The default minimizer defers it: a retained receipt still has personal
locators and cannot acquire a retained-nonpersonal disposition or family acknowledgment.
This keeps the original source and surviving verification's undo/intent support pending.

## Terminal consumer composition

Source owns the terminal transition and local receipt. The original public reference,
read and verify signatures remain unchanged. The delivered
`identity-epoch-prearm-custody.ts` reader enumerates the retained admitted directory;
its opaque cut is verified before the final source command and is never persisted.
Library `readLibraryScopeEffectsPage` and `verifyLibraryScopeEffectsSeal` own expected
effects and their current seal. An unavailable implementation remains pending.

### Delivered owner ports and remaining native evidence

The following ports are consumed from their original modules. Types and signatures in
`identity-source-consumer-custody.ts` remain unchanged. No injectable adapter or public
proof setter is supported.

In `identity-epoch-binding.ts`:

```ts
readIdentitySourceConsumerWork(pool: Pool, reference: IdentitySourceConsumerReference,
  context: IdentitySourceConsumerContext): Promise<IdentitySourceConsumerWork | null>;
lockIdentitySourceConsumerCut(tx: CommandTransaction, reference: IdentitySourceConsumerReference,
  expected: IdentitySourceConsumerGeneration,
  reversal?: AccountIdentityReversalSettlement): Promise<IdentitySourceConsumerDisposition | null>;
verifyIdentitySourceConsumerCut(tx: CommandTransaction, reference: IdentitySourceConsumerReference,
  expected: IdentitySourceConsumerGeneration, disposition: IdentitySourceConsumerDisposition,
  reversal?: AccountIdentityReversalSettlement): Promise<boolean>;
```

`read` resolves native replay, undo and restore generations using the same live
`context.identityConsumerWork` frame. It charges that frame before its own native,
control and failed work; it performs no fresh identity admission. Its returned native
allowance is bounded directory planning data, never a second allocation or funding
from the accepted claim/job. Source separately charges its fixed local
claim/source/progress commands against this frame. `lock` and `verify` use the native
binding and terminal trigger. The current lock can transfer an immutable technical
input after exact claim/current-generation validation, and later consumers consult
the committed terminal pointer. Subject discharge now requires the actual Accounts
reversal settlement described below. Source carries its opaque proof only in the live
maintenance invocation; the terminal row stores no proof brand. `verify` revalidates
the same-source state in the caller's live original-home command without foreign I/O.
Existing `readAccountIdentityUndo` resolves the genuine technical source after
transfer, retaining the original accepted job and input.

In `identity-scoped-observations.ts`:

```ts
readIdentityScopeConsumerWork(pool: Pool, ticket: IdentityPrearmTicketData,
  context: IdentitySourceConsumerContext): Promise<IdentitySourceScopeConsumerWork | null>;
retainIdentityScopeConsumerFence(tx: CommandTransaction, ticket: IdentityPrearmTicketData,
  seal: LibraryScopeEffectSeal): Promise<IdentityNativeReceipt | null>;
```

`read` resolves the original retained registration/capture with the same live
`context.identityConsumerWork` frame and charges its probes before dispatch. It returns
the child ceiling and native SQL footprint, including all failed/native/control work.
The returned allowance is current planning data. Independent maintenance transfers
work through its frame-owned Library ledger's `compose`; prepaid receiving uses
the exact Accounts-owned original Library ledger directly, preserving its reservation identity.
Neither retained capture funds nor a new ledger supply this work.
The footprint is accounting only; unknown SQL is refused before dispatch by the
existing NativeCollectionWork instrumenter. It cannot provide discharge authority. It must not allocate
a guessed reservation or depend on query readiness. `retain` runs on the exact
Source home after Source has independently verified the current Library seal on
that same transaction. It rechecks the native registration/capture/attempt and
exhaustive current completion, records a durable native fence with real commit
provenance, returns that exact native receipt (including on replay), and retains every proof obligation. Later scoped writers must extend
that durable obligation or reject old-source use; ordinary finish/revalidate and
a receipt read before release do not implement this guarantee. Unsupported public
catalogue and public-output sources remain separate pending branches.

In `access/agent-verification-identity.ts`:

```ts
acceptAccountIdentityTechnicalSource(tx: CommandTransaction,
  reference: IdentitySourceConsumerReference): Promise<IdentityNativeReceipt | null>;
verifyAccountIdentityTechnicalSource(tx: CommandTransaction,
  reference: IdentitySourceConsumerReference, receiving: IdentityNativeReceipt): Promise<boolean>;
readAccountIdentityReversalSettlement(pool: Pool, reference: IdentitySourceConsumerReference,
  context: IdentitySourceConsumerContext): Promise<AccountIdentityReversalSettlement | null>;
```

These are same-original-home native receiving operations. Acceptance resolves the
actual original accepted immutable input and job and stores only indispensable
technical undo/replay identity, never reason/requester/decider/private payloads.
It enrolls all remaining personal locators through native all-role custody and
records real receiving commit provenance and returns the exact native receiving
receipt. Source binds that receipt in its terminal row; verify must resolve that
same receipt, not a replacement obligation. The existing Accounts source/undo read
must resolve this native obligation after original source minimization, without an
active-account requirement or current-release reconstruction. Verify resolves and
locks that actual durable receiver in the same live command, with no foreign I/O.
Source's own receipt does not implement this receiver and cannot stand in for it.

`readAccountIdentityReversalSettlement` is the actual Account-owned same-source
settlement reader. It uses the original funded `identityConsumerWork` frame and exact
reference; Source never reconstructs the reversal's own accepted job or accepts an
opaque proof by brand alone. The Semantic binding owner calls the released Account
`verifyAccountIdentityReversalSettlement(tx, reference, proof)` from its same-home
`verifyIdentitySourceConsumerCut` for both the pre-commit cut and later local receipt
verification. This Account proof closes only Account-native reversal dependencies;
it does not close Library scopes, Semantic's own cut, History copies, SDK custody,
or Account root/copy erasure.

The configured native frame retains its historical baseline ceiling of
577/577/173/630784/0. The former two-check composition used that allocation;
it is not sufficient for the installed staged History consumer or the now-complete
independent Source verifier. Final admission must use the complete composition and
original producer declarations described below. The frame is created once for the
real History callback, remains live across released-home work, and is not replaced,
refunded or extended by a second allocator.

The Semantic retained-directory reader, scoped fence, and Accounts technical receiver
are present and consumed through these original ports. Their native receipts remain
required; declarations or caller data do not establish them. Library now implements
the bounded expected-effects page and same-home seal verifier. A missing current plan,
native receipt, or scope fence remains pending; null acceptance/fence results are
effects-free, and failed local verification after a receiver write rolls back the
whole command.

### Source storage and transition

`identity_epoch_source_consumer_terminal` is an append-only continuation chain under
the immutable retained obligation's native key. Each append binds the previous
sequence, original claim and current owner and has same-transaction
`erasure_source_commit` provenance. It enrolls through the existing all-role native
trigger. It stores bounded directory/effect cursors, seal digests and native fence
receipts; it stores no Source payload, scope inventory, opaque directory cut or
serialized proof brand. A changed seal restarts that scope; a directory continuation rejected after a
process restart restarts native directory enumeration; a changed native
replay/undo/restore generation restarts the directory.

Each invocation reads one actual admitted directory page and at most one Library
effect selection. Every selection is resolved by `readIdentityReceivingSelection`,
bound to its real original/job/effect/source/incarnation/scope/disposition/capture,
and reconciled through the existing native receiving producer. Intermediate pages
and sealed zero both require current native seal verification on the actual Source
transaction. The directory advances only after the owning scoped operation durably
fences that scope's later writers. A final directory cut is independently verified
with all foreign homes released before the original-source command.

That command locks the exact accepted claim and current continuation, rereads the
original source, resolves the native consumer cut and, for transfer, obtains and
verifies actual Accounts technical receiving acceptance. It commits a Source-owned
discharged/transferred row with real commit provenance. The returned opaque locator
is reconstructed only after commit and same-home native verification. Verify checks
the exact original reference, current accepted claim/owner, latest committed receipt,
native replay/undo/restore fence and genuine technical receiver on the same command.
It performs no foreign reads. The public read first resolves an already committed
terminal receipt locally, so source minimization cannot force reconstruction of the
erased original input before the technical receiver can be used. Neither a retained row nor a later pending continuation
can satisfy it. A surviving requester's/decider's verification requires transfer; subject erasure
requires native discharge after reversal and consumer settlement.

New continuation records still contain native personal locators through their parent
key and are enrolled and conservatively deferred by the existing minimizer. Terminal
Source proof alone grants neither a nonpersonal family disposition nor History copy
closure. No existing erasure/copy producer is bypassed.

## Terminal discharge and transfer

This module owns the bounded terminal discharge/technical-transfer transition. It consumes
the actual admitted directory reader, the exact Library expected-effects page/seal API,
the native receiving-selection resolver, and the same-source binding and Accounts receiver
ports above. Each step enumerates one real directory page and at most one Library effect,
reconciles the actual receiving disposition, verifies the current scope seal, and retains
the durable scope fence before advancing. Finalization verifies the opaque directory cut
with foreign homes released, then locks the original claim and current owner at the source
home, accepts a genuine technical receiver for transfer, and commits terminal provenance.
The returned proof is locally revalidated after commit; no foreign reads occur in that
verification command.

Retained preparation is not terminal completion. No page EOF, caller count, participant
ACK or terminal metadata alone establishes an empty effect set. The first unresolved
scope remains pending until its Library page, native seal and current fence all agree.
Even when the Library body supplies a current native seal, the binding owner must also
supply genuine native reversal/consumer-settlement evidence before a subject-erasure
discharge can commit. Requester/decider transfer remains gated on actual Accounts
technical acceptance and same-source verification. Public-catalogue/public-output
custody and missing History artifact associations remain pending. Account current-root
and all-copy proof are separate requirements and are never inferred from this Source
receipt.
