# Retire agent verification evidence safely

Start with the [retention reader](agent-verification-identity-retention.ts) and
[reversal](agent-verification-identity-reversal.ts). Check accepted binding, replay and undo obligations
separately before releasing the personal source.

## Receiving an accepted identity binding

[`agent-verification-identity-literals.ts`](agent-verification-identity-literals.ts) holds fence SQL. [`agent-verification-identity.ts`](agent-verification-identity.ts) exports
`acceptAccountIdentityTechnicalSource(tx: CommandTransaction, reference: IdentitySourceConsumerReference): Promise<IdentityNativeReceipt | null>`
and `verifyAccountIdentityTechnicalSource(tx: CommandTransaction, reference: IdentitySourceConsumerReference, receiving: IdentityNativeReceipt): Promise<boolean>`.
Both types are the original Semantic exports.
The receiver belongs to the same live original source-home command. Its receipt is the actual
Access receiving commit's partition, epoch, position and transaction, distinct from the original
source component. Executor finalization supplies provenance; replay resolves the same durable
receiver. Source commits receiver acceptance and its own terminal transition atomically. A failed
post-write verification aborts that entire command; null acceptance must have no effects.
This custody cannot authorize erasure, new admission, disclosure or all-copy completion.

After the terminal fence, read the committed local binding through
[identity maintenance](adapters/identity-maintenance.ts). The [Semantic adapter](../semantic/adapters/agent-identity-maintenance.ts)
uses [`readAcceptedAccountIdentityBinding`](../semantic/identity-adapters/identity-epoch-binding.ts) to
verify current-owner custody without active admission or foreign I/O. Never use `readIdentityBinding` here.
Missing evidence refuses verification. Discharge each consumer and minimize the original personal source separately.

The Access receiver now stores the exact closed merge/unmerge intent, receipt key, original
native component/digest, accepted current job and original binding generation/commit. The
original workflow locator is retained as indispensable replay identity. Receiver provenance
is separate. Its reserved owner position is verified against the executor's actual same-command
outbox fence by a deferred constraint; callback verification aborts on any local mismatch.
A null result registers no callback and enrolls no inventory. Replay locks the same receiver,
accepted claim and current owner rather than creating another obligation.

Technical payload excludes personal reasons, requester/decider attribution, barrier and private
JSON. Native `agent_identity_technical_role` inventory covers only the source Account subject
actually retained by the closed technical payload. Graph subjects, releases, jobs and receipts
keep their real native identities; they do not create extra Account actor associations. Original
requester/decider, principal, acting-human and inherited History roles are never mirrored. The
remaining source Account association is personal custody and stays pending through native discovery.
Preserve phase identity when resuming a saved page. A removed historical role cannot block the page.
Limit discovery to 100 raw keys per page, under 64 KiB, with each locator under 1 KiB.
Keep both immutable receipts. Constrain the technical inventory to the retained subject.

First acceptance validates the genuine original source, its erased-role association, native
component/digest, sealed native producer header with the active owner epoch and current database restore UUID, and
accepted current job before writing. Replay and undo-only reads resolve the
same receiver without the erased personal roles or a current Account relationship. They validate
the exact immutable technical source, accepted binding/job, receiving receipt, owner epoch,
restore UUID and retained inventory. The technical row keeps the original inventory's History routing
generation as provenance. Source's already-bound retained/reference/terminal
receipt owns barrier, erased-role and root/copy authority; technical verification neither queries
that terminal row recursively nor substitutes for erasure or all-copy proof. Reads use fixed native
source/receiver/binding keys and actual retained locator keys, O(k log N), without scanning the
original History scope. Ordinary admission retains the original active source checks and cannot
obtain a new source capability from the receiver. Original personal minimization and consumer
closure remain independently owned.

## Native Account reversal settlement

`agent-verification-identity.ts` exports the original Accounts ports:

```ts
readAccountIdentityReversalSettlement(
  pool: Pool, reference: IdentitySourceConsumerReference, context: IdentitySourceConsumerContext,
): Promise<AccountIdentityReversalSettlement | null>;
verifyAccountIdentityReversalSettlement(
  tx: CommandTransaction, reference: IdentitySourceConsumerReference,
  proof: AccountIdentityReversalSettlement,
): Promise<boolean>;
```

