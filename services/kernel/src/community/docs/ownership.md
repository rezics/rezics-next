# Preserve or recover Realm ownership

[Kernel Community](../README.md)

[Ownership continuity](../realm-continuity.ts) guards the last owner. Follow [a claim](../realm-claim-status.ts) on the current orphan episode, [withdraw it](../realm-claim-withdrawal.ts), or [review it](../realm-claim-review.ts) with platform authority.

## Realm ownership continuity

Access owns explicit owner roles, the last-holder leave guard and application of the
[Accounts succession rule](../../../../../docs/capabilities/accounts/memberships.md#realm-succession-after-account-erasure).
Self-leave acceptance in `join.ts` first completes ordinary full Access admission, then locks the native Realm
ownership source in its existing command effect. At that command's authoritative time, `resourceRoleHeld` probes
the admitted actor's direct `community.realm.owner` key solely to select `assertRealmOwnerMayLeave`. This data
never authorizes the action. Non-owners retain ordinary leave; an explicit owner needs another current open-ended
explicit owner. A scheduled expiring owner, an inferred administrator or action copies cannot supply continuity.
The existing `createRealmMembership.publish` writer repeats this sequence before a new self-leave close, under
its current restored initiator admission and its own command time. Authenticated legacy self-leave uses the same
boundary; moderator removal and account erasure keep their independent native obligations. Receipt replays still
reauthorize first and return the committed result without performing the new-effect guard again.

When the last owner tries to leave, `communityProblem` preserves `RealmLastOwnerError` for the central
[HTTP 409 mapping](../../access/memberships-contract.md#native-realm-ownership). The response carries `realm_last_owner`
without owner or grant evidence. Missing sources and unrelated denials retain their own native errors.
The localized `/access/{resourceId}` page provides the authorized owner grant and transfer controls.
Leave itself never transfers ownership. See `test/community/owner-leave.test.ts`.

Per new self-leave effect, acceptance and publication each add one exact native initialization-row lock and one
direct owner-key probe. Only an explicit owner adds the guard's repeated lock of that same row and its one native
statement containing two indexed EXISTS probes (target and one open-ended remaining owner). Thus a non-owner
adds two statements and an owner four, each with constant result rows and logarithmic indexed key work. There is
no count, scan, membership expansion or additional command. Existing SERIALIZABLE retries retain the source lock
through commit and recheck concurrent grant changes; receipt returns add none of this work.

Content does not infer ownership from membership, Global grants or unavailable candidate evidence. Succession is
Realm-only. A successor's native grant and the Realm resource's returned owned-or-orphaned decision must commit
in the same Realm-home transaction. The account-erasure participant remains the sole orchestrator and ACK writer;
a Content transaction result alone never acknowledges account erasure.

The existing Realm identity stores `ownership_state`, `orphaned_at` and `claim_eligible_at`, independently of its
classification Context and Global subject identity. Orphaning keeps ordinary public/authorized reads and discussion
participation. `RealmView` exposes `ownershipState`, `orphanedAt`, `claimEligibleAt` and `governanceReadOnly`.
`realmGovernanceAuthorization` consumes existing Access admission and locks the current native Realm/head before
receipt replay or mutation. An orphaned Realm keeps its metadata, vote configuration and publications
read-only even for an independently granted or Global actor. The check never grants an action or changes a role.
The locked identity serializes governance against the actual succession transaction and preserves removal's
separate lifecycle check.

`requestRealmClaim(deps, actor, realmId, { idempotencyKey, deadline })` uses ordinary `realm:participate` admission and an
independent current `realm:read` check. It accepts only an orphan whose original `orphaned_at + 720 hours` has
elapsed at authoritative command time. The database preserves that deadline during orphan retries. A native
request is unique per Realm, original orphan instant and requester. While it is pending, a fresh idempotency key
returns the same request without another event. A withdrawn request remains the one request for that episode.
A new request can be submitted during a later orphan episode after its own original waiting period.
A successful request returns `pending`. Approval requires a genuine platform decision establishing a native Access owner.

`POST /v1/realms/{realmId}/claimRequests` mounts this command as `realm.claim_request`, using the existing
`realm:participate` action and its independent read admission. It requires an account, `Idempotency-Key` and a
strictly empty JSON object. A 202 response is the native `RealmClaimRequest` directly: `realmId`, `requestId`,
`state: 'pending'`, `orphanedAt`, `claimEligibleAt` and `requestedAt`, with UTC date-time strings. The ordinary
command deadline, receipt/session transport and problem responses apply. This operational route introduces no
resource-grant declaration. A 409 requires a current-source refresh; it does not shorten or restart the original
waiting period. Approval remains a separate platform authority and is not exposed by this request route.

`readOwnRealmClaim({pool, access, clock?}, actor, {realmId, requestId?}, {deadline})` in
`realm-claim-status.ts` returns `RealmClaimStatus | null`. The closed status contains `realmId`, `requestId`,
`state: 'pending' | 'approved' | 'withdrawn'`, the stored original `orphanedAt` and `requestedAt`, nullable
`approvedAt`, and `currentEpisode`. A withdrawn result also carries the original `withdrawnAt`.
Dates are normalized to UTC ISO only for disclosure. Episode identity retains native precision.
The actual authenticated account must equal the stored claimant. Current ordinary `realm:read`,
`realm:participate` admission apply before the request read and again before disclosure.
Removed, hidden or denied containers return 404; unavailable native authority remains a typed failure.

`GET /v1/realms/{realmId}/claimRequests/mine` reads only the current native orphan episode's exact
`(route, realm_id, orphaned_at, account_id)` key. A null `claimRequest` means known point absence after current
admission, including an active Realm with no current orphan episode. The static route precedes
`GET /v1/realms/{realmId}/claimRequests/{requestId}`, which returns the claimant's exact `claimRequest`.
Both results include current Realm continuity and new-claim advice. Missing, unrelated and unreadable receipts
share 404. Neither route lists history.
An obsolete receipt can have `currentEpisode: false`; approved is an original request fact,
never current ownership or management authority. These reads neither reset the thirty-day clock nor resubmit.
Accounts retains sole approval authority, source locking and account-erasure disposition remain unchanged, and
the read adds no durable payload, event or locator.

Each read uses one locating snapshot and two admitted snapshots, each with one native partition key, one
active Realm binding and one continuity key. Each admitted snapshot starts with one request point read
using the existing `(route, realm_id, request_id)` primary key or `(route, realm_id, orphaned_at, account_id)`
unique key. Exact readback of an older request can also read the current unique key for request advice.
Each admission prepares three ordinary Access decisions on released anchors and evaluates them at one native read time. Final disclosure repeats both source and authority; changed bindings, episode or receipt return
typed unavailability. Rows and statements are constant, with logarithmic indexed key work plus bounded native
Access work. No history, account-wide enumeration or new index is needed. Focused native outcomes live in
`test/community/realm-claim-status.test.ts`; verify physical growth, replay and erasure separately.

The approval source is `lockRealmClaimApprovalSource(tx, {realmId, requestId})`. It locks the actual current
Realm/head and exact routed `realm_claim_request`, retaining the original `orphaned_at`, `claim_eligible_at`,
`account_id` and `requested_at`. Only an active, pending, same-episode request after the original 720-hour deadline
qualifies at the native command time. Private object identity binds the frozen source to this exact live transaction;
copying its fields or carrying it to another command does not carry source custody. Missing rows return null;
stale, premature or replaced sources conflict. `applyRealmClaimApproval` rechecks those locks and the claimant's
real native owner role through Access's `resourceRoleHeld`, then clears the Realm orphan fields and marks this
request `approved` with command-time `approved_at` in that same transaction. It returns the original orphan instant.
It writes no Access grants and exposes no second approval command.

`POST /v1/realms/{realmId}/claimRequests/{requestId}:approve` delegates to Accounts' sole `approveRealmClaim`
command and returns `{claim:{realmId,requestId,claimantAccountId,state:'owned',orphanedAt,approvedAt}}`.
The delivered Accounts command checks current DIRECT Global `realm:approve_claim` before receipt replay, prepares
current claimant admission and writes the real owner grant. Source locking belongs to the new effect after receipt handling, allowing
a successful replay after its own state change. Resource-only event payloads do not remove actor, principal or
claimant custody: the native command owner must declare their actual associations through shared-history facilities.
The route consumes its exact public approval result directly; it does not invent command metadata or a second
approval operation. No role gains approval or restoration actions through this seam.

### Claimant withdrawal

`POST /v1/realms/{realmId}/claimRequests/{requestId}:withdraw` uses the authenticated claimant's existing
`realm:participate`, current Realm read admission before receipt replay. It accepts
an `Idempotency-Key` and no request body. It locks the same native Realm/head and exact routed request as
approval, in that order. It can transition only this claimant's pending request in the still-current orphan
episode. A foreign or missing request is concealed as 404. Approval, withdrawal with another key, or episode
replacement makes the attempted edit conflict. An authorized matching retry returns the original withdrawal
receipt, including the original request and episode identifiers and authoritative withdrawal time.

The transition writes one terminal state and its outbox event. Its receipt and event attach the claimant
and actual command identities through shared History. Realm ownership and Access grants keep their current values. Pending review no longer includes the request, and reviewer inspection keeps its existing projection.
Claimant `mine` and exact reads retain the withdrawn receipt under the existing admission and erasure policy.
The fresh request stays blocked for the original episode, including after refresh. The effect uses fixed Realm,
host and request points, one conditional write and the existing bounded receipt and event bundle.

### Ownership succession

[Accounts decides who can take over](../../../../../docs/capabilities/accounts/memberships.md#realm-succession-after-account-erasure).
Community's registered account-erasure participant is the only coordinator and acknowledgement writer.

1. On entering the membership phase, `eraseAccountMembershipsPage` calls the installed Access
   [owner discovery port](../../access/memberships-contract.md#native-realm-ownership). Creation, transfer, succession and
   approved claims can all establish ownership without a join. The participant stages the exact owner keys in
   `member_locator` on the account home, alongside the ordinary membership projector's keys. Repeating a page
   before checkpoint is harmless. The raw Access cursor advances even when no Realm matches.
2. After discovery, each locator goes through `qualifyErasureSuccession`. Access reads the committed erasure
   and genuine tombstone, releases that checkout, then checks the exact owner interval or a same-root decision.
   Only a confirmed non-owner goes directly to membership cleanup. Missing evidence or a denial cannot supply
   that result. The locator grants no membership or authority.
3. For an owner or replay, `eraseAccountRealmOwnership` runs Access's `erasureSuccessionAuthorization` and
   `applyErasureSuccession` under the worker clock and page deadline. `lockRealmOwnershipSource` locks the
   native Realm and its original episode, including removed Realms for cleanup. Community consumes
   `readAppliedRealmErasureSuccession` in the same transaction through `applyRealmOwnershipSuccession`.
   Grant, decision and Realm state commit together. The original orphan instant and its 720-hour deadline
   retain PostgreSQL precision. An owned result clears the orphan fields.
4. Pending owners keep their locator and native candidate checkpoint. The next locator page can progress
   before the sweep wraps. If every key is waiting on account or role evidence, the coordinator schedules a
   five-second recheck. A moving candidate cursor continues immediately. Membership cleanup and locator
   retirement follow a settled decision. If unlink fails, the same decision replays without a new grant,
   applied proof or orphan episode. A delayed membership projection behind the cursor also survives the wrap.

`test/community/registered-realm-succession.test.ts` follows account deletion through the registered worker,
including a never-joined owner, a direct participation grant, ordinary membership, suspension, restart and
failed writes. `test/community/realm-orphan-continuity.test.ts` covers the original deadline and approval.

### Claim request custody

Claim requests are held in the Realm home. A request point touches one native identity/head, one full requester
key and a bounded receipt/event bundle, without enumerating members, requests or grants. The claim-requested
event extends the existing party locator: it point-reads the full Realm/request key, releases that connection,
then registers requester custody in the account home under the existing erasure fence. The existing Community
records eraser deletes the exact request under the committed account-erasure obligation. A late event uses the
same eraser and resolves its existing late-item obligation; replay reads current attribution and cannot recreate
a deleted request or locator. The account-erasure participant remains the sole ACK writer.

## Pending Realm claim review

`GET /v1/realms/{realmId}/claimRequests` keeps exact selection in the optional `inspectRequestId` query, outside cursor binding; it returns a safe current public claimant label/link and the mounted approval command, while exact terminal readback contains no claimant history.

`GET /v1/realms/:realmId/claimRequests` exposes the native `RealmClaimReviewPage` from
`realm-claim-review.ts`: `{claimRequests:[{realmId,requestId,claimantAccountId,state:'pending',orphanedAt,
claimEligibleAt,requestedAt}],next:string|null}`. This public-mounted operational read requires ordinary current
`realm:approve_claim` directly on Global with the actual actor, before Realm source checkout and again at final
disclosure. Realm management, moderator standing and Global reach do not substitute for that action. Denied,
unrelated and missing sources use the same `not_found` policy. No member, profile, email, body, Realm text, count
or authority is returned. Accounts' existing approval command remains the sole grant/approval producer; this read
never locks a claim for approval, changes state or grants ownership.

Only an active, currently orphaned Realm whose original 720-hour deadline has arrived is available. Pending
requests must match that exact orphan episode and have been requested between its original eligibility instant
and current authoritative time. Released initial and final snapshots retain the exact native head, lifecycle,
public-source epoch, original orphan deadline and request identity. Restore, approval, re-orphaning, removal or
changed source binding before final disclosure withholds the old source. Access is freshly prepared outside source
checkout and evaluated again in the final snapshot; revoked platform permission cannot disclose the page.

Limit is 1–100 (default 20); at most `min(limit,20)` pending keys are examined, including ineligible rows. One
partial-index seek orders by request ID within `(route,realm,orphanedAt)`; there is no refill, count, history walk
or all-Realm discovery. The signed native cursor binds the viewer/client/delegator, Realm, normalized limit,
partition epoch, original orphan episode, lifecycle/public-source epochs and last examined request ID. A full
examined page may return continuation even when its successor is empty. The selected dependency interface has no
key-ring port, so the native signer uses a process-lifetime random key; a process restart requires restarting the
listing. Invalid/expired tokens use `invalid_cursor`; a changed available source epoch uses `stale_cursor`.

| Operation                 | Touches                                                                                                                                                                             | Bound                                                                                                                                                                                                  | Growth check                                                                                                                                                     |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List pending Realm claims | Two ordinary exact Global Access evaluations; initial/final native Realm/head and partition point reads; one pending episode index seek and at most 20 exact request revalidations. | At most `min(limit,20)` examined candidates and final full-key reads; fixed snapshots/statements plus bounded Access; logarithmic index seeks independent of unrelated Realms and historical episodes. | Focused `test/community/realm-claim-review.test.ts` asserts the candidate cap and exact pending index shape. Native growth execution is deferred to integration. |

Client contract decision: export the review operation and its query and response types from the installed client as aliases of the mounted Kernel route, preserving one closed wire contract for consumers.

### Cost: composed Realm claim review

- Touches: two authoritative-time reads and two exact Global `realm:approve_claim` preparations/checks; initial authorization uses one Global partition/context snapshot, then one Realm partition, source/head read and pending index seek. Final disclosure reads the Realm partition/source again, revalidates at most 20 exact `(route, realm_id, request_id)` rows and repeats Global partition/context authorization. Optional `inspectRequestId` adds one exact Realm/head plus request point read to each source snapshot, bound by route, Realm and request key; no history query is used. Public claimant identity uses the existing Accounts `readPublicIdentities` method in two rounds: up to 20 deduplicated page IDs per round, grouped by each ID's real route, plus one separate exact-selection ID when outside the page. At most 21 account keys are examined per round across at most 21 home statements. The optional presentation reader runs twice outside Realm checkout; each invocation keeps its existing two Realm snapshots, native Access decisions, one member-count point read per snapshot, at most one exact rules pin and at most two selected media keys. All snapshots and routed identity calls release their checkouts before the next Access or presentation preparation.
- Bound: pending selection examines at most `min(limit,20)` indexed candidates and at most 20 final exact request rows; an exact inspection adds at most one request row per source round and never changes the signed cursor binding or last-examined key. Each Accounts round performs no more than 21 exact account-primary-key probes and returns no more rows than requested IDs; page/selection output carries at most 21 labels of at most 4,096 characters each (at most 16,384 UTF-8 bytes per label), one Realm name of 1,024 characters and one description of 4,096 characters. The public payload is below 400 KiB before fixed IDs, timestamps and cursor, with the operational candidates limited to 20. The presentation reader's existing rules document remains capped at 65,536 canonical bytes and its selected media remains limited to two keys per invocation with at most twelve derivatives each. No account-wide, membership, grant or history reads are added.
- Growth check: `test/community/realm-claim-review.test.ts` covers the mounted public DTO, pending and approved exact readback, and cursor invariance; `test/community/growth-realm-claim-review.test.ts` retains the native page-prefix check. The Accounts `test/access/growth-public-identity-read.test.ts` owns the independent routed-ID prefix at 1/8/64 identities. The connected review journey at native growth 256/1024/4096 and nested runner/pool capture remains part of the deferred integration acceptance; this worker did not run acceptance checks.

### Cost: own claim status context

- Touches: the existing own-status reader performs one locating snapshot and two admitted Realm snapshots, preparing and evaluating `realm:read` and `realm:participate` on released anchors in each round. It reads the same current continuity and at most one exact request row in each admitted snapshot; `currentRealm` and `requestAdvice` are derived from those observations and add no SQL, history, grant or account reads.
- Bound: constant snapshots, statements and request rows, with logarithmic indexed work plus the existing bounded Access evaluations. The added closed response has fixed state/action fields and at most three ISO timestamps; `available` is advisory and the mounted request command rechecks its own authority and source.
- Growth check: `test/community/realm-claim-status.test.ts` covers the own pending/approved receipt, current versus old episode, null versus denied and the added current-context/advice fields. Existing physical and three-scale status measurement remains deferred to integration.
