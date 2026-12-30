# Authorize Realm access and publish membership

[Kernel Community](../README.md)

Start with [requests, invitations and admission policy](admissions.md). Use [participation](../participation.ts), [joining](../join.ts) and [membership publication](../membership.ts) to check current authority. [My Realms](my-realms.md) reads confirmed membership. A [ban](bans.md) can change that access.

## Realm read and action authority

`community.realm.owner` and `community.realm.moderator` grant `realm:read`, `realm:restore`, `realm:ban`,
`realm:publish` and `moderation:takedown`. Owners also have `realm:manage` and `access:grant`.
Publishing a Subject requires a configured catalogue in addition to publication authority.
[Book labels](book-labels.md) require management and independent read eligibility, even for publishers.
The takedown action applies to threads and posts in that Realm. The standing role grants
active accounts `realm:participate` and `realm:join`. The role `community.realm.member` grants both `realm:read`
and `realm:participate` through the Realm's `member` group. `realmReadEligibility`
supplies public read eligibility only while the current Realm is public.
`readRealm(deps, actor, realmId, { deadline })` performs the head read inside that
eligibility verification at Access's authoritative T. A protected Realm requires a
native `realm:read` grant; denied and missing reads both return null.

The native `realmReadEligibility` and `realmParticipationAnchor` callbacks supply optional
`ResourceEligibilityOptions.work` producers to the existing Access/Source ledger. Realm preparation reserves its
exact container binding read and pool wait. Verification reserves the current Realm and head, the current binding
and at most two protected-read ban probes for the actor and delegating principal. Public Realms do not dispatch
the ban plan. Participation preparation constructs identity data without I/O, and verification dispatches one
native Realm read. The SQL and schema derivations are adjacent in `eligibility-access-work.ts`.

These declarations admit work only. Every verification still uses Access's supplied
authoritative T, current lifecycle/head/binding comparisons and ordinary grant and
denial formula. Receipts belong to one callback context/result and charge dispatched
plan bounds even on empty results; successful receipts release only undispatched
branches, unused projection bytes and unused empty seeks. Failure or timeout retains the full envelope.
No membership, actor, authentication, scope or general formula accounting is supplied
by these resource callbacks; those remain Access's independent producers. Unsupported
identity/time variants have no bound and are refused before callback IO. Focused
callback admission coverage lives in `test/community/eligibility-access-work.test.ts`.

The `community.realm` resource in `POST /v1/viewerActions` checks the same protected-read veto.
A ban covering either the actor or the delegating principal at the batch instant removes the protected
Realm key before Access projects operations. Its result is the same per-resource `not_found` as a
missing Realm, even with an independent grant or pending membership removal. Public reads retain their
ordinary floor. The single batch statement checks up to 100 exact Realm heads and at most two temporal
ban keys per Realm. Its work envelope includes each negative probe and the two account IDs once per batch.
Read-only governance suppresses `realm:manage` advice, including settings and address changes, as well
as `realm:publish`. An independently authorized settings read still reports its read-only snapshot.
The same current-head read limits `realm.join` to public, open Realms. This operation-level filter
keeps `realm.leave` and the [admission operations](admissions.md) independently available under
`realm:join`. The private status endpoint can admit a prospective member before they can read
the Realm. A preview or a pending request never opens the full viewer-actions resource.

## Participation and grants

`createRealmParticipationCheck({ pool, access })` checks `realm:participate` and the
independent `realm:read` anchor at one T. The read anchor ensures that the standing
participation grant cannot expose a protected Realm to a non-member. The
`GET /v1/realms/{realmId}/participation` route returns 204 when both checks pass, 403
when a readable Realm denies participation and the ordinary 404 when the Realm cannot
be read. A `realm_ban` denial applies to `realm:participate` even when the Realm is public.

`ensureRealmMemberGrant(tx, { realmId })` installs the identity role grant for the Realm's
`member` group only while that Realm is protected. It is idempotent and requires the
current command to target that exact Realm. `updateRealm` calls it after moving the head
when the new visibility is protected, in the same transaction as `realm.updated`.

A protected join mints its command time before restoring current consent. A competing
join with a later time can install the shared group role first. On the first collision
with the exact role interval or open key during that installation, the command rolls
back and starts a new attempt at a fresh time under its original deadline. The retry
must restore the initiator, authorize the operation, and verify the ban, reservation
and transition proof again. A second conflict or lost authority refuses publication.
[Membership checks](../../../test/community/membership.test.ts) exercise reverse commit
order, consent loss, a future interval and exact receipt replay.

