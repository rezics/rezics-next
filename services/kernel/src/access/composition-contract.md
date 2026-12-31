# Compose Access and declare native work

Start with the [action declarations](action-declarations.ts) and the [native work ledger](work.ts). Declare the
owner of every input, including independent calls made before or after a command.

## Who supplies each decision

Authentication failure vocabulary has one constructor in [`contract/authentication.ts`](contract/authentication.ts). Request's
[`request/authentication-error.ts`](../request/authentication-error.ts) and [`request/access.ts`](../request/access.ts), Access's [`check.ts`](check.ts) and the contract barrel re-export that identity.
The HTTP mapper and the platform use the same constructor for the 400 and 401 challenge mappings.
Importing the failure type must not load the native evaluator.

[`adapters/collection-rule-authority.ts`](adapters/collection-rule-authority.ts) supplies Library's existing `CollectionRuleAuthorityCapability.readAccount`
from Access's bounded `readAccountCommandState` producer. It keeps the original transaction, route, account key,
bigint authentication floor and missing-row result, using the current command's Access work ledger when present.
Library retains the decision about current authority.

The account-state query consumes one keyed point plus its command-dispatch point (two points total), returns two row
units, and charges the measured input/result bytes (156 for a present account, 70 for absence).

[Policy core](../../../../packages/access/src/index.ts) owns the catalogue, closed-operand `decide`,
bounded explanations, conformance and residuals. Kernel owns facts, completeness, proof, time, floors,
fences, admission, audit and execution. A decision alone does not authorize exposure.

[Copy](contract/copy-account.ts) uses [account-state and share checks](adapters/copy-account.ts)
with finite bounds. Check the authentication floor before returning private state or a receipt. Preserve
the original error, Access instance, pool, actor, authoritative time and deadline.

Collection directory, list, order-bounds and current reads consume Library `AuthorizationCapability.specializeCollectionList` and the Access-funded `collectionAuthorizationPreparation` bound. Access adapters keep `specializePolicy`, residual lowering, native permission SQL and the inverse membership limit; Library does not import private policy-core/filter or reconstruct permission statements. Wire shapes, independent deny operands and final authority before disclosure stay the same. Collection authorization memberships, residual operands and action names live in the Access contract literal leaf; adapters re-export them and do not evaluate membership-inverse at import.

Access owns the private Collection mutation concealment rule. Library applies it to the current Collection anchor during authorization admission, before receipt lookup; a non-curator receives the same `not_found` as an unknown private Collection while current account, action and grant checks remain authoritative.

