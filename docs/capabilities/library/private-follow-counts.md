# Private follow counts

This is the count authority for the first public scope in [scope.md](../../products/scope.md). The native source hook, bounded bootstrap, current-source delivery, target pair/support/total maintenance,
account-state admission, health metadata and private count HTTP are installed in source. Their native outcome
proof and full identity/custody integration remain pending; counts remain behind the existing platform gate.
The native outcome suite remains red without its real driver. Existing follows and the existing own outgoing page
remain the source contract.
The adopted design uses the [simplification report](../../research/communities/follower-counts.md) as evidence; this document
owns the contract, including the maintained canonical aggregate and the kernel maintenance-readiness gate. The
existing owner-only outgoing follow page keeps its signed cursor and writer; all follow reads and writes are
`private, no-store`, while its optional FULL Realm destination/action contract is owned by
[Following](visits.md#following-and-private-counts).

The Web report pairs outgoing and target outcomes on wide screens and stacks them in that order on phones.
Only a ready count can show zero. Only a ready target exposes the exact reference in a disclosure. Invalid
context allows correction or clearing through the localized GET route while the outgoing read stays independent.

With no target in the address, show the signed-in account’s own follower total. Resolve the prepared account ID
to its active public handle, reopen that handle and require the same account and a current Subject. Neither
public lookup receives credentials. Only the admitted Subject count supplies a number or an account link.
A forwarded handle, changed binding or missing Subject cannot authorize a fallback to the account UUID.
The two bounded identity lookups and target read run alongside the outgoing read. Explicit resource reports
and invalid addresses skip this resolution. Reload observes both sides again. No follower identities are returned.

See [count maintenance and deletion](follow-count-maintenance.md) for identity changes, readiness
and the cost of a repair.

## Current truth and inspected boundaries

| Existing surface                                                                                     | Actual behavior and limitation                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `library/follow-model.ts`, `follow-store.ts`, `follow-store-{apply,read,page}.sql`, follow migration | One row keyed by `(route, account_id, target_id)` in the follower's partition; immutable target type. Explicit unfollow is a stored `unfollowed/explicit` row. Implied library/membership intent never overwrites an existing row.                                                                                                                                                                                   |
| `library/follows.ts`, `entries.ts`, `community/work.ts`                                              | Explicit commands, entry in-progress implied follow and membership implied follow all use that row. There is no second graph. `readFollow` retains tombstones; `pageFollows` seeks only `following` rows with an account-leading index.                                                                                                                                                                              |
| `library/events.ts`, `follows.ts`                                                                    | `com.rezics.library.follow.updated.v1` has account event subject and closed data `{targetId}`. It is a private invalidation, not a positive edge or a count delta. No change emits no follow update.                                                                                                                                                                                                                 |
| `library/personal-routes.ts`, `tokens/cursor.ts`                                                     | `GET /v1/follows` is own-account, `follow:list`, `gate:personal_library`; default limit 20, maximum 100. Signed cursor binds operation `follow.list`, authenticated account and `state=following`, partition epoch and `(updatedAt,targetId)`. Order is updated time descending, target id ascending. `FULL` keeps Subject/Collection behavior and uses Community's bounded producer for Realm destinations/actions. |
| `library/collections.ts`, `request/access.ts`                                                        | `collection:update` is the management action. Current `visibleCollection` restricts private Collection command admission to its curator; that helper must not become a new count-owner formula excluding valid management grants.                                                                                                                                                                                    |
| `community/realm.ts`, `community/README.md`                                                          | `updateRealm` uses ordinary `realm:manage` on the Realm identity. Installed `community.realm.owner` supplies management through native resource roles. Count code must use that evaluator.                                                                                                                                                                                                                           |
| `access/account-data.ts`, account public reader SQL                                                  | `readPublicAccountByAgent(pool, subjectId)` follows the verified subject pointer, checks the actual account's active state and reciprocal agent binding, then returns public identity with account `id`. Empty means no usable public account resolution.                                                                                                                                                            |
| `library/listing.ts`, `listing-source-observation.sql`, `listing-apply.sql`, `listing-counts.ts`                 | Existing projection counts public Collection membership only; it is not a follow projection or an incoming-count adapter.                                                                                                                                                                                                                                                                                            |
| `command/command.ts`, `events/effects.ts`, `work/queues.ts`                                          | Native commands commit changes, receipts and outbox together. Effects provide deterministic workflow IDs, retries and release-before-delivery; queue concurrency does not order target application. `Effect.admit(client, event)` commits owner admission before enqueue/checkpoint and releases its connection before delivery.                                                                                     |
| [Library triggers](../../../services/kernel/db/library/migrations/)                                                             | The installed follow trigger maintains per-original bigint revisions, negative replacements, oldest pending age and an owner-local observed live counter. Owners remain bootstrap-incomplete; this counter is not yet a disclosed outgoing total.                                                                                                                                                                    |

Source paths in this inventory are relative to `services/kernel/src/`. Source delivery rows, bounded bootstrap/delivery, canonical aggregates and health sampling now have runtime
implementations; source presence does not establish native outcome proof. No source-storage or admission
registration alone establishes count readiness.

## Disclosure authority

Owner means the authenticated viewer who passes the existing management action on this target, with one exception:
the account resolved for an account agent also sees its own count. There is no persisted owner relation or helper.

| Target                             | Required existing authority                                                                                                                                                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Collection                         | Ordinary `collection:update` on `{route: routeOf(targetId), id: targetId}`. Includes curator and management-grant holders.                                                                                                          |
| Realm                              | Ordinary `realm:manage` on `{route: routeOf(targetId), id: targetId}`. Includes installed management role grants, evaluated by native Access.                                                                                       |
| Subject resolving as account agent | First call `readPublicAccountByAgent`; use its actual account `id`, deliberately different from the subject id. Allow viewer account equality, otherwise ordinary `account:manage` on `{route: routeOf(accountId), id: accountId}`. |
| Every other subject                | No owner; nobody receives a target follower count. A subject author, editor, follower or staff identity is insufficient.                                                                                                            |

Use the ONE installed Access permission formula: actor grant AND consented action scope AND, when delegated, the
principal's grant, with current identity/assignment/role evidence and explicit denials. Do not reconstruct this in
SQL, inspect grant/role rows, or add a staff branch. Person self, automated operator and organization owner are the
same account-agent rule; operator/organization authority is evaluated on the **resolved account**, not inferred from
an operator pointer, organization membership or an agent-id/account-id coincidence. Other account-management command
anchors in Access documentation do not redefine this count-specific decision.

Perform management checks before selecting the total and at a fresh native instant after final health, independent
of the number of follower edges; the resolved account's self branch needs none. Both passes retain native target
visibility/existence rules and the Subject identity epoch and account binding. Authentication and exposure-gate
checks are separate admission checks.
Reuse ordinary Access preparation and evaluation with the request deadline, not a permission cache or per-edge checks.
Unknown, inactive, hidden, deleted or not-visible targets and failed management authority all conceal as `404 not_found`.
Resolve target existence/visibility through its native reader; a private Collection's valid management grant must not
be defeated by the curator-only command helper. Empty account-agent resolution never permits guessing ownership.
Revoke a grant/role during assembly and the final management check withholds the provisional count.
Native unverified graph agents resolve only through their exact persisted Semantic link and current public account; catalogue subjects still require the existing verification pointer.

The follower always sees its own outgoing follows, including follows of ordinary unowned subjects. Target management
confers no right to another account's outgoing page or count. No follower identity list is authorized by an aggregate.

## Bounded HTTP contract

Use the existing camel-case route convention, embedded routable UUID parameters and problem responses. A route is
derived with `routeOf(id)`; there is no client-supplied partition, route, owner or principal parameter.

`GET /v1/followCounts/:targetType/:targetId` is the private target read. `targetType` is exactly `subject`,
`collection` or `realm`; `targetId` is a lowercase routable v7/v8 UUID and must identify that type. Invalid target
identity, wrong type, unknown and concealed identities return the same not-found result; malformed route/query shape
returns `400 invalid_request`. There is no query or request body. The closed success DTO is:

```ts
{
  targetType: 'subject' | 'collection' | 'realm';
  targetId: string;
  followerCount: number;
}
```

It contains one nonnegative safe integer counting distinct eligible follower accounts in the maintained aggregate,
regardless of explicit/library/membership reason. The scalar may lag current source truth within the maintenance
[bound](follow-count-maintenance.md#kernel-maintenance-readiness). It is exact for the applied replacements. A ready, initialized empty population returns 0.
Count overflow fails closed with `503 dependency_unavailable`; neither floating approximation nor a numeric string fits this DTO.

Keep `GET /v1/follows?limit=...&cursor=...` and its existing closed `{follows,next}` envelope, signed keyset binding,
maximum 100 rows, optional authorized views and stale-epoch behavior. There is no new account selector. The outgoing
disclosure requirement is satisfied by this existing page; it does not itself require a new outgoing-count route.
The frozen native outcome binding additionally reserves `GET /v1/followCounts/outgoing`, with closed DTO
`{followingCount: number}`, for exact own-account counts. The native personal routes mount this surface beside the target count and existing outgoing page. It accepts no query/body; `?accountId=...`
returns `400 invalid_request`. Use the maintained own-account live counter, updated in
the same source command as changed follows (including implied paths), not `COUNT` over even the follower's own history.
No-op, tombstone replay and duplicate effects must not increment it. It counts current outgoing source edges; only
active authenticated followers can read it. Outgoing count and list need no target management permission.

Both count reads require real bearer authentication, `follow:list`, `gate:personal_library` and normal read
admission. Target management additionally evaluates its existing action scope in the ordinary formula. Missing
`follow:list` is `403 forbidden`; a viewer with list scope but no management authority receives concealed 404.
Anonymous is `401 authentication_required`; a suspended requester's bearer is below the authentication floor and
receives `401 invalid_credentials`;
stale/revoked authentication is `401 invalid_credentials`; closed exposure gate is `403 platform_closed` under the
[Accounts platform-gate authority](../accounts/access.md#platform-gates). Existing own
outgoing requests retain their native authentication/gate checks.
Never mount the route with optional authentication or substitute caller-asserted identity.

Decision: both count reads reuse private Follow admission to capture the active, unfenced actor, authentication
floor and active home epoch before selection. After assembly, final health and current target authority, re-admit
the caller against that initial home immediately before returning. Each admission releases its account/home
checkout before foreign work. Initial and final work share the original deadline and native Follow work frame;
an intervening home epoch change is unavailable even if the home becomes active again.

Success uses `Cache-Control: private, no-store`. Errors use `application/problem+json`, native status/code and
`type=https://rezics.com/problems/<code>`, without either count field. Unavailable Access or unavailable/incomplete
maintenance readiness returns retryable `503 dependency_unavailable` with `Retry-After` after ordinary request
admission; it never returns zero. The [queue-age gate](follow-count-maintenance.md#kernel-maintenance-readiness) defines the bound for both count reads.
This count-specific mapping does not claim existing Access errors already use that problem code.
Counts add no field to public subject, Collection, Realm, account-agent responses or public listing DTOs. Private
follow effects change no public FTS, public counts, sitemap, notification or public response artifact.

## Runtime status and verification

Source bootstrap, current-source delivery, canonical pair/support/total maintenance, health/lifecycle work, count
HTTP and the full native driver form one capability. Source storage does not establish a separately ready tier.

`follow-count-source.ts` and `follow-count-bootstrap.ts` own finite source/target coverage and native current-source
reconciliation. Bootstrap continuation commits through the same operational client; no positive snapshot is stored
in workflow inputs. `follow-count-target.ts` applies higher per-original revisions atomically with support and total,
stages exact source-home receiving locators before target checkout, and serializes all applies with terminal fences.
`follow-count-lifecycle.ts` registers atomic keyed account-event admission and revision-bound own-source pages.
`follow-count-health.ts` reduces indexed pending ages and idle samples; initial coverage and pending drain precede
readiness. `follow-count-work.ts` installs dispatch on the default Library WorkModule. The two count routes are
mounted by `personal-routes.ts` in `createKernel`, with native bearer/scopes/gate/admission, closed DTOs and no-store.

`erasure-follow-counts.ts` extends the existing fixed Library participant with exact destination withdrawals and
source/negative/never-positive cleanup before ordinary follow purge. Its real terminal admission hook retains
oldest pending age and a payload-free source fence against late relay replay. It does not ACK the participant or minimize
shared command/event/work copies. Terminal fences contain only physical partition and account identity.

The [Semantic producer contract](../../../services/kernel/src/semantic/docs/identity-participants.md#bounded-native-mapping-and-fixed-participants)
assigns mapping to [`stepIdentityEpochMapping`](../../../services/kernel/src/semantic/identity-epoch-mapping.ts).
The [coordinator](../../../services/kernel/src/semantic/identity-epoch-coordinator.ts) exposes `resumeIdentityEpochJob`
and `waitIdentityEpochPublished`. Merged-original verification, reversal and delayed application across an epoch
must observe the participant receipts and actual publication before relying on the new mapping.

The installed [Library terminal participant](../../../services/kernel/src/library/erasure-participant.md) also records
unresolved whole-participant roles and returns pending after local exhaustion. Count-role exhaustion cannot satisfy
the frozen terminal outcome's `purge.complete === true` until that actual participant completes. No separate count
ACK, replacement participant or driver completion flag can close that boundary.

The [native Follow Count driver](../../../services/kernel/test/library/support/follow-counts-driver.ts) implements the
[test contract](../../../specs/follow-counts-driver.ts) and returns original responses. Dispatch starts held. Capture
parks a real pending per-edge replacement after releasing the source client. Delivery invokes native current-source
reconciliation and then the target command; handles cannot preserve permission or saved positive eligibility.
No fake Access, raw grant/role SQL, modeled policies, normalized responses, in-memory counts or direct follow/projection
fixture writes may make the suite pass. Setup failure cleans only its own resources.

The frozen suite covers curator/grant/role and account-agent authority, revoked and unowned targets, outgoing isolation
and signed cursors, authentication/scopes/gates, one management check, replay/implied-intent precedence, delayed first
positives and current account state, immediate terminal bounded purge, unavailable dependencies and public exclusion.
Its growth axes separately add unrelated followers, unrelated targets, inactive own history and actual target followers
at cumulative `128 * scale`, scales 1, 4, 16. All 17 frozen scenarios stay in place; their singleton fixtures
do not prove merged-group maintenance. Keep reader/target fixed within each axis and physical partition numbers
below 4096. Warm real reads, then measure real statements, plan rows times loops plus filter removals, and shared
hit/read blocks: no sequential relation scans except tiny core metadata, identical statements, rows within first +8,
blocks within first +64*log2(16). Measure target and outgoing reads; do not substitute elapsed time or estimated rows.

Native implementation verification must additionally prove:

- Healthy visibility by 60 seconds, the 300-second boundary and retry headers; missing samples, unrelayed work,
  exhausted retries and a fresh heartbeat with an old unfinished account page fail the gate as specified.
- Crash after target commit before source acknowledgement, coalescing preserving oldest age, state resets racing
  pages, explicit-unfollow precedence and source partition moves preserving revisions.
- Concurrent terminal fence versus first apply, Library erasure of never-positive/tombstone rows, payload custody
  and a delayed first apply crossing an identity epoch and follower terminal cleanup without recreating any relation.
- Verification/reversal with follows on both originals counted once, removal of only one edge, bounded re-key pages,
  crash/replay between source removal and destination acknowledgement, fence propagation, stale-destination refusal
  and current-source reconciliation on retry. An unpublished affected target gives readiness; others stay ready.
- One indexed total read at three geometric scales of followers and group size, including a 4,096-original group;
  no read-time union, original-total sum or group scan. Identity changes during a read cannot disclose a partial total.

The frozen outcome suite and existing meaningful native/security/growth cases remain later integration proof.
This source landing runs only the foreground local kernel typecheck. The controller owns schema, OpenAPI and
client regeneration and the later acceptance command; typing proves neither native readiness nor all seventeen outcomes.
