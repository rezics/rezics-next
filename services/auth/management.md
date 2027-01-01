# Review changes to accounts and organizations

[Auth service](README.md) · [`account-management-read-transport`](src/account-management-read-transport.ts) · [`account-management-membership-transport`](src/account-management-membership-transport.ts) · [`organization-deletion-read-transport`](src/organization-deletion-read-transport.ts)

A management read can show a current target or explain why it cannot be selected. Bind each write to its own proof, immutable descriptor and operation key. See [approval order](effects.md#account-operation-ports-and-ordering) and [deletion custody](erasure.md).

## Authorize an account management request

Account management uses the separate native first-party client
`rezics-auth-account-management`, registered by the same trusted create-or-match
path. Its exact registration ceiling is `account:update`, `organization:membership`
and `account:manage`. `AUTH_MANAGEMENT_SCOPES` and `managementOperationProfile`
publish the selected live profiles: rename requests only `account:update`, membership
only `organization:membership`, and transfer/transfer acceptance only `account:manage`.
Native authentication materializes current consent; registration and navigation grant
no permissions. The fixed organization/delete client and ordinary login are unchanged.

`POST /account-management/profile` accepts only `{accountId}` selecting the current human. Trusted
`readRenameAccountProfile` binds Kernel [`access/account-profile-source.ts`](../kernel/src/access/account-profile-source.ts) to `readEditableAccountProfile`, with the
same permission formula as `GET /v1/accounts/{accountId}/profile`. Auth signs live proof; account/profile equality
alone never authorizes disclosure. The closed response is `{profile:{id,kind:'actor',handle:string|null}}`, including
handleless accounts. Failed bindings, authority or reads disclose no profile. Authentication, scope and native
account:update admission remain unchanged; request/proof/cache rules below cover both routes.

## Review and acknowledge a rename

Rename-page uses public `RENAME_PAGE_MAX_RESPONSE_BYTES`, apart from scope catalogues.
SessionProof permits opaque securityId1024; excess is unavailable. The bound counts syntax, two escaped IDs, nullable
ASCII handle64, a 43-character visit tag, exact client/scope, safe epoch/time,
up to three verified authentication methods and eight rename/account:update entries with UUID36 resource IDs and signed safe routes. Retained
actions force both ID copies to UUID36; the bound takes the larger case. Bytes precede fatal UTF-8/JSON parsing
within five seconds including body; common `/session` uses `AUTH_SECURITY_SCOPE_CONFIGURATION` separately.
Native proof revalidation and its three-second deadline remain.

Rename-page accepts `{}` on entry and `{visit}` for one follow-up. The ready viewer includes an opaque
visit tag scoped to this page and the [original authenticated session](private-reads.md#recent-security-activity).
An in-memory tag can only narrow the read. Reject a mismatch before loading the profile or advice. Never
save the tag with a pending command. Without the exact management profile it returns only management-auth-required plus
continuation. `readRenameAccountPage` composes private profile and `readManagedAuthActions`: matching rename
advice enables review, empty advice refuses, dependency loss is unavailable. Failed profile/proof/floor discloses no
identity or reason; action loss may retain an admitted profile. Both require same-issuer Origin, JSON, no query/bearer, revalidated human cookie proof and private/no-store. Stale review is allowed; approval
requires freshness. Cost: exact profile read, full-key current-account seek, bounded self action advice (one candidate,
before/final snapshots, one Access formula), eight closed source entries/matches; no inventory or availability lookup.

Rename and organization share [`account-operation-response-bounds.ts`](../../packages/auth-contract/src/account-operation-response-bounds.ts). Approval is
`{ reference, expiresAt }`: opaque ASCII base64url body + dot + MAC43, capped at 4,096 units by native unseal/execute.
Usable canonical ISO expiry is at most 27 ASCII units; JSON costs
`31 + 4096 + 27 = 4154` bytes. Success/replay is exactly `{ accountId }`, nonempty and at most 4,096 UTF-16
units: `16 + 6 × 4096 = 24592` bytes with worst-case escaping. Invalid output or mismatched rename
ID returns `{ error: "unavailable" }`/503, never invented not-applied. Browser custody binds organization
acknowledgement without new result fields.

Closed `{ error, effect_status: "not_applied" }` pairs: `account_operation_denied`/400,401,403,409,413,415,503;
`step_up_required`/401; organization `platform_closed`/403. Plus `{ error: "unavailable" }`/503.
Errors fit 69 bytes. Bytes are admitted before fatal UTF-8/JSON despite Content-Length.
Malformed output cannot acknowledge; refusal/session equality cannot settle prior unknown.

Each POST keeps five seconds through body, even for abort-ignoring I/O. Retirement sends no later command;
abort cannot undo effects. Native freshness, scope, gate, approval, preparation, uniqueness and CAS/replay stay
authoritative. Organization retries supported unavailable approval once; execution never automatically retries or
renews approval. Entry/session/approval/execution/final-session costs five calls, six with approval retry; deliberate
same-command retry costs four or five. Read Retry/restoration: one session read, zero commands. Acknowledgement
survives final-read failure; private results need current original caller/descriptor. Cleanup
preserves replacements. Rename keeps its live reference, expiry and `expectedHandle`.

Each review uses one session GET and one rename-page POST. Entering, returning or retrying a read sends no command.
A fresh submit costs up to five calls. Exact live-reference retry costs up to four, plus one for expiry renewal.
Acknowledgement, an uncertain execution or a supported conflict can trigger one visit-bound rename-page POST.
A matching current handle never proves which command set it.
Step-up return needs same-account review and confirmation, with zero commands.

## Bind approval to the command

[`apps/auth/src/management-operations.ts`](../../apps/auth/src/management-operations.ts) exports the closed `ManagementOperation`,
`loadManagementSession()`, `managementOperationProfile(kind)` and
`executeManagementOperation({ operationKey, operation, accountId })`. Here `accountId`
is the initiating human, not necessarily the managed subject. Both existing operation
routes accept this optional comparison field. When supplied, the host compares the
native fresh human's account, client and exact operation profile before obtaining an
Access token through `accessTokenForProof`; no browser proof or bearer is accepted.
Existing native approval resolution and workflow authorization still decide authority.
Transfer acceptance is approve-only: `{ reference, expiresAt }` acknowledges destination approval alone.
Transfer replies use the public account-operation approval/error bounds and exact native `{ accountId }`
execution projection. Access [`workflow-approvals.ts`](../kernel/src/access/workflow-approvals.ts) seals the opaque reference and emits `Date.toISOString()`;
[`workflows.ts`](src/workflows.ts) transfer success/replay returns only the original subject ID. Pending, expired, extra-field and wrong-
subject results are incompatible; after workflow entry they answer 503 `{ error: "account_operation_unavailable" }`
without a `not_applied` guarantee. Workflow exceptions also remain uncertain because publication or final disclosure
may already have occurred. Fresh-human proof, descriptor resolution, both approvals, preparations, original tuple/
version comparisons, CAS, fences and replay are unchanged. Unrelated operation outputs retain compatibility.

Approval bytes: empty `{ reference: "", expiresAt: "" }` JSON skeleton plus `6 × 4096 + 27` (worst UTF-16 JSON
escaping and ISO extended-year expiry). Execution bytes: empty `{ accountId: "" }` skeleton plus UUID36. Errors:
max of fixed `{ error, effect_status: "not_applied" }` for `account_operation_denied` (400/401/403/409/413/415/503),
`step_up_required` (401), `platform_closed` (403), and the fixed uncertain envelope above. Only matching closed
status/error pairs classify pre-effect refusal. Source acknowledgement and separately authorized current relation
observation are distinct; acceptance cannot establish source execution. Each browser command retains its own five-
second headers/body lifetime; session/advice/readback retain independent read lifetimes. Finite parsing adds zero
native calls.

Page owners supply the forms for `/account/rename`, `/organizations/members` and
`/operators/transfer`; the Auth page server and production triggers dispatch these
paths. On explicit submit, retain one immutable key and descriptor. If step-up is
needed, `storePendingManagementOperationStepUp(input)` and
`managementOperationStepUpUrl(operation.kind)` save and select the exact continuation.
Password/passkey login checks the returned native human and profile, rechecks the
saved body/key, and returns only to that kind's fixed route. Return does not approve
or execute. The page reads `pendingManagementOperationStepUpState()`, restores the
descriptor and key, resets its confirmation, and calls `executeManagementOperation`
only on a second explicit submit. It must reject a mismatched continuation using
`pendingManagementOperationMatches`, and clear it only on completion or explicit
cancellation. Awaiting, substituted or malformed continuations cannot execute.
Stale sessions require another step-up; approval expiry and current native checks
still apply. An unknown execution result is not final workflow/readback evidence.

## Review an operator transfer

`POST /account-management/operators/transfer-review` accepts exactly `{ kind: "readiness" }`,
`{ kind: "source", subjectAccountId }` or `{ kind: "destination", request }`. Ordinary sessions get only transfer-profile advice. Source uses `readOperatorTransferState` for exact tuple/version and action advice.
Destination checks transfer-acceptance's `account:manage` action/resource, treating the source tuple as file
data without reading its private relation. Zero approvals, execution, receipt lookups or command locks.

Readiness checks one session/profile proof. Selected review obtains a server-only Access token, authenticates once
and rechecks that human/profile after I/O within ten seconds. Source uses two bounded snapshots
(subject/operator homes/accounts, slot/version, actor floor/assignment), one released preparation and final action
check. Destination uses two actor/destination snapshots (homes/accounts, actor floor, at most one principal/assignment),
one released preparation and final check. No lists, fanout, writes, pool preflight or publication.

`private, no-store` replies publish `@rezics/auth-contract` operator-page bounds: routed lowercase UUID36
and canonical bigint decimal `0..9223372036854775807`, kept as strings.
Provenance: Kernel [`operator-transfer-page-source.ts`](../kernel/src/access/operator-transfer-page-source.ts), [`management-source.ts`](../kernel/src/access/management-source.ts), [`management-source-operator.sql`](../kernel/src/access/management-source-operator.sql)
(`operator_relation_version::text`), and `access.account.operator_relation_version bigint`. Source's empty-field JSON adds `3 × 36 + 19`; destination adds 36. Fixed viewers/continuation, stages, action flags and syntax are counted;
variable alphabets need no escaping. Errors: max(refused/refused, ready/unavailable).
Port validates before serialization; invalid IDs/versions, extra fields or wrong selections become unavailable. Opening shares fields. Browser limits bytes before decoding/parsing in five seconds; zero added native calls.

## Read the exact operator relationship

`POST /account-management/operators/relation` is the private native source for the
existing transfer page. Its exact JSON body is `{ subjectAccountId: string }`;
success contains only `{ previous: { operatorAccountId, subjectAccountId,
reservationId }, expectedVersion: string }`. The reservation, operator and decimal
version come from the current native Account and nonterminal operator slot. Public
profiles and caller tuples never supply this evidence. No accounts are enumerated.
The source releases its first snapshot before Access prepares foreign authority,
then rechecks the exact source tuple/version and ordinary `account:manage` on the
actual operator in a final snapshot at the same native T. It also checks current
actor/floor, principal assignment, lifecycle and partition availability. Scope alone
does not authorize disclosure.

The default host mounts this read through the optional
`AccountOperationAccess.readOperatorTransferState` binding, or the independent
`AuthHostOptions.accountManagementReads` port. Ordinary composition supplies
`bindings.accountManagementReads` and `bindings.accountOperations` from
`createNativeAccountBindings`; both use the same native relation reader.
Existing callers may omit the additive binding; the endpoint then answers 503
`account_management_read_unavailable`, never an empty successful result. The host
retains its management-client registration. It uses the real fresh-human proof and
exact transfer profile, obtains the Access bearer through `accessTokenForProof`,
and revalidates that same Auth session/account/floor/consent after the source read.
Tokens remain inside the trusted proof scope. The route requires POST, current
Origin, JSON, no query or bearer header, and the existing CSRF boundary. Responses
are `private, no-store`. Closed failures use 400 (shape/transport), 401 (session or
`step_up_required`), 403 (refusal or missing relation), 409 (changed source),
413 (bounded body), or 503 (unavailable source/binding). Refusals disclose no tuple.
The result supplies current readback only: destination acceptance and source
approval/execute keep their original immutable descriptor, operation key and
explicit confirmation requirements.

## Membership response receiving

The closed native roster projection and selected-member projection publish separate fixed
UTF-8 maxima through `membershipResponseBytes`: 97,089 and 200 bytes. Roster is
`4,929 + 6 × (1,024 + 20 × (256 + 256) + 4,096)`: JSON punctuation, keys, longest
closed role/action/readiness and identity kind spellings, UUID organization/row/disclosed
identity fields (36 ASCII bytes each), opaque native viewer proof (1,024 UTF-16 units),
nullable labels and cursor. Selected is the longest present membership with three ASCII
UUIDs and role `member`; null is shorter. Native viewer identity is not newly UUID-qualified;
the browser retains its existing UUID selection restriction. Invalid or excess dependency
output returns unavailable, without truncation, fabricated absence or new action advice.
Membership command approval is a separate closed `{ reference, expiresAt }` response:
`JSON.stringify({ reference: '', expiresAt: '' }).length + 6 × (4,096 + 27)` bytes.
Native locator references retain their supported ASCII spelling (including sealed references),
and canonical ISO dates permit extended years. Execution is closed `{ accountId }`:
`JSON.stringify({ accountId: '' }).length + 6 × 4,096` bytes, preserving opaque native IDs.
Six bytes per UTF-16 unit cover JSON escaping, including temporal strings; browser selected
IDs retain their UUID restriction. Errors use the shared maximum of the two closed
`{ error: account_operation_denied | step_up_required, effect_status: not_applied }` variants.
Only the native transport's matching status/error/effect envelope proves a refusal. A generic
409 says nothing about last-holder protection. After membership workflow dispatch, an exception
returns unavailable without a not-applied claim because publication or inverse cleanup may have run.

Membership uses the shared account-operation POST lifetime and its own native projection,
with one five-second allowance through headers/body and bounded bytes before parsing. Timeout,
malformed output and wrong-member acknowledgement leave execution unknown; they never cancel native
work or retry it. This adds zero requests: fresh submit is session, selected preparation, approval,
execute (four), then selected observation, page session and page (three); exact retry omits approval
(three plus three). Read-only recovery remains at most four; sign-in/session then explicit review
keeps its existing cost. Native internal typed calls and authorization remain authoritative.

Native roster and selected deadlines remain eight and three seconds; exact fresh human
profile and current proof revalidation remain in their native owners. Browser receiving uses
one five-second allowance through preflight and body, with no timer reset or automatic retry.
This adds zero native calls or scans.

## Selected organization member command state

`POST /account-management/organizations/member` accepts only
`{ organizationId, memberAccountId }` and returns only
`{ organizationId, memberAccountId, membership: null | { role: 'owner' | 'member', reservationId: string } }`.
The selection is not authority. This private no-store read uses a current human
session with the exact management `organization:membership` profile, strict Origin
and JSON/CSRF checks, and the native membership mutation formula on that exact
organization. It neither requests `account:read` nor changes the generic management
list's separate `account:read`/`account:manage` privacy policy.

The closed native declaration lives in
[`services/kernel/src/access/management-membership-source.ts`](../kernel/src/access/management-membership-source.ts):
`readOrganizationMembershipCommandState({ pool, access, clock? }, actor, selection, { deadline })`.
`createManagementMembershipAccess` supplies the trusted Auth port
`readOrganizationMembershipCommandState({ human, organizationId, memberAccountId, deadline })`;
the default native bindings append it to `trustedAccess`, and the default Auth host
consumes it there. Auth's signer and native Access bind the live proof; an absent
port returns 503. The point returns the reservation actually installed by the current
native role transaction and verifies its exact member-side coordination provenance.
An incomplete or failed source is unavailable, never null membership. No holder
enumeration, private profile, operator reservation or synthetic version is returned.

Selected-member actions capture this current reservation before constructing their
immutable descriptor and operation key. Reauthentication requires another submit;
retries retain the descriptor/key, and native acknowledgement remains separate
from fresh selected-member readback. Existing native ownership, last-holder,
reservation and command CAS checks remain final authority.

## Personal account deletion review

`POST /account-management/deletion-page`: exact `{}`, issuer Origin/cookie, JSON, no query/bearer, private/no-store.
Human-targeted; ordinary sessions get authentication-required/session id without identity/preparation.
Step-up requires fresh review/confirmation. Only dispatch marks submitted; missing older markers imply submission,
never authority.

`createNativeAccountBindings` installs `readAccountDeletionAdvice` under the deletion profile:
`managedAuthWorkflowDescriptor('delete', human.account_id)` and `account:delete` preparation/formula,
independent of the action directory. Live human, lifecycle/fence/floor, actor/client/scopes, session, home and deadline
surround released preparation. Read transactions release connections during preparation, with no approval/command.
Authority changes retire controls; dependency failure allows review. Admitted profiles alone read exact-self email
with currentness.

Full-call ceiling: one `withFreshHuman`, five `accessTokenForProof` (three transport/two native), one native
`authenticate`, one read-time query, two two-account/home snapshots (four points), one Access preparation/formula
and one Auth user primary-key read. Finite caps; no scan/runtime price. Failures short-circuit. Native I/O/disclosure
share three seconds; browser reads five, without retry. Security inventories stay separate.

Deletion shares rename approval: exact `{reference,expiresAt}`, nonempty
sealed ASCII reference ≤4096 units and canonical ISO expiry ≤27 bytes. Validate before emission; browser requires
unexpired approval. Allowance: empty JSON skeleton plus `6×4096 + 27` bytes (legal reference escaping). Workflow
success/replay: original `{accountId}`, nonempty opaque id ≤4096 units: empty skeleton plus `6×4096` bytes.
Organization deletion retains this projection. Invalid results or post-dispatch exceptions emit `{error:unavailable}`/503, never false `not_applied`. Native resolution, freshness, preparations,
responsibilities, CAS, fences and erasure remain authoritative.

Error bound: larger closed JSON refusal: `{error:account_operation_denied,effect_status:not_applied}`
at 400,401,403,409,413,415,503 or `{error:step_up_required,effect_status:not_applied}`/401 (JSON string values).
Exact `{error:unavailable}`/503 fits too. Each POST has five seconds for headers/body; approval and explicit
execution recovery each retry unavailable once. Two POSTs normally, four maximum; identical execution body/key/reference. Timeout, transport loss and malformed
output never retry. Zero added native calls.

Advice/absence/sign-out cannot acknowledge execution. Uncertainty survives later refusal and
replacement; only original success resolves it, retaining generic completed history after private retirement.
Owned cleanup preserves replacements. Commit means tombstone committed; cleanup, adopted retention,
backups and external copies remain pending.

## Organization deletion review

`POST /account-management/organizations/deletion-review` accepts exactly `{ organizationId }`, with the issuer
Origin and existing JSON/CSRF bounds, no bearer or query. One private/no-store observation supplies the live
initiating human, readiness and any admitted organization identity. It replaces the page's separate session read.
The host consumes `readOrganizationDeletionPage` from the existing native deletion factory's trusted binding;
`readOrganizationForDeletion` remains exact-profile on both trusted and workflow bindings. Ordinary page readiness
is absent from workflow ports. Construction invokes no Auth callback or I/O.

An ordinary live human receives authentication-required with before/after actual Auth-session proof and only
their initiating ID, untrusted selected organization ID and explicit authentication continuation; target existence, labels, membership, permission and requirements stay unobserved.
Missing bindings and failed preparations stay unavailable. Exact-profile native denial never becomes step-up advice.
The continuation retains only human, target and operation key through the existing deletion step-up flow. Return
compares the exact human/target/key before explicit review, clears typed confirmation and requires explicit submission; no approval or command runs on return.

The exact-profile private producer reuses the native management account/role source and `readManagedAuthActions`
deletion ENTRY formula without the generic endpoint's `account:read` scope, public attribution or member inventory.
It compares identity, lifecycle, human floor, role and home epochs after released permission preparation. A changed
snapshot retires review; missing/inactive accounts return missing, unrelated organizations hidden and current
native refusals denied, without private identity. Only a ready result carries the allowlisted organization identity
and confirm action. Read advice grants nothing and cannot establish approval freshness or clear command requirements.

The whole page response, including Auth proof currentness before and after native I/O, has a three-second bound.
The exact branch costs two bounded two-account snapshots, two role points, the existing finite native management
ENTRY preparation/checks and constant Auth session checks. The ordinary branch performs only those Auth currentness
checks and profile classification; no target lookup, permission preparation, inventory, workflow or polling.
Approval and execution retain independent checks, exact original command/key and the pre-send uncertainty fence.
Readback never resolves an unknown execution. Committed deletion means cleanup pending, with adopted retention
exceptions and backups/external copies distinguished from complete erasure.

The only serialized bodies are the closed ready, authentication-required, signed-out, hidden, denied, missing, changed
and unavailable variants plus the fixed request-denied error. Their shared public UTF-8 ceiling is 30,946 bytes:
`JSON.stringify(readySkeleton).length + 6 × (1,024 + 4,096)`, where the skeleton includes a UUID36, 64-character
ASCII handle, every field name, quote and punctuation. The 1,024-unit human-ID ceiling is the existing
`securityResponseLimits.id` for opaque SessionProof identifiers; organization handles use the database's lowercase
ASCII 64-character check, and display names use the profile writer's 4,096 UTF-16-unit limit. `display_name` is
PostgreSQL `text` without a column limit, so native output outside the writer contract is unavailable, never
truncated or serialized. Nullable identity fields use `null` and do not add to the maximum. The HTTP reader enforces
this bound on actual streamed success and error bytes before parsing within its one five-second browser read lifetime;
the native producer keeps the existing three-second whole-call deadline.

Organization command acknowledgement is only the original native `{accountId}` result matching the selected
organization. The shared command response bounds are `JSON.stringify({reference:'',expiresAt:''}).length + 6×4096 + 27`
for approval, `JSON.stringify({accountId:''}).length + 6×4096` for execution, and the larger of the two closed refusal
JSON lengths for errors. Approval references remain opaque strings; the native approval owns their validity. Each
approval or execution POST has one five-second headers-and-body lifetime and retries only exact 503
`{error:'unavailable'}` once with the same body. A matching result means tombstone committed and cleanup pending; it
does not mean adopted retention, backups or external copies are erased. Current advice cannot acknowledge the command.