The native membership `roleReader.work` and `roleReader.batchWork` implement Access's
optional six-axis work producer contract at the existing role SQL dispatches. They
support routed pairs at finite ISO instants; batch supports unique pairs for at most
two human accounts, each within the existing membership inverse limit. Other shapes
return an unknown bound, so metered Access refuses before invoking the callback.
An empty batch has no native dispatch; a missing Realm still charges the dispatched
plan and its empty seek. The adjacent derivation in `membership-access-work.ts` bounds
native anchor probes, finite relational intermediates and the closed parameter/range
projection. Native rows retain their dispatch charge even when no proof is returned;
completed receipts use the actual native projection bytes and empty-seek evidence.

Receipts belong to one exact callback context and returned object, are consumed once,
and contain no permission or retained client. Each metered invocation needs a fresh
context object, including calls at the same T; reuse is unknown before dispatch.
Ordinary callers retain their existing input and result behavior. The content worker's
existing lazy wrapper forwards the original producers by identity after Access is
constructed, without a pool read or an eager membership factory. Absent configuration
provides no producer. Focused accounting and forwarding cases live in
`test/community/membership-access-work.test.ts`; native physical growth proof remains
with the existing membership acceptance.

When Accounts reuses the current live membership reservation for another join or
owner add, publication confirms the exact current membership by its open-key index
and records the fresh transition proof without changing the interval or emitting
another membership event. A different reservation does not satisfy the operation.
Authorization and the current-ban check still apply.

## Realm transition publication proof

Native Realm membership fixtures sign in with the registered email and password, then use the registered Auth callback with S256 PKCE, state, nonce, resource and materialized consent; they verify the session cookie before authorization.

Every positive native membership publication requires the fresh Access transition returned by inverse reservation.
Stable reservation and transition generation are separate. Under the Realm row lock the transaction writes
membership (or confirms the same live reservation), its native receipt response and an immutable
`realm_membership_proof` keyed by Realm, member and generation. The receipt binds the original operation, generation,
stable reservation, outcome and publication transaction. Publication, cancellation and terminalization name the exact
receipt storage key selected by the command executor. `authority.readTransition(client, transition)` returns
`RealmMembershipProof | null` only for this exact committed source. A closed or unrelated generation cannot publish;
a delayed writer encounters the already committed proof slot and refuses. Raw native receipt replay retains its
original digest and result until the erasure receiver consumes it. When a different member's principal is
erased, the immutable proof guard checks this complete receipt under lock before removing the principal
and storage key. The published transition remains bound to that member and generation. Inserts cannot
assert this verified state.

`cancel(transition, key)` is an exact mechanical compensation command. It serializes against publication and returns
its committed publication if publication won; otherwise it commits immutable cancellation. An existing live member
is never erased to manufacture terminal absence. Ordinary `terminalize` and terminal inverse release keep their
existing authoritative rules. Cancellation consumption retains the inverse; compensation must separately commit
ordinary absence-only terminalization before terminal release. When supplied its exact generation, ordinary
terminalization also records its cancellation proof in that same transaction. The shared Accounts workflow releases
the source checkout before consuming proof on the account anchor. Publication retains the membership and inverse.

[Access consumes the transition proof](../../access/memberships-contract.md#realm-transition-coordination-and-deletion-entry)
only after verifying the full native receipt key, transaction and committed response. Missing or conflicting
evidence leaves the account hold in place. Source proofs remain physical custody obligations until erasure
producers settle them.

Each publication takes one active Realm lock, current membership, ban and authorization probes,
one generation proof and exact receipt binding. A join also consumes or supersedes at most one
admission by Realm and account. Row and statement counts stay fixed with logarithmic index work. The native
64/512/4096 growth series in `test/access/growth-realm-membership-transition.test.ts` includes the shared workflow,
Access consumers, source proofs, transaction controls and DBOS work.

The measured Community growth fixture runs Accounts' existing reserve, recovery, publication and exact
finalization ports with the returned current transition. Publication proofs bind the command executor's selected
receipt storage key, so source acknowledgement reads the receipt under the same dedicated ring.
