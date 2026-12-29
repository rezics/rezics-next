# Verify an agent and reverse a decision

Check [the request and decision](agent-verification.ts), then follow its immutable identity intent through
delivery and reversal. [Erasing evidence](verification-erasure-contract.md) needs a separate consumer proof.

## Account agent verification

Verification status and operator-transfer destination reads bound source checkout, observations and cleanup to the caller deadline; expired native I/O discards its client, late checkout issues no SQL, and current authority, request eligibility, handoff comparison and fallback reads remain authoritative.

`POST /v1/accounts/{accountId}:requestVerification` takes an exact Subject, statement and links.
The optional `relationship` is `self` by default. Self verification is always public and the
other relationships default to private. The request and decision retain the original visibility.
A person can submit a request for their own actor account from a fresh session. An
organization's manager can apply on its behalf using its existing
`account:manage` authority. The catalogue subject must be a visible `schema:Person` or `schema:Organization` when the
request is approved. Statements contain 1–2000 characters; links follow the account profile limits. Only one request
per account may be pending or in approval. `GET /v1/accounts/{accountId}/verification` returns that account's latest
request plus closed `viewerActions` for `account.request_verification` and
`account.withdraw_verification`. Advice reuses verification account authority, live target kind/state, and the
command's current request conditions. Empty `viewerActions` is a complete negative: a readable status may admit no
command, and `account:read` never becomes `account:update`. Missing authority preparation returns the latest request
with empty advice and is never treated as no request. Advice is advisory; command-time checks remain authoritative.
`POST /v1/accounts/{accountId}:withdrawVerification` requires `{ requestId }`. Stale attempts
cannot withdraw a replacement. A current self verification leaves the account free to request
additional pen names and representation. Each pending submission still has its own exact ID.

Platform governance reviews `GET /v1/verification-requests?state=pending`, which returns
`{ verificationRequests, next }` with an opaque `encodeListCursor` cursor bound to the route, governance viewer,
pending state, ordering and page size, and a limit from 1 to 100. The approval and rejection routes,
`POST /v1/verification-requests/{requestId}:approve` and `:reject`, accept an optional reason of at most 500 characters.
Both require `account:verify_agent` on the Global Context, held by `platform.governance`.
Reviewers cannot approve their own account or their own submission. All review routes
stay closed behind `gate:agent_verification` until governance opens that exposure group. The public handle identity
read remains public.

