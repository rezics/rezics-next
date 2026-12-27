# Decide an action at the current resource

Trace [a permission check](permission.ts) from the actor’s current grants and denials to the final action. For
stale or incomplete evidence, check the preparation deadline before diagnosing missing grants.

## Compile and evaluate policy

Kernel derives the compiled policy from its existing mounted actions and resolved resource roles; catalogue
identifier data is capped at 1 MiB, temporal integers at 32 decimal characters, and internal explanations at 32 nodes
and 4 KiB.

Kernel uses the pure core for every exact registered action/resource-type pair: points infer a type only
when it is unique (or a page supplies it), batches use their admitted type, and own-account checks bind to the
existing `access.account` profile. Point actions without one exact target type retain the SQL evaluator until
`Resource` carries that operand. Global Context point checks also keep that SQL evaluator: Global predates ordinary
resource initialization and is the home of `platform.governance`. Unique-type inference there would send grantor
must-hold through the core while the role grants already satisfy the formula. Pages and batches may still name a type.
Role revocation of `platform.governance` authorizes the Access instance's expanded role actions, including internal
actions `createAccess` merges, so the grantor presents those client scopes rather than the whole route catalogue.
Composition tests compare the installed role catalogue with `accessActionCatalogue` of the mounted routes, including
internal Access actions.

[`services/kernel/src/access/policy-core.ts`](policy-core.ts) imports the public `@rezics/access` entry and projects the live
`ActionCatalogue`, resolved resource roles/types and exact `globalReach` registration. Action resource types that
did not resolve for the mounted subset are dropped before compilation, so a focused Access catalogue cannot name
an unknown type. Point type inference uses the complete declaration before that subset, so two declared types with
one resolved type stay non-unique; a page still supplies its exact type. Point/page checks and
`prepareReadDecisions().decide` use this adapter only when the exact action/type pair is registered. The existing
[`permission-check.sql`](permission-check.sql) statement supplies qualified local and optional Global primitive grants, denials, assignment
validity and deadline validity for those profiles; its final SQL booleans are reserved for profiles whose exact
target type is not registered or inferable. Decision: that statement selects `local.deadline_live AS deadlineLive`
once, beside `assignmentValid`, and statement-level `live`; `policy-core.ts` maps `PolicyFacts.deadlineLive` from
`row.deadlineLive`. A second identical alias fails SQL analysis. The adapter evaluates every target at the same native
snapshot and uses the same core for ordinary and explicit advice. Own-account action metadata binds its existing account target as
`access.account`. The ordinary formula retains the verified public floor independently of scope. Explicit advice
excludes that floor and resource-role grants; own-account grants remain explicit advice. A core decision reached through registered Global authority still
marks the same governance provenance used by command auditing.

## Discussion reads and native facts

The typed native projection passes SQL `deadlineLive` to the core without structural casts.
Its byte bound also includes the independent transport `live` field returned by SQL; that field does not replace the policy deadline operand.
Scalar and batched consumers use that same projection; SQL `live` independently checks read freshness.
The native work bound includes both projected fields.

