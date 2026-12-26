# Record original parties and drain their data

[Auth service](README.md) · [`creation-party-context`](src/creation-party-context.ts) · [`workflow-request-parties`](src/workflow-request-parties.ts) · [`erasure-role-upgrade`](src/erasure-role-upgrade.ts) · [`erasure-coverage`](src/erasure-coverage.ts)

Record each party while the original approval and business inputs are available. Preserve those roles on replay. [Metadata rules](src/metadata-privacy-contract.md) explain what may be written or disclosed. [Erasure](erasure.md) owns terminal consumer evidence.

## Native creation parties

New registration stages bind the preselected account, normalized handle, original
request and source context before encrypting credentials. Automated creation uses
only the trusted optional `workflowPorts.readNativeCreationContext` runtime port;
`creation-party-context.ts` consumes the original producer types exported by
`@rezics/auth-contract`. Missing producer, historical provenance and
unavailable opening provenance produce distinct unavailable reasons. Approval
resolution remains the authorization boundary at its existing source timing.

`creation_context` stores the exact native projection, including original approval,
operation key/digest, command prefix and permission target. Independent indexed
actor, human, principal, target-client and source-client columns preserve its roles.
`erasure_native_operator_id` records the source operator relation independently of
`erasure_operator_id`, which continues to identify the creation's target operator.
Existing creator, initiator and delegate attribution still comes from `nativeActors`
and `copyActors`; it is not reconstructed from the new projection. Client-owner
snapshots come from locked native client rows. No contact writer, ordinary session,
permission or client expansion is introduced.

Public human self-registration has a native preselected subject and credential
binding but no authenticated approval actor, opening human/operator, delegated
principal or producer client. Those approval roles are inapplicable and null.
A separate source version distinguishes this from historical missing provenance.
The new request binding participates in AES-GCM AAD and the credential HMAC. Old
AAD remains unchanged; old rows are never decrypted or backfilled to discover roles
and cannot receive new encrypted credentials or native provisioning receipts.

Provisioning locks the exact stage before writing either credential model. Its
receipt copies all source roles and scope from that same row in the credential
transaction, for both password and credentialless automation. Native triggers
reject immutable-source drift and admit every known role/client through existing
erasure fences. The historical generic provisioning adapter with no native stage
remains explicitly unknown, without a fabricated native source or complete role
claim. Unknown old custody stays pending. Attribution never certifies consumer
retirement; original release, activation, reservation and provisioning identities
and deadlines remain authoritative.

## Validate an approved workflow request

