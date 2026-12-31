# Bounded account cleanup and shared custody

[Kernel Semantic](../README.md) · [Account erasure](../account-erasure-contract.md)

## T, retention and bounded work

T immediately denies private/unlisted reads, exports, counts and producer work, with cleanup paused. Test a live
other editor/moderator and anonymous native unlisted reads: a rejected deleted bearer alone proves too little.
[Zone eligibility](../../zones/eligibility.ts) checks current native owner state as well as visibility and head
eligibility. Zone metadata/configuration and mutations, community Context ownership and private consent
source checks apply current native account fences. Context custody follows a live current owner, so a former
creator cannot erase a surviving owner's communal Context. Every late import/job/native source effect
must recheck the barrier before copying or publishing; replay must never resurrect payload or account benefits.
No new query, Source, identity or publication engine is implied.

Eligible PUBLIC contributions retain only their published data and `Deleted account` attribution. Private
candidate/history/reference/settings/agent copies cannot be retained beneath that public skeleton. Personal
unlisted/deleted/archived records are erased. Source licensing attribution and native original/terminal identity
rules still apply to independently retained communal data. No indefinite moderation exception is assumed; a
retention exception needs actual store, fields, purpose and expiry or the material is erased.

### Callable local runtime and native keys

`account-erasure.ts` exports `beginSemanticErasure(pool, accountId)`, `stepSemanticErasure(pool, accountId, continuation = 'event')` and
`readSemanticErasure(pool, accountId)`. Begin closes `(routeOf(accountId), accountId)` against the actual committed
Access obligation and preserves its native T without timestamp arithmetic. Read returns `{jobId, at, state, partition,
applied, sourceProtocol, sourceVersion}`. A step returns `{changed, localComplete, rawKeys, bytes}`; `localComplete` is local discovery only,
never custody, participant or global completion. Applicability survives outside workflow history.
The sole default WorkModule registers `registerSemanticErasureWork(context)`. The returned scheduler records the
exact work ID in native progress before enqueueing with `return-existing`; enqueue failure remains retryable by
the original effect. This is a pending shared-work locator, never custody. A random job ID selects a single native account and
its unchanged T. DBOS and wake events carry only technical coordinates. A step processes one original or locator page in one home. A protocol 1 workflow that
finds no pending work can close a contiguous prefix of up to seven empty homes in that step. Each seal, local
completion and any empty Source hold still commit under the actual home gate. Release its checkout before
entering the next home. Stop before the first original, pending locator or unsettled late receipt.
The three indexed roles in the native Access intent also hold the home open while an identity
consumer can still write. A minimized subject does not discharge a different requester or decider.
A blocked local pass yields its seat and keeps a delayed retry. Under the
locked account cursor verify T, protocol, version, starting partition, phase and the absence of late receipts
across the prefix again. Only this command advances the account and retains the union of applicable homes.
If it loses the race, replay starts from durable progress and verifies each retained seal. No seal can certify
another home. Event callers and earlier protocols keep single-home scheduling.

The migration creates source-home locators keyed `(partition_no, account_id, role, store, record_key)`. A partial
work index leads with partition/account then `(priority, store, record_key, role)`; source transaction, exact
record and delivery-position indexes support native joins and relay continuation. Record ordinals carry no
business payload. Each source table has an exact ordinal index. Same-transaction hooks resolve the real revision,
moderation or producer transaction; editorial basis supplies the principal and native requested-by assignment.
Native account-agent inputs and copied link roles use explicit typed source tuples. Current and former Context
and Zone owners are captured from native owner-grant changes; owner evidence never grants cleanup authority.

