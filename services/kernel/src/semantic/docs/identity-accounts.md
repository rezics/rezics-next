# Account verification, intent and terminal custody

[Kernel Semantic](../README.md) · [Identity publication](../identity-epoch-contract.md)

## Accounts source intent and workflow boundary

Access owns an immutable-except-erasure account-HOME intent TABLE keyed exactly
`(route, account_id, direction, receipt_id)`. It is separate from Core operational delivery. Verification records
it in `recordPendingAgentVerification`, reversal in `commitReversal`, in the ORIGINAL native decision/reversal
transaction with its ORIGINAL receipt. Canonical Semantic key is UTF-8 JSON `[direction,accountId,receiptId]`,
using exact native UUID values: verify receiptId is the original decision transactionId; reversal receiptId
is the original reversal command transactionId. Indexed role-first account_id/requested_by/decided_by access supports actual erasure;
this means actual account-role indexes, not a new generic relation table or mutable pending fields as history.

Verify direction `account-agent.verify` retains deterministic agent/account/kind/catalogue, requestId/requestedBy,
Global `(route=0,request_id,decision_receipt_id)` native decision locator, pending-account receipt, accepted release,
source owner epoch, native transactionId/component, normalized digest and delivery custody/job locator. Reversal
`account-agent.unverify` retains receiptId, verificationReceipt, catalogue, requestedBy, released/revoked/reason
disposition, native reversal locator and prior published undoJob. Source intent custody precedes admission and
must survive pending state replacement. Existing `mergeVerifiedAgent` forwards exact native Semantic inputs;
`unmergeVerifiedAgent` compares pending receipt/catalogue to avoid undoing newer review. Those checks remain, but
are not immutable old-delivery custody. `access.agent_identity_intent` now preserves that source independently
of the pending marker. Its native verifier runs under the account-home command and current account fence before
receipt lookup; the released binding carries private WeakMap custody into group admission. Native Global
`subject.merge` authorization is unchanged. A source owner epoch change, missing original decision/pending proof
or digest mismatch remains retryable with the exact Accounts source locator; current pending fields never repair
historical proof.

The SAME Accounts workflow performs bounded delivery/admission steps, then bounded indexed native published-state
probes and durable `DBOS.sleep` OUTSIDE a step, before existing approval/page write/finish or removal/reversal finish/
pending clear. No worker or transaction is held through an outage, and no new queue, permission, DTO or public poll
protocol is introduced. DBOS callback-before-result journalling requires same-receipt replay after effects commit.
Busy/overlap, local capacity, guarded handoff or source unavailability retry the SAME intent/receipt with backoff;
they never become denied review or AccountAgentVerificationError. Success requires actual publication, not a
redirect revision or fake readiness. The original workflows now redrive bounded source/admission/publication
steps with durable sleep and independently probe mapping and both fixed participant completions before each
success stage. A separate publication step also covers an old journalled merge/unmerge result. The narrow typed
adapter resolves only the coordinator module's `resumeIdentityEpochJob` and `waitIdentityEpochPublished` exports,
which `identity-epoch-coordinator.ts` delivers. Until native delivery publishes, the call stays retryable, retaining
the original intent and workflow, with no publication or undo substitute. Mapping of an admitted account-agent job
re-reads the original Access source for its exact intent at the account home (`admittedAccountMappingSource`) and
releases that home before any destination work; a moved, fenced or absent source is retryable unavailability.
Actual positive native delivery, historical recovery from complete original custody, crash schedules and inclusive
Cost remain integration debt.

Accounts verify/unverify mapping is admitted from the original Access source at the account home for the
exact admitted intent; the subject.merge-only and reversal refusals are removed. Ordinary merge eligibility does not
apply to linked account-agent subjects. Native `apply_identity_epoch_mapping_source` permits those linked originals
only for an account-agent.verify/unverify job on the same mapping fence; ordinary merges still refuse them.
Accounts receives `resumeIdentityEpochJob` and `waitIdentityEpochPublished` from `identity-epoch-coordinator.ts`;
the public Semantic barrel does not re-export them, because that value edge closed a coordinator cycle.
Empty-home ALL-Library coverage seals after a committed 16-route original scan with no building plans and no members
of this job's originals; homes with collections still require the live Source frame and six-driver manifests.
Fewest tests: keep the existing Accounts mapping drain, JSONB reviewed-vote consent (including JSONB object-key
order), bootstrap, voter, growth, merge and `identity-epoch-store` exact-self cases; do not add a second suite.
History composition binds `IDENTITY_HISTORY_ACCOUNTS_DECLARATION` as a typed getter with numeric reached
multiplicities, and Access original-work reads the installed Source child through that same binding.
Exact-self creation is this Identity producer: `writeSubject`, unlabeled account-agent birth and imports call
`initializeSubject` in the same revision-1 command, with native `subject:create` authorization and executor
transaction identity; `identity-epoch-store.test.ts` covers commit and rollback.

The three source roles are registered in Access's existing indexed erasure inventory. Source roles also travel
through the existing Semantic receiving-role binder when claims, reservations and accepted pointers commit.
The source minimizer and consumer-aware discharge/transfer into shared receipt/outbox/DBOS custody are not
implemented by this source table. Enumeration does not certify erasure or authorize removal of live delivery proof;
these copies remain unfinished obligations until the physical owner supplies that custody.

Core OP is the delivered `command/operational.ts:runOperationalTransaction` and `enqueueIntent`.
Use that actual live transaction, fenced account set and DBOS enqueueInTransaction; no invented Core intent table,
receipt, event, outbox, write-basis, component position or relay. Access owns its verification/reversal intent,
Accounts shared-history owns operational DBOS history, and Library A5 owns derived Library data. Access does not
own Core operational records or Library payload. The no-intent-table statement applies ONLY to Core OP.