The [Access source](../kernel/src/access/creation-contract.md#native-creation-attribution) supplies the
original authority. A missing producer or unavailable provenance returns 503. A mismatched binding
returns 403. Nonempty identifiers and action targets fit 1,024 UTF-8 bytes without NUL. Approval
and command keys fit 4,096 bytes. The operation key fits 128 bytes for automation or 1,024 bytes
for other workflows. The operation digest has 64 lowercase hexadecimal characters. Automation
requires `account:manage` on the selected operator. Only client reduction binds a target client.

Native workflow requests resolve the complete original creation request before checking
out the copy writer's SDK transaction. `workflow-request-parties.ts` uses the shared
`creation-party-context.ts` `readApprovedCreationContext` helper and the exact
`@rezics/auth-contract` `NativeCreationContextRequest` and `NativeCreationContextResult`
through the native `readNativeCreationContext({ approvalReference, operationKey, operation })`
function. The original resolver checks the full operation, digest and key with its unchanged
current-T formula. Auth compares the available result's original reference, key, digest,
command prefix, operation kind and target client against that request and its resolved
approval binding. Historical, opening or absent provenance remains unavailable; neither
caller JSON nor an actor-only callback supplies it.

Only the frozen literal attribution is staged for the transaction: `actorAccountId`,
`actingHumanId`, `operatorAccountId`, `principalAccountId`, authenticated `sourceClientId`,
the original approval/key/digest/command binding and the native operation projection.
Actor and human are independent; the source client is separate from the operation's
target client. Explicit nulls mean the source proved that role inapplicable. Current native
`copyActors` supplies the existing human/initiator/delegate roles and actor version unchanged;
these must agree with the genuine source. No source read or foreign pool checkout runs while
the SDK client is held. The preselected organization target and existing digest command
prefix are resolved before checkout too. The snapshot conveys attribution, never cached
allow: approval, execution, protected steps and disclosure retain their current authority.
This is a consumer boundary, not producer, custody, native or participant completion.

The closed business-variant projection records subject, both transfer operators,
membership target, original target client and stage separately. Organization IDs use
the operation's existing preselected native key; automated subjects come from the
locked original stage. It captures target/source client owners under the existing
client locks. All original accounts and both clients pass the actual current erasure
guards before serialization, on the transaction that creates the request and SDK
handoff together. Any source, fence or SDK failure rolls both back. Workflow IDs,
business digests, operation keys and enqueue input shapes keep their original ABI.

`request_party_version` and `request_context_version` pin this projection. Indexed
actor, principal and source-client columns add the missing provenance. The versioned
native inventory below binds their erasure seeks to the original producer. Every original role and version is immutable on replay,
even in the creation transaction; current relations never refill a request. Existing
rows retain version zero and unknown pending provenance. Request scope reads only
original typed columns. A request locator does not establish SDK copy coverage.
The copy retirement transaction minimizes a private request through the exact native
registration closure or consumed non-stage result in `nativeRequestTerminal`, while
its existing copy work and roles still anchor SDK history cleanup. The SDK deletion
trigger uses the same native closure. Terminal SDK status or `terminal_at` alone
cannot retire the request. Missing original result consumption remains pending.

The two request producers are [`workflows.ts`](src/workflows.ts)'s `runOperation` and
`reduceClientScopes`; the atomic source callback is in [`erasure-copy.ts`](src/erasure-copy.ts). The Access
[Access binding](../kernel/src/access/native-account-bindings.ts) supplies original approval context.

## Native role producer deployment

The existing `auth_copy_coverage.native_covered` field is the native role coverage
authority. `erasure-coverage.ts` inventories 27 native stores: user and client;
opening, session, verification, refresh family/token, access token and assertion;
recent OIDC session, barrier and recovery establishment; registration stage and
provisioning receipt; credential account, passkey, recovery and effect receipt;
workflow request, public key, key assertion, account-attempt association, consent,
client reduction/progress/coverage and client resource. Signing keys, public
resource definitions and anonymous transport buckets are system data; a verified
account's counter uses its exact `auth_attempt_account` association. Permanent
erasure/copy/consumer progress retains its existing technical replay contracts.

The Auth-owned pool installs producer version 1 on each checked-out connection,
before composing the signer, issuer or workflows. Release resets the version
before making the socket reusable. Deployment locks the fixed native store set
in one order, drains in-flight writers and commits a permanent armed fence. An
old writer, including a transaction/lease queued before that cut, cannot insert,
update or delete native records afterward. Startup preserves unknown custody for rows
removed before classification. Restart uses the committed deployment checkpoint.
An empty table alone cannot establish coverage.
Old producers lock the admission row without waiting, so a pre-cut repeatable-read
snapshot fails serialization instead of admitting a writer through stale state.
A fresh installation closes under that same drained and armed cut. SDK nested
request cleanup is admitted only for its exact ready, retired native copy.

Default native redrive reconciles one store per transaction, four tuple locators
per page, reserving space for exact source/fence reads within the 48-key and
64-KiB budget. Partial indexes select only unclassified rows. Classification and
the store checkpoint commit together; retry does not retain a personal traversal
cursor. Known direct typed account records and reset/WebAuthn verification
attribution are resolvable without decoding old payloads. Session/opening,
verification/family, proof/establishment and stage/receipt associations use only
their existing exact native source keys. Missing sources and historical client
ownership without a captured owner remain unknown: today's client owner cannot
prove yesterday's owner and is never installed as its historical role. Missing
sources preserve every existing positive typed role. Historical stage/request bindings without the complete
source actor projection also remain unknown. Store/reason markers persist after
expiry or physical removal; there is no historical JSON or identity search.

Producing transactions snapshot client-owner and source-client-owner separately
from subject, acting human and operator. Copied source roles retain the source's
snapshot when its client moves. Approved stage/request producers additionally
commit initiator and delegated-principal roles from the actual `copyActors`
projection; provisioning receipts inherit them from their exact stage. A foreign
host without that projection, or provisioning without an original native stage,
remains usable with unknown coverage. These paths do not gain a new authority
capability. New native reset, WebAuthn and authorization-code formats are labelled
at creation; only the pinned anonymous discoverable WebAuthn challenge's explicit
empty account field has a known account-free shape. Historical null is unknown.

The existing native erasure phases consume these role-first indexed columns;
surviving subjects keep unrelated credentials and clients. Request roles drain
after user deletion so the original deletion consumer can finish. Native phase
completion means known native work drained; complete inventory/local-copy proof
still requires the coverage authority. Known copy retirement proceeds even while
unknown coverage or proof publication is pending. Default recovery needs neither
the original caller nor final participant acknowledgement. Consent retains its
original 310-second cutoff. Version-zero role coverage keeps its existing historical
recovery. Later phase inventories preserve completed old phases instead of
restarting them; older completion markers cannot publish all-role proof.
Raw client/contact metadata, foreign committed-result
recovery, external sinks and universal shared history retain the separate gaps
and owner contracts above; this deployment does not claim a terminal Auth ACK.

## Native phase inventory upgrade

`erasure-role-upgrade.ts` freezes the deployed inventory: phase 0 owns client
traversal, subject phases 1–75 have literal store/role identities, 76–78 drain
key assertions, public keys and counters, and 79–87 drain original request roles.
Its 22 client subphases retain their original raw keys and ordering. Phase 88
was the old native EOF. The closed adapter maps every old cursor identically,
including an in-flight client and raw boundary; old EOF now starts appended
coverage. Unknown versions, out-of-inventory phases and oversized boundaries
refuse. `native_phase_version` versions interpretation, not custody evidence.

One ordinary native page upgrades its obligation and checkpoints its source
probes or actual work in the same transaction. No account list or bulk cursor rewrite is needed. The
permanent obligation retains applicability, barrier/T, source handoff, committed
user deletion and the original consent deadline. A completed old obligation is
scheduled only for missing inventory; neither its completed phases nor its
original tail timestamps are reset. Restore replay uses the same literal phase
interpretation and independently checks that its current tail finished.

The Auth baseline installs database guards for page and producer versions.
The Auth-owned pool tags each new lease with both the role-producer and
phase-producer versions and resets both on release.
An old lease in another pool/process remains refused after activation. Deployment
EOF, an empty native table and an older `native_completed_at` cannot supply a
current native or shared-copy completion proof.

Native phase inventory 3 preserves all 89 saved v1 identities and the 22 client
store subphases. Inventory 2 remains separately defined: positions 88/89 were
unavailable creation/request placeholders and 90 was done. They are never
interpreted as inventory 3 role seeks. A v2 placeholder or done marker resumes at
the first missing creation boundary with an empty new raw boundary; its original
cursor is retained in immutable `auth_erasure.native_phase_upgrade`. A v1 EOF
also starts its new role at an empty seek boundary while retaining that saved
EOF evidence; the identity adapter itself preserves the old cursor. Earlier
positions, raw keys, client boundaries, applicability, barrier, T, user deletion
and the original consent deadline remain unchanged. Old completion markers cannot
certify these additional roles.

`NATIVE_CREATION_PARTY_PRODUCERS` in the original `creation-party-context.ts`
module binds the actual `createStage` projection and its exact provisioning copy.
Positions 88–93 drain stage actor, human, native opening operator, principal,
target-client owner and source-client owner; 94–99 drain the corresponding
receipt roles. These remain distinct from creator, target operator, initiator,
delegate and subject in the saved inventory. The original version-1 creation
guard validates source bindings, snapshots owners under client locks and refuses
historical refill. The generic no-stage provisioning ABI stays version zero and
records permanent missing-source custody. That original path supplies the
missing-coverage restart case without manufacturing a source witness.

`NATIVE_REQUEST_PARTY_PRODUCER` in the original `workflow-request-parties.ts`
writer binds actor/principal at 100/101; done is 102. Consent keeps client
position 22, request source-client is 23, and stage/receipt target/source-client
seeks occupy 24–27. All use the existing leading-role indexes and native consumer
retirement. The empty-client guard checks every added child. Current requests
carry party/context/actor version 1; the original historical version-zero ABI
remains pending and invalidates coverage instead of acquiring inferred roles.
The existing native request terminal reader also recognizes a fully versioned
non-stage operation only after `finishCopyResult` commits its exact native return
digest and `completeCopy` consumes that return. A terminal timestamp or SDK status
alone remains insufficient. Registration still requires its exact activation or
expiry proof. Producer registration supplies no completion, receiving claim or ACK.

No v2 cursor independently proves the new creation roles drained. Its request or
done position can reach the first request phase only after the native deployment
is drained, actual creation guards report no unknown source custody, and twelve
bounded leading-role seeks prove the account's new creation ranges empty under
its fence. That upgrade uses a separate ordinary page within the same budget.
Otherwise it starts the first actual creation phase. Original placeholder raw
boundaries are never used to seek a new role. Unknown creation custody stays at
the first missing boundary when no known creation row can advance; known rows
still use the ordinary native drains. A current fully classified deployment can
advance normally. Neither old done nor deployment EOF alone certifies it.

Native role seeks project bounded raw locators only, take the same client locks,
and reserve guard/child/checkpoint work within the 48-key/64-KiB page. Nested
consumer stores admit one locator; ordinary pages shrink with their declared
child/client guard seeks. Oversized counter locators also stay pending. No
payload search, owner-population walk or enlarged nested page is introduced.
