# Trace an agent identity to its original decision

Start with the [stored agent identity association](shared-history-agent-identity.ts). Establish which
transaction, physical home and receiving copies belong to the original decision before [retiring
evidence](verification-erasure-contract.md).

## Agent identity serialization and associations

[`history/adapters/agent-identity-source.ts`](../history/adapters/agent-identity-source.ts) publishes the data-only declaration
`declareAgentIdentitySource(tx, key: AgentIdentitySourceKey, digest: string): Promise<void>` and
`readAgentIdentityCopies(pool, keys, context, after?)` / `readAgentIdentityCopyReceiving(deps, barrier, keys, context, after?)`.
The exact key is `{route, accountId, direction, receiptId}`; direction retains the original
`account-agent.verify` or `account-agent.unverify` value. It is separate from ordinary record purge references,
SourceSet membership, deletion authority and Semantic consumer discharge.

The original Accounts source writer issues a private transaction-bound declaration only after its native insert.
History rejects foreign keys, changed digests, a historical read, a different current command, repeated declarations
and declarations after the first nested history serialization. The original immutable component comes from the
insert's returned partition, epoch, position and transaction; its digest is the source's canonical intent digest.
The writer consumes `currentCommandReceipt(tx)`, which reuses the executor's already generated current-key token
from its replay candidates. Source and receipt serialization do not derive another HMAC.

At the existing receipt/outbox serializer, permanent command kind IDs 3–6 cover pending, released, revoked and
deleted verification. The actual receipt codec and final persisted fence position/event sequence create the
locators. The serializer writes `core.agent_identity_history_copy` in the SAME native transaction, checking each
physical receipt/outbox slot. Rollback removes the copy and association together. These hooks preserve native
Source callbacks, SourceSet finalization, authorization, deadlines and the existing connection lifetime.

The full native role union includes the subject, original requester as actor/principal, original decider as reviewer,
any original acting human, the genuine prior undo source roles and all already verified command evidence. Each copy enrolls every role in
`core.history_locator`; technical source-to-copy rows reference that inventory and hold the same open seals and
native routing/restore generation. Exact source-leading and artifact-leading indexes bound both directions.
The existing physical minimizers and receiving API report `agent-identity-source-retention-custody-pending` for
unconverted original sources. Converted sources use the native inventory cut described below. Technical linkage receives no metadata exemption or
ordinary-record purge permission. This declaration does not introduce a second identity minimizer or erasure engine.

Lookup accepts at most eight exact source keys in one home, examines one indexed candidate per key and returns at
most one actual `HistoryArtifact` with the complete native role union. It releases the lookup home before using
`readHistoryReceivingReceipt`. Unknown historical or unconverted sources remain
`agent-identity-original-inventory-unsealed`, including on empty pages. A newly converted original source can return
a sealed native cut independently of page EOF, as described below. This does not discharge receiving or Source
consumer custody; old unassociated copies remain pending.

