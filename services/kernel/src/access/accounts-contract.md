# Operate an account and review its lifecycle

Use [lifecycle review](lifecycle-review.ts) for the original suspension and [account
effects](account-agent-effect.ts) for synchronization. Read the current state separately from an earlier command
result.

## Lifecycle and synchronization

Use the account's stored state for current access. Compare it with identity effects and original command
results when diagnosing a mismatch.

On a split installation Main records the Platform checkpoint and the exact outbox position in the
same transaction. Each slot names its own account. A tombstone also names the prior operator when
one was present. Only the terminal batch has the original Auth obligation ordinal. Recheck it with
the account's route, version and timestamp before sealing the projection. A newer checkpoint for a
different account does not prove delivery. The issuer still needs its own continuation handoff.

## Account graph agents

Platform owns the public ID fields. Its [lifecycle page](main-lifecycle-page.sql) adds only the current
handle, display name and automation flag for live IDs. Pending and deleted rows carry no attribution.
Main replaces these fields atomically at the same epoch and revision checkpoint as lifecycle delivery,
including nulls. The automation flag keeps the account ineligible for direct actor admission. It supplies no
operator ID, grant or controller. Live contribution attribution preserves suspension privacy. Follows and
[discovery](account-discovery-contract.md) still require active, unfenced accounts. A handle in ID attribution
cannot establish a searchable claim or a profile destination. Main has no public profile or Search admission.

The accounts work module registers the native [account agent receiver](account-agent-effect.ts). It consumes
Main's reference-only account updates as well as native activation, handle publication, display-name,
operator, fence, suspension, reversal and deletion events. The receiver reads the current account key and
local discovery revision. [Semantic](../semantic/account-agents.ts) locks the same account, checks that
revision and derives the label and kind itself. A delayed delivery can only observe today's projection.
A race during a command aborts that attempt. A missing definition release defers birth to the backfill.

An unoperated actor maps to Person, an operated actor to SoftwareApplication and an organization to
Organization. Use the trimmed public name when it fits the catalogue's 250 UTF-16 units, otherwise the
handle. If neither fits, remove the label. Keep the derived Subject ID and its exact backlink through a
Person to software change, even if the label stays the same. Fencing and deletion clear existing labels
without creating nodes. Withdrawal leaves no former name in revisions or event bodies.

The verified catalogue survivor keeps its independent labels and links. A managed actor cannot advertise
a former Person verification through public account, follow or discovery reads. Only the original native
verification reversal can restore the separate account node. The receiver projects its current kind and
label after restoration.

Deleting a verified account first queues the durable verification reversal. Its final step synchronizes the
restored account node from the current account row, erasing the label after unmerge, page removal and Access cleanup
complete. Replayed events and reversal steps converge on the current state.

Run `bun services/kernel/scripts/ensure-account-agents.ts` during deployment after activating the global definition
release to backfill active, unfenced accounts, including those skipped before a release was active.
The initial lifecycle walk is the durable source backfill. The local repair entry
[`ensureAccountAgentPage`](../../scripts/ensure-account-agents.ts) releases each 100-key scan page before
issuing the same per-account commands. Persist the exclusive `(route, accountId)` cursor only after success.
The command-line entry drives all pages and can restart safely.

## Retry an Access delivery

Main delivers `account_agent` and `suspension_auth` through [native pages](effect-delivery.ts).
The effects relay creates a fresh consumer receipt and records its partition, position, event sequence and
consumer in `access.effect_delivery` in the same transaction. The receiver reads the payload from the original outbox.
An older open receipt might already belong to an SDK delivery. Relay replay leaves it with its original owner.

Each worker claims one due home for its consumer, then reads one eligible slot from the indexed queue.
Only one lease is current per consumer and partition. The worker releases the connection before it calls
Semantic or Auth. It verifies the original workflow ID, event type and schema and rechecks the receiver's
business authority. A successful receiver allows the current lease holder to close that exact receipt as
`completed` with `coordinate_only`, remove the slot and reschedule the home in one transaction. The final
slot retires its home. Busy homes return to the back of the ready queue.