[Accounts](../../../../docs/capabilities/accounts/README.md) owns product identity, delegation, consent and preferences;
[Deletion](../../../../docs/capabilities/accounts/deletion.md) owns erasure/restore policy;
[Auth](../../../auth/configuration.md#ordinary-native-host-assembly) owns trusted composition.
`createNativeAccountBindings` returns `accountOperations` and `accountManagementReads` through
[`auth-host-management.ts`](auth-host-management.ts), sharing workflow approval authority and the caller-owned pool.

Resource-role identifier helpers are functions so circular Access composition can resolve during module load.

Zone resource command and read operations consume Access through the public producer [`zone-resource-adapter.ts`](zone-resource-adapter.ts). Composition binds that producer onto the Zone-owned Access port; Zone does not import command-admission, parent-creation, resource-authorization, resource-initialization, account-data or account-viewer-actions for this operation. Parent locks, History enrollment and participant cleanup stay in Zone owner commands.

## Domain composition

Native erasure completion acknowledges the coordinator through a required Access adapter port composed
with the real `acknowledgeErasure` command. Normal startup and the isolated native preload use the same composition;
local Access completion remains distinct from pending shared-history custody. Live-copy discovery binds the same
Work execution contract as server and worker on each client it opens; there is no process-global client.
`composeAccessApplication` also resolves Semantic `resolveIdentityAdapterRuntime`, so Agent source, technical
receiver and reversal ports are the same constructed native capabilities used for epoch binding, publication and
replay. IdentityEpochStoreError remains the single runtime class from Semantic `contract/identity-errors`.

[`contract/index.ts`](contract/index.ts) owns contribution attribution types/schemas; native helpers remain in
[`contribution-attribution.ts`](contribution-attribution.ts). Immutable authorship is separate from current presentation/command ownership.
Missing/pending/unavailable attribution is null; only authoritative tombstones supply id-free deletion labels.
Batches deduplicate at most 100 owners. Library's adapter supplies current account eligibility and initial/final
public account/attribution observations. Agent attribution confirms the exact Semantic relation through
`IdentitySemanticPort`; absent overlay stays null. Public identity imports neither private account data nor Semantic
recovery/maintenance. Bodies, revisions, SHA, licence and reference disclosure retain their owners.

[`contract/reading.ts`](contract/reading.ts) owns active/deleted/unknown reading identity observations. The native reading adapter
uses the caller's pool, route-first public projection and original optional deadline, returning explicit unavailable
for known native failures and throwing unexpected errors. Missing rows are unknown; failures are never empty
success or deletion. [`composition/content.ts`](../composition/content.ts) adapts these producer contracts to Content reading applications for
normal server/worker/preload construction. It adds no lookup, cache or authority. Media uses the same bounded
observation to distinguish an expired producer read from complete empty evidence; HTTP mapping remains in Content's
existing transport boundary. Existing Account, grant and contribution policies and native cost bounds remain.

Access contracts own vocabulary/bounds; core owns pure authorization, original-work and Kind-audience
rules; application owns use cases over Access ports. Native adapters implement them through public producer entries.
[`composition/access.ts`](../composition/access.ts) binds the application, `AgentIdentityMaintenancePort`
and `AccountDiscoverySemanticPort` for ordinary createKernel, server, worker and native preload.
Unbinding Access clears all three. The existing identity port supplies reciprocal agent links.
The [Semantic discovery adapter](../semantic/adapters/account-discovery.ts) supplies identity mappings,
Subject summaries and Source maintenance. Search receives Access reads and
redrive through [Search composition](../composition/search-native.ts).

Agent synchronization, verification, retained technical Source, recovery, publication and reversal consume
`AgentIdentityMaintenancePort` from [`adapters/bind.ts`](adapters/bind.ts). Its Semantic producer is [`semantic/adapters/agent-identity-maintenance.ts`](../semantic/adapters/agent-identity-maintenance.ts).
Access imports neither Semantic maintenance/terminal behavior nor private SQL. The producer owns accepted-binding
and retained-reference SQL, published-scope reads and their exact declarations. It validates the original opaque
accepted binding, never substitutes active admission. Terminal commands retain original fencing, bounded drain,
release and recovery. Pool, authority, deadline, native receipt, work vector and original-home custody pass to the
existing producers. Cross-domain declarations are requested only during the admitted operation. Source/Core/owner
prices and technical fallback remain unchanged; pure schedule/error vocabulary lives in Semantic contract leaves.

Contract, core and application load no downstream behavior. Existing application ports keep their owners;
public identity stays nullable until the anchored Account proves deletion.

[`adapters/account-statements.ts`](adapters/account-statements.ts) is the Access-owned account-read and account-share SQL descriptor for Library progress planning. Account row work stays on Access's native work port; Library charges statement text and original binds. Existing account, grant and unavailability policies remain.

## Fixed Global viewer-action bindings

Mounted resource-authority metadata may declare `x-authority-resource-id` only as the canonical
`PLATFORM_RESOURCE.id` (`00000000-0000-8000-8000-000000000000`), with exactly
`x-authority-resource-types: ['semantic.context']` and no `x-account-authority` override. An omitted
`x-authority-anchor` retains the existing resource default; `own-account` is incompatible. Other IDs,
missing authority types and other type combinations fail constructor compilation. This is the actual
fixed Global Context, not a new resource type or permission floor.

The existing `exposure.open`, `exposure.close` and `realm.approve_claim` operations publish this declaration. Compilation retains
it as `ViewerActionBinding.fixedResourceId`. Native viewer actions discard inapplicable bindings before
preparation and gate/candidate work, and restrict mixed-batch action decisions and operation entries to
the matching native reference. All existing resource existence/privacy, current T, scopes, principal,
floor, explicit grants and denials still apply.

For a gated operation with a fixed Global authority binding, OpenAPI and admitted-group discovery apply the exact
current Global action decision after exposure admission and client scope checks. Multiple eligible operations using
the same Global action share one decision per discovery request.

Consumers obtain both the type and fixed ID from the genuine mounted declaration, then request the existing
`viewerActions` batch for that exact reference. Only an exact action and operation pair offers the control.
Neither discovery/admission nor a configuration management read grants mutation authority; viewer actions
also convey no current exposure state. Actual state must come from the sole native management read.

The default Context viewer reader is deliberately limited to Global. `fixedGlobalViewerResource` accepts
Semantic's canonical `globalContextAnchor`; on the existing native checkout it validates actual existence
with the same opaque `AuthoritativeTime` used by the viewer action decisions. The optional fourth `read`
argument carries that token without changing three-argument owner readers. Missing/expired time fails before
IO; missing Global and all other Contexts are absent. Native errors retain the existing typed unavailable
response. The viewer request releases its time only after preparation, owner reads and final authorization
finish. The default never replaces a trusted supplied full `semantic.context` reader, and other duplicate
registrations still fail. Existence supplies ordinary Context read eligibility, never mutation authority.

The native fixed-binding fixture supplies a trusted Context reader through `viewerActionResources` so it can
attest a real non-Global Context using Semantic's `editorialContextAnchor(id)` and the same live viewer time.
Only `ContextNotFoundError` means absence; other Source failures propagate. This fixture composition leaves
the production Global-only default and the missing/private resource outcomes unchanged.

## Native work admission

Static producer bounds replace runtime pricing: use full-key indexed seeks, bounded temporal intervals,
LIMIT/page/fanout caps and composed finite whole-call ceilings. Missing runtime-price metadata is not an
authorization prerequisite. Pre-I/O quotes, prepaid/no-refill ledgers and per-profile runtime-price dispatch are
not adopted admission requirements. This does not relax permissions, isolation, native identity/proofs,
replay/deadlines, store entry or bounded progress. [History/Work](../history/README.md) owns execution.

`access/work.ts` retains optional accounting metadata with dimensions
`{keys, points, witnesses, rows, bytes, emptySeeks}`. Its existing capture/reservation APIs are implementation
instrumentation. Metered adapters refuse undeclared work. Treat a missing foreign declaration as an
unmeasured cost and continue to require every native check. Output size cannot establish a bound on the
physical work required to examine row versions.

Prepare native facts on released connections before acquiring the target client. Use the same live opaque
`AuthoritativeTime` for preparation and final authorization, within the original evidence TTL and request deadline.
Each bounded target/batch runs the ordinary installed final formula; no prepared allowed boolean substitutes for
current grants, client/principal operands, assignment, resource denial, account floor or fence. Rejected candidates,
failed/repeated operations, pool waits, transaction controls and failure rollback belong in the whole-call ceiling.
Borrowed-client checks require their genuine prepared window; no foreign preparation runs under its checkout.

### Retained Kind audience contract

Collection presentation uses mixed defaults or an explicit owner-selected Type. It does not invoke
`Access.kindAudience` or wait for audience capture, raw input, Type evidence or currentness. The optional
`kind-audience.ts` ABI and native adapters remain available to shared callers and retained-data controls; they
supply no ordinary permission or replacement actor. Bearer authentication, account fencing, member disclosure
and explicit Type/catalogue publication keep their own contracts.

Native account variants reuse `account-viewer-actions.sql` and `readNativeAccountStates`: full-key UUID,
kind/state, fence, current operator and positive authentication floor. `prepareAccountAuthority` supports the
closed `account:read`, `account:update`, `account:manage` window; final calls reread current actor/operator and
targets and execute ordinary/explicit formulas at the same live T, including scope/principal and verification-kind
restrictions. Unsupported action windows remain unavailable before I/O.

`createAccountPublicEligibility` supplies only the existing active/unfenced public-account floor. An independent
grant still uses the ordinary formula. `accountStandingCheck` observes a fresh anchor and owns/releases its native
read time. Native bearer refresh preserves its original pool, deadline, wall-clock expiry, floor and fence; no
partial identity or second resolver is minted. External ES256/JWKS and full approval-restoration cost declarations
remain unmeasured dependencies, not free work or new authentication prerequisites.

Ordinary Global gate checks retain the exact `gate:<group>`/`gate:any` formula and mounted operation scope.
[Grant-only groups](gates/README.md#admission) require the direct Global account grant for admission.
Native opening reads preserve partition handoff in the same repeatable-read snapshot. Moved-target fetch uses the
observed bounded length; no unbounded node text is selected as permission evidence. Catalogue/declaration and
exposure combining facts enter through the public pure package, while Kernel retains partition, time, permission
and audit effects. Exposure advice never becomes configuration or Source authority.

### Native declaration proof

Static declarations live at the owning SQL call site. Whole-call bounds include implicit pool waits and
explicit borrowed checkouts, rather than treating a bounded result as the complete cost. Closed projections contain UUIDs, enums, booleans and finite PostgreSQL
timestamp/range text, never native content bodies. Byte bounds use those shapes plus the actual serialized input;
completed projection bytes are measured directly. Witness work is zero: Access does not produce Source witnesses.

- `account-viewer-actions.sql`: N full keys, N unique account candidates plus N generated input rows, at most
  N output rows, N point seeks plus the statement point. UUIDs are at most 36 ASCII bytes, positive PostgreSQL
  bigint text at most 19, and kind/state are schema-closed enums. Missing rows retain the entire 2N plan charge.
- `account-edit-profile-read.sql` (`account-profile`): one full-key active unfenced account, one seek plus the
  statement point, at most one output row. Closed private fields, never stored avatar URLs. Missing rows retain
  the candidate charge.
- `gates/opening-read.sql`: one scalar time row and one exact group/time nonoverlapping opening candidate;
  two plan rows and one key seek plus the statement point. Opening output is a boolean and timestamp.
- `gates/opening-partition-read.sql`: one partition primary-key candidate, one seek plus the statement point;
  its output is a schema-closed state and an int4 byte length. A missing partition retains the candidate charge.
- `gates/opening-moved-target-read.sql`: one partition primary-key candidate and seek plus the statement point,
  only after the preceding length observation in the same repeatable-read snapshot. SQL enforces that length;
  the declared JSON projection covers six encoded bytes per observed source byte plus its fixed object envelope.
  Arbitrary handoff text has no invented fixed maximum, and never supplies permission evidence.
- Transaction control: one statement point, no data rows; its receipt contains only the control declaration and
  void result, never transport metadata. Failed control retains its entire admitted declaration.
- `permission-time.sql`: one scalar row and its two timestamp projections.
- `permission-assignment.sql`: one primary-key assignment and one full-key account, at most two native rows.
- `permission-inverse.sql`: one canonical coverage point and two account/kind ranges per admitted human.
  Their combined cardinality is `MEMBERSHIP_LIMIT` from the existing serialized native reservation writer
  (`membership-inverse-20261025093747-reserve.sql`); incomplete coverage still denies. This is charged once per
  shared window, never estimated from returned memberships. This entire bound belongs to the whole call.
- `permission-membership.sql`: one organization account and current/next temporal seeks for each of two roles,
  at most five native candidates per organization/member pair. Both positive and negative roles are charged.
- Candidate and final formula SQL: keys are the supplied roles plus two identity/active-account keys per resolved
  account. Targets are the exact page/batch plus optional Global. Branches are ordinary plus requested explicit
  and public projections. Each key/target/branch has an action-grant seek, each configured resource-role grant
  seek, and denial work for the three closed reasons (`resource`, `suspension`, `realm_ban`). The native temporal
  keys' `WITHOUT OVERLAPS` constraints and last-range `LIMIT 1` seeks bound each candidate/reason. The declaration
  also charges finite generated key/target/probe/decision work. Final assignment and live deadline evidence
  reach the typed policy projection; its 38 primitive fields are included in byte reservations. No target grant,
  current denial or final scope decision is reused from preparation.

Native cost/growth evidence remains separate from these declarations. Publishing a bound proves no native
execution, cold-load or shared-suite pass; missing foreign operands remain explicitly unmeasured.

Access owns account state and lifecycle, bearer identity evidence, resource permission evaluation, grants, principal assignments and creation authority.

Every access event type has a schema in `events.ts`, and the catalogue test proves it with real data.

## Registries

Command admission, the approval identity bridge, the durable identity bridge, platform gate checks and resource roles are registered on one Access object. Every lookup goes through `accessRoot`. `deriveAccess` therefore keeps the root's registration, through any number of further derived adapters. Copying methods onto a new object does not: that object is its own root and has no registration. `deriveAccess` also copies the installed prepare/authorize page, explicit and Kind-audience ports onto the adapter so parent page authorization still reaches the root evaluator.

A command whose Access has no command admission is refused. A missing approval or durable identity bridge refuses the identity. A missing platform gate check denies the gate. A missing resource-role catalogue leaves the type unresolved. `createAccess` installs each registration, so an Access from that factory keeps admission, both identity bridges, platform gate checks and resource roles.

Installing command admission or either identity bridge on a derived Access is refused. Resource-role installation is stored on the root, so a derived Access reads that same catalogue.

Each use is one WeakMap read plus the derivation walk to the root.

## Internal actions

`createAccess` adds the fixed `INTERNAL_ACTIONS` catalogue to mounted route declarations in every composition,
including the default kernel and native workflows. These actions have no default mounted route:

| Action | Access checks |
| --- | --- |
| `gate:any` | `gates/admission.ts` and `gates/visibility.ts` check ordinary Global exposure. `grant-command.ts` checks gate delegation authority. |
| `gate:account_authenticator` | `authenticator-access.ts` checks the direct Global account grant for factor management. |
| `gate:device_authorization` | Library checks the direct Global account grant in the native Account binding. [Personal hosts](../../../auth/device-authorization.md#personal-agents) have a separate client and a live human account check. |
| `gate:vault` | `gates/vault-admission.ts` checks the direct Global account grant for hosted Sync. |
| `gate:realm_discussion_classification` and `gate:realm_book_labels` | [Account administration](management-contract.md#platform-administration) checks each direct Global product grant independently. The Website client receives the mounted operation scopes separately. |
| `gate:economy` and `gate:platform_agent` | [Account administration](management-contract.md#platform-administration) reviews and revokes these independent Global grants even when the optional provider is absent. |
| `gate:interactive_post_read`, `gate:interactive_post_run`, `gate:interactive_post_author`, `gate:interactive_post_review` | [Interactive Post access](gates/README.md#interactive-posts) requires direct Global grants for the viewer and any distinct principal. The recipient's standing check uses the reading action for notifications. |
| `account:manage` | `agent-verification.ts` checks non-self status, request, withdrawal and release; `index.ts` checks the credential floor bridge; `workflow-approvals.ts` checks credentials, automation and operator changes; `lifecycle.ts` checks automated rename/deletion; `session-revocation.ts` checks own session revocation; `committed-deletion-work.ts` and `operator-fence-work.ts` compose management checks. |
| `account:delete` | `lifecycle.ts` deletion and `workflow-approvals.ts` delete approval. Retains `replay: 'self-account-read'`. |
| `account:assign_reserved_handle` | `lifecycle.ts` reserved-handle assignment. |
| `organization:create` | `workflow-approvals.ts` organization creation approval. |
| `organization:membership` | `lifecycle.ts` membership changes and `workflow-approvals.ts` membership approval. |
| `client:manage` | `workflow-approvals.ts` client reduction approval. |
| `access:delegate` | `native-account-bindings.ts` configures `delegation-commands.ts` principal assignment checks. |
| `account:renew_cleanup` | `committed-continuations.ts` cleanup renewal. |

Composition is additive: an identical mounted declaration keeps its metadata. A conflicting anonymous, replay or
resource-type declaration throws an error naming the action. The default kernel validates this at startup even
though it builds Access lazily. Internal entries do not become HTTP routes or alter the mounted route catalogue.

Test compositions that construct declarations from scope names use the exported internal metadata, including
`account:delete`'s replay policy. The native account fixture passes the same complete declarations to Access and
the operator bindings so restoring an opening uses the same resource-role catalogue. Explicit caller declarations
remain subject to the production conflict check; fixture merging must not conceal a conflicting declaration.

Native Access journeys bind one dedicated receipt ring to each command pool before delegation or lifecycle
commands, reuse the same ring across composed pools, and run standing-fixture setup/reset through its lifecycle seam
so cleanup owns the resources started by a failed hook.

Registration grants no authority. Ordinary grants, account and principal evidence still apply, and a session's
consented client scopes must include the checked action. This catalogue neither registers clients nor widens their
scopes. Auth's trusted `registerClient` and `registerWebsiteClient` inputs own registered scopes; website registration
also enforces the supplied `siteActions` catalogue (`services/auth/src/website.ts`). A website composition deriving
those inputs only from mounted routes therefore cannot issue `account:manage` until its owning Auth composition
explicitly includes that scope. Auth's host creates a missing `login` client with empty scopes (`services/auth/src/host.ts`).
