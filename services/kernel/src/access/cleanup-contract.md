# Remove account data in bounded steps

Inspect a pending [native phase](erasure-native.ts) at its saved cursor. Compare the selected [store and its
consumer](erasure-native-stores.ts) before retrying the same work.

## Native erasure groups

The default `account_erasure` module also registers `account_erasure_native` for the committed tombstone event.
It opens an opaque `erasure_native_progress` identity before enqueueing. Native workflow inputs contain only that
identity; step results are fixed codes. Phase identity is the `NATIVE_ERASURE_GROUPS()` store/role list value,
never the producer function. Opening progress pins the number of groups and the account slot.
The terminal guard compares the stored end and all other blocked slots. Changes to the count
or account slot prevent resuming or certifying that progress. Discovery uses
`discoverErasurePage` and its adopted role manifest. The
native destructive checkpoint is separate from discovery: selected-key mutation, exact absence proofs and the
checkpoint commit together. A crash between discovery and purge replays the same discovered page. Consumed page
results are cleared in the purge transaction. Deleting DBOS history does not reset native progress.

A new native turn reserves up to sixteen home visits before starting each page. The durable result charges
one visit for an ordinary page or the full sixteen for an advanced copy page. A turn posts ready work once
the remaining 64-visit budget cannot cover another full prefix. At most 49 scalar pages or four full copy
prefixes fit. Blocked consumers post a one-second retry without occupying a maintenance worker. A pending
native inventory or shared custody code retains its original pending meaning. It cannot produce an ACK.

Implemented native phases cover preferences; grants, role grants and denials in subject and account-resource
roles; standing parent installations; present/former handle claims; handle effects/operations; principal assignments
in principal, creator and assigned-actor roles; governance reach in resource and actor roles; initialization creator
attribution; bootstrap attribution; terminal organization membership history and organization-close work; terminal
verification requests in subject, requester and reviewer roles; account-agent pages after real reversal; and
account-bound rate counters/chunks. Permission
provenance remains with shared history, preserving grants between surviving subjects and resources.

Initialization markers retain only route, resource id and resource type, with creator and initialization time null.
Bootstrap markers retain route/resource id with account and transaction null. A minimized bootstrap still refuses a
second bootstrap. These markers carry no replacement account owner.

## Advance a native page

Each page contains at most 100 raw keys in one physical partition, at most 64 KiB returned and 1 KiB per locator.
Durable replays are checked against those bounds before readiness probes or consumer calls. Mutation and absence
proofs use full native keys. Organization history uses the unique member row key and the close cursor from the Access baseline.
Erasure preserves any surviving close cursor. Current/future membership, nonterminal membership
slots, incomplete organization closes and unfinished verification decisions retain the whole discovered page.

Erasure leaves route, spelling and `retired` on allocated handles. The trigger requires the permanent obligation
and completed operations, then prevents changes or reuse. Pending or active claims, holds and published operations
block the page as `handle-consumer`. Expiry alone proves no consumption.

For an expired signup, [release](lifecycle-registration-release.sql) removes its exact unheld, never-former claim
or preserves a successor. The same commit permanently spends the route and reservation UUID in
`access.lifecycle_registration_retirement`. This replay guard contains no spelling or owner. Account cleanup
does not delete it or reserve the spelling.

Discovery invalidation follows the native producer path before its source intent is removed. Cleanup delivers an
exact account or claim intent through the existing atomic outbox command, consuming foreign claims at the account
anchor first. It also removes deleted-account claim cursors. Ownerless retired claims still advance partition
revision without creating a null-owner intent. Final account minimization advances revision without recreating a
previously delivered tombstone intent. These changes preserve source notification, not Search completion proof.

## Handle blocked consumers

`erasure_native_blocked` retains each blocked phase's page and exact fixed reason while independent later phases
continue. Advancing the scheduling phase does not certify destructive completion. The unpurged discovery result
remains durable; retries rotate through blocked phases with an indexed prefix seek. Local committed deletion
commands use the original continuation keys, validated against the permanent obligation and exact current deletion
fence instead of an expired caller approval. One invocation attempts one root's bounded local steps. Authorization
records are not treated as Auth consumption witnesses, and continuation evidence is retained.
An exact key already purged through another role clears only that stale locator; it does not discharge any other
consumer's evidence dependency.

Verified rate charges store their account association in the counter/chunk transaction. The transaction locks the
account against deletion and checks the permanent obligation, preventing a pre-deletion authenticated context from
recreating erased rate rows. Anonymous identities remain unbound. The migration records whether old HMAC-only
stores were empty; legacy rows leave `rate-binding-deployment-coverage` pending rather than pretending they can be
reverse-attributed. Mixed-version writer shutdown remains a deployment requirement.

The account-agent page phase starts the real receipt-bound deletion reversal. Its existing registered workflow
performs Semantic unmerge, page removal and final account-witness clearing. A pending/verified account retains
`verification-reversal-consumer`; native erasure does not clear those pointers itself or assume that an enqueue
finished the reversal.