The SDK uses [two stages of custody](agent-verification-contract.md#confirm-sdk-retirement) for enqueue and step boundaries. The four-field
`agentIdentitySourceKey` remains the original receipt/outbox lookup identity; `agentIdentityWorkSourceKey` encodes the
closed native receipt tuple for the separate SDK association. Neither changes an existing Source key or workflow ID.
[`history/adapters/durable.ts`](../history/adapters/durable.ts) retains `AGENT_IDENTITY_DURABLE_ASSOCIATION` for historical executions without a captured native
SDK recording seam. Their returned handles, deterministic names and workflow status do not establish receiving
custody. These uncovered copies remain pending. The original DBOS steps and default WorkClient lifetime remain
intact. Neither native association conversion nor new SDK custody claims family or original inventory closure.

### Original identity native inventory

[`history/adapters/agent-identity-inventory.ts`](../history/adapters/agent-identity-inventory.ts) owns the first finite native inventory declaration. Its key is the original
`AgentIdentitySourceKey` `{route, accountId, direction, receiptId}`. `AgentIdentityOriginal` adds the original
`partition`, `epoch`, `position`, `transactionId` and canonical `digest`. No erasure generation or account time is
substituted for that tuple. `AGENT_IDENTITY_INVENTORY` declares producer version 1, native receipt/outbox conversion,
a maximum of three native copies and closed native future writers. Unknown historical or recovered sources have
no such declaration and keep `agent-identity-original-inventory-unsealed`; there is no backfill or empty seal.
The original write also stamps the current database restore UUID for Account undo/replay custody. History
coverage continues to use its own routing generation.

The original native insert issues its transaction-bound declaration. The executor's actual receipt codec is reused,
and all subject, requester/principal, reviewer, acting-human, released undo and authorization evidence roles are
retained. Before nested event/response serialization, `captureAgentIdentityInventory` snapshots the exact native
serializer obligations. The closed producer vocabulary requires one receipt and one pending event or two reversal
events. The receipt/outbox hooks persist their actual associations after the physical fence. Only after every hook
returns does finalization seal the inventory in that SAME original transaction. A deferred SQL validator compares
each expected codec locator, original tuple, exact physical receipt/event slot and original transaction with its
produced association. Incomplete hooks roll back the source and all copies together. Native admission rejects later
copy writers instead of treating producer discovery as evidence about future SDK writers.

`readAgentIdentityNativeInventory(pool, key, context)` returns an opaque `AgentIdentityInventoryProof` only for a
current sealed native cut. `readAgentIdentityCopies` still pages one artifact across at most eight same-home keys;
its native sealed state is independently checked in the same snapshot, including on empty pages. Enumeration and
EOF never mint custody. `readAgentIdentityInventory(deps, barrier, key, context)` releases the native home before
each existing receiving probe, carrying the entire retained role union under the real `HistoryBarrier`.
`verifyAgentIdentityInventory(tx, barrier, key, proof)` must run in the SAME source home. It locks and rechecks the
durable generation, restore domain, partition epoch, native writer seal, exact membership, full roles, every durable
receiving receipt and every physical minimized payload. It uses only local core rows while held; a copied proof or
caller assertion cannot bypass those checks. Its locks exclude enrollment and restore through command commit.

A separate durable SDK obligation is created with each original source, bound to its receipt, generation, original
workflow/delivery key and known approval/reversal enqueue handoff tuple. It contains no invented SDK work ID or
opaque receiver coordinates. `agent_identity_sdk_obligation` retains `pending-recording-port`; absence of a future
SDK mapping cannot certify absence of a copy. Later enrollment must advance that obligation's generation; its
native trigger takes the inventory lock and advances the cut generation, invalidating old proofs. The genuine
original command's SDK source-intent recording advances this obligation through that same trigger, matching its
exact original workflow and delivery key. The later receiver handoff resolves the already-recorded intent and keeps
the SDK creation transaction unchanged; it does not seal future SDK writers. Artifact-leading
role and event-consumer enrollment hooks take that same lock and advance the generation before admission returns. The actual SDK
recording/mapping owner supplies the separate future-writer closure. Until then verification may return
`native: 'verified'` but remains pending. Missing old receiving creation still reports
`agent-identity-sdk-recording-port-unavailable`; released inventory reads distinguish mapped native binding/restore/
creation gaps and the still-missing durable source terminal transfer. The optional retirement stage passed to
`verifyAgentIdentityInventory` is checked only after every original native receiving and physical proof, in the SAME
source transaction; it cannot substitute for any copy or upgrade retained consumer evidence to a CLOSED inventory.
Native physical minimizers may act on a sealed native association subject to their independent owner readiness;
source, technical linkage, SDK obligation, Account-root and Semantic consumer custody remain mandatory. This module
does not minimize original source rows or issue an account erasure acknowledgement.

The optional real `client` on `readAgentIdentityInventory` enables an independent SDK receiving observation.
`readAgentIdentitySDKRetirement(pool, client, original, barrier, context)` releases its receiver snapshot before
calling the original SDK wrapper. It checks the complete original key/partition/epoch/position/transaction/digest,
immutable native mapping, request digest, full retained roles and exact barrier. A stored retirement receipt alone
does not suffice: native SDK fence reads bracket the ordinary durable receiving proof, whose physical work must
already be retired with verified absence and cleared request/scope. A successful observation has state `received`;
the corresponding optional receiving input to `readAgentIdentitySDKRetirementGap` can return `null`. Neither result
is a current source-home cleanup certificate. The pool-only diagnostic overload retains the legacy/mapping gap.

## Check SDK writer state

The installed Work producer now supplies `readSdkWorkflowWriterState` and
`lockSdkWorkflowWriterState(tx, expected, sdk)`. History consumes these in
`readAgentIdentitySDKWriterState` and `lockAgentIdentitySDKWriterState`. The latter derives its pool from the actual
live command and leaves the SDK domain and exact workflow locks held through that command's commit. Generation 1
can serialize a pre-retirement readiness candidate; it does not close writers. The separate closure phase requires
generation 2 and the exact closure UUID, timestamp and SDK restore generation. A wrong pool stays
`identity-sdk-source-pool-mismatch`; matching URLs never establish physical placement. A moved cross-database Source
has no supported native bridge. These technical checks establish neither legal readiness nor History copy closure.

The selected identity durable unit enters `withAgentIdentityHistoryUnit` only after the original bounded
job/locator selection has committed and released its checkout. This wraps the actual
`shared-history -> minimizeHistoryWork -> advanceAgentIdentityConsumerMaintenance` chain and the final receiving
transaction in ONE original Source callback and deadline. Its async context carries scheduling information,
never Source authority, a new allowance or a portable certificate. All native commands make one attempt; automatic
command retries are surrendered for this callback. Errors roll back and ordinary later scheduling starts another
admitted unit, re-observing exact durable state rather than repeating an ambiguous SDK retirement in this frame.

The default body stages the native receiving mapping, source tuple, accepted original job and actual Source
consumer. `lockIdentitySourceHistoryHandoff` is the agreed original Semantic port. It must revalidate the current
custody, Account settlement/technical receiver and Library current seal and lock the original Source expected
address plus the actual SDK generation-1/domain on this SAME command. Only its returned address is persisted as
`agent_identity_work.history_authority`; `sdk_readiness` records the exact original binding and writer.
The original History work transitions separately to `owner_ready/state=ready`. Native ALWAYS guards re-resolve
`semantic.lock_identity_source_history_handoff(reference,expected)` and `dbos.check_workflow_writer_state` on the
original association, all roles, barrier, source/receiver/domain and writer generations through COMMIT. A released
boolean, supplied workflow ID, copied terminal or technical SDK receipt cannot enable readiness.

## Confirm the selected physical copies

After reading the actual committed readiness, the bounded original SDK owner makes at most ONE retirement attempt.
It revokes the original owner token and retains permanent fences. A fresh Source command obtains current Source
and exact SDK generation-2/domain authority before recording `sdk_closure` and the technical receipt. Technical
receipt metadata remains compatible with old callers, immutable and insufficient for any History transition;
legacy generation-2 rows without genuine recorded generation-1 readiness stay pending. The original readiness
SDK restore UUID must also survive retirement and closure; rotating the domain cannot make an old association eligible.

Later commands independently obtain current Source and SDK closure before sealing and retiring History work,
clearing request/scope, verifying absence and minimizing the locator. A real SDK fence observation precedes the
first physical inspection; every one of the eight actual SDK tables keeps its original LIMIT+1 and storage limits.
Supported SDK deletion is exact, children=false, with no internal retry. Another independent fence observation and
all eight physical absence probes follow it. The absence/locator transaction re-resolves current authority, and
native guards inspect physical absence while permanent SDK non-revival remains in force.

The actual final receiving/progress transaction checks the original selected job, cursor and barrier, freshly
re-enters the Source/SDK owner, and independently re-enters it again for the receiving proof. Its native proof
trigger checks the immutable association, current Source and SDK, physical absence, retired work, exact role hash,
receiver epoch and minimized locator. These locks survive the actual receiving proof and cursor COMMIT within the
same original callback. Stale selections never advance a cursor. Refusals preserve work and cursor and use the
ordinary delayed scheduling path when its own reservation can be admitted.

The supported positive body is the fresh preserved source0/barrier0/receiver0 path on the actual SAME configured
SDK Pool. Matching URLs do not prove pool identity. Missing/moved physical homes, missing original association,
unsupported restore, lost permanent fences, changed receiving custody and absent real Source handoff remain precise
pending branches. The installed [`semantic/identity-source-consumer-custody.ts`](../semantic/identity-source-consumer-custody.ts) exports
`lockIdentitySourceHistoryAuthority` and `lockIdentitySourceHistoryHandoff`; History delegates directly to those
native bodies and uses their exact `IdentitySourceHistoryAuthority` type. Library's exhaustive page/current
seal and Semantic's final body-derived parent allocation remain with their owners. Unknown SQL
and exhausted reservations continue to refuse. This consumer does not install foreign bodies or raise budgets.
Account-root, all roles/copies, Source discharge, public/routing exceptions and later source minimization remain
independent.

## Cost complete selected identity unit

Axes below are **rows / points / statements / returned content bytes / engine requests**, with engine=0 throughout.
These are closed pre-reserved dispatch bounds, including refusal, rather than observed successful row counts.
Payload stored bytes are checked inside PostgreSQL and never charged as returned payload/protocol bytes. Limits
apply to visible keys and nested native work, not MVCC engine visibility. The exact literal SQL is in the named
callable and the one forward History migration; Source and SDK function bodies remain with their original owners.

| Symbol / actual dispatch | Bound | Native home and lock lifetime |
| --- | --- | --- |
| C: `identityHistoryCommand` controls | 3/1/8/256/0 | BEGIN, two SET LOCAL, time, final SET, original no-effect partition fence, COMMIT and bounded failure ROLLBACK; one attempt |
| Initial mapping: `resolveAgentIdentitySDKWork` | 4/4/3/16384/0 | Original m/work, receiver partition, History domain; released before staging |
| Initial `readAgentIdentitySDKReceivingBinding` | 72/72/6/32768/0 + C | Mapping, m/work, roles LIMIT65, barrier; released |
| Initial `readAccountIdentitySource` | 70/68/25/73984/0 | Includes C and original normal plus bounded technical fallback; released. Eight-axis body is `ACCOUNT_IDENTITY_SOURCE_DECLARATION` (fence + intent + technical-read/accepted-binding/role-inventory), spent once on prepaid original receiving. Admission repeats that body at original/prepare/checkpoint/finish and adds one selected Core no-effect control. |
| `readOriginalAccountAgentIdentity` | 86/80/59/205920/0 | Three independently released one-attempt commands and six RR snapshots at most for unmerge, including controls and failure slots |
| Local `readAgentIdentityRetirementStage` | 73/71/26/82176/0 | Includes C, current Account source/technical fallback and source-association/partition/domain statement; released |
| Initial `verifyAgentIdentityRetirementStage` | 71/71/19/82048/0 + C | Local source/barrier; Source's own current verification reserves its nested allowance independently |
| R: later receiving binding | 160/80/6/131072/0 + C + 69/69/4/24576/0 | Before retirement and each side of each independent SDK fence observation; the additional full physical locator union is resolved independently of Source metadata |
| H: genuine Source composed handoff | 377/293/57/507904/0 | Existing producer-owned composed subject handoff; includes its Account/current custody, Library seal, Source expected address and SDK lock; this consumer never charges its children a second time |
| G: `core.check_agent_identity_history` nested body | 92/87/11/40960/0 | Association1, receiver/domain2, original work1, role LIMIT65+aggregate1, barrier1, standalone Source function17/15/2/32768, SDK4/2/4/8192; same tx through commit |
| L: `lockRecordedAgentIdentityHistory` | H + G + 2/1/2/123136/0 | Original four capped JSON fields (122880) and outer native guard SELECT (256); same tx |
| Readiness read / committed reread | 1/1/1/106496/0; 1/1/1/65536/0 | Original association only, in separate commands |
| Readiness association UPDATE | G + 1/1/1/0/0 | Immutable native readiness guard |
| Ready work UPDATE | G + W + K + 2/2/2/0/0 | Work guard's association read plus outer UPDATE |
| Closure association UPDATE | G + 3/3/2/0/0 | Includes compatible receipt metadata's current partition/domain check |
| `sealHistoryAccount` | 16/16/7/64/0 | Erasure selection, upsert, two FK checks and one F; unchanged seal may do less |
| Prepared work / roles reads | 1/1/1/64/0; 65/65/1/8192/0 | Same retirement command |
| Actual owner readiness | 74/74/7/49152/0 + L | Independent receiving binding and technical receipt comparison before L |
| Work retirement UPDATE | G + W + 2/2/2/0/0 | Current native guard through request/scope clearing and COMMIT |
| A: `core.check_agent_identity_history_absence` | 9/9/9/0/0 | Mapping workflow point plus eight actual SDK existence probes, early refusal spends full reservation |
| Absence UPDATE | G + A + W + K + 2/2/2/0/0 | Current guard and physical absence through COMMIT |
| Locator UPDATE | G + A + T + 4/4/4/0/0 | Outer write, native m/work checks and erasure FK |
| Final selected job, barrier and cursor | 3/3/3/4224/0 | Actual selected cursor/identity compare, current barrier, cursor write; same receiving tx |
| Final proof: separate absence / roles | A + 1/0/1/256/0; 65/65/1/8192/0 | Independently observed in real receiving transaction |
| Final receiving INSERT | G + A + P + 72/71/7/0/0 | Outer insert, m/work, role hash LIMIT65+aggregate, minimized locator, two FK checks; existing immutable proof may cause ON CONFLICT to do less |
| O: released SDK current observation | 3/2/1/8192/0 | Independent SDK owner checkout, no held Source checkout |
| Released SDK retirement receipt read | 1/1/1/8192/0 | Existing owner keyed SELECT, independently bracketed by two R calls |
| One eight-table physical inspection | 148/8/12/11888/0 | Per-table LIMIT+1 maxima 2,2,2,65,9,65,1,1; only scalar size/validity results leave PG. Includes BEGIN, settings, COMMIT and the failure ROLLBACK slot |

Nested original trigger bounds, each charged before its triggering dispatch:

| Symbol | Exact closed formula and bound |
| --- | --- |
| F: `history_family_touch` | erasure1 + fence upsert1 + FK1 + nine coverage rows = 12/12/4/0/0 |
| W: `history_family_physical_changed` | watch1 + role LIMIT65 + 65 F = 846/846/261/0/0 |
| K: `history_work_changed` | role LIMIT64 + at most one original pending job per role = 128/65/65/0/0 |
| T: locator invalidation | one F + two (LIMIT65 role union + at most64 F before its limit refusal) = 1678/1678/518/0/0 |
| P: receiving invalidation | one F + LIMIT65 role union + at most64 F = 845/845/261/0/0 |

## Compose the successful path

The fresh success sequence has eight H invocations (readiness, closure, two preparation checks, bound physical
selection, absence, two receiving checks), six L invocations, thirteen G invocations including native write guards,
three O observations and two independently bracketed SDK receipt reads (four R commands). It also has two eight-table
physical inspections, three W, two K, one T, one P and two seals. There are nineteen History/Account commands including
the three commands inside the accepted-original lookup; the latter's controls are included in its bound. Source
staging and its Library/current checks retain the producer's own separate reservations. Account settlement read
64/64/20/65536 and EACH current verify64/64/15/65536 remain in that owner composition; they are never replaced by a
fixed assumption of two checks. Each additional invocation of a receiving read or verification reserves again.
The released `readHistoryReceivingReceipt` reserves C + 76/75/13/131872 + G + A; its same-command verifier reserves
76/75/13/131872 + G + A, excluding its caller's already funded controls. The released receiving byte bound
is the sum of M16384, authority/readiness/closure106496, roles8192, barrier128, partition64, digest32, physical64,
two outer native void results512 = 131872. Released observation now uses the actual one-attempt command runner,
so its C separately reserves BEGIN, two initial settings, time, final setting, native no-effect fence, COMMIT and
the failure ROLLBACK slot, with control bytes256. Its total is 79/76/21/132128 + G + A. A plain operational
PoolClient cannot supply the command resources required by the recovery and SDK owners. The checkout is released
before returning the observation; the later source command still rechecks every current fence.
Every R now resolves its durable artifact through `lockAgentIdentityReceivingArtifact` on that SAME receiving
command before checking the receiving binding. The extra 69/69/4/24576/0 reservation precedes checkout and repeats
for every actual R. It is additional to the retained 160/80/6/131072/0 body and C, rather than paid from a presumed
remainder. `binding.source.accounts` remains Source metadata; it is never substituted for the physical locator
union. A foreign Account barrier refuses before mapping or barrier SQL. The released SDK writer observation also
checks an explicitly supplied token against the original live frame before reserving or reading the SDK.
The receiving proof writer also refuses a foreign barrier before its root read, and both proof writer and custody
verifier refuse an artifact home different from their actual native command before custody SQL. These exact
`history-receiving-barrier-home-unavailable` and `history-receiving-artifact-home-unavailable` paths add no SQL;
the enclosing already dispatched command controls remain spent.
The independent [`history/adapters/work.ts`](../history/adapters/work.ts) → `sharedHistoryWorkModule` → `advanceSharedHistory` proof writer still owns
an operational cursor transaction, without native command resources or Source allocation. Its call to
`recordHistoryReceivingProof` therefore returns `history-receiving-command-resources-unavailable` before custody
SQL instead of throwing from `currentCommandResources`. A selected-job lease cannot grant that missing handoff.
The independent owner must supply genuine command admission and its literal allocation before this branch can
install original receiving proofs; this consumer adds neither a payer nor a permissive guard. This refusal itself
dispatches no SQL and adds 0/0/0/0/0; the caller's previously dispatched prefix and rollback remain charged.
Inventory's released mapping-only snapshot reserves 6/5/8/16640, and its complete saved SDK receipt/work/mapping
snapshot reserves 7/6/8/33024 whenever either enters this existing frame; subsequent fence and receiving calls
reserve separately as above. Outside a Source callback their independent inventory admission remains unchanged.

For the fresh subject path, the fixed consumer dispatch envelope is **11588/9856/2731/6843136/0**. Its expansion
is fourteen C, the initial mapping/receiving/source/accepted-original/local-stage/verify rows, five R, eight H,
thirteen G, six L outer portions (2/1/2/123136 each), both readiness reads, readiness/ready/closure outer writes,
two seals, prepared work/roles, actual owner readiness's local portion, retirement/absence/locator outer writes,
final job/barrier/cursor, separate final absence/roles, final receiving outer write, four A, three W, two K,
one T, one P, three O, two SDK receipt reads, two physical inspections, and the single SDK retirement/deletion
envelopes 13/7/17/41088/0 and 144/10/16/8320/0. H and G children are counted once in this expansion, rather
than adding L again. This excludes the separately reserved initial Source staging/current verification and
any additional independent receiving/inventory invocation described above. It is a handoff of the actual
consumer body, not an adopted whole-frame budget. Semantic must reconcile those producer dispatches and exact
SQL identities before adopting the final aggregate. A refusal spends its already reserved prefix; a delayed
reschedule, when admitted, additionally spends C + 1/1/1/0/0. A later scheduling admission starts afresh.

The SDK single-attempt dispatch table is in [Work's owner contract](../work/docs/maintenance.md#bounded-selected-identity-maintenance).
It funds every nested lock/retirement/deletion dispatch, including failed attempts and a rollback slot before BEGIN.
A new invocation never refunds prior work. No success retry occurs in this frame; exact prior committed readiness
plus genuine current generation2 is the only ambiguous-retirement recovery path at later scheduling admission.
The old 577/577/173/630784/0 aggregate, two-lock subtotal and earlier conditional subtotal do not fund this body.
Semantic owns final matching SQL footprint and aggregate adoption. Directory parent100/200/36/229376 and effective
children50/100/18/114688, configured remainders, Library caps and the native100-row page ceiling remain unchanged.