`AccountIdentityReversalSettlement` is opaque. The default
`finishAgentVerificationReversal` stages `prepareAccountIdentityReversalSettlement`, then calls
`recordAccountIdentityReversalSettlement` in its original account-home reversed command. The Account clear,
immutable relation, native terminal receipt and reversed event commit together. The unchanged workflow finish step
uses this default writer. Its receipt retains the executor's original input digest and replay guard; a retry cannot
replace the settlement or issue another event. No callback supplied by a caller can complete the writer.

The writer resolves the original verification through `readAccountIdentityUndo` in undo-only form, including after
T. It independently resolves the reversal's own accepted binding through
`readAcceptedAccountIdentityBinding`; the unmerge's `undoJob` must equal the verification's accepted job and must
differ from the reversal's own accepted job. Both exact jobs must be genuinely published at their native homes,
with native control currentness and all three fixed scoped receipts reconciled by `identityEpochStore`.
Each job/home probe releases before the Account write acquires its home. Nothing admits or mints a missing hint.

The original final writer accepts both closed technical inputs into the existing
`agent_identity_technical_source` receiver and its subject-only inventory. This is real Account undo/replay custody,
with the existing deferred native receiving constraint and undo-only read path, rather than a fabricated terminal
flag. The original source's personal attribution remains available until its separately authorized minimization;
undo-only source reads prefer that original while it exists and use accepted technical custody after it clears.
The settlement retains only original source components/digests, receipt identities, exact accepted binding
transaction/generation/scope/source basis and job, undo generation, both receiving components and the final command
component/key. It copies no reason, statement, requester, decider, barrier or response payload.

## Verify settlement generations

Generation meanings are deliberately separate. `binding.generation` is the original accepted replay generation;
`undoGeneration` is the original binding's current `consumer_undo_generation`, with its real native admission commit.
`restoreGeneration` is the database restore UUID captured by each original inventory and locked against the installed
Work restore domain. The settlement records History's routing generation at the terminal write. Changes to an unrelated
partition's placement leave the Account source epoch and restore UUID current. The native claim and undo commits,
receiver incarnation, and active source owner must still agree. Missing undo generations or original restore evidence,
lost receivers, moved owners, rotated restore UUIDs, and unavailable accepted claims refuse settlement.

Read/verify bind the exact original reference, including job, source digest/component and barrier account/route,
version/time and erased role. The existing genuine Source-retained reference at this same home supplies that
association even after mutable Account fields or original personal attribution clear. It is association, not root
proof. Source must retain its original reference before asking for this component. The validator re-locks both
actual accepted bindings, native undo commits and technical receivers in the current live platform command. It
checks the persisted original terminal command rather than inferring completion from cleared fields, historical
event data, publication, an empty list or an in-process brand. There is no foreign checkout under this home.

These are fixed indexed points: one settlement selected by either unique original receipt, one retained reference,
and exactly two receiver/accepted-binding/native-generation sets. Read and verify reserve
`ACCOUNT_IDENTITY_REVERSAL_READ_DECLARATION` and `ACCOUNT_IDENTITY_REVERSAL_VERIFY_DECLARATION`: the settlement
select, retained reference, and two technical/binding/obligation/receiver walks, with Core's selected no-effect
profile on read only. Verify re-locks the same `settlementFor` body inside the live command.
No partition/account/history/holder enumeration or per-item network call occurs. Unfunded/expired work returns
null/false; existing worker budgets are unchanged. Released writer staging keeps the existing five-second deadline
and exactly two jobs, each with three native receipt probes. SQL bounds each retained binding snapshot to 8 KiB.

This component transfers Account-native replay/undo input obligations. It asserts no Library discharge, Semantic
terminal cut, generated History/SDK copy deletion, all-copy erasure or root completion. Semantic owns combining it
with independent obligations and extending its original `lockIdentitySourceConsumerCut`/verify protocol. Those
producers/hooks remain unchanged. The retained settlement and both technical receivers remain personal Account
subject custody: native discovery appends a stable phase and blocks their purge as `verification-source-custody`.
Check verify, reversal, lifecycle T, exact replay, changed input or reference, owner restore and receiver loss.

## Native agent identity source retention boundary

[`agent-verification-identity-retention.ts`](agent-verification-identity-retention.ts) minimizes at most eight distinct exact
`(route,account_id,direction,receipt_id)` keys. The registered default native erasure step passes its actual
WorkClient, environment and clock to `advanceNativeErasure`; the source phase calls
`minimizeDiscoveredAgentIdentitySources` before its checkpoint transaction. Its existing blocked-page cursor rotates
eight keys at a time. Generic native deletion cannot delete either original intents or recovery proof.
A completed personal source disposition clears the role residue, while the technical skeleton remains in native
inventory. Technical receivers and reversal settlements retain their independent subject obligations.