A failed slot keeps its open receipt. Its retry delay starts at one second and doubles up to 512 seconds.
Other eligible slots can run during the delay. A crashed worker's lease becomes reclaimable after 90 seconds.
A lost completion reply can repeat the same receiver call. Only its original business evidence can confirm
the effect. Queue state supplies no evidence about older SDK inputs, results or errors.
[Delivery cases](../../test/access/effect-delivery.test.ts) cover sibling events, expired claims, original
Auth binding and recovery after losing a reply.

## Operate or delete an account

Managing an automated account requires an `account:manage` grant on its operator's account resource.
A person holds this grant for the automation they operate. When an organization operates automation,
its owners receive `account:manage` and `access:grant` through the owner-role grants written at organization creation.
Owners can grant management to other members through the ordinary `/v1/grants` routes; a grantor cannot grant
actions they do not hold. Operator session and credential capabilities also require current organization membership,
so a management grant to a non-member is inert. Revocation removes management authority at command time T,
including when consuming a previously approved opening.

Who may delete an account (`account:delete`):

- A person's account is deleted only by that person.
- An automated account is deleted by that account itself or by the managers of its current operator. The managers'
  authority is `account:manage` on the operator, read through the operator relation at command time. It is never
  copied into a standing grant on the automated account, so it follows the relation on transfer: the previous
  operator's managers lose it and the new operator's managers gain it. The delete approval reads the same relation.
- An organization is closed by a current owner who holds `account:manage` on it. Both management and the
  owner membership are read at command time T. A manager without an owner membership and governance receive no
  new deletion power. The existing zero-owner deletion through `account:delete` remains supported.

The operator relation adds one anchored point read to deleting another account: O(log R), with no extra statement
when the account deletes itself.

An operator cannot be deleted while it operates accounts; the responsibility hold ends only when each operated
account has transferred or been deleted and its responsibility released.

## Close an organization

An organization close atomically tombstones and fences its account at T, without first removing its owners.
Every organization membership and owner-role grant stops conferring authority at that barrier, including retained
history, operator openings and organization-role reads. Responsibility holds still block the command; refusal
identifies the hold's purpose and related account. An organization operating automated accounts must first transfer
or delete each account and release its responsibility.

The tombstone transaction stores the cleanup checkpoint. In Main, inserting it schedules the original
receipt in `access.organization_close_job`. On a separate Platform installation the
[local relay](../events/platform-effects.ts) advances the same [runner](organization-close-work.ts).
Each new page takes at most 63 membership rows in native random row-key order. History records the
organization and every member on the page, including former owners. The 64-account limit includes
the organization. An older receipt keeps its original list of up to 100 rows. Replay uses the original
cursor to distinguish an older final page of 63 rows from a full new page.

Each page commits the removals, terminal reservation proofs and cursor with its immutable receipt before
releasing each inverse at its member's home. A retry finishes the same list. Advancing the checkpoint
schedules the next page or removes the final job. A Main worker that loses its reply can reclaim a pending
job after 15 seconds. Final cleanup retires the deleted handle with the same committed key as any Auth
deletion continuation. Members keep their accounts, grants and other memberships, including when a
member is suspended or deleted. The deleted organization's public identity exposes only `{ id, state, kind }`.

The membership cursor contains an independent row key. The operator page uses an independent reservation
ID. Relation cleanup removes the subject bindings for that reservation.

Resources owned by the organization in other modules, including Realm roles and content, remain those modules'
responsibility. They learn of deletion from `account-updated`; organization close changes no such resources.

## Suspend or reinstate access

Suspension is never blocked by coordination. Platform governance can suspend an active account that operates
automation or has a pending responsibility reservation or other lifecycle coordination row. Suspension locks that
account, requires `state = 'active'`, and advances the authentication floor and fence. Responsibility reservation
and transfer, deletion, and every other coordinated lifecycle step that reads `lifecycle_coordination` lock the same
account row and require `state = 'active'` under that lock. Once the account is suspended, that step fails closed
and writes nothing. An account that is already suspended or deleted is still refused.