`erasure_progress` retains the account-home discovery cursor, native T, applicability and actual local workflow ID.
`erasure_home` retains
the owning minimization receipt, including applicability after a lost response. `erasure_delivery` retains each
source position's cursor outside workflow history. `erasure_fence` and `erasure_inbox` retain exact late delivery;
`erasure_provenance` retains a payload-free source transaction after editorial attribution is removed.
The account-home inbox has an unresolved-late partial index led by account and source home. Local discovery and
parent-driven minimization commit the exact child's late item before its payload; an interrupted payload commit
resumes its unsettled inbox receipt before advancing that home's discovery checkpoint. Source continuation also
drains those receipts before becoming idle, including when discovery already passed the owning home.
Children precede parents. A Context owner locator also seeks inherited extension/activation/composite children
through their native resource prefix, one child per step. The parent remains pending until indexed child
absence; the child deletion and its required custody coordinate commit atomically. Current communal definitions
with a surviving current owner remain eligible. Warm composed caches recheck current custody at T. Platform immutable exceptions require both the exact pending native locator and the
committed local obligation, and admit only the field-minimal mutation. They do not disable triggers or TRUNCATE.
Latest private facts keep an empty retract marker, preventing resurrection of an earlier value. Communal subjects,
public definition releases and published identity mappings survive. A released subject merge retains its communal
transform and native scope while dropping its command receipt and key. An erased receipt cannot admit work.
Identity verification receipts and their personal consumer records remain pending until the owning
[consumer protocol](../identity-source-consumer-custody-contract.md) can discharge or transfer the exact undo scope.

Each mapping unit captures the actual role and physical ordinal on its native home. Removed payloads and
generation slots require a same-transaction deletion receipt and a live native commit. Retained technical
records require the published mapping step, Follow frontier, native unit receipt and both participant
acknowledgements. A foreign unit without an imported release, a live generation or an undo image containing
personal values remains pending. Immutable withdrawal images carry only the role count. Undo reads the exact
bounded set from the original command and blocks on missing or excessive roles. An installed link or page
change has its own History declaration. A unit with no such event emits one technical progress marker.

### Cost: owned native continuation

- Touches: one source-home pending locator, exact owning keys and indexed child probes; a separate account-home
  progress commit after releasing the source. Discovery visits fixed 4096 native homes, with no subject, name,
  JSON payload, account graph, ownership mirror or account-wide count scan.
- Bound: the adopted ceilings remain 100 raw keys, 64 KiB returned and 1 KiB per locator. This implementation
  expands one part of an original or uses one pending locator, at most one unsettled receipt key and one
  additional exact Context child key. Each expansion charges the entire locked original in bytes and
  four keys per role for both records and both retirement checks, plus four keys for discovery and
  ownership. Each continuation image has two roles, so twelve images use all
  `4 + 4 × 2 × 12 = 100` keys. The primary costs up to 96 keys for 23 roles in a separate command.
  All raw keys and their returned bytes count, including rejected and absent keys. The shared growth
  harness records SQL, pool, row, block, request and response costs.
  Total steps grow with owned roles plus fixed routing discovery.
  A protocol 1 empty workflow step reserves twenty raw keys for entry and account checks, then eleven for each
  attempted home including a rejected probe. A fresh seal pays for two pending probes, three identity probes, seal, Source lookup,
  optional hold, native commitment, local completion and event. Replay can check the old seal in place of the
  Source lookup and hold. Count each native command and the DBOS receipt. Inbox and late-item seeks stay bounded even before
  fresh planner statistics.
- Growth check: `growth-account-erasure-local.test.ts` measures the same account neighbourhood under unrelated
  64/512/4096 population, then separately increases native owned roles and payload bytes.

### Sealed Subject Source inventory and terminal custody

`account-erasure-source-contract.ts` owns the closed Search inventory types. The callable producer is
`account-erasure-source.ts:createSubjectErasureSource`, with the exact public-filter factory configuration and
the History owner's `HistoryBarrier`. Its raw frontier precedes visibility and eligibility filtering. A record
names its actual historical native role, original, previous and current terminal, selected slot/candidate and
native tuple dependencies. A hidden original receives `remove` even when its terminal remains visible.
Neither an Access scalar-role page nor structural identity membership supplies this population.

