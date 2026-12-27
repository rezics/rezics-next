# Native home-binding inventory and recovery cost

[Kernel Semantic](../README.md) · [Identity publication](../identity-epoch-contract.md)

Every authoritative identity primary/unique key starts with `partition_no` or `route`. Job children reference
`(partition_no,job_id)` locally; receipt uniqueness belongs solely to
`identity_epoch_receipt_binding(partition_no,receipt_key)` at the routed actor/account home.
Preserve job IDs, receipts, intents, epochs, accepted pointers and transaction IDs. Verify the original
native job and write basis before actor-home confirmation. Never infer an ACK from an imported pointer.

The physical additions are counted as retained history/custody, including indexes and native framework rows:

| Relation                               | Physical home and retained contents                                                                                                                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `identity_epoch_receipt_binding`       | Actor/account home; one exact key/digest, account role index, current generation and immutable accepted job pointer.                                                                                 |
| `identity_epoch_receipt_claim`         | Same home; one immutable intent, receipt, proposed job/home/epoch, scope and at most two exact input/source bases per generation.                                                                    |
| `identity_epoch_receipt_claim_commit`  | Same home; one actual native confirmation per generation, including migrated confirmations.                                                                                                          |
| `identity_epoch_receipt_closure`       | Same home; one actual native close receipt per planned home per retired generation, at most two.                                                                                                     |
| `identity_epoch_admission_handoff`     | Each receiving home; one immutable job/scope/source-transaction locator plus at most two local immutable input bases. No membership vector.                                                          |
| `identity_epoch_admission_source_hold` | Actual original source home; at most two source bases per attempt, native transaction and irreversible closed disposition. Active holds serialize with local dirty-key capture.                      |
| `identity_epoch_admission_validation`  | Job home; one source hold receipt per admitted original source basis, at most two.                                                                                                                   |
| `identity_epoch_bootstrap_basis`       | Receiving home; one native receiving receipt header per export. Mapping basis is read from the already required local home gates written by that transaction; no retained duplicate original vector. |

All head/history/receipt/proof/native commit/outbox/write-basis copies spend the existing R/H storage and command
budgets. Constant keyed hops add no allowance. Input/group references and handoffs spend existing G/A/P retention;
no extra full generation or member list is allocated by binding. Accepted history survives job minimization.
Account-bearing receipt/claim copies and `identity_epoch_receipt_account(partition_no,account_id,receipt_key)` are
native discovery surfaces for the sole local erasure owner. Actual Ad1 minimization/shared-copy ACK binding remains
named pending coverage; this producer supplies neither another erasure engine nor a fabricated completion.

Source finalization takes released actual native source holds, then separately revalidates current receiving
owner/generation/claim evidence and takes source receipt custody locally. Its SQL joins only job-home source and
validation records. Source ACK reads a released exact receiving native receipt and local gate mapping basis before
its source command, whose SQL revalidates source owner, subject and captured heads without a foreign group join.
Receiving acquire joins only its retained local handoff, local group, owner, attempt and slot; close remains atomic
with first absence and takes no capacity. Receiving waiters are discovered from local handoff/attempt records.

## Bootstrap installation and birth guards

Default startup first calls `installIdentityEpochBootstrap(pool)` before DBOS resumes work. Job immutability
keeps intent and receipts fixed; admission may write pre-arm phase and cancellation locators. Writers cast those
locators to uuid and pre-arm epoch/position to integer/bigint in CASE assignments. Topology custody
binds the sealed transaction as uuid. The one-time
installation cut drains structural source and custody writers with SHARE ROW EXCLUSIVE relation locks in a
READ COMMITTED transaction. Its post-lock scan includes subjects, orphan revision/backlink sources, redirects,
members, uncaptured dirty heads and retained bootstrap work. It excludes a native birth only with actual
revision-1/self-mapping/self-gate same-transaction custody. A SERIALIZABLE command snapshot minted before those
locks would miss a drained writer; it is not used for this migration inspection. Under those same locks the
installation enables the deferred birth guard and commits immutable `identity_epoch_installation_cut`
custody. An interrupted cut rolls back atomically; a committed cut without native closure remains unavailable.
Even all 4096 retained native topology closures cannot substitute for the missing installation receipt.
While a cut exists without a valid installation, remaining() counts unclosed topology homes so bounded batches
can finish; cutover stays blocked until the installation receipt. An empty selected frontier falls through to
native repair and continuation selection; it is not itself unavailable. No-work frontiers emit no successor.
Generation-1 is the current Search physical owner until a live
generation is readable.

A separately released home-0 command verifies the committed cut and installed guards and records the actual
bootstrap native commit plus `identity_epoch_installation` closure. The exported result is
`{mode: 'absence' | 'legacy', installationXid: string, native: IdentityNativeReceipt}`. It is custody, never an
Access decision or a caller-supplied completion bit. Restart reuses this exact immutable proof; it does not
repeat source inspection or reset topology. An absent/moved native receipt or invalid capture/birth guard
cannot authorize absence readiness. A valid absence cut avoids the universe sweep without fabricating any
source export, mapping, participant ACK, home closure or topology custody. Actual legacy input still requires
all 4096 native source-home closures, including empty homes. Standalone native legacy migration fixtures retain
their original full topology behavior. Default DBOS effects, all registered queues and Community's 30s settle
remain unchanged.

Each bounded default-worker bootstrap batch keeps the native source/export/receiving/ACK closure, then
reads the durable topology and dirty-home frontier and emits one continuation only while work remains. Safe worker
progress and failure reports identify partition/frontier, phase, operation and classified cause; they retain no
credentials or source bodies. Composition continues to bind Search currentness/receiving and Library private-follow
custody through `composeSemanticIdentityParticipants` on the worker's existing Pool, route key and Access; bootstrap
does not synthesize either participant ACK. The actual Content-owned rerun remains responsible for native journey
evidence.

The installed deferred guard reads only the birth's source-local revision 1, self mapping, gate and native
owner; all must commit in its actual transaction with a positive epoch and matching native transaction ID.
There is no ordinary source-command lookup of a global installation row. A late legacy writer, including one
whose transaction predates the cut, cannot commit an uncustodied birth. Subsequent dirty-source discovery uses
released indexed pending-dirty points when no bootstrap-home row exists; it never scans the topology to make
a point mapping ready. Existing exact-head source ACK, owner, receiving and dirty-frontier rules still apply.

Installation retains exactly one home-0 cut row with its primary index and one home-0 closure row with its
primary index and two local FK checks, plus the native commit/indexes and normal outbox/write-basis copies.
Neither row contains an account role or duplicates receipt-ledger identity. The native closure command and
restart verification, migration lock/scan/catalog work, deferred per-birth indexed checks and dirty discovery
points/bytes are charged to the existing installation/G/A/R budgets; a constant hop grants no allowance.
No 4096 home receipts are charged or claimed for absence. Legacy exports and ALL retained receiving/source/
topology copies keep their existing budgets. Full erasure/shared-copy binding and all-nine Cost certification
remain independent obligations.

For changes to a pending output, follow [source image custody](identity-images.md).