Supported placement is original source home0, barrier home0 and receiving home0 with the identical SDK Pool.
Root version/time, terminal fenced Account, active owner incarnation, original source tuple/digest and erased role
are checked in the initial command and locked again through the final command COMMIT. Foreign barriers return
`native-erasure-source-home-root-custody-unavailable` before a foreign root read. Missing originals, unavailable
accepted jobs, moved/restored owners, stale roots, unknown copies and mismatched pools refuse with their precise
owner gaps. Recovery originals have their own installed finite receipt/outbox cut and current receiving reader.
They remain pending at `agent-identity-recovery-discovery-owner-unavailable` until the actual Search owner can
supply current enrollment and its same-home handoff; a finite recovery cut is not that authority.

The original accepted job is resolved by `readOriginalAccountAgentIdentity` after an undo-only native source read.
Verification uses its original accepted claim; unverify uses its own accepted job, never its prior `undoJob` as the
claim. No admission, new receipt, workflow-name parsing or caller-provided positive proof is involved. Source's
exact `IdentitySourceConsumerReference` and opaque `IdentitySourceConsumerCustody` flow through
`readAgentIdentityRetirementStage` and `verifyIdentitySourceConsumerCustody`. Subject requires discharged custody;
requester and decider require transferred technical custody. Every current Source/Account/Library obligation remains
independently required by the original Source verifier.

The default entry uses `withAgentIdentityHistoryUnit` to retain ONE original Source callback frame across released
observations and final COMMIT. An existing unit reuses its actual context. When Source already owns the callback,
the History unit validates and reuses that exact live token and its remaining balance; it never opens a nested
Source frame. A shorter caller deadline stays shorter. Foreign-Pool, expired/settled or explicit mismatched tokens
refuse before dispatch. The old Pool-only entry can prepare/refuse but cannot mutate; when invoked inside Source
its sole command has static bound C + B(k); retries must include their repeated work. The original deadline
and native identity/proof bindings remain unchanged. The installed selected retirement engine remains
the sole writer of readiness, generation-2 closure, physical deletion and receiving proof; this minimizer consumes
its actual committed result and creates no parallel engine.

## Close identity history

[`shared-history-agent-identity.ts`](shared-history-agent-identity.ts) stages the original point lookup, complete finite native inventory and original
`lookupAgentIdentityReceivingCopies` address. It then resolves the actual immutable mapping and complete locator
union using `lockAgentIdentityReceivingArtifact` in a released native command; lookup/source metadata cannot supply
the artifact's accounts. The released SDK retirement reader uses the same physical resolver before its receiving
observation. The final verifier re-reads the complete native cut, every role union,
current restore/owner generations, exact source-local obligation, every receiving receipt and receipt/outbox physical
row. It invokes `lockRecordedAgentIdentityHistory` with the actual stage and WorkClient, then the existing native
receiving validator for the original durable artifact. Durable work must actually be retired with physical absence,
cleared request/scope, generation-2 closure and the later matching receiving COMMIT. A successful current result
replaces a stale snapshot gap; null never falls back to that stale gap.

The native inventory requires the original source epoch to remain the active owner epoch as well as matching the
receiver epoch. Same-command inventory checks spend their declared costs even without an SDK stage; absence of
that stage never exempts an inherited Source frame from accounting. Point/copy staging likewise reserves its own
lookup costs for deadline-only callers inside an inherited frame. Released receiving returns no receipt for a
foreign barrier home before reading that root. Source handoff staging uses one command attempt, including when
called outside a History unit, so its fixed control/failure reservation cannot silently fund a retry.

For outbox consumers, `historyReceivingGap` locks all runtime fanout rows (LIMIT33, overflow refuses; runtime maximum
32). Each retained consumer must be completed/transferred and resolve through the unique original workflow mapping,
full original obligation key, immutable source declaration and exact outbox/receipt handoff component. It then calls
`lockAgentIdentityReceivingArtifact`, which reuses the original mapping resolver and reads the complete native
History locator union (LIMIT65). The artifact's accounts come from that physical inventory, never workflow/source
metadata. The same receiving validator rechecks current generation-2, all-role digest, physical absence and barrier.
Unknown wrappers, unrelated executions and missing/foreign authority retain `outbox-receiving-custody-unavailable`;
completion alone cannot erase their arguments or manufacture receiving custody. Consumer rows are never removed to
obtain success. No foreign checkout occurs under the source command.

