# Change Realm membership and restore ownership

Distinguish a [membership transition](realm-membership-transition.ts) from [owner
succession](realm-ownership.ts). For removal of the Realm itself, see [restoration
authority](authorization-contract.md#restore-a-realm).

## Membership work

### Realm transition coordination and deletion entry

Realm membership is neither organization ownership nor an operator responsibility. Its inverse remains until
authoritative leave or post-erasure cleanup. The coordination hold covers a publication transition, rather than
the lifetime of a successful membership. Before every positive publication, including a repeated join, role change
or rejoin, acquire a fresh transition generation under the member account's native lock. Stable inverse reservations
and transition generations have separate lifetimes. A closed generation cannot authorize another publication.

Only an immutable native committed-publication or cancellation proof may retire that exact transition's hold.
The proof binds account, Realm, stable reservation, original operation, transition generation and source transaction.
The shared durable membership workflow reads it on the Realm anchor, releases that connection, then consumes it
atomically on the account anchor. Successful publication consumption preserves the inverse and the real membership.
Wrong, missing, ambiguous, stale or replayed evidence cannot retire a later generation or unrelated coordination.
Terminal inverse release remains a separate command requiring authoritative terminal evidence; a live membership
cannot be terminalized to finalize its join.

In-flight and uncertain outcomes retain coordination and block tombstone before any fence, erasure obligation or
tombstone event. Deletion may commit only after exact transition closure; a delayed writer must then be unable to
publish positively. Keep the account state, fence, authentication floor, current principal/delegation/client scopes,
Realm read/participation and ban checks at native command time under the original fixed request deadline.
Organization ownership and operator responsibility barriers retain their existing meaning.

Recovery after foreign commit completes the same exact durable proof consumption under narrow committed mechanical
authority, without repeating publication or needing a lost bearer. Failed proof reads remain pending. Compensation
commits actual no-publication or terminal evidence before inverse/hold release; age or an absent source row never
proves cancellation. An unresolved hold on a stable reservation prevents a fresh generation. The account
remains protected against deletion even when no matching publication or cancellation evidence exists.

`membership-inverse.reserve` returns `{ accountId, principal, reservationId, transition: { generationId,
operationId } }` for a positive Realm transition. `createRealmMembershipTransitions({ pool, authority })` exposes
`proof(transition)` and `consume({ ...transition, key, proofTransactionId? })`. The native Community authority's
`readTransition(client, transition)` returns `RealmMembershipProof | null`: the same tuple, outcome, immutable
source `transactionId` and `publicationTransactionId`. It verifies the exact native receipt and its response
commitment. Consumption locks the account and atomically records the proof and deletes only that generation's
matching coordination row. Repeating consumption is durable even after tombstone or a later generation.

The normal Accounts registrar installs `recover`, `finalize` and `cancel` durable steps for Realm work. A committed
publication is recovered before bearer restoration; finalization uses only its exact mechanical obligation.
Cancellation serializes with publication at the Realm row and commits its own immutable source proof. Neither a
missing source nor a terminal workflow status implies success. Missing production protocol wiring refuses Realm
work. Consuming cancellation closes only its generation; it preserves a live member and inverse. Compensation
then uses the existing registered `terminalize` and `release` steps, with their original receipt keys, to remove
an unpublished reservation only after actual authoritative absence. Organization workflow ordering is unchanged.

### Work per transition

One account lock protects the inverse, generation and coordination keys. The Realm proof lookup uses the full
native receipt key. Source checkouts finish before the next owner command. Proof retention continues after
consumption. Rows, statements, connections and output are constant for one transition. Index blocks grow
logarithmically in unrelated holds, proofs, receipts and historical generations. Measure temporal interval
rows and blocks independently of SQL-call counts.

[`test/access/growth-realm-membership-transition.test.ts`](../../test/access/growth-realm-membership-transition.test.ts) grows same-home holds, proofs, receipts and historical
generations at 64/512/4096 around a public join and leave.
The shared harness includes nested Access, proof, DBOS and transaction-control work and measured backend counts.
Plan assertions use its measured-layout helper.

An enqueue checkpoint or one workflow list cannot prove settlement. Follow the projection, downstream events
and child work to completion. The [deletion entry case](../../test/access/realm-membership-transition.test.ts)
requires Auth approval and execution with membership and inverse rows still present. Verify Access, Community
and shared-history cleanup and acknowledgements independently.

`createMembershipWorkPorts` accepts an installed `RealmMembershipCommands` port from the owning Realm module. When the principal kind is `realm`, the enqueue check and the later publication step both call that port's `authorize`, and reserve, publication and terminalization call the port's commands. Organization creation and organization membership keep the supplied authorizer, or the native approval resolver when none was supplied. A Realm principal stays on the Realm port. With no Realm port installed, Realm membership work throws `RealmMembershipUnavailableError` before any inverse, coordination or publication write.

When a ban requires removal of an implied follow, inverse release checks both the Realm ID and the publication
transaction against the reservation's terminal proof. Only a matching release calls Library under the account
lock. A proof from another Realm or another publication leaves the inverse and follow unchanged. The receipt
binds both IDs so a repeated release cannot remove a later follow.

An injected organization authorizer must return an identity authenticated by the same installed Access passed in
`options.access`, using the publication pool. A hand-built actor or the low-level permission evaluator cannot supply
command admission. Native concurrency fixtures use this same boundary so a refusal proves the membership guard,
rather than a missing Access registration.

Every contention retry admits the authenticated identity again and prepares permission evidence at its fresh command
time, under the original request deadline. A retry alone is never a denial. Changed identity or permission can still
deny; exhausted deadlines and unavailable evidence answer unavailable. The locked last-owner guard remains required
on every attempt.

The existing transition producer owns retirement of the exact settled membership hold before account deletion
entry. It must prove the actual committed/cancelled generation; inverse cleanup or a forced leave cannot stand
in for settlement. Current Realm member/participation reads may reconcile a pending UI; no workflow-status API
is introduced. Accounts adopts the current direct manager-add model and records Realm ownership and remaining
delete and restore rules at the [membership boundary](../../../../docs/capabilities/accounts/memberships.md#realms-and-spaces-boundary).

### Realm ban release

Community [publishes the removal](../community/membership.ts) on the Realm and records a terminal proof for
the exact account, Realm and reservation. Only a ban removal asks for follow cleanup. The
[Auth workflow](../../../auth/src/membership-workflows.ts) carries just the removal publication transaction
with the existing reservation. The earlier ban decision already controls access and has its own transaction.

[Inverse release](membership-inverse.ts) matches the publication transaction to the terminal proof, then locks
the account and releases that exact reservation. It supplies the verified account and Realm to
[Library](../library/follows.ts) in the same transaction. Library deletes at most one membership-implied follow
and emits a follow change only for that deletion. Explicit follows and unfollows survive. Self-leave and manager
removal skip cleanup. This adds one indexed follow lookup with fixed work per release and no new Realm read.

A failed cleanup rolls back the release. Retrying the same key and publication replays a committed receipt.
A fresh attempt against an old reservation cannot spend a later join's inverse or delete its follow.
The [native membership test](../../test/community/membership.test.ts) covers a lost publication response,
proof mismatch, rollback, worker retry and rejoin. [Departure coverage](../../test/community/leave-follow-http.test.ts)
checks follow provenance and replay, and [roster coverage](../../test/community/member-page.test.ts) checks
manager removal.

### Native Realm ownership

`readRealmOwnershipRoles(client: AccessClient, input: {resource: Resource, accountId: string,
at: AuthoritativeTime, access?: Access}): Promise<readonly {role: string, rank: number, valid: string}[]>` reads bounded direct
identity grants at T for an already authorized private read. Its built-in role ranks are owner 4, moderator 2,
member/standing 1. Rank 3 is reserved for an explicitly installed native administrator role; the built-in
catalogue does not define one. Supply the trusted service's `access` to use its actual installed catalogue,
including explicitly installed extensions and roles dropped for unmounted actions. Omitting it restricts the
read to built-in definitions. A grant row alone never installs a role. Neither action
inference nor group membership supplies a direct role or current account eligibility. These private ranks
serve role comparisons. [Succession eligibility](../../../../docs/capabilities/accounts/memberships.md#realm-succession-after-account-erasure)
is narrower.

`readRealmOwnerLeaveObservation(client: AccessClient, input: {resource: Resource, accountId: string,
at: AuthoritativeTime}): Promise<{owner: boolean, remaining: boolean, source: string | null}>` reads the same
bounded native holder predicate after the caller admits the exact resource read. `source` is the current explicit
owner grant's transaction ID and binds advice to that owner source. The target point uses
`resource_role_grant_point_lookup` with `valid @> T`; the remaining-owner probe uses the current-only
`realm_owner_continuity` GiST index with `upper_inf(valid)`, so closed history and scheduled owners do not satisfy
the result. Cost: one current target point and one current open-owner existence probe, at most one result row; the
target ID is 36 ASCII bytes. The command guard uses this same predicate under its existing lock and ignores that
source field; no extra command statement, role, account or membership expansion is added.

`assertRealmOwnerMayLeave(client: AccessClient, input: {resource: Resource, accountId: string,
at: AuthoritativeTime}): Promise<void>` requires the actual authorized live Realm command and its exact T.
It locks `access.resource_initialization`, checks the target's current explicit owner grant and requires another
current open-ended direct owner interval. Native role revoke, demotion and interval closure use this guard in
the same SERIALIZABLE command; contention retries must reauthorize and recheck. Ordinary action grant changes
operate only on `resource_grant`, so they neither remove nor infer an explicit role holder.

## Public role and grant operations

The dependency-free [`resource-access-errors.ts`](resource-access-errors.ts) owns the canonical error hierarchy:
`GrantDeniedError extends ResourceAccessWriteDeniedError` and `RealmLastOwnerError extends GrantDeniedError`.
The original modules re-export those same classes, preserving existing imports and both denial families.
`RealmLastOwnerError` is also exported from Access. Only the same
authorized command's locked native predicate with `target && !remaining` throws it. Missing authority,
creation source or explicit target, wrong transaction/T, formula denial, inactive accounts and unavailable
dependencies retain their existing refusal. Grant catches preserve this exact error only from that guard.
The standard HTTP mapping is exactly:

```json
{
  "type": "https://rezics.com/problems/realm_last_owner",
  "title": "Realm Ownership Transfer Required",
  "status": 409,
  "code": "realm_last_owner",
  "retryable": false,
  "effect_status": "not_applied",
  "request_id": "<request id>"
}
```

There is no detail, failure text or owner/role/account/member/grant evidence in this response. Role
change, revoke and [Community leave](../community/docs/ownership.md#realm-ownership-continuity) preserve the 409.
Community checks both leave acceptance and publication under the corresponding live command admission and T.
A private role read cannot authorize leave.

An authorized member can use the localized `/access/$resourceId` page to add another eligible owner or
transfer ownership before retrying leave. Both operations require current native grant authority and delegability.

`createGrantCommands({pool, access, managementAction, clock?}).transferRealmOwner(context,
{resource, fromAccountId, toAccountId, previousValid, key})` checks the new account on its source connection
before target checkout, validates the exact current source owner interval, creates the recipient's `[T,)` owner
grant, then guards and removes the source grant atomically. If the recipient already has a current open-ended
direct owner grant, it preserves that interval and transaction identity and returns its actual `valid` instead.
It retains ordinary scopes, grantor anti-amplification,
principal admission and authorization before receipt replay. The native command result contains
`{resource, subject: {kind: 'account', id}, role, valid}` and the ordinary command outcome version fields.

The protected public `POST /v1/roleGrants:transferRealmOwner` custom method declares
`role_grant.transfer_realm_owner`, `access:grant`, normal admission and the ordinary write rate limit.
Its closed body is `{resource: {route,id}, fromAccountId, toAccountId, previousValid}`; only the existing
structured-string `Idempotency-Key` header supplies the key. It calls that same constructed native helper,
records its ordinary session outcome and returns `{roleGrant: {resource,subject,role,valid}}`.
It does not publish a second effect or replace the native error mapping.

`GET /v1/grants` binds the actual native command object to its own pool and Access root before enabling
Realm mutation presentation. A missing or copied port remains `realm_guard_unavailable`; a role row or
caller flag cannot open it. Existing current before/final management reads, all-action delegation checks,
signed 20-row keyset pages and bounded public identity batches still apply. Realm subject groups stay read-only.
Delegation advice follows actually held actions: withdrawing one owner action also requires removing a covering
owner role grant, or the role still confers that action.

The authenticated Web BFF consumer is `/access/{resourceId}` via `transferResourceOwner` and the local typed
`owner-transfer` transport. It uses the server's current credential, shared Origin/session CSRF protection and
private no-store responses. Only a current manageable direct account owner grant plus a delegable native owner
role offers the control. Exact authorized identity lookup selects the recipient. Confirmation names both
accounts and their owner responsibility; selection itself conveys no authority. The existing access recovery
flow keeps one key, body and reference interval across unknown responses and refuses changed-input writes
while pending. A native receipt is historical: the page displays only a fresh private management read, carrying
the native response session token. Unavailable readback shows no current ownership or leave claim; authority
loss clears private grant observations. Community links to grant management for recovery.

## Select a successor after owner deletion

The native `createRealmOwnershipCommands({pool,access,clock?})` constructor exposes these steps.

```ts
readErasureOwnerPage(accountId: string, after: string | null, context: {deadline: number}): Promise<{resources: Resource[]; next: string | null}>;
qualifyErasureSuccession(input: RealmErasureSuccessionInput, context: {deadline: number}): Promise<'owner-or-replay' | 'not-owner'>;
prepareErasureSuccession(attempt: CommandAttempt, input: RealmErasureSuccessionInput): Promise<PreparedRealmErasureSuccession>;
erasureSuccessionAuthorization(input: RealmErasureSuccessionInput): RealmErasureSuccessionAuthorization;
applyErasureSuccession(tx: CommandTransaction, prepared?: PreparedRealmErasureSuccession): Promise<RealmErasureSuccessionResult>;
```

Discovery seeks the erased identity in `erasure_resource_role_grant_subject_id`. Each page reads at most 50 raw
grants plus one lookahead in route and interval-key order before filtering on the committed root, direct owner
role and Realm initialization. Empty filtered pages can still have a continuation. Discovery fails without a committed
root and complete native partition coverage. The index walk is linear in that account's grant intervals over
the sweep, with a bounded seek and at most 51 initialization probes per page. The participant stages these keys
in the existing Community locator. Exact qualification recognizes an owner at the root or its settled decision.
Neither a locator nor a positive qualification authorizes the writer.

The succession input is `{resource,accountId}`. Pass the constructor's authorization to the existing `runCommand`
executor, with the Realm partition, fixed request deadline and service clock; its `prepare` runs before Realm
checkout. The body calls `applyErasureSuccession(tx)` on that same command. No initiating actor, platform account,
current human permission, Community progress or participant ACK supplies authority. Preparation reads the exact
immutable native `access.erasure` `(route,account_id,version,at)` and genuine account tombstone, releases that
checkout and privately binds evidence to the executor attempt, T, deadline and exact target. Copies, other attempts
and second applications in one transaction refuse. The internal authorization checks the actual direct erased
owner source (or its durable decision); it conveys no person or Global action.

Each application examines 99 current native role keys plus one lookahead, retaining a durable cursor, finite native
frontier/horizon and best interval locator. Only installed roles in the
[Accounts succession rule](../../../../docs/capabilities/accounts/memberships.md#realm-succession-after-account-erasure) enter the
candidate page. The native interval comparison preserves timestamp precision. An ineligible best candidate or
a changed role set clears unfinished progress before another selection. Completed decisions replay unchanged.
Current pages use `readCurrentResourceRolePage` and final same-writer
`verifyCurrentResourceRoleFrontier`; any changed source restarts the traversal. Account observations occur under
native Account share locks. Exclusion requires the genuine terminal erasure root and tombstone: missing,
suspended or temporarily fenced accounts stay pending. Across segments, earlier active losers cannot outrank a
still-active best interval; permanently erased exclusions cannot reactivate. The selected identity must pass
`shareAccount(tx,id)` again in the final writer, or the traversal restarts. No-candidate requires a complete,
unchanged native frontier and only permanent exclusions. Neither filtered EOF nor a released active snapshot
proves absence.

## Lock the Realm and apply succession

The Community-owned `lockRealmOwnershipSource` locks the actual Realm, including removed containers, and original
orphan episode on this same transaction. Access persists that source episode and immutable decision identity,
writes the native grant changes, then calls Community's `applyRealmOwnershipSuccession` before returning. Community
must consume `readAppliedRealmErasureSuccession` on that exact transaction: it reports only the privately bound,
actually written native result with verified root, candidate grant and original source tuple. Another transaction
or a historical decision cannot obtain an applied proof. A newly orphaned result uses immutable erasure `at` plus
720 hours; an existing orphan episode retains its original timestamps. Native grants, Community state and progress
commit or roll back together. Executor finalization also refuses a caught partial-application failure.
Replay returns the original operation and source with `replayed:true`, without
minting a new applied proof, electing again or resetting an episode.

The [registered Community participant](../community/docs/ownership.md#ownership-succession) resumes pending work.
`readAppliedRealmErasureSuccession` is a separate transaction-bound export consumed by Community. Native
grant cleanup checks up to 100 exact keys on its already selected subject page. A direct Realm owner interval
at the erasure root holds the page until the Realm transaction settles. Tombstone retirement also checks the
account's Community acknowledgement so a lost locator unlink can still qualify for replay. The acknowledgement
does not authorize succession. Native inventory separately retains the source, best-candidate and cursor account
locators under its existing custody rules. Unbound source episodes stay unavailable. Native role-provenance hooks
record grant changes with the existing executor transaction identity, including destructive removal.

Each segment uses one released account-home source read, one Realm source and progress key, at most 100 raw
current role keys including lookahead, bounded exact account/tombstone/interval comparisons, and final candidate,
grant, Community state and result keys on one live Realm writer. Directory work is O(R*100*log D + 100*log N) for
installed role count R, current directory D and native grant source N; expired role history and membership size
are not request traversal inputs. Progress and private evidence are locators and source custody, never another
owner registry. The existing guard and ordinary transfer remain independently delivered; claim approval is a
separate authority and the 30-day deadline alone confers no grant power.

### Platform approval of an orphan Realm claim

`approveRealmClaim({pool, access, clock?}, actor, {realmId, requestId}, {deadline, idempotencyKey})`
is the owning Access entry. Its result is `{realmId, requestId, claimantAccountId, state: 'owned', orphanedAt,
approvedAt}`. Callers supply neither claimant nor generation, eligibility, role or approval evidence.
Only the exact nonanonymous `realm:approve_claim` action on `PLATFORM_RESOURCE` admits the command, through
ordinary `resourceAuthorization` at each live attempt's T. `platform.governance` includes that action directly;
it is not a `globalReach` action and grants no other Realm operation. Membership, Realm management, Global
`access:grant`, first request and elapsed time supply no approval authority. The real actor, current account,
principal assignment and client scopes remain subject to the existing formula and command admission.
Preparation releases its checkout before the Realm-home transaction. Current admission precedes receipt replay;
replay must not require the orphan state removed by the successful original command.

The independent internal [`realm-claim-grant.ts`](realm-claim-grant.ts) writer requires the real live Realm-home command with that exact
completed Global authorization, the installed `community.realm.owner` template, the existing creation/owner lock,
complete current-role coverage and the current native role frontier locked through commit. A bounded indexed
temporal predicate rejects every current explicit identity owner, including finite intervals; groups never become
explicit owners. It calls `shareAccount` before writing one native `[T,infinity)` owner role, using existing grant
directory/frontier triggers. Ordinary grant commands and their last-holder and anti-amplification rules are unchanged.

For a new effect, the command calls Content's `lockRealmClaimApprovalSource(tx, {realmId, requestId})`,
then the native Access owner writer, then `applyRealmClaimApproval(tx, source)` before publishing the receipt
and `com.rezics.access.realm.claim.approve.v1` event. All three calls share the live Realm-home
`CommandTransaction`; receipt replay never reacquires a source or writes a grant. A missing source is denied;
an unavailable source fails the command without treating unknown state as absence.

The adopted Content port binds its opaque source to this transaction and the exact native request's
`realm_id`, `request_id`, `account_id`, `requested_at` and `orphaned_at`. The existing Realm `orphaned_at`
is the episode; there is no numeric generation or fabricated request transaction. Content must lock the current
active/nonremoved orphaned Realm and selected pending same-episode request, verify the current lifecycle/source
and original `claim_eligible_at = orphaned_at + 720 hours <= T`, and retain its native source identity across the
grant. Application verifies the same source/transaction and actual installed claimant owner role, changes the
Realm to owned, clears its orphan timestamps and approves the exact request at native command T. Competing
requests in that episode cannot subsequently apply. Original orphan/request provenance and deadline survive in
the source and result. Stale source/request, claimant fencing, removal/restore, a later owner or failed application
rolls back grant, state, request, event and receipt together.

Native composition receives the transaction-bound implementation through Community's public [`index.ts`](index.ts) entry.
The adapter preserves the original opaque source object and live transaction; it neither copies source fields
nor substitutes an application-owned source. Application-level claim denials throw contract `RealmClaimDeniedError`; the adapter maps that class to native
`GrantDeniedError` without importing the application module, so missing requests and invalid selections retain
the ordinary forbidden HTTP response. Unexpected producer
errors and typed source conflicts propagate unchanged. The mounted approval operation declares its exact
Global authority for generated viewer actions; its addressed Realm is not its authorization anchor.

The real command basis, grant transaction provenance and event association retain the approver/principal through
the existing command machinery. Native grant retention remains with the existing Access grant owners and
[retention inventory](retention-contract.md#retention-inventory). Shared-history custody retains its existing producer
coverage gaps; this entry does not claim preference-only history coverage for a new producer.

## Approve one Realm claim

- Touches: released current actor/principal and exact Global action evidence; the selected Content request/current
  Realm source; the existing Realm creation lock and current-role frontier; one claimant fence and native
  grant/state/receipt bundle in that Realm home. Content source/application is still required as described above.
- Bound: fixed indexed point probes and O(changes log R), with the existing authorization bounds. The partial
  `realm_claim_current_owner` index excludes group subjects; its temporal probe skips closed owner history. No membership,
  owner graph or request enumeration, and no new owner store.
- Growth check: retain authorization, grant and source bounds. [Realm claim cases](../../test/access/realm-claim.test.ts)
  cover approval, refusal, retry, competing requests and rollback. These outcomes do not measure growth.