The native suspended persona holds a bearer issued before suspension: every route answers `401
invalid_credentials` with `WWW-Authenticate: Bearer error="invalid_token"`, because the floor and fence invalidate
that bearer before Auth revokes sessions. Auth mints only for active accounts; correct-password sign-in for a
suspended person answers `403 ACCOUNT_SUSPENDED` without a session.

An otherwise verified bearer at or above the floor for an unfenced suspended account is a defensive case only.
Authentication throws `ProblemError('account_suspended')`; the shared problem mapper returns `403`, title
"Account Suspended", `retryable: false`, and no `WWW-Authenticate` header on every route. Its effect status is
`not_applicable` for `GET`, `HEAD`, `OPTIONS` or actions ending in `:read`, and `not_applied` otherwise. No native
manifest case or per-operation OpenAPI response advertises this unreachable persona. The existing authentication
check order stays: malformed or invalid tokens, below-floor tokens, fenced, deleted and unknown accounts retain
their 401 answers, as do missing credentials (`authentication_required`).

If the acting account becomes suspended between authentication and command preparation's anchored re-read, the
command answers the native `401 invalid_credentials` with the invalid-token challenge, with no effect and no
receipt. Other changed account facts keep their existing denial. These checks add no statement: authentication
still reads one anchored account; command admission uses its existing independent re-read.