The source mutation guard permits only the native role transition.
`access.check_agent_identity_retention` locks the original
Source/SDK authority, exact current root and account, G and A, recovery absence, native sealed inventory/obligation,
restore domain, finite copy cut, complete role unions, later receiving rows/seals, durable work, original receipt and
every original outbox/consumer. UPDATE additionally requires every immutable source column to remain identical.
Subject minimization clears `intent` and marks the retained row minimized only after genuine discharge and all-copy
closure. Requester/decider minimization clears only the erased person's attribution (including reason when that
person decided), preserving the living subject's original intent, undo and surviving attribution. Both source and
recovery immutable triggers remain enabled ALWAYS. DELETE and recovery mutation still refuse. Undo-only reads of a
minimized source use the already accepted technical receiver; they cannot supply new-admission authority.

### Final frame costs

This is the static Accounts composition for the existing Semantic final-frame owner, additional to the complete
[selected-unit costs](identity-custody-contract.md#cost-complete-selected-identity-unit). All vectors are rows/points/statements/bytes/engineRequests, with engineRequests zero
for the additions. Each reached call contributes its full declared bound, including refusal, failed dispatch and
rollback prefixes; repeated or nested work cannot be omitted from the whole-call ceiling. Runtime prepayment or
a no-refill ledger is not an authorization prerequisite. SQL recognition and smaller configured caps stay unchanged.

| Literal SQL / export identity | Home and locked footprint | Reservation per invocation |
| --- | --- | --- |
| `identityHistoryCommand` in [`history/adapters/agent-identity-inventory-work.ts`](../history/adapters/agent-identity-inventory-work.ts) | home0, one attempt; BEGIN, local deadline/config/time, no-effect native fence, COMMIT and failure ROLLBACK slot | C = 3/1/8/256/0 |
| `prepareNativeRetention` initial and final root/source SELECTs | exact erasure, Account, active partition, repeated partition and k source keys FOR UPDATE; k <= 8 | B(k) = (4+k)/(4+k)/(4+k)/16384/0, twice, each plus C |
| `consumerReference` native undo-only `readAccountIdentitySource` | original source command, technical fallback/role inventory and native command controls | 70/68/25/73984/0 |
| `readOriginalAccountAgentIdentity` | original accepted claim/undo job; bounded three command attempts and six RR snapshots including controls/failure slots | 86/80/59/205920/0 |
| `readAgentIdentityRetirementStage` | native `sourceHandoff`, original component/role/restore reads, then released Source custody read | 73/71/26/82176/0 plus original Source reader's own reservations |
| `readAgentIdentityCopyReceiving` point lookup, excluding its receiving validator | released RR; native cut (three LIMIT65 unions), one exact candidate, one complete role union, BEGIN/config/COMMIT/ROLLBACK | 270/270/12/90112/0 |
| `readAgentIdentityNativeInventory` | released RR, exact sealed inventory/partition/domain, LIMIT4 original copies, three LIMIT65 unions, controls/rollback | 203/202/9/65664/0 |
| `readHistoryReceivingReceipt` receipt/outbox | released native command: barrier, sealed copy gate, LIMIT65 scope, active partition, exact receiving point and physical point; C includes controls/rollback | C + 76/75/8/24448/0 = 79/76/16/24704/0, for each actual probe |
| `lookupAgentIdentityReceivingCopies` | released original native source command, immutable source declaration and exact mapped History work/partition/domain | 80/80/12/32768/0 |
| `verifyAgentIdentityCopyRetention` point validator | current barrier/copy gate, LIMIT65 scope, partition/receiving/physical points | 72/72/12/20480/0 |
| `verifyAgentIdentityInventory` current cut | same final command; exact native cut and three complete LIMIT65 unions | 202/202/5/65536/0 |
| Current native inventory receiving/physical join | each of at most three copies; exact receipt/outbox component; receiving/seal/locator FOR SHARE | 4/4/3/1024/0 per copy; outbox receiving expansion below additional |
| Current `core.agent_identity_sdk_obligation` SELECT | full original key FOR SHARE | 1/1/1/1024/0 |
| `lockRecordedAgentIdentityHistory` | original mapped row, current Source/SDK H, saved authority comparison and native G closure SELECT | 1/1/1/122880/0 + H + 1/0/1/256/0 + G; H's internal reservations are not added twice |
| `verifyCurrentHistoryReceiving` original durable artifact | same final command; current mapping, root, full roles, exact receiving proof, native closure and physical absence | Rcurrent = 76/75/13/131872/0 + G + A |
| `historyReceivingGap` outbox consumer SELECT | same local home; complete fanout LIMIT33 FOR SHARE | 33/33/1/65536/0 |
| Original outbox receiving association SQL in [`history/adapters/receiving.ts`](../history/adapters/receiving.ts) | each consumer: unique workflow -> full obligation key, exact outbox/receipt, original source declaration, exact native inventory and full original receipt key; all FOR SHARE | 8/8/1/16384/0 |
| `lockAgentIdentityReceivingArtifact` | original mapping/work/partition/domain then native LIMIT65 role union | 69/69/4/24576/0 per associated consumer |
| Released durable physical artifact lookup in `prepareAgentIdentityCopyRetention` and `readAgentIdentitySDKRetirement` | native home0 command, original custody ID only; same resolver and full physical LIMIT65 union; no metadata reconstruction | C + 69/69/4/24576/0 = 72/70/12/24832/0 each |
| Associated consumer `nativeReceipt` | full durable receiving validation, never a completion flag | Rcurrent per actual consumer invocation |
| Recovery preflight SELECT | exact original key FOR SHARE in final command | 1/1/1/0/0 |
| `check_agent_identity_recovery_retention` | six fixed reads, LIMIT33 effect consumer, LIMIT3 serializer copies, two LIMIT65 role unions and receiving proofs; no Search population query | 174/174/12/65536/0 per guard |
| Role UPDATE and native retention trigger | fixed original key; complete SQL in the forward migration, four LIMIT65 unions, two LIMIT33 outbox consumer sets, native physical points, G and A | M = 460/460/50/180224/0 + G + A = 561/556/70/221184/0 |

## Budget verification and recovery

The public `prepareAgentIdentityRetention` validator independently charges B(k) before its root/owner/key SQL
when reached directly in an inherited frame. Its caller retains command-control responsibility. The minimizer's
two private preparation calls retain their existing two B(k) reservations; they do not call the public wrapper
or pay it twice. Released retirement staging always validates and charges its local 73/71/26/82176/0 bound,
including when the supplied token has ended. Receiver owner readiness likewise charges its 74/74/7/49152/0 body
in an inherited Source frame even when no History unit adapter is active. Neither path can silently become
independent execution when Source provenance is present.

The original role-trigger base includes the UPDATE and both trigger/function mapping reads, root/Account join,
recovery, inventory, obligation, domain and four copy cuts, per-copy aggregate/digest and receiving/seal/locator
joins, durable work and original receipt, original outbox LIMIT3 and its two LIMIT33 consumer loops. The 33rd
consumer and 65th role are refusal sentinels; the reservation includes them. It performs no locator/receiving writes
or invalidation fanout. For a recovery row the trigger calls the separate recovery checker above on both guarded
updates, so the exact addition is 2*(174/174/12/65536/0); full transition reservation is
2*(561/556/70/221184/0)+2*(174/174/12/65536/0)=1470/1460/164/573440/0.
Charge the full SQL body at each dispatch. No privileged SQL exemption applies.

The reused full `readAgentIdentitySDKRetirementGap` additionally spends its original mapped RR observation,
pre/post actual SDK fence observations and released durable receiving Rread = C + 76/75/13/131872/0 + G + A; its existing
entry reservations remain in their original functions. Source read/verify entries remain independently reserved:
current verifier 100/100/22/139264/0 and reached Account 64/64/15/65536/0. The direct final Source verify and H's
Source verify both execute and each spends again. H remains 377/293/57/507904/0; G remains
92/87/11/40960/0 and A remains 9/9/9/0/0. Every outbox receiving invocation repeats its own fanout and associated
receiving guards, including released point/native reads and final point/inventory reads. For q outbox events and
c actual associated consumers, that expansion is q*(33/33/1/65536/0) +
c*(8/8/1/16384/0 + 69/69/4/24576/0 + Rcurrent), with q <= 2 and c <= 64 per complete native cut.
It is additional to each enclosing validator's own rows/control cost.

Each released receiving command replaces the former four operational controls (BEGIN, timeout setting, COMMIT,
failure ROLLBACK) with the eight C controls; it adds 3/1/4/128/0 to that observation's former reservation.
No current verifier or physical bound is reduced. Original receipt/outbox observations also invoke
`readAgentIdentityRecoveryArtifactInTransaction`'s exact copy/recovery association SELECT: its existing
2/2/1/512/0 reservation is additional on every actual invocation, including an absent recovery association.
An actual recovery additionally includes the existing 135/135/6/32768/0 finite cut and
100/100/36/24576/0 current readiness body; missing Search current-enrollment authority still refuses, and no
Source or SDK result substitutes for that owner. `readAgentIdentityRetirementStage` also includes its
73/71/26/82176/0 local command whenever an ambient Source frame exists, including calls outside
the History scheduling callback. That cost association supplies no authority; only the registered callback dispatches Source.

## Charge repeated effects

The original effect wrapper is another independent retained execution: [`events/effects.ts:registerEffects`](../events/effects.ts)
persists `fx:…` workflow IDs and the `effect.run` input, while the reversal writer maps the distinct original
`accounts.agent-verification-reversal:…` workflow. The installed original association resolver cannot certify
that wrapper's physical copies or permanent writer closure. Its exact receiving branch remains pending; a
completed wrapper, derived workflow name or child receiving result cannot supply its missing native association.
The final-frame owner must include this missing actual child body before adopting a complete parent; it is not
zero work. The existing 11588/9856/2731/6843136/0 selected-consumer declaration stays a separate body envelope.

For k <= 8 keys the two native commands spend 2*C + 2*B(k); each staged key then spends every reached row above.
A refusal before staging still spends its command/root prefix. Staging refusal, SQL failure and rollback spend all
reservations already made; another delivery spends again. The per-key Source stage, original SDK observation,
current point/cut verification, H, Rcurrent, recovery point and M are separate reached calls, not alternative
budgets. Five existing current-verifier entries alone require 696320 bytes, exceeding the unchanged 630784-byte
local Source ceiling before new recovery receiving calls. The Source recovery branch refuses before foreign recovery
probes or writing. The old 11588/9856/2731/6843136/0 consumer body, 577, 585 and 1198 do not fund the complete
Source/History composition. Preserve directory parent100/200/36/229376 and effective child 50/100/18/114688,
smaller remainder/configuration caps and the native 100-row ceiling. Semantic must reconcile the repeated H/current
Account and Library's literal nested/fence costs in the whole-call ceiling; unknown-SQL refusal stays enabled.

[Reversal cases](../../test/access/agent-verification-reversal.test.ts) cover original released receipts, current
barrier or role rejection, inherited-frame reuse, cumulative balance and refusal of foreign or ended frames
before dispatch.

The released recovery inventory snapshot separately includes BEGIN, timeout setting, COMMIT and failure
ROLLBACK: 1/0/4/128/0 in addition to the in-transaction 135/135/6/32768/0 cut. The exported
`AGENT_IDENTITY_RECOVERY_INVENTORY_READ_COST` and `AGENT_IDENTITY_RECOVERY_INVENTORY_SNAPSHOT_COST` distinguish
these two actual dispatches; the released total is 136/135/10/32896/0, including checkout controls. This does not change
the same-command recovery cut reservation. Check these control costs, direct preparation’s
inherited debit, explicitly ended SDK tokens and foreign-barrier refusal. The selected-body
11588/9856/2731/6843136/0 declaration remains unchanged and is not a full aggregate: the new R physical reads,
initial/repeated inventory/receiving and recovery snapshot controls remain additional reached work for the
Source owner's final declaration. No child or parent cap is enlarged here.
The released `readAgentIdentityReceivingArtifact` entry includes
`AGENT_IDENTITY_RECEIVING_ARTIFACT_COST` (69/69/4/24576/0) for its native checkout, plus C for command entry. Both Account copy staging and SDK retirement observation use this entry. The same-command
`lockAgentIdentityReceivingArtifact` remains the physical resolver; this wrapper adds neither custody nor funding.
Insufficient funding must refuse before checkout. For a positive path use lifecycle T, accepted verification
and reversal, the same SDK pool, the selected History engine and all receiving copies. Confirm refusal before
closure, surviving decider attribution, retained technical undo and retry.