The existing producer locators enroll historical roles before minimization, including former Context owners,
derived agents, native dependency copies and receiving records. Each native home seals admission under its
command gate only after local minimization. Empty homes also commit that seal; one home's EOF cannot certify
another home. A sealed provenance replay for the same existing record and transaction enrolls nothing. New
erased-account roles or first applies are refused. Surviving owners can continue their ordinary work; a changed
native row is rechecked through the existing exact-record owner minimizer before a new Source hold is issued.

Source dispositions bind the real native row version (`xmin`) independently of partition position and identity
epoch. Removed rows require an actual native removal receipt. Deferred constraints bind minimizer, hold and
account-home transfer receipts to the executor's real same-transaction epoch/position/write basis. Before
transfer, the producer resolves the source and role holds in their respective current homes, releasing each
before visiting another. Receipts identify the durable transferred custody, with no payload, caller-supplied
boolean, object-identity cache or user-granted permission authority. Receiving skeletons additionally require
native accepted-effect/released-gate or control-custody evidence. Missing, changed, pending or unknown native
evidence cannot become an empty or complete page.

Search consumes one retained page through `verifySubjectErasureSourcePage` in its actual account-home command.
`readSubjectErasureSourceProof({pool,clock?},barrier,context)` independently advances a Source-owned terminal
chain. Only after every sealed home and historical role has transferred native custody can it produce a proof
accepted by `verifySubjectErasureSourceProof`. Both traversals order record keys and delivery positions as native
bigints. Each current transfer binds that ordering to its own receipt ID. A previously issued unconsumed
origin-bearing receipt replays with its original ID as progress. Once consumed, a prior cursor restarts at home
zero with its retained ID as predecessor. Search's completion and acknowledgment recheck its exact consumed
terminal as well as the independent Source terminal. The receiver records its page consumption and frontier
in one account-home command. Local discovery completion and Search page consumption cannot mint this proof. Neither chain depends on Search's final copy ACK, shared-history coverage or Semantic's final
participant ACK. History coverage and copied histories remain separate obligations.

Every call shares the shorter of the caller deadline and 5000 ms, at most 100 examined inputs including native
metadata and lookahead, and the existing 65536-byte native work bound. Mapping source/control collects and Source
fence children, including hidden write_basis and outbox writes, are composed and reserved before effects;
unaffordable work returns Financial's count/error/funding operands and persists continuation so an affordable
call finishes. Each empty home needs its own native EOF hold. The local sealing command can retain that hold when
the role directory is empty. Search discovery and the independent terminal chain may each transfer a funded
run of consecutive empty homes in one page. Each checks the exact seal, hold, same-transaction native commit,
active owner epoch/position and indexed role absence in each home, releasing it before visiting the next.
A role stops the run. Homes without a matching seal-time hold use the single-home hold and transfer path. SQL, failed points,
command fences, rows, wire bytes and replay work are charged. The retained frontier is one UUID within the
existing 8-scalar / 2048-byte frontier and 4096-byte workflow-reference bounds. Bodies stay at their actual
owners. Focused native fixture scenarios are in `test/semantic/subject-erasure-source.test.ts`; their privacy,
absence and cost evidence is to be run after integration, separately from the local Kernel compiler check.

### Pending custody and launch coverage

When all local homes have completed, progress is durable `pending-shared-custody`. The registered
`semantic.erasure.local` workflow reads the native account fence, progress, late inbox and current owner
with `advanceSemanticErasureCustody`. Each turn can transfer a Source page, verify one
original event slot or commit a participant acknowledgement. A missing, reopened or differently bound terminal home at partition 4095 still owes
local cleanup even when the cursor reached 4096. Only a matching version, barrier T, fence, recorded owner
and executing workflow can resume a cursor moved back to `local` below 4096 by a new role. That owner
continues its bounded pages and checks custody again. The terminal home alone cannot certify role coverage.

Context role delivery can enroll a former owner after a home has closed. The locator effect follows
`com.rezics.access.context-role-delivery-advanced.v1` as well as direct grant changes. It uses the
enrollment's native position and the same late inbox and custody checks when Access retries delivery.