Reinstatement is the separate governance reversal, `account:reinstate` on the Global Context, held by
`platform.governance`. `POST /v1/accounts/{accountId}:reinstate` locks that account while it is `suspended`, sets it
`active`, clears `suspension_reason`, and lowers the authentication fence the suspension raised. `minimum_authn_epoch`
stays where the suspension put it, so every token, session and proof issued before the suspension stays refused. The
person signs in again. From the command's T the account is permitted as any active account. An active, pending or
deleted account answers 409 and stays unchanged. A deleted account is never reinstated. The command leaves every other
fence and hold alone. It commits a continuation root to lift fences raised by this suspension on accounts it still
operates under the same reservation. Each new signed page covers at most 63 subjects and the operator.
It persists its child allowlist before the effects and rechecks each subject and relation slot under lock. Only the current fence with this suspension's native receipt is
lifted; deleted, transferred, independently suspended or otherwise fenced accounts stay unchanged. Authentication
floors never decrease, so credentials can obtain fresh tokens while earlier tokens and sessions stay refused. Each
page first checks that the operator is still active and that this is its latest suspension; another suspension stops
that reversal.
Page and subject receipts make crash recovery and replay idempotent. Reinstatement records the
[exact release](reinstatement-release.sql) of its suspension receipt. Each applied
[subject lift](operator-unfence-release.sql) similarly records only the original reservation's fence.
[Native cleanup](cleanup-contract.md#confirm-the-access-participant) consumes these links with their fences.

In Main, a suspension or reinstatement that grants operator work schedules its original continuation in
`access.operator_fence_job` at the same commit. The [worker](operator-fence-work.ts) takes one due lease
for 15 seconds and follows the preceding immutable page key. Each attempt revalidates the original root,
expiry, parent allowlist and current relationship. Only the current lease can advance the cursor or retire
the job. Expired authority parks the job until an authorized renewal extends the original. Platform's
independent relay uses the same page authority. An Auth outage leaves revocation pending while authorized
operator work can continue.

## Private exact-target lifecycle review

The mounted suspension, reinstatement and erasure-status operations advertise their fixed Global Context
authority to `viewerActions`. This lets Web offer account search before a target has been chosen. A local Context
cannot advertise those duties. The exact account readers independently check their permissions on every visit.

`POST /v1/accounts/{accountId}/lifecycleReview` (`account.lifecycle_review`) is a bearer-authenticated,
private/no-store read on the real account route composition. Its empty body reviews exactly one selected account,
including a suspended account. It does not use management relationships, public account eligibility or generic
`viewerActions`. The mounted `account:read` label describes HTTP read accounting/error semantics; it supplies no
authority. The handler requires either actual `account:suspend` or `account:reinstate` through installed Access on
`PLATFORM_RESOURCE`. The returned action/operation pairs share the native mounted command declarations; suspension
applies to active accounts, reinstatement to suspended, fenced accounts with a native fence receipt. They are advisory.
Commands retain their existing Global reauthorization before receipt lookup, digest, principal, reason limits,
floor/fence transitions and response allowlist. No registry, public audience, scope, floor or grant is widened.

Body `original: {operationId, key, reason?}` asks for the original command readback. The exact original target is the
path selector; keys and reasons are only private body data. The authenticated actor/client/requestedBy tuple is the
original principal basis. The same digest helpers used by the commands include the exact reason (including whitespace)
and the suspension continuation binding, which is null on the mounted HTTP command. A different client, delegated
principal, key, operation, target or body cannot read another result. This port deliberately cannot read a direct
internal suspension supplied with a different continuation binding. It uses `nativeReceiptKeyCandidates` and the
native receipt primary key, stored digest, transaction, epoch/position and present payload. Absent, minimized,
oversized or mismatched receipt evidence returns `original: {status: 'unknown'}`, never `not_applied`. The normal
command problem mapper remains the sole source of explicit non-application; this reader executes no command.

The response allowlists identity, current state/floor/fence, exact applicable actions and optional original status.
It never returns a reason, digest, command key, private response payload, session material or operated account identity.
The current snapshot and original recorded result are independent. Deleted targets have null display labels. A receipt
proves only a recorded original result. Event zero, bound by the same partition/epoch/position and native event type,
proves whether that command committed an operator continuation; event absence proves nothing. A continuation must
match its complete immutable native snapshot digest, barrier transaction/receipt, floor and original command digest.

Operator observation reads one immutable page (up to 63 subjects on new pages, up to 100 on older
pages, plus one next-page entry). It checks exact completion keys and internal lifecycle business receipts. It recreates the existing internal executor's digest and
principal/key framing, including each reservation, page cursor and child operands. Both fence/unfence success and
their native recorded false/no-op results terminate that exact liability. A page receipt alone, authorization-only
completion, missing page/completion, queue registration, supersession, current account state or elapsed time does not.
The optional body `operatorPageKey` (64 lowercase hexadecimal characters, requires `original`) selects another page through the native
root's exact derived-entry key. `operatorPage` reports only that page's proof and the next native page key;
it exposes no subject list or internal work cursor. The stored native cursor supplies the original business digest; the page key must match its hash. No automatic traversal occurs. Whole operator completion is asserted only for an
attested first-and-last page or the immutable no-fanout event. Multi-page observations retain the original lock even
when the selected page is terminal: this port does not aggregate caller-held observations into a terminal certificate.
All owned page/child reads are available without a history/account/operator enumeration or a new effect.

## Confirm Auth session removal

Native Auth composition installs `readSessionRevocationResult` on the same Access instance. `sessionRevocation`
is `complete` only when Auth's existing `auth_effect_receipt` has the exact terminal binding: target, original
continuation ID and immutable digest, operation key/digest, command prefix, barrier receipt/transaction, original
authentication floor, session-step key/digest and Access authorization receipt. The exact owned session-step
completion and its corroborating `cleanup-continuation.recorded` business receipt still project separately as
`sessionRevocationAuthorization`; even `recorded` proves only Access authorization before Auth's deletion call.
The Auth reader selects one primary key and returns only a completion boolean. Missing composition, absent,
minimized, mismatched or unavailable terminal evidence remains `unknown`; authorization, a queue, an empty current
session set, a later suspension and a successful historical workflow step supply no substitute. Reinstatement and
an original suspension whose immutable event attests no continuation report `not_required` for both session fields.
Reinstatement never revives old credentials.

Auth's native session deletion and terminal binding commit in one transaction on its existing effect owner. The
session owner's existing capacity lock bounds deletion to its admitted sessions; only sessions below the original
floor (including legacy zero floors) are removed. The original floor must fit Auth's existing integer epoch domain.
Replay compares the entire existing result before deleting anything; a conflicting or minimized result refuses.
A failed transaction leaves no ACK; a lost response after commit reuses the same ACK when the step resumes. Native
Continuation renewal preserves the immutable binding. Acknowledgements allow terminal minimization.
Never rebind an acknowledgement, restore one by update or infer one from an earlier successful command.

The Auth workflow host also exposes trusted `resumeCommittedSessionRevocation({accountId, operationKey})` for the
mounted suspension's existing continuation. It uses the real native step authorization and the same Auth effect;
its initial root lookup is a bounded exact derived ID, never an accumulated fanout allowlist. It creates no
replacement suspension. A Worker in another process can deliver that exact continuation through Auth's
[private Worker listener](../../../auth/production.md#private-worker-listener) using a dedicated service credential
at `POST /internal/v1/session-revocations:resume`. Keep the listener off the public Auth surface.
For a mounted suspension with a continuation, [session delivery](session-revocation-work.ts) checks the
account home, operation key, original barrier receipt and credential floor before calling Auth.
An approval-based Auth suspension keeps its own command binding and cannot stand in for the mounted
original. Review itself never drives either effect.

Suspension and reinstatement also feed `account_agent`. Private review has no terminal proof of Semantic
synchronization for the original command, so `accountAgentSynchronization` remains `unknown` even when
the relay receipt, Auth and the operator pages are complete.
Foreign home failure refuses the dependent effect claim as `unknown`, while a recorded original remains recorded.
No physical custody, retention completion, original funding or generic receipt engine extension is introduced.

## Review costs and failure paths

Call graph: real route -> normal admission -> `readLifecycleReview` -> live native read time -> installed
`accessCheck` preparation (released actor/principal/membership/Realm anchors, client scopes/consent, assignment,
roles, denials and gates) -> exact current actor/floor/home -> canonical Global existence/home and native formula ->
exact target/home -> for original readback, repeat authority BEFORE native receipt -> event/root -> optional immutable
page/completion/child receipt homes -> exact session authorization -> Auth terminal observation -> repeat authority ->
final exact target/home comparison -> allowlisted response.
Preparation and all foreign-home reads run after releasing the prior connection, including with pool maximum one.
Each authority phase mints current native T and releases it after use; every phase retains the original job deadline,
including PostgreSQL statement/acquisition limits. No retry, new deadline, coordinator advance or effect is hidden here.
The final snapshot must preserve target transaction/state/floor/fence/identity and source node/epoch/currentness.
Auth's observation receives that same deadline, bounds checkout/query/transaction/release, and discards uncertain
queries or late leases. It performs no session, workflow or current-account lookup. Auth storage failures refuse
only its terminal claim; final native authority and the original overall deadline still govern disclosure.

Literal owned SQL statement and returned-row bounds, excluding the reused installed Access preparation/formula and ordinary HTTP authentication:
review is at most 22 statements/rows plus four native Access evaluations. Original readback is at most 36 statements/rows
plus six evaluations before effect observation. One operator page adds at most 509 statements/rows (two for optional
exact derived membership, two for the page, five per page/child business proof, at most 101 proofs). Thus the maximum
is 549 Access-owned statements/rows plus six evaluations, including at most four exact native session-authorization
proof statements/rows. At most 103 receipt reads add at most 412 unsuccessful native key candidates
beyond those returned rows. Every statement is an existing leading full primary-key seek:
`core.partition(partition_no)`, `access.account(route,account_id)`, canonical Context,
`core.receipt(partition_no,principal_kind,principal_id,command_kind,idempotency_key)` (at most five native candidates,
LIMIT 1; each receipt statement examines at most five primary-key candidates), `core.outbox(partition_no,position,event_seq)`, continuation root/page/entry/completion primary keys.
One Auth observation adds four transaction-body statements (BEGIN READ ONLY, local timeouts, one
`auth_effect_receipt(receipt_id)` point, COMMIT), plus the existing Auth producer lease's one setup and two reset
statements. It returns at most one terminal boolean and two configuration rows, with a binding of at most 4096
bytes. The combined bound is 556 owned statements and 552 returned row units before reused Access work; no session
or workflow population contributes to this read. These are source bounds, not measured acceptance results.
Each nested allowlist is capped at four root entries or 101 page entries. Receipts/events are limited to 2048 UTF-8
bytes, root allowlist to 4096, page allowlist to 65536, each cursor to 8192 and each home label to 1024; oversized
native operands refuse the dependent claim. Identity labels are limited to 1024/64 bytes. These guards cap owned
returned SQL data at 2,500,000 bytes per request, including metadata, using 4096 per scalar row plus the one 81920-byte
page allowance. Response identity/progress, including an optional next page key, is below 16384 bytes. Reused Access work
keeps its existing finite/accounting contracts: at most 1000 memberships per actor/principal (two principals), bounded
role candidates and the one native permission formula per evaluation, with its existing foreign-home refusal.
There is no new ledger or guessed foreign zero. This HTTP path supplies no new work accounting authority.

[Lifecycle review cases](../../test/access/lifecycle-review.test.ts) cover current authority, revoked replay,
the target's suspension and privacy, principal and digest matching, lost responses, evidence and source homes.
For an end-to-end check, suspend an account and follow Auth completion into private review. Interrupt a
revocation and lose a commit response. Keep each original suspension and floor distinct. Missing or minimized
terminal evidence must stay unknown, including after reinstatement. Verify the reviewer still needs authority.

## Agent pages

`GET /v1/agent-pages?cursor=&limit=` returns `{ agentPages, next }`, where each item is
`{ handle, kind, lastModified }`. The public route uses `account:read_public_identity`.
The limit defaults to 1000 and accepts integers from 1 through 1000. This 1,000 entry page limit is the
server-to-server sitemap exception to the shared list maximum of 100. `next` is an opaque
`encodeListCursor` cursor bound to the route, acting viewer and page size, or null at the end.
Cursors expire after 15 minutes. Omit `cursor` for the first page and keep the same limit while
continuing that walk.
Pages seek in `(route, account_id)` order through the partial `account_agent_pages` index:
only active, unfenced accounts with a handle are indexable.
Pending, suspended, fenced and deleted accounts never appear.

`account.public_changed_at` starts at `created_at`, including for existing accounts.
The single `account_public_change` BEFORE INSERT OR UPDATE trigger initializes it and
advances it on changes to the account columns used by [`account-public-read.sql`](account-public-read.sql), including
visibility guards. Other updates, unchanged public values and direct timestamp assignments
preserve it. Keep the trigger's comparison aligned with that read.
The feed's `lastModified` covers the account's own identity;
activity lists on the handle page belong to their owning modules and are outside this feed.

## Original committed lifecycle results

[`native-lifecycle-results.ts`](native-lifecycle-results.ts) exports `readOriginalLifecycleResult`; native account
bindings expose it on the private `trustedAccess` and native `workflowPorts`. Its closed Auth contract accepts an
activation account/reservation/key and exact provisioning stage/receipt, or a
recovery account/key and exact establishment reference. These are lookup hints.
Auth's host supplies `nativeLifecycleResults.readRegistrationResult(stageId)` and
`readRecoveryResult(reference)` for mechanical consumers, deriving those hints
from the original native source. Missing original-source capabilities stay pending.

The reader checks out Access, releases it, calls the actual Auth owner point
reader, then independently checks out Access again. Both native snapshots must
agree on the exact original command receipt, full payload, transaction, epoch,
position and internal-service write basis on an active source home. Activation
also verifies the original sealed pending command receipt and immutable reservation,
expiry and initial floor. Recovery verifies its original floor command receipt
and fence row against the Auth establishment. Every read is a fixed number of
unique-key seeks; receipt key versions are bounded by the existing native ABI.

Expiry alone does not invalidate an already committed result. Missing, imported,
retired, minimized or mismatched source evidence returns null. Current account
state cannot reconstruct a result. The output contains only the original native
outcome and minimal technical provenance, never a handle, credential, private
descriptor, pending reference or payload digest. This port executes no command,
extends no lifetime and supplies no current user disclosure, approval or session
authority. Existing activation, recovery, public replay and security checks keep
their current semantics. Consumer/minimizer integration remains with its owner;
this source port does not settle unknown consumers or authorize witness deletion.