Self approval first records its decision receipt and queues the durable `accounts.agent-verification` workflow. The workflow
rechecks and marks the account in its own partition, calls Semantic's `verifyAccountAgent` as platform work, then
marks the request approved. A semantic refusal clears the pending account marker and records the typed problem on a
failed request. The semantic catalogue node survives the merge. A subject id permanently names a catalogue record
and is never reused; merging asserts duplicate identity only. Every published redirect points directly at an active
terminal, so a read takes at most one step. An identity group holds at most 4,096 originals, checked when a merge
is admitted. Stored references are never rewritten: personal entries, labels, sessions, copies and Collection
occurrences keep their stored subject ids. New writes address the current terminal, and canonical views group them.
Merge and unmerge run serialized through Semantic's one durable identity job: it marks a catalogue identity epoch
pending, completes bounded mapping and index maintenance, then publishes the next epoch. A crashed job stays
pending and resumes. Receipt-bound commands and the semantic merge make workflow replay and restart converge.
Each success stage (page write, completion and finish; a reversal's page removal and finish) follows one bounded
`deliverAccountIdentity` of the exact original job, which the durable workflow redrives while it is unavailable. A
stage that observes an unpublished job is retryable unavailability, never a partial success. Publication fixtures
that launch the identity executor join that workflow after approval rather than repeating its Access steps.
Accounts owns one original-home reader (`ACCOUNT_IDENTITY_SOURCE_DECLARATION`: fence, intent, and the three-statement
technical fallback of receiver, accepted binding and role inventory) and its canonical admission
(`ACCOUNT_IDENTITY_SOURCE_ADMISSION_DECLARATION`). Admission repeats that body at Source original/prepare/checkpoint/finish
multiplicities and debits Core once through the selected no-effect profile; the live reader charges the body once
before SQL. Reversal read/verify match `settlementFor` (`ACCOUNT_IDENTITY_REVERSAL_READ_DECLARATION` /
`ACCOUNT_IDENTITY_REVERSAL_VERIFY_DECLARATION`). Source disposition getters `ACCOUNT_IDENTITY_ORIGINAL_SOURCE_DECLARATION`
and `ACCOUNT_IDENTITY_REVERSAL_SETTLEMENT_DECLARATION` are those same bodies, not a second price. Source keeps its
own reached-body declaration. Independent publication and readback continue without whole-parent admission.
Rejection changes only its request. Request, withdrawal, approval, rejection, failure and verification each emit a
registered Access event.

`POST /v1/accounts/{accountId}:revokeVerification` accepts `{ reason? }` (at most 500
characters) and requires `account:verify_agent` on the Global Context. Send `{}` when omitting the reason.
`POST /v1/accounts/{accountId}:releaseVerification` takes no body and requires the account's own
`account:update`, or `account:manage` for an organization. Both routes use the same exposure gate and return
`{ reversal }`, including the account, catalogue subject, original verification receipt, decision receipt,
requester, reversal kind (`released` or `revoked`) and nullable reason. A rejected application is not a reversal.

## Secondary relationships

[The HTTP routes](agent-claim-routes.ts) expose the owner's exact operations. Every write
uses an idempotency key. The [private inventory](agent-claim-reads.ts) belongs to the human
account holder or a manager of the named organization. Staff have a separate gated read.

- `POST /v1/accounts/{accountId}/pen-names` with `{ name }` creates a new Person and one private
  management link in a single transaction. An active unoperated person chooses 1–80 characters.
  Two equal labels can name different people. Creation confers no verification badge.
- For an existing Person, submit `relationship: "pen_name"`. Representation can target a Person
  or Organization. For either relation, include `visibility: "public"` only with explicit consent.
  An approved secondary request installs its claim at the Global decision, using the request ID.
  It emits the claim event and stays outside canonical identity delivery. The effective link can
  later differ from the visibility proposed in the application.
- `GET /v1/accounts/{accountId}/agent-claims` lists current relationships. Append
  `/{claimId}` for one exact grant or select `use=byline` on the collection to see usable names.
  `GET /v1/verification-requests/agent-claims?accountId=…` is the dedicated staff review.
- Append `:setVisibility` with `{ expectedRevision, visibility }`, `:release` with `{}`,
  or `:revoke` with `{ reason }` to the exact grant address. The first two actions require
  current management authority and revocation requires governance. Use the private claim's
  `visibilityRevision` as `expectedRevision`. Each change advances it. An older tab cannot
  publish a link again after the owner has hidden it, even when the old and current visibility
  match. On conflict, reload and ask for a new decision. A release or revocation
  ends this grant permanently. A new application produces a new ID.
- `GET /v1/public-agent-claims` takes exactly one of `accountId` and `subjectId`. It selects
  published relationships before paging and rechecks both endpoints. Only the public IDs, label,
  relationship and origin are returned. Private grants, applications, evidence, internal receipts,
  unpublished links and contact information never enter this response.

The [store](agent-claim-store.ts) places created grants with their new Subject. A dedicated
input to the stable deployment route key keeps the Subject route independent of the account
route. Reviewed grants live with their review. A private relationship withholds the account
link. It cannot guarantee anonymity. Names, publication times, routed manuscript IDs and
independently sourced credits can still provide clues. [Staff audit](staff-audit/read.ts)
retains a revocation reason only on the erasable receipt. Reading that reason requires
the verification reviewer capability in addition to audit access.

Each query reads at most two indexed prefixes, each limited to 51 rows including
lookahead. Both streams seek by descending UUIDv7 so a new pen appears on the first page.
Page size defaults to 20 and cannot exceed 50. The sealed cursor binds the viewer,
direction, target, use and limit. It advances over raw rows even when the whole page is unavailable.
One account may manage several bylines. Each pen name can have one active holder. The serializable
decision checks the indexed owner and pending self merge before accepting competing claims.
Representatives cannot publish under the represented name. Only the separate [manuscript
operation](../content/manuscript.md) may authorize publication. It rechecks the exact subject,
current label and live owner at that time. Ending the claim keeps the published credit in place.

See [identity acceptance](../../test/access/agent-verification.test.ts) for a verified author
claiming a second identity, two unrelated namesakes, private publication choices, stale withdrawal
and a reviewer revoking one of several relationships.

## Reverse a verified link

The reversal decision commits in the account's partition. This is the first workflow step: atomically save the
receipt and registered `agent-verification.reversing.v1` event, set `agent_verified` false, clear the active subject
and receipt, and retain the subject and reversal receipt in the pending fields. Both public lookup directions
stop advertising the link immediately: the handle uses the account's own agent, and `GET /v1/accounts?agent=`
checks the account's current verified state before returning a page pointer. The pointer may still exist then.
The pending marker prevents a new application until cleanup finishes.

The outbox effect queues durable `accounts.agent-verification-reversal` work, bound to the decision receipt.
It calls Semantic's `unverifyAccountAgent` as mechanical platform work, deletes the exact original receipt's
`access.agent_page` pointer in the subject's partition, then clears the pending marker and emits the registered
`agent-verification.reversed.v1` event atomically in the account's partition. Its final durable step synchronizes the
restored account node from current Access state, erasing the label for a deleted or fenced account. Erasure waits
until reversal completes because ensure ignores a merged node. Both events and the decision receipt
retain the reversal kind and reason. Commands, Semantic's reversal and pointer deletion are idempotent across
replay and process loss. Old deliveries check the pending reversal receipt before unmerging, so they cannot undo a
newer verification. The account may submit a new reviewed application after completion.

The account agent effect also consumes `account-tombstoned.v1`. A deleted verified account commits the same
reversal, with kind `revoked` and reason `Account deleted`; durable outbox delivery runs the same cleanup workflow.
If approval or reversal is pending, the effect retries until that work completes, then converges from current state.
An old activation or rename delivery also converges from the deleted row. No catalogue agent remains linked after
cleanup; independently held catalogue facts and links remain Semantic's responsibility.

The handle identity read returns `subject: { id, label, type }` for an active account, using its derived account agent
until verification and the catalogue subject afterward. It returns `verified: false` or `true` accordingly; a deleted
account returns `subject: null` and `verified: false`.

- A request reads the account, probes the pending-request index and inserts one Global row.
  Approval reads the exact application and checks the competing self and pen-name indexes.
  A secondary approval reads the named account and Subject and inserts a single grant.
  The number of rows and statements is bounded. Index work grows logarithmically with stored data.
- Pending pages read at most `limit + 1` rows through the partial pending-page index. Rows are O(limit), blocks are
  O(limit + log N), and decided requests do not affect the range.
- The workflow performs one account point read/update per Access step; Semantic's merge has its own cost entry.
- Growth checks: [`test/access/growth-agent-verification.test.ts`](../../test/access/growth-agent-verification.test.ts), `agent verification request stays bounded as decided
  requests grow` and `pending agent verification page stays bounded as decided requests grow`, scales `[256, 1024,
  4096]`, seeded in `grow` with at least one warm-up.

## Agent verification policy

Review the requested relationship separately from any credit on a work. Only a self request
can establish that two pages name the same person or organization. Reviewers check evidence in this order,
strongest first:

1. A challenge on the subject's established official site or domain.
2. Authenticated confirmation from an established official account.
3. Confirmation from a publisher or distributor, reached through a contact found independently.
4. Private documents plus proof of authority to represent, as an escalation only.

A link or screenshot alone is never enough. Reviewers record which evidence they checked and why they decided.
The claimant is told the outcome and may add evidence or appeal by applying again.

A public representative link names the represented Subject. It conveys no editorial or
publication grant. An organization speaks through its account and its members. Corrections,
rights to work, payment and delegated publication retain their own permission checks.

The account may release verification; governance may revoke it. A dispute is resolved by revocation followed by a
new reviewed application, never by automatic transfer to the next applicant. There is no fixed expiry. A re-check
follows an event such as a compromise, a change of domain control or a complaint.

`gate:agent_verification` stays closed until governance opens it under this evidence and review policy.

## Persist the original identity decision

The original pending and reversal commands append one immutable `agent_identity_intent` row at the account's home,
keyed by `(route,account_id,direction,receipt_id)`. Verification retains the original Global decision receipt and
its separate account command receipt; reversal retains its original command receipt and the actual prior published
undo job. Native source reads check the account fence before looking up the receipt. Released source custody is
private to the existing Semantic binding bridge; mutable pending markers and raw receipt JSON grant no authority.
An initially deferred native constraint checks the executor's exact stored receipt key, transaction and component
in the same database transaction. Reversal insertion also rechecks its immutable prior source at the current owner
epoch. The source guard accepts only the role-scoped transition after the independent source, copy, root, owner,
restore and receiving proofs are current in the same transaction; missing source or receiving custody still refuses
the update or deletion.

The original SDK enqueue now records two-stage native receiving custody. Direct publication fixtures enqueue that
receiver before record-pending and associate. Page-address and canonical-target fixtures register Work queues on a
dedicated parent WorkClient (never `composeWork` or `setConfig`) and launch the production worker in a child, so the
parent cannot hold the system-database lease or share the command pool with DBOS. Initial verification binds the genuine
committed Global request, approval receipt and native write basis before the SDK input commits. The receiver uses
a new opaque UUID with an immutable mapping to the actual unchanged `accounts.agent-verification:<request>:<receipt>`
workflow ID. It records the complete subject/requester/decider/principal role union. This initial approval-copy
obligation contains no chosen release, accepted Semantic input, AccountIdentitySource or terminal proof.

The unchanged `record-pending` step still chooses the accepted release and creates the account-home Source at its
original time. That original command records its exact Source key, native tuple, digest, release and SDK custody UUID.
After releasing the source checkout, the step associates that intent with the existing receiver before recording its
SDK result. The receiver's original creation transaction remains unchanged. Reversal's original command records the
same source-local intent before its existing effect; enqueue validates the exact original native reversal response.
Both use the configured WorkClient's transactional SDK enqueue, preserving positional arguments, workflow IDs, step
names/order/results, durable redrive and publication. Cached step replays recheck native custody outside the checkpoint.

[`history/adapters/agent-identity-source.ts`](../history/adapters/agent-identity-source.ts) exports the native recording/handoff types and lookup bounded to eight keys and
one artifact in total through the
`lookupAgentIdentityReceivingCopies` port. [`history/adapters/agent-identity-work.ts`](../history/adapters/agent-identity-work.ts) owns the actual enqueue/association wrappers.
Neither lookup nor initial custody seals a Source inventory or grants erasure authority. Source and receiver owner
epochs, current History generations, writer versions, role seals and permanent native retirement are checked before
admission/reuse. The original command's full role manifest, including acting-human and prior Undo roles, is retained
in the SDK source association. SDK payload inspection retains
the existing 64-operation, eight-event-key, 64-history-row, 64 KiB payload, 4 KiB metadata, 139-row and 10 MiB limits.

Older SDK rows can be matched only to exact original arguments and remain marked as uncovered creation; missing old
source-command associations remain pending. Recovery preserves its separate native transaction and does not mint a
missing original SDK source intent. No status/string parsing supplies original Source or consumer authority. Consumer
and technical Undo custody remains exclusively Semantic's [`semantic/identity-source-consumer-custody.ts`](../semantic/identity-source-consumer-custody.ts). It walks the
admitted scope directory, checks each Library expected-effect seal and receiving record, and commits its terminal
receipt at the original Account source home. Requester/decider erasure can transfer the immutable technical input to
the native Accounts receiver; subject discharge stays pending until the binding owner supplies a settled native
reversal proof. The Library page API in this checkout still returns unavailable, so no missing scope or seal is
treated as empty. Account root and shared-copy closure remain independent. Physical retirement resolves the genuine
mapped SDK workflow ID and still requires the SDK's permanent writer fence. No foreign SDK tables are mutated
directly.

[`history/adapters/agent-identity-retirement.ts`](../history/adapters/agent-identity-retirement.ts) exports the original module's retirement staging and verification ports through
`history/adapters/agent-identity-work.ts`. `readAgentIdentityRetirementStage(pool, reference, context)` checks the exact original native
source tuple/digest, immutable custody UUID, workflow ID, release, writer version, current owner and History generation
in the source home, then releases that checkout before calling Semantic's exact
`readIdentitySourceConsumerCustody`. It uses the existing undo-only source read for retirement after the account fence;
this cannot admit a new verification. `verifyAgentIdentityRetirementStage(tx, stage)` rechecks the barrier and the
entire source association in the SAME source transaction and invokes Semantic's native verifier there. It makes no
foreign reads while held. Null/false Semantic evidence remains `identity-source-consumer-custody-pending`. A true
result means the exact durable discharge/transfer was revalidated at the original source home; it is still separate
from the SDK writer receipt, Account root and shared-copy closure.

## Maintain receiving copies

The default maintenance path is [`history/adapters/shared-history-work.ts`](../history/adapters/shared-history-work.ts) → `advanceSharedHistory` → `minimizeHistoryWork` →
`minimizeIdentitySDKWork`. For one selected current mapped identity unit requiring consumer maintenance, it calls
`advanceAgentIdentityConsumerMaintenance` after releasing the native job and receiving checkouts. The actual
[`semantic/identity-source-consumer-maintenance.ts`](../semantic/identity-source-consumer-maintenance.ts) export `withIdentitySourceConsumerMaintenance` opens one frame
around the entire callback: receiver binding, original source and accepted-job lookup, retirement staging, Source
read and final native verification. The configured WorkContext pool, environment and clock pass unchanged; History
owns no maintenance configuration/defaults, native or Library allocation, ledger, usage receipt or refund.

`HistoryReceivingContext.identityConsumerWork` is optional and opaque. Staging forwards the exact original producer
callback context without copying or persisting its funding. A caller-lifetime WeakSet recognizes only those callback
objects while their operations are active; it supplies neither funding validation nor Source authority. Unbacked
direct staging retains its compatible local handoff with a null consumer, without dispatching Source. Source owns
funding validity, accounting and final invalidation. The final verifier runs before the same producer callback ends;
exceptions propagate without opening another frame or resetting partial work.

The [retirement adapter](../history/adapters/agent-identity-retirement.ts) binds the Source producer’s
published original module ABI, including `KernelClock`; runtime loads only that original module/export. An absent
module/export or its exact provisional funding refusal yields `identity-source-maintenance-funding-unavailable`
before any Source lookup. There is no local fallback frame.
The selected native association's closed key supplies the original receipt; the undo-only Accounts source read
supplies its current tuple, digest and erased role, and the existing read-only accepted-source getter supplies its
existing job. No fresh identity admission, source reconstruction or workflow-name parsing occurs.

Funding-unavailable or still-pending consumer work keeps this one existing cursor and retries at the ordinary
ten-second native lease cadence. Completed frontiers are not reset, unrelated ticks allocate no Source work, and
unavailable Library seals, SDK writer coverage, Account root and shared-copy branches retain their exact pending
gaps. Preserve the original receiving, restore, writer and source generations, rollback and physical, raw and
progress ceilings. If Library cannot seal a page or subject-reversal authority is missing, retain the original
bytes and receiving work.

## Confirm SDK retirement

The native SDK producer publishes `WorkflowWriterFence` exactly as
`Readonly<{ workflowID: string; generation: string; closureID: string; closedAt: number }>`, with
`retireWorkflow(workflowID)` and `getWorkflowWriterFence(workflowID)`. Its original Kernel wrapper is
[`work/sdk-retirement-fence.ts`](../work/sdk-retirement-fence.ts): `retireSdkWorkflowWriters(actualWorkflowId, sdk)` and
`readSdkWorkflowRetirement(actualWorkflowId, sdk)`. The consumer passes the configured real `WorkClient`, never the
wrapper's default static SDK. The producer module and client methods are integrated. History imports their original
types and implementation; it supplies no alternate method, SDK SQL or new receipt domain.

The SDK producer owns installation and current coverage of its permanent native writer guards, including enqueue,
resume/restart, old owner-token writers, parent/fork lineage, output/step/event/history, notification and stream writes.
Its fence survives supported deletion and SDK deduplication loss. The indexed read-only
`search-worker-outcome-harness/dbos-transact-ts` source at `client`, `system_database`, `dbos` and `dbos-executor`
remains the baseline reference for supported deletion and ownership-token behavior. The new producer patch was read
for its fence migration, writer/lineage guards, owner-token serialization and receipt APIs. Source code and a receipt's
shape alone do not establish current installed coverage. Missing native coverage remains unsupported; a technical
fence never supplies consumer, Source or Account-root cleanup authority.

[`history/adapters/agent-identity-sdk-fence.ts:retireAgentIdentitySDKWork`](../history/adapters/agent-identity-sdk-fence.ts) consumes the original Source
expected-address handoff, records guarded generation-1 readiness on the original association, releases its
command, retires the exact original SDK writer once, and records separately guarded generation-2 closure.
See [identity custody and installation costs](identity-custody-contract.md#cost-complete-selected-identity-unit).

The receiving binding is `access.agent-identity.sdk-retirement/v1`:
`{ kind, custodyId, workflowId, requestDigest, source, receiver: { partition: 0, epoch, generation, writerVersion: 1 },
barrier }`. `source` is the entire original `AgentIdentityWorkSource`, including its source key, tuple, digest, release
and complete role union. `readAgentIdentitySDKReceivingBinding(tx, artifact, barrier)` locks current mapping,
history-work, restore/generation, roles and barrier in the receiving home. It independently rejects another home,
foreign UUID, changed roles and a changed barrier. Its `observed` result grants no cleanup authority.

The exact first consumer receipt binding for Source and original-row minimization is
`AgentIdentitySDKRetirementReceipt = { binding, sourceGeneration, fence }`. `fence` is the unmodified original SDK
receipt, with generation exactly `"2"`. It describes technical closure metadata, not authority to settle the original
History owner. Genuine durable Source discharge and independent current receiver admission remain prerequisites to
any future receipt write. A copied exact receipt cannot authorize readiness, minimize the original Account source
bytes or replace the independent Account root and generated-copy proofs. The original database guard continues to
refuse those state transitions without the missing native handoff.

`readAgentIdentitySDKFence` independently rereads the actual SDK through the original wrapper and rechecks the current
receiving binding before and after that call. It returns only an observation. Caller fields, cached receipt shape,
workflow status, a public boolean and affected-row counts cannot establish closure. The physical minimizer accepts
only already-retired, owner-ready native custody with that exact bound receipt, uses supported deletion without live
cancellation, probes all original physical tables within their unchanged limits, and requires the same native receipt
after deletion. It never enters this path for a live obligation. Missing source transfer, native coverage or physical
closure keeps both inventory APIs pending, even when independent receipt/outbox copies have closed.

Original enqueue and cached replay check the permanent receiving custody before rebuilding source payload. Captured
native retirement also refuses late delivery while cleanup remains pending. The SDK's own permanent fence guards
external enqueue, restart and redrive after deduplication loss. Registration cannot prove consumer completion.

## Recover a missing source

The existing DBOS workflows redrive source/admission/publication with durable sleep outside steps, preserving their
original ids and receipts through retryable failures. Page writes, approval completion, reversal page removal and
pending cleanup require indexed native mapping and both fixed participant completions. The typed adapter accepts
only the delivered coordinator's resume/wait exports. Success requires native publication; unavailable source,
coordinator or participant custody remains retryable. Missing historical source custody reports its original locator
and also stays pending.
Original DBOS step positions remain unchanged; the extra final publication step verifies recovery even when the
old merge/unmerge and subsequent stages were already journalled. Uncached original stages probe before acting.

The missing-source branch now uses [`agent-verification-identity-recovery.ts`](agent-verification-identity-recovery.ts). A retained original reversal receipt
is recoverable when its exact native command/write basis and complete prior immutable verification source and
published undo remain available. The lookup uses account home plus original reversal transaction through a unique
partial native receipt index; the account, actor, disposition, reason, catalogue and verification receipt must match
the original executor result and digest. The released native undo reader supplies the original accepted release
and actual first-bound published job. No current verified/pending mapping or active release supplies a missing field.
Each home is released before the next is acquired, and the account/source owner fences are checked again on write.
The original intent keeps its original transaction, epoch, position, receipt key, digest and workflow identity.
`agent_identity_recovery` separately records the actual new recovery transaction and component. Its deferred native
constraint verifies both receipts, their exact source association and the retained prior source; metadata alone
cannot admit identity work. Existing immutable keys require compatible replay of the same evidence. Uncached
success steps in the same original workflow redrive delivery before their publication probe, including a journalled
merge/unmerge.

Original verification pending receipts retain only request/account IDs. The missing-source hook now consumes
`semantic/account-agent-identity-recovery.ts#readOriginalAccountAgentIdentity` before reacquiring Account home.
It passes the actual returned object to `verifyOriginalAccountAgentIdentity` in that same live platform command,
alongside independent original Account locks. Verification still requires the original Global request/decision,
requester, decider, kind, catalogue and decision write basis, plus the exact native pending response and digest.
The pending command is a platform command; its Global decision, rather than a fabricated Account write basis,
supplies the original reviewer evidence. Reversal retains its exact original response, principal, native key,
digest and write-basis checks. The accepted Source input supplies only the immutable release/intent and native
accepted job/claim custody. Legacy reversal uses its genuine `priorVerification` merge input, native provenance,
published job and verification receipt, even when the old Accounts verification source table is unavailable.
It never treats `intent.undoJob` as the current reversal job.

`agent_identity_recovery.original_source` retains that Source claim and prior verification separately from the
original Account command fields and the new recovery component. Deferred constraints recheck exact local accepted,
nonimported claim/native rows and both Account receipts; the recovery digest binds all three native domains and
the original decision component. The released producer read validates foreign jobs and fixed participants before
the Account checkout; no foreign checkout is held during the writer. Recovery neither admits a new job nor changes
the original source key, release, digest, native Account component or deterministic workflow ID. Existing native
reversal recovery remains available without requiring unavailable old Source records when retained native Accounts
verification/undo custody already suffices.

Missing/imported accepted Source claims, incomplete original job/source provenance or unpublished prior undo
remain pending at the exact Source read/verify port. Absent Global decisions/write bases, purged native pending or
reversal payloads, invalid principal/key/digest and moved epochs remain pending at their Accounts owner boundary.
Source publication alone supplies data, never permission or Account completion. The existing workflow still waits
for mapping, Search and ALL Library publication before page, finish and result steps.

## Retire the original role proofs

The erasure inventory includes original and recovery source/account/requester/decider roles with role-first indexes.
The new recovery command uses the existing History executor hooks: Access declares its genuine original source,
History captures the two expected locators before response/event serialization, associates the actual receipt and
outbox rows after serialization, then seals the recovery cut after the command fence in that same transaction.
The separate `core.agent_identity_recovery_inventory` row is keyed by the exact original source key and binds the
source digest to the recovery partition, epoch, position, transaction, receipt key/request digest, current owner
epoch and restore domain. Its finite cut has exactly two slots: that recovery command receipt and its one
`com.rezics.access.account-updated.v1` event. Each slot retains the actual all-role locator set, capped at 64.
Replay reuses the single recovery row and creates no second serializer cut or recovery event. The original
`core.agent_identity_inventory` (2..3 slots) and original SDK obligation are never inserted, overwritten or
retro-certified by recovery. A historical recovery without this sealed discriminator remains unknown.

Recovery receipt and event retirement reuses the existing History/Work engine and original receiving receipts.
It checks the exact `account_discovery_redrive` consumer, its derived workflow identity and completed native state,
the effects checkpoint, the physical serializer rows, role digest, receiving proof, seal, owner epoch and restore
domain. The recovery wakeup is not the original SDK verification/reversal handoff and creates no SDK workflow
obligation. Shared History first commits its selected locator, reads current Search enrollment in a released
Source snapshot, and compares the exact active generations, certified Account populations and settled copies
again in the final same-home receiving transaction. Unsupported homes, empty enrollment, changed state and
unfunded work keep their precise pending reason. Neither an arbitrary generation list, a relay checkpoint, a
callback nor the released Source observation alone can settle Search custody; a completed account-discovery effect
alone cannot retire the recovery bytes.

The role transition is wired to require the original Source discharge/technical-transfer proof, actual original
and recovery receiving copies, native erasure root, current owner/restore fences and all writer guards in the same
command through COMMIT. It minimizes only the erased role: subject erasure skeletonizes
`agent_identity_recovery.original_source` while keeping its immutable digest/native/job/claim binding; requester
and decider erasure clears only their own identifiers, and decider erasure also clears the decision reason. Live
subject intent, undo and the other roles remain. Native INSERT guards reject a pre-minimized recovery, and UPDATE/
DELETE guards do not accept caller flags, payload overrides or deletion as a substitute for the transition.

[Recovery costs](verification-erasure-contract.md#final-frame-costs) include a SQL guard of 174/174/12/65536/0 per invocation,
six fixed one-row reads, a 33-row event-consumer sentinel, a three-row copy sentinel, and two successful
65-role-plus-one-proof pairs; statements are six fixed reads, the consumer and copy scans, and two locator/proof
pairs. The two guarded updates therefore add 348/348/24/131072/0. Combining that with two original transition
guards gives the exact recovery role-transition reservation 1470/1460/164/573440/0. The original 2..3-slot cut,
SDK gap and unrecognized old receiving obligations stay independently pending. This SQL does not search history,
personal JSON, role prefixes or populations.

## Source recovery funding

Five current-verifier entries alone need 696,320 bytes against a 630,784-byte local ceiling.
[Recovery](agent-verification-identity-recovery.ts) must refuse with
`identity-history-native-funding-unavailable` before probing or writing foreign data. Keep this failure distinct
from authorization. The whole-call bound must still account for History, current Search visibility and every
receiving step. See the [retention cases](../../test/access/agent-identity-recovery-retention.test.ts).