## Terminal erasure and custody inventory

Amend the EXISTING Semantic/Access inventories under existing erasure policy; no new participant or retention
policy. Semantic owns its physical job/binding/attempt/claim/slot, source capture heads/tombstones/export payload,
topology/frontier/legacy manifest, flat input/output membership, mapping gates/effects, scope registration/inverse
keys/partition summaries/repair custody, native completion/ACK, minimized reference/reversal/reclaim records.
For EACH new store native delivery must bind its actual owner, key, indexed account roles, own minimizer and
shared receiving custody before that owner can ACK.
Requester, operator, reviewed account, source author and acting human are all roles, not just primary account ID.
Source keys are route/original/terminal/head/page/native transaction; control keys include home/job/attempt/version/
scope/generation/effect; effect keys include destination/original/job/step/native transaction. Missing concrete
new schema/role index/minimizer is an explicit unfinished producer obligation, not `none`.

Library owns candidate `(owner,canonical)`, structural `(original,scope)` support/extrema, six native driver payloads,
first-apply work, OLD/NEW rekey and follow/support/totals/fences and their native minimizers. Semantic retains exact
Library cleanup/custody locators; exhausting Semantic refs cannot certify Library purge. Access owns intent key
`(route,account_id,direction,receipt_id)`, its role indexes, native Global decision and account-home reversal/pending
locators. Shared receipt/outbox/editorial write-basis and DBOS copies require the ACTUAL shared owner's minimizer
ACK, not dispatch. Operational DBOS history belongs to shared-history; no nonexistent Core OP record is inventoried.

Use the delivered account terminal T, participant-owned locator fences, `recordLateErasureItem`,
`resolveLateErasureItem`, `acknowledgeErasure`, `advanceErasureCompletion`, `readErasureStatus` and erasureWorkModule.
`recordLateErasureItem` requires a live account-home command transaction that already holds that participant's own
locator fence. `resolveLateErasureItem` runs only after actual minimization or purge commits. Neither helper creates
or closes a fence, enumerates roles or minimizes; those physical owner producers remain missing. A participant's
own ACK follows its own closed fence, all located and known-role dispositions, its minimizer and shared receiving
custody. It does NOT wait for `readErasureStatus.complete`, other participants, the overall frontier or global open
work. A truly unfinished copy independently leaves its owner unfinished.

Access owns input-free `erasure_locator_work` keyed by workflow id. The required effects relay opens one row for each
registered locator effect before `startWorkflow` or enqueue; `opened_at` is database milliseconds using the same
expression as `workflow_until`. An OPEN row with `opened_at <= workflow_until` holds OVERALL completion for ANY
account; a later-open row does not hold that cutoff, and an unset cutoff is incomplete. ERROR, CANCELLED,
max-recovery and a crash before done stay open. Only SUCCESS/done under the same workflow id or explicit platform
resolution naming that row after the owner handled the copy clears it. A fork, deleted DBOS history, age, alert or
timeout never clears it. Failed-locator-work and overdue/resolution-duty owner deliveries remain required native
dependencies, not ports delivered here.

Overall completion separately requires every fixed A5 ACK, no open late items, the actual effects frontier and no
applicable open locator work. The coordinator and status use one ordered lookup on the OPEN-only `opened_at` index,
ranged by `opened_at <= workflow_until`, oldest first with `LIMIT 1`: constant statements and O(1) examined rows,
with logarithmic OPEN-index blocks. They read no DBOS workflow table or closed history and introduce no
history-based permission. Do not compare authoritative T to a database cutoff or envelope positions to the
BACKLOG-ONLY vector. `readErasureStatus` reports open locator work as outstanding and overdue status under its
existing `outstanding` reporting; this contract invents no callable or status field. An overdue held pass logs only
the workflow id at error level, with no workflow inputs, personal data or locators. The Access
[erasure-consumer policy](../../access/erasure-contract.md#erasure-consumers) and [account-erasure policy](../../../../../docs/capabilities/accounts/deletion.md#account-erasure)
own the overdue duty: alert after 24 hours of database age and named platform resolution within 7 days after the
alert, only after the owner handled the copy. These are cited owner-policy values, not Semantic constants. An alert,
age or duty breach never clears the hold or certifies cleanup. Account/queue scoping remains a later option only
for producers that certify every account role their copies can carry.

Late items arriving behind enumeration remain outstanding until actual resolution. Existing
work/retention.ts terminal-history deletion is not erasure/minimizer evidence or authority to forget an unfinished
identity obligation. Actual source locator, failed-work, role-enumeration and physical-minimizer integrations remain
required native owner work, not prose certificates.

Required native erasure schedules include: an unrelated OPEN row with `opened_at <= X.workflow_until` holds X; a
later-open row does not hold an earlier cutoff, so X completes while later rows remain open. ERROR, CANCELLED,
max-recovery, crash before done, fork and deletion of DBOS history before the first tombstone all leave the row
holding. Only same-ID SUCCESS/done or named platform resolution after owner handling clears that row. With all
ACKs, open work or a late item keeps overall completion pending; after actual named resolution and no other change,
X completes on the next coordinator pass. An overdue alert never clears the hold. These are required native cases,
not tests delivered here.

The fixed A5 participant registry is distinct from the two identity publication participants. Identity publication
does not certify erasure, and Library A5 does not take over identity directory ACK. Immediate terminal account
fencing applies independently of asynchronous cleanup. Minimize personal labels/reasons/private linkage and all
copies under existing policy; preserve only necessary de-identified immutable replay/no-resurrection skeletons
and communal originals/terminals. A digest is not an exemption for private links. Actual Auth deletePersona and
owner minimizer schedules are required; a direct native tombstone call observes only the barrier, not full A5 proof.