Rating controller history remains specifically pending as `controller-transition-consumer` for a surviving current
controller, or `rating-controller-projection-custody` otherwise. Delayed vote events and recounts read the controller
at event T; a current operator change or eligibility handoff alone does not establish projection consumption.

## Retire terminal relationships

Terminal phases also discover registration expiry; membership inverses and terminal proofs in member and group
roles; organization membership slots; operator slots in subject and operator roles; coordination in owner and related
roles; approvals in actor, typed operation subject/operator/member/previous relationship and delegated-principal
roles; openings in operator, subject, acting-human and delegated-principal roles; credential floors; continuation
children and their typed allowlist targets; fence receipts in subject and old/current operator roles; foreign
operator/controller links; and the account skeleton last. Typed continuation roles point to independent random
native row ids, not copied allowlists, targets or cursors. The native producer records those roles in the source
transaction. This is native attribution, not a shared-copy recorder or custody acknowledgement.

The immutable Auth `native-consumed` proof is now read through its actual fixed reader with the original account,
barrier version/T, continuation and receipt. Local continuation authorization is still not consumption. Actual
kernel business-command receipts, under their original native keys, prove local retirement/release/handle effects;
children drain before roots. Child purge records only opaque original command identities as permanent replay
refusal, so a restarted consumer cannot recreate a previously purged child under a fresh random row id.

Terminal membership proofs require the exact inverse and hold to be gone. Organization slots additionally require
the copied terminal proof created by the real member release, with the exact source transaction; the source proof
stays until its slot is consumed. Operator slots require the original native release command receipt. Existing
immutable triggers stay enabled. Their narrow DELETE exception checks the permanent obligation, selected native
row and terminal source in the same purge transaction. No live membership is treated as terminal by inverse
existence, TTL or a caller-side leave.

A surviving verification applicant keeps its decision and application when only its requester or reviewer is
erased: cleanup removes that attribution, and reviewer reason/problem fields, instead of deleting the survivor's
request. An approved decision must additionally have its actual original identity job published, including its
mapping and native participants, before that attribution can be removed. The earlier approved state alone is
insufficient. A deleted verification subject retains its request until actual account-agent reversal has finished.

## Minimize the account last

Current source roles also include identity intents and recovery associations in subject, requester and reviewer
roles, plus Realm erasure succession in subject, candidate and cursor-subject roles. The immutable source guards
require their actual receiving custody before those rows can be scrubbed. Selected rows remain specifically
`verification-source-custody` or `realm-succession-source-custody`; a published identity job does not discharge future
undo/recovery reads. These appended phases retain the original scheduling identities, reopen earlier local
completion for the added coverage, and run before the terminal account retry. Realm source consumers also retain
their original tombstone fence; Auth consumption discharges only Auth's dependency.

Account minimization waits for every other native phase, including retried blocked phases. It removes private
fields, historical handles/reservations, verification pointers and timestamps while preserving deleted identity,
authentication floor and the current fence/transaction needed for refusal. Only this terminal page can remove the
immutable creation timestamp. The database guard checks the end of the full inventory on both stores.
The terminal retry clears a former operator reservation and resets the relation version only once the
matching slot is gone. An active operator or unresolved release keeps the page pending.

## Confirm the Access participant

[Fence release](native-fence-release.sql) and the delete trigger use the same locked decision.
The current receiving closure must match the original tombstone. Each older suspension needs its
own [recorded reinstatement](reinstatement-release.sql), both original command and event coordinates,
and delivery through the reversal with no open reader. A lifted operator fence needs the exact
[subject release](operator-unfence-release.sql). Unknown purposes and unmatched lifts stay blocked.
A live foreign operator relationship uses its own transition protocol. Realm membership requires its
terminal source proof.

For published fanout, require the completed suspension effect and both operator deliveries. Platform
checks coordinate-only event receipts. Main [records the final page](operator-fence-job-advance.sql)
in the same statement as retirement of the matching lease. A parked or lost job supplies no proof.
Retire children before a root even on a shared page. If a child arrived behind the cursor during a
blocked turn, [revisit its home](native-continuation-revisit.sql) under a new page number on the same
progress ID. The guarded root deletion leaves the opaque consumed command coordinate so shared
history can still verify the original after a crash. The release pair disappears with its fence.
Each decision uses two exact command lookups, one slot per command, per-slot consumer keys and
at most the existing 100-key page for checking child membership. No historical account scan is needed.

When every group has finished and no blocked page remains, [native completion](erasure-native.ts)
records `native_complete_at` with `pending='shared-history-producer'` and calls
[`acknowledgeCompletion`](adapters/native.ts). That call records `participant: 'access'` with
`outcome: 'erased'`. The worker returns `pending-shared-custody`. Check [participant status](erasure-contract.md#erasure-status-read)
separately. The local acknowledgement cannot cover [shared history](history-contract.md) or Auth.