An unmetered discussion can probe the direct reader's complete empty inverse with each
preparation clock. Missing coverage or a nonempty range requires full preparation.
In a live snapshot, ordinary scoped Realm, Thread and Post checks can use the configured
clock for the decision instant. SQL checks the deadline. [`permission-discussion-read.sql`](permission-discussion-read.sql)
retains identity denial, direct and active-account grants, role keys, policy and binding
checks for direct points without membership operands, delegation, own-account or Global
reach. Only the exact Post and buyer at the retained instant can supply a benefit.
The [mounted Book opening](../command/docs/execution.md#ordinary-command-terminal-lifetime)
also uses this direct formula on the seeded Global parent with a complete empty inverse at
its own T. Its target is Global itself, with no reach, floor, buyer or principal branch.
It uses the full-key `resource_grant_point_lookup` range. Explicit advice, page authority,
compilation and classification standing keep their own decisions. No preparation authorizes another.

An unmetered discussion viewer with one Thread and up to 21 Post references can request
ordinary advice in one statement per resource type. Each statement follows that type's native
eligibility and uses the existing repeatable-read client and opaque time. Only an authenticated
direct account with a complete empty membership inverse qualifies. The mounted type and action
must be admitted in preparation, have an exact policy profile and use resource authority.
At most 16 distinct actions each address all selected IDs of their type plus one fixed Global
target where registered. Each target uses two full-key grant predecessors, up to two per
registered role and an identity denial. Scope and the read-only public floor stay independent.
The adapter in [`direct-viewer-policy.ts`](direct-viewer-policy.ts) uses `./policy-core.ts` on complete ordinary points.
The original `decide` consumes every other action. No command, explicit, gate, buyer or
source-authority decision consumes the packet. A missing point or expired reader fails the
whole advice observation. No fallback follows a submitted packet failure.

The exact type operand is deliberately not guessed for point `Resource` checks. Resource-role registrations bind
`access:grant` to `community.realm`, `semantic.context` and `semantic.zone`; that point action keeps the existing
bounded SQL evaluator. A `ReadDecisions` batch supplies `resourceType`, so the same action uses the core only for a
registered type. Unregistered actions have no alternate Global path.

## Bound policy evaluation

Kernel retains actor/principal authentication, account standing, temporal membership and assignment acquisition,
floor verification, source completeness, `AuthoritativeTime`, deadlines, weak-map preparation and capability binding,
still-valid checks, audit obligations and private disclosure. A core result is not prepared evidence. Missing query
operands evaluate unavailable and fail closed; complete negative rows evaluate deny. Public responses still receive
the existing concealed/not-found mapping and never receive operand explanations.

Budget preparation and current membership and assignment reads, one bounded final formula statement,
native validity checks and each consumer's disclosure gates. `ReadDecisions` retains immutable admitted
batches of at most 200 IDs, exact action and type checks and per-ID answers. [Pure evaluation](../../../../packages/access/README.md)
adds no query, scan, clock, per-row read, ledger or retry.

The admitted import edges are `services/kernel/src/access/policy-core.ts -> @rezics/access` (public entry),
`services/kernel/src/access/policy-core.ts -> ./resource-roles.ts` (existing native role association),
`services/kernel/src/access/permission.ts -> ./policy-core.ts`, `services/kernel/src/access/adapters/collection-policy.ts ->
./policy-core.ts`, `services/kernel/src/library/collection-reads.ts -> ./collection-list-policy.ts`,
`services/kernel/src/library/collection-list-policy.ts -> ../access/adapters/collection-policy.ts` (public entry),
`services/kernel/src/library/collection-order-bounds.ts -> ../access/adapters/collection-policy.ts` (public entry),
`services/kernel/src/access/policy-filter.ts -> @rezics/access` (public types only), and
`services/kernel/src/access/policy-filter.ts -> ../library/contract/collection-policy.ts` (Library-owned filter).

## Collection directory filtering

`policy-core.ts` retains the catalogue already compiled from this Access instance's mounted action and resolved
resource-role registrations. The directory consumes that same catalogue; it does not compile a parallel action list
or repeat the Collection policy formula. The library adapter binds native qualifications through
`specializePolicy` and lowers only the resulting constant or `public.floor` residual through
[`policy-filter.ts`](policy-filter.ts)'s closed mapping.

The curator route binds `fullView` only after the existing owner/account check confirms matching account and route,
active unfenced standing, a current token floor and `collection:read`. This yields the existing all-active-curated
predicate and keeps `ownerManagement` advice independent. The account public face never binds `fullView`, including
when its owner calls it. It retains `public.floor`, whose trusted field mapping is the fixed Collection
`visibility` column with the bound parameter `policy_visibility = 'public'`. The existing static public visibility
predicate stays in the SQL for its partial index. Hidden account views still withhold the face from other readers;
the existing owner exception still returns only public directory entries. Management grants do not affect another
curator's private Collections.

Only constant allow and the single mapped public-floor operand are accepted by the current query plan. Missing or
invalid catalogues, unknown required facts, unsupported residual nodes, malformed field mappings or lossy values
return `dependency_unavailable` before a successful page is formed. No residual string or caller-selected SQL
identifier is interpolated. SQL `NULL` never means a complete empty grant set; absent and unknown Access facts retain
their separate pure outcomes. Query values are parameters, while field names, indexes, joins and ordering are fixed
owner-authored mappings.

For a page of at most 100 rows, the existing older-time and equal-time-smaller-ID branches each examine at most
`remaining + 1` indexed candidates. The raw source ceiling is therefore 202 candidates at the maximum page size;
the merged result is capped at 101 before final disclosure. The cursor still binds the curator, full-view and
management mode, partition epoch and exact microsecond timestamp, preserving `updated_at DESC, collection_id DESC`
ties across the builtin-to-curated transition. There is no denied-row refill or access scan.

Whole-call cost remains the existing public-view qualification, plus the owner account/capability read where its
exception applies, the partition epoch check and the bounded two-branch list query. Returned rows still pass through
existing presentation and cover qualification; requested previews keep their existing preparation, deadline,
currentness and final retain checks. Builtin discovery stays owner-only and ordered ahead of stored Collections.
The residual adds no per-row Access call and does not change command authority, time, account fences or cursor
sealing.

## Grant rule

Direct and role grant commands, results, receipts and events use the same `subject`. It selects
`{ kind: 'account', id }`, `{ kind: 'organization', id, role: 'owner' | 'member' }` or
`{ kind: 'active_accounts' }`. Realm membership grants use the dedicated group writer.

A grantor needs `access:grant` and each action they confer. Check every new and previous action on
grant, change or ordinary revoke. Operator bootstrap installs `platform.governance` as the first Global
holder. The CLI binds History and `KERNEL_RECEIPT_KEYS` before `runCommand` because standing-parent
installation writes receipts. Ordinary grant commands can then confer other Global authority, including
unique-type definition actions already held on Global. Revocation of the bootstrap role requires client
scopes covering the conferred actions.

A person may renounce their own direct grant without `access:grant` when the acting client has consent
for every action being revoked. Organization roles, `active_accounts` and other accounts' grants still
require `access:grant`.

`gate:<group>` and `gate:any` are direct actions on the Global Context (route 0, id
`00000000-0000-8000-8000-000000000000`). Mounted route declarations use `<group>` matching
`^[a-z][a-z_]{0,62}$`. Native opening and gate-action validation retains `^[a-z][a-z_-]{0,62}$`.
When delegating an individual gate on Global, a grantor can satisfy the gate check with `gate:any`.
Admission to a grant-only group still needs the recipient's direct grant. Native fixtures use ordinary
Global grants with the gated action in the token's client scopes. A gated merge needs its client scope,
gate grant and complete native permission facts. Granting `gate:any` requires `gate:any`. The grantor check
adds at most one extra exact `gate:any` check on Global per granted gate action, `O((1+K) log G)` with
`K <= 1000`. There is no caller-supplied grantor and no wildcard for any other action.

### Installed Global grant review

The ordinary `GET /v1/grants` reader prepares its native owner before the target checkout and forwards the same
live authoritative time to the owner read. The canonical Global Context has its known `semantic.context` type
independently of ordinary resource-creation enrollment; the real native Context reader still establishes its
existence, lifecycle and current disclosure. Other resources require their existing initialization marker.

On Global, the picker also considers the mounted permissions in `platform.governance`, `gate:any` and the
individual gate actions, including [hosted Vault](gates/README.md#hosted-vault). The bootstrap role itself
stays out of the assignable role list.
Current native actor/client/principal checks decide each exact action. A current
`gate:any` covers delegation advice for those mounted groups, matching the ordinary grant writer's existing
exception; it grants no other action or resource. The grant page's current rows use that same advice for revoke.
The exposure page links to this ordinary screen; configuration-read and open/close authority never imply grant
authority. Every write retains the original native authorization, anti-amplification, currentness and replay.
Live Realm grant and account-Realm reads take `realmReadEligibility` through Community's `access-capabilities`
public entry.

`GET /v1/grants` carries the original request deadline through authoritative-time minting, before/final
authorization, resource initialization and its read-only repeatable-read snapshot; each earlier checkout is released
before native owner preparation, and unresolved I/O or uncertain `BEGIN`/`COMMIT` results discard the client without
queueing rollback after expiry.

Preparation runs once for the exact target before checkout. Platform advice adds at most G+1+A ordinary
native checks for G installed groups and A mounted governance actions, with the existing K<=1,000 formula bound.
Duplicate actions share a check. The reader never enumerates members, grant history or route-derived resources.
The existing twenty-row page and
keyset cursor remain unchanged. Native Global grant/readback coverage lives in [`test/access/realm-claim.test.ts`](../../test/access/realm-claim.test.ts).

### Platform governance reach

[platform-governance.json](platform-governance.json) defines the eligible actions in `globalReach`.
[Access](governance-reach.ts) uses this list directly. The [role compiler](resource-roles.ts)
requires each listed action to belong to `platform.governance`. Grantors still need each action on
the Global Context to grant it there.

The permission formula uses a Global result only when the ordinary target decision denies. It checks
the same action, actor, client scopes, principal and authoritative time. Account and assignment floors,
suspension and fences still apply. Target denials do not apply to the independent Global check.
Authority for one action cannot cover another.

A command using Global reach [records](governance-reach-record.sql) its transaction ID, action, target
and actor account in `access.governance_reach` in the same transaction. A released authority
connection passes that evidence into the command. Fail authorization if the command cannot register
the write. Record each action, target and actor once per command. Replays, denials, rollbacks and
checks outside a command write nothing.

#### Restore a Realm

[Community](../community/docs/erasure.md#realm-removal-and-binding-fences) requires `realm:restore` on
the Realm. The [local owner and moderator roles](resource-roles.json) include that action.
Membership and standing alone grant no restoration authority. For a removed Realm,
[the command](../community/container-lifecycle.ts) also checks who removed it.

- The original remover needs a current direct owner or moderator role. A different local actor needs
  a current direct owner role and a removal recorded under the moderator role.
- Platform restoration needs independent authority for `realm:restore` on a live Global Context.
  A grant on the Realm alone cannot establish this.

Both paths require the stored Context to remain live and readable when one is configured. Preserve
the [720-hour window](../community/container-lifecycle-realm-read.sql), including its final instant,
and check the expected head and lifecycle version. Recheck current authority before receipt replay.
Restoration changes no ownership or claim rights.

[Community’s native action catalogue](../community/actions.ts) declares `realm:restore` and
`realm:approve_claim` as separate nonanonymous actions. It has no Space restoration action.
[Kernel composition](../http/request.ts) combines `NATIVE_CONTAINER_ACTIONS` with mounted declarations
for Access and resource-type validation. Security and replay policy must agree. Unresolved actions
disable their roles and the templates that need them.

## Resource denials

`recordResourceDenial` and `endResourceDenial` run inside the caller's command transaction. The transaction's own authorization must be execute mode for the same resource route and id, and `at` must be that attempt's authoritative time. Otherwise they throw `ResourceAccessWriteDeniedError` and write nothing. `reason` is `resource`, `suspension` or `realm_ban`. `action` matches the denial table's action pattern. `subjectRole` is empty, so the row is one direct identity denial. `record` opens `[T, expiresAt)` when supplied an absolute end strictly after T, or `[T, infinity)`, and leaves any interval containing T unchanged. `end` sets the containing row's upper bound to T and leaves the table unchanged when no row contains T. A row whose lower bound is already T cannot be closed to an empty range, so that call throws and writes nothing. One key — resource, subject, action and reason — is one row. Community records `realm_ban` on the Realm resource for `realm:join` and `realm:participate`. From T the formula denies exactly that action. The underlying grant formula applies again at the scheduled or explicit end.

## Grant subjects

A Realm owner or member is a `GrantSubject` `{ kind: 'realm', id, role }` with role `owner` or `member`. It is stored as an identity subject, which is the subject the formula matches through `realmRoleReader`. Production `createAccess` accepts an optional `realmRoleReader` and forwards it to that formula. The credential-floor permission instance keeps its own account evidence and has no Realm reader. `grantGroupRole` writes one `resource_role_grant` from the command's T under the same same-resource authorization rule, for principal `{ kind: 'realm', id }`, a membership role and one resource role. A key already open at T is left unchanged. A current member holds the resource role through that single grant. A former member, still present on the inverse, stops when the membership proof ends.

## Evaluator time

The kernel clock is domain time for domain rules and lifetimes the kernel issues itself. Bearer credentials are issued outside the kernel and their time claims use actual wall time, as do request and evidence budgets. An approval-restored identity keeps its kernel-time expiry, checked on the kernel clock at every use. When a bearer caps a kernel lifetime, Access carries the remaining wall duration into kernel time, sampling the target clock before the source clock.

Permission preparation and the final formula evaluate grant, assignment and membership validity at their authoritative instant T. Inside a command attempt, T is that attempt's time, minted from the kernel clock given to the executor. Outside a command, preparation binds the configured Access clock in its native time observation. An unmetered anonymous read with a configured clock can bind its final instant directly to both the domain verifier and ACL query. Compiled work plans retain their declared time observation. Without a configured clock PostgreSQL supplies T through `clock_timestamp()`. An early public-floor denial still observes the resource client so an unavailable dependency retains its error classification.

The evidence deadline guards elapsed time on the database clock only. That time statement also returns PostgreSQL `clock_timestamp()` as `databaseAt`, and the deadline given to the formula is `databaseAt` plus the remaining request budget. The formula keeps `observed_at < deadline` and does not compare T with that deadline. In-process wall-clock deadline checks stay. The observed-at guard stays on PostgreSQL `clock_timestamp()`.

Permission preparation keeps its database-time observation. The final anonymous read with a configured clock uses the current ACL formula to check the database deadline. The formula's cost is covered by [`test/access/growth-permission.test.ts`](../../test/access/growth-permission.test.ts).

For a single [visible Realm](../community/realm-read.ts) or [Global definitions](../semantic/eligibility.ts)
read, the native owner can [supply its current row to the formula](permission-point.ts) on its own resource
anchor. Each action keeps an independent earlier observation. The Realm must still have the same context
and lifecycle version, with a current head and no applicable protected-read ban. A missing binding vetoes
any grant. Global needs an active Context at preparation. Its current existence supplies the public floor.
The existing evaluator intersects that floor with catalogue admission and keeps the scoped grant branch
and denials. Realm keeps its declared policy profile and Global keeps its SQL decision.

Only ordinary unmetered reads with a configured clock and an anonymous or direct human reader without
group operands can combine the final statement. Both the owner and ACL use the same fresh kernel instant.
The anonymous preparation observes database time with the earlier owner row. A direct human reads time
and checks for a complete empty inverse on the account anchor. Other coverage requires the ordinary inverse
and any necessary role proofs. A failed observation cannot trigger another dispatch or authorize a later visit.

For a single unmetered statement observing public Subject inputs, the native
[anonymous reader](anonymous-subject-read.ts) can bind preparation and disclosure to the
same database observation. The exact app must own the ordinary callbacks and a configured
clock. Each visit takes its own short evidence budget before checkout, checks wall time
and PostgreSQL elapsed time through materialization, then consumes its decision once.
The public floor comes from the visited Subjects in that statement. Re-evaluate policy
for every visit. Signed actors, commands, compiled plans and substituted callbacks cannot
use that observation. [Interval coverage](../../test/access/subject-read-interval-currentness.test.ts)
also exercises a hidden Subject with a live authenticated grant.

For an ordered guest link to a stored unlisted curated Collection, the
[native anonymous reader](collection-guest.ts) must reduce the installed unique
`collection:read` policy to the public floor. The floor for this point requires an active,
nonprivate Collection. The directory's public-only filter applies to discovery. Each
[Library decision](../library/direct-collection-guest.sql) checks the Global partition,
the Collections opening at a fresh Kernel instant, the point floor, curator and canonical cut
in one statement. The locator supplies keys only. Open and close have separate one-use evidence
and short deadlines starting before checkout. Each checks database elapsed time and wall expiry.
The original reader retains the earliest exclusive gate expiry through delivery. A failed decision
cannot switch profiles. Every Subject still requires its own disclosure proof.

### Resource pages

`resourceAuthorizationPage({access, actor, action, context, anchor})` authorizes one action for
an entire trusted anchor `{route, resourceType, ids, validate(client, time)}`. The owning module supplies
`validate`, which checks existence and domain prerequisites for the whole page in one statement at the
attempt's authoritative T. This callback never comes from request input.

A page contains 1–100 distinct UUIDs of one resource type and route. Construction rejects empty,
oversized, duplicate, malformed or mixed-route pages with `RangeError` before any statement. Access copies
and freezes the exact id set and resource type. Each attempt prepares actor, principal, membership,
delegation and client-scope evidence once, validates the page, then runs `permission-check.sql` once.
The same statement takes a singleton array for `checkPermission`, `accessCheck` and
`resourceAuthorization`; it returns one decision per id. Execution requires every decision to permit.
A denied member produces the ordinary `GrantDeniedError`, without identifying that member. Proofs stay
single-use and bind the action, actor, exact page, target partition, live attempt and evidence deadline.

For listed governance actions, the same formula statement evaluates the Global Context and uses its
result only for ordinarily denied members. A successful command records exactly those members through
one batched governance reach statement in its transaction. Validation and formula connections are released
before target checkout. Page authorization supplies no anonymous eligibility or creation capability.

### Explicit action decisions

`accessExplicitCheck(access, actor, action, resource, context)` prepares the installed Access port
through `accessRoot`, including for derived adapters, and returns a check yielding `{allowed, explicit}`.
`allowed` is the ordinary decision. `explicit` uses the same formula with the public floor off and no
resource grant roles; direct action grants, including grants to verified membership roles, still require
current actor, principal, delegation, client scope, temporal, fence and denial evidence. Missing explicit
support fails closed. Content uses this port to decide whether erased metadata may be disclosed.
Adapters must use this port rather than intercept SQL text or reconstruct the permission formula.

`Access.authorizeExplicit` also accepts a prepared homogeneous page; each returned field requires that
field's decision to hold for every id. The two fields are evaluated independently; callers must retain
their ordinary admission check when using the explicit decision to control disclosure.
`permission-check.sql` returns both fields per id and evaluates
its explicit branch only when requested and the authenticated scope permits it. Ordinary single and page
checks leave that branch disabled and read the same grant and denial keys as before.

## Account standing check

`accountStandingCheck(access, { accountId, action, target, context })` is exported from Access for kernel
modules sending notices after a write. It returns a frozen map of resource id to the ordinary boolean read
decision. The target is a resource or the same single-route page accepted by `preparePage` (1–100 ids).
Derived Access adapters resolve the installed root port.

The recipient is its own durable account principal, with no caller-selected client, scopes or delegation.
Access represents it internally as one frozen `AccountActor`: its account id, a module-constant client id
beginning with U+0000 (outside OAuth's VSCHAR client-id character set and rejected by PostgreSQL text),
frozen scopes containing every catalogue action, `requestedBy: null`, and the current `minimumAuthnEpoch`
(at least 1 and a safe integer). These neutral values make its decision equal to a first-party session
holding every scope. An account cannot acquire an organization's identity authority through this port.
Identity, organization and Realm roles, active-account grants, resource roles, domain eligibility, bans
and denials use [`permission.ts`](permission.ts) and `permission-check.sql`, with the same installed Realm role reader as
session checks. There is no parallel formula or additional evaluator principal type.

The port point-reads the account itself and denies suspended, fenced, pending, missing and tombstoned accounts,
as well as organization identities. It does not apply a credential authentication floor. A private WeakMap
binds that account evidence to the exact actor while the check runs, including nested checks through the main
Access from eligibility callbacks. Copies cannot borrow evidence; it is removed when the call finishes.
The actor is never returned or exported, and its impossible client id matches no command attempt basis.

Each call evaluates at its own current send time, never the post's or effect's earlier T. A grant revoked
before the call stops delivery. The effect's DBOS step records that outcome, so retry after success does not
re-evaluate. Inbox listing still rechecks every notice with the recipient's real bearer and scopes before
showing it; a scoped client therefore sees no extra content.

### Account standing check cost

- Touches: one account-state point read, the evaluator's existing bounded time, inverse and matching
  membership-role preparation reads, and one run of `permission-check.sql` for the resource or page on its
  target route. No assignment read runs. Public eligibility retains its owning domain's bounded reads.
- Bound: constant statements per check, O(log N) blocks for fixed admitted membership and target bounds,
  with N the grants, accounts and resources. Mention delivery calls it at most ten times per post.
- Growth check: [`test/access/growth-account-standing-check.test.ts`](../../test/access/growth-account-standing-check.test.ts) grows grants, accounts and resources at
  three scales and checks constant statements and logarithmic blocks under the series rule for resources
  and route pages, including denials and inactive accounts.

## Read decisions

`prepareReadDecisions(access, { actor, actions: ReadonlySet<string>, context })` resolves the optional
`Access.prepareReadDecisions` port through `accessRoot`. Prepare once outside the page's snapshot for
1–64 catalogue actions. The frozen handle exposes only
`decide(client, { action, resourceType, ids, eligibility? }, time?)`, returning a frozen id-keyed record
of frozen `{ allowed, explicit }` decisions. It confers no command capability or proof.

Call `decide` inside the caller's REPEATABLE READ transaction, for 1–200 distinct routable UUIDs of one
resource type across routes in the same database. UUIDs encode routes, not resource types: the owning
reader supplies the homogeneous type and ids; structural mixed-type inputs are refused. Invalid actions,
empty, oversized, duplicate or malformed ids and invalid type declarations raise `RangeError` before I/O.
The trusted owner `eligibility(client, ids, at)` returns an id-keyed boolean record using rows already
read at that snapshot (zero statements) or one statement. It never comes from request input. Access
passes the formula's authoritative snapshot T to it. Only a catalogue action admitting anonymous
readers can use this floor. Explicit decisions always exclude the floor and resource grant roles.

One handle serves all prepared actions and batches until min(request deadline, preparation + 1 s),
using the unchanged evidence deadline policy and the verified identity lifetime. Callers do no waiting
between preparing and deciding; on retry they prepare afresh. Expiry or any failing dependency throws
Access unavailability (503 at the edge), with no partial result. Every decide probes current grant,
denial and delegation keys in that snapshot; preparation never captures resource grants. Global
governance reach is included without writing use records. Commands keep `resourceAuthorizationPage`.

Grant expiry and new denial intervals can change a read at authoritative T while the home epoch,
partition position, and resource security revision stay fixed. A retained proof needs a complete time
bound or a fresh decision over the exact grant and denial candidates at the final snapshot's T.
[Native interval contract](../../test/access/subject-read-interval-currentness.test.ts).

For ordered Collection preparation, [the reader cut](collection-reader-cut.ts) observes the original
verified bearer and the [ordinary private Subject policy](private-subject-reader.ts). One repeatable
read checks the viewer and their complete inverse. An empty inverse requires no role reader. A
Realm-only inverse requires the installed native [Community batch](../community/membership-role-batch.sql)
on that pool. [Access](collection-reader-roles.ts) compares the sorted role proofs, retaining the
positive interval or the next gap end. The negative lower bound advances with observation time.
Every active member joins the account in the [`subject:read` denial frontier](resource-denial-frontier.ts).
Bind its versions and next start or end even when the recipient version stays fixed. Only null means
no scheduled change. Keep the credential lifetime local to the request.

The same actor and request source must supply a live opening cut. At both advance and proof,
[native disclosure](../semantic/private-subject-query.ts) matches the inverse and role evidence again in
the statement deciding both endpoints, including excluded originals. A join followed by a leave can
otherwise hide an omission between equal cuts. Require nondecreasing native times, matching digests
across turns and both cuts live through delivery. Missing evidence, other group kinds and policies
requiring positive grant evidence cannot use this path.

### Read decisions: prepare

- Touches: actor/principal inverse entries (at most 1,000 per identity), at most one principal assignment,
  all admitted organization role proofs in one statement, and at most one trusted batched Realm reader
  call (`realmRoleReader.batch`), installed by the native kernel Realm adapter. A custom Realm adapter
  without that batch reader is unavailable for these reads.
- Bound: **E ≤ 6 statements**, a constant for the whole action set. The implementation uses one time
  statement, at most one inverse, one assignment, one organization batch and one Realm batch (at most 5).
  Rows O(J), J ≤ 2,000 admitted pairs; blocks O(J log N), logarithmic in stored ACL/history at fixed J.

### Read decisions: decide

- Touches: exact grant, role-grant and denial keys for the ids and prepared identities/role proofs;
  the owner's eligibility rows. Resource probes run only in `permission-check.sql`.
- Bound: **at most 2 statements**, a constant: one formula plus zero or one eligibility statement.
  Rows O(ids × prepared keys) probes and O(ids) results; blocks logarithmic per probe.
- Growth check: [`test/access/growth-read-decisions.test.ts`](../../test/access/growth-read-decisions.test.ts).

## Time, capacity and retries

Access failures caused by time or capacity are unavailability, never a denial.
`AccessUnavailableError` carries `deadline`, `overloaded`, or `contention` through
request preparation, authentication, and authorization. The shared classifier
recognizes an elapsed request deadline, pool connection timeouts, SQLSTATE classes
08 and 53, query cancellation (57014), server shutdown/unavailability (57P01–57P03),
and exhausted serialization/deadlock attempts (40001 and 40P01). Classification
inspects only the failure and deadline, takes O(1), and reads no rows.

HTTP maps these reasons to retryable 503 `deadline_exceeded`, `overloaded`, and
`transaction_retry_exhausted`; the latter two include `Retry-After: 1`. Commands
report `effect_status: not_applied`. Missing tables, missing rows, unresolved
accounts, and other unclassified failures retain their existing denial behavior.
The kernel's configurable request deadline defaults to 2000 ms, shared with the
standalone command default. Test kernels use 30000 ms.

Prepared permission, operator, and durable identity evidence expires at the earlier of
the caller's deadline and one second of real time after preparation: min(caller deadline, real time + 1 s).
Callers prepare evidence immediately before the transaction that applies it and never wait between preparing and
applying it: no freshness or projection wait, lock wait, sleep or retry back-off. A caller that must wait does so
first and prepares afterwards; a retry prepares afresh. Evidence that elapses before it is applied answers 503
without effects. Binding checks verify identity and provenance. Elapsed time is checked separately and raises
unavailability. The final SQL continues to check evidence validity at the authoritative
command time. The database deadline uses the remaining budget when its clock was
observed, so later preparation does not subtract elapsed time twice.