The first work ID contains only the opaque job ID. A new turn spends at most eight page credits. Every local
step costs one, including a terminal page. A custody call reporting `source-progress` also costs one.
A rewind may resume local work but cannot replenish the budget. The owner posts `:ready:<turn>` at the
limit or `:custody:<turn>` on a producer wait. Ready work goes to the back of the same home queue and
producer waits become due after sixty seconds. Neither holds an effects worker while waiting.

An account-home command compares the exact predecessor, advances `workflow_id` and emits a scheduling
event. Replays cannot advance the same handoff twice or swap schedules at a given turn. A short wake
rereads that owner and uses `return-existing`. Any existing due time survives redelivery. Each successor
rechecks custody before its first local step. DBOS consumes any earlier saved step or sleep in order
before the first fresh handoff. Dispatch, delay and workflow success never prove participant completion.

Charge up to eight additional custody calls per turn. Each either authorizes a local page or ends that
turn. With one patch and one post, that is at most 18 operation outputs plus status, input and output
inside Work's 64-operation and 139-execution-row budgets. The page limits above still apply separately.
A fault-free protocol 1 walk of 4,096 empty homes at seven per page spends 586 local steps and 73 ready
handoffs before any further Source work. Every handoff costs one account command, one scheduled event,
its short effect and owner lookup, one successor admission and its receipts. Add producer waits, retries,
nonempty pages and reopened homes separately. No queue seat, polling interval or creation command changes.

The [native custody step](../account-erasure-custody.ts) requires the independent, consumed Source
terminal at partition 4095. It reads opaque [History coverage](../../history/application/receiving.ts)
for both Semantic and Zones. Access role grants and Content authored fields require additional
coverage when an exact original carries one of those copies. Each coverage proof is checked again
in the final account-home command, including its current registry, placement and fence generation.

`erasure_shared_custody` keys each account role by source partition, transaction and outbox position. Separate positions
for a transaction remain independently recoverable. Repeated capture of the same nullable position is
idempotent. An inherited copy or source keeps the originating transaction's outbox position on later
delivery. Earlier delivery keys stay replayable. Their transfer requires custody at the actual original
position, even if another obligation exists at the delivery position. Refresh restores only the missing
original and leaves independent custody intact.

The [slot verifier](../account-erasure-copy.sql) locks the original home, Source seal, native
transaction and consecutive event sequence. A receipt requires an exact physical key, including
its principal and idempotency token. Every personal outbox slot needs its own locator, account
role bit and receiving proof at the exact barrier and active epoch. The verified cursor advances
one slot per command. Unknown roles, positions, receipt owners and missing consumer dispositions
leave durable pending work. A service copy without a receipt must prove its enrolled native origin.
An agent label retirement can emit a singleton technical checkpoint with an empty payload and
no subject. The same transaction must prove the service writer and no command receipt.

The separate `acknowledgeErasure` command verifies the terminal and coverage generations, locks
the native fence and progress row, checks the indexed late inbox, open items, Book cards and
pending custody, and commits `custody_complete` with the ACK. A genuine absence across all
applicable sources and roles yields `none`. Any actual local or covered copy yields `erased`.
New roles reopen local work under the same fence. After an ACK, local minimization moves the
exact late inbox item to `custody`. Its Access late item remains open through Source and History
verification. Each step resolves one such coordinator item, then commits the inbox settlement.
Redelivery between those commits uses the same key. The previous ACK stays immutable.

The primary Zone owner branch drains up to two 32-grant pages per step. An owner-removal trigger
records the exact admitted generation, original revision, terminal revision, command and epoch
against the native job and record key. History rechecks the current fenced head and its native
source disposition under lock. A nonowner editor loses attribution without changing the Zone.
A missing branch, outstanding hold, replacement row or mismatched generation leaves custody pending.

Historical enrollment, effect retirement, media, Library and backup obligations remain with
their owners. A registered consumer or an empty local page alone cannot certify them.
