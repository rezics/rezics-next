# Accounts, authentication and access

REZICS has one account identity and five concepts: account, operator, credential, client and grant.
[Access][access] owns identity and authorization inside the kernel; [Auth][auth] supplies authentication in a
separate service and database. This document owns product identity, delegation, consent and preferences; the
module READMEs own native protocols, mechanisms, operational requirements and cost bounds. An implementation
gap called out here does not change the contract.

The [five-system design status](research/design-status-accounts.md) links the delivered primary research and
current journey gaps. Its findings adopted below belong to this contract; research reports remain evidence,
not additional normative authorities or proof of complete delivery.

## 1. Accounts

An account's immutable, non-reusable ID identifies its sign-ins, attribution, ownership and grants. There are
exactly two immutable kinds: an `actor` can authenticate and act; an `organization` holds resources and grants
exercised by its members. Human and automated actors share that structure; automation is the presence of an
operator relation, not another kind. The [account schema][schema] and [account reader][account-data] enforce this
model.

The [lifecycle][lifecycle] has `pending`, `active`, `suspended` and terminal `deleted` states. Pending accounts
cannot authenticate or appear publicly. Active actors can authenticate only while unfenced and at or above their
authentication floor. Suspension reasons remain private; the public attribution projection presents a suspended
account as active, rather than disclosing the suspension. See [authentication][authenticate] and the
[public identity read][access-public].

Account state, private data and the authentication floor live on the account's own anchor; so does the relation
to its operator. Organization membership lives on the organization, Realm membership on the Realm, and grants
on the protected resource. Handle uniqueness has its own anchor derived from the normalized spelling. Each
command writes one partition; cross-anchor lifecycle changes use durable work. Placement is defined by the
[schema][schema], [lifecycle commands][lifecycle] and [membership work][membership-work].

### Handles

Actors and organizations share one case-insensitive namespace. The adopted validation in
[handle-policy.ts][handle-policy] case-folds new claims and renames to lowercase, permits 3–64 ASCII letters,
digits, `_` and `-`, requires alphanumeric ends, and rejects whitespace without trimming. Existing 1–64-character
handles remain addressable under the separate lookup rule, including older punctuation-ending names. Display
names are independent of handle syntax. See [Handles][access-handles] and the
[handle policy research](research/account-handles.md#proposed-policy-for-the-account-design-owner); its proposed
3–32 limit is not the implemented adoption.

Path resolves `u/name` and `@name` through the same public handle claim, including the forwarding window.
Both return the stable Account ID and its current handle. An independent [Realm address](../services/kernel/src/community/README.md)
or [Zone name](zones.md#configuration-publication-and-access) can use the same spelling. Matching names imply no affiliation.

The reviewed registry in [handle-policy.ts][handle-policy] reserves platform names, authority roles and special
mentions across every claim path. Registry changes require a reason. An ordinary signup cannot bypass it;
`account:assign_reserved_handle` on the Global Context permits an audited exception for the caller or an account
they currently manage. The [reservation command][lifecycle] checks both that action and management authority,
including on replay; [Handles][access-handles] defines the registry and exception receipts.

Renaming publishes the new claim and retires the former spelling to its owner; for 30 days the old name
must redirect to the same account, without alias chains. [lifecycle.ts][lifecycle] provides that internal
resolution. [Public profile lookup][account-data] also resolves a former claim while its `formerUntil` is in the
future, to the same account only while it is active, and never to its current spelling; it returns `movedTo` with
the current handle. The [website BFF][web-agent-actions] provides former-handle fallback forwarding, while the
page routes canonicalize current spelling; both preserve the view and query. Forwarding is present in development
source, as traced in the [profiles report](research/accounts-design-agents-profiles.md#actual-ui--api--storage-journeys).
After forwarding expires, [reservation SQL][handle-reserve] keeps the former spelling reserved to its owner.
Another account cannot claim it through expiry or cleanup. The owner may reclaim it through the native handle
transition. Privacy unlinking and dispute/reassignment procedures in the research remain proposals.

Rename approval responses retain the sealed ASCII reference format at the HTTP boundary.
An arbitrary unsealed reference cannot dispatch execution, even with a canonical future expiry.

### Editable profile

`GET /v1/accounts/{accountId}/profile` (`account.read_editable_profile`) reads editable source by immutable ID,
including handleless accounts, authenticated and `private, no-store`. Authority matches `updateAccount`:
`account:update` on the subject or `account:manage` on an operated actor's exact current operator. All actor,
client-scope, principal, current-state and fence operands apply; unknown or denied subjects disclose nothing,
with no self, operator or administrator bypass.

The closed `{ profile, editing }` contains `id`, `kind`, nullable `handle`, `displayName`, `bio`, `links`, Content's
current avatar summary or null, `publicViews` (`posts`, `reviews`, `collections`, `realms`), organization-only
`speakersListed`, and viewer/target advice from prepared authority, kind and command limits. Private choices
round-trip; missing or malformed flags resolve to false. Credentials, email, verification evidence, operator proof
and stored avatar URLs are excluded. GET consumes no write and changes neither PATCH validation nor public lookup
or discovery. Advice is not a durable grant. See [Access][access-public] and the
[Web editor contract](../apps/web/src/accounts/profile-editor/README.md).

### Public identity

The public account page is `/@handle`, outside Realms and Zones. `GET /v1/accounts` accepts exactly one selector:
up to 100 deduplicated IDs, one handle, or one verified catalogue agent ID. Unknown and pending accounts are
omitted; handle and agent lookups also hide deleted accounts. The HTTP ID form preserves attribution tombstones.
The native observation entry accepts 1–100 routable IDs,
preserves input order and repeated results while deduplicating seeks; its before/after Media composition uses
bounded public references, never raw URLs or duplicate profile reads. Unadmitted sources remain unavailable.
Accounts are public, enumerable identities; the public projection protects private fields rather than concealing that a live account exists.
[routes.ts][account-routes], [account-data.ts][account-data] and [Public identity read][access-public] define the
projection and its bounds.

Discovery surfaces list only accounts whose public presentation is live, using the predicate in [Public identity
read][access-public]: `state = 'active' AND NOT authn_fenced`. The organization speakers listing and search are
discovery surfaces; see [Organization speakers page][access-speakers]. From the fence's T onward, any authentication
fence, including suspension, removes an account from discovery lists and counts. No field, reason or ordering
distinguishes which fence applied. Pending, deleted and erased accounts are never discovered; lifting a fence makes
the account discoverable again. Attribution is unchanged: the `ids` read keeps presenting a suspended account as
`active`, which keeps suspension undisclosed.

The [Account discovery source contract](../services/kernel/src/access/account-discovery-contract.md) owns the
native population keys, exact current handle claim, writer/version custody, all-copy erasure and executable
handoff. Discovery text is current handle/displayName only. Catalogue people and Accounts remain independent
hits. Handleless eligible accounts remain in the population; only an exact active claim may supply handle text
or navigation. Current public avatar, profile and verified-agent guards apply at hydration.

Search has adopted the shared source/document/summary/count boundary. The sole Accounts discovery source
producer supplies the Account product contract; the existing Search producers continue mixed-kind integration.
There is no further Accounts research prerequisite or `SubjectSource` change in this adoption. This supersedes
pending-adoption labels in the original handoff and [profiles report](research/accounts-design-agents-profiles.md),
without asserting that the complete search journey is callable in every checkout. Attribution ID reads, former-handle forwarding
and sitemap enumeration do not deliver Account search. [Universal search](search/conditions.md) and
[facet discovery](search/facets.md) remain the sole Search policy; there is no second engine or permission cache.

The deleted identity contract is exactly `{ id, state, kind }`, with no person/automation label.
[account-data.ts][account-data] returns that shape for deleted actors and organizations.

Retained contribution attribution is a live `{ id, kind, displayName }`, a deleted
`{ displayName: "Deleted account" | "Deleted organization" }`, or `null` when an identity is absent, pending or
unavailable. Only an authoritative deleted identity produces the deletion label; absence never proves deletion.
Deleted contributions expose no author/account link. Live organizations keep their kind, and a suspended account
retains its live attribution without revealing suspension. Consumers preserve this distinction through enrichment
and apply their current disclosure before sending retained contribution bytes.

Live public identity exposes `id`, `kind`, `handle`, `displayName`, public state, `automated` and `operatorId`.
The handle profile can also expose biography, links, avatar, verification and the account's public-view choices.
It never selects email, credentials, sessions, consent, controller, birth date or private preferences. Activity
and organization speaker lists respect the account's publication settings; hiding a list does not change
underlying content permissions. See [account-data.ts][account-data], [public-views.ts][public-views] and
[Public profile by handle][access-profile].

Web public Realm pagination retains at most eight admitted preceding opaque coordinates plus the current one
in a narrow live router visit bound to canonical account identity, locale and the Realms view. Each movement
rereads anonymously and replaces the one native page; only an admitted successful replacement commits history.
Previous uses a retained coordinate; direct later entry has no predecessor. First removes only cursor fields,
keeping canonical profile, locale, unrelated query bytes and hash. Failed movement Retry repeats its exact target.
Source, account, locale, publication replacement and disposal retire coordinates and callbacks, including equal
address replacement and A/B/A. Only unavailable reads offer Retry; invalid cursors offer deliberate First.
Keyboard focus transfers on admission only while the original action remains eligible.

Web public Collections keeps eight admitted preceding cursors plus current in the local named-view visit,
with one replacing BASIC window at the existing plan limit (at most 24 rows). Previous rereads an admitted
coordinate; direct later entry invents none. First removes only cursor fields. Failed movement preserves its
exact retry target and history; only admission commits movement, including an empty final window. Account,
view, locale, changed public profile projection, native denial/exposure loss and disposal retire the visit
permanently. Equivalent profile projections from rereads keep the visit. No predecessor bodies or persistent
storage are retained. The public publication and exposure gates remain required. See the
[receiver](../apps/web/src/accounts/public-profile/collection-windows/README.md).

Web public account reads use ten-second phase deadlines through body decoding (primary/overview together,
former-handle lookup, continuation, and Realm directory plus bounded hydration); optional operator labels use two
seconds, caller cancellation composes with each deadline, and failures retain the existing unavailable/retry UI.

Web preserves the server-derived automation marker even when operator hydration is unavailable; only an actual
operator address may become a link. An operated actor whose operator has no readable public identity displays the
localized “Operator unavailable” label without an operator identifier or inferred name; only a readable public
identity becomes a link. Profile editing must round-trip the actual Content avatar summary and every
public-view choice without widening content access. The Web gaps in the
[profiles report](research/accounts-design-agents-profiles.md) (avatar summary, Realms projection, form and API
limits, handleless and managed-target loading, and representative explanation and release controls) are implemented.
Semantic's released identity coordinator must publish verification and exact reversal; local merge primitives or
stored verification state alone do not establish the final public-page outcome.

A handle lookup resolves only the account's current spelling from an active claim, and a fenced account exposes no biography or links on public reads.

### Accounts directory

The account menu opens `/accounts`. Group the current person, Edit profile (`#profile`), Settings (`#account`)
and verification status together, even with no memberships or responsibilities. The status page links to `#verification` and
the personal detail page links to `#profile` for editing. A separate [review entry](../apps/web/src/account-verification/README.md)
requires the current reviewer decision. Never make the directory wait for it.

On a wide canvas the personal identity and its links sit beside the directory of organizations and
responsibilities. Stack the identity first when the canvas narrows. Keep refresh with the page heading.
Show software account actions after the people and organizations they can affect. Personal, automated and
organization details keep the return link and refresh together above the identity. Keep the deletion review
separate from routine management actions.

On desktop and phone, keep each identity with its relationship, public handle when available and an explicit
detail destination only when admitted. Opening an organization keeps the same signed-in person. Read the target
again before offering changes. Keep possible deletion blockers on the affected rows, including an unnamed
responsibility while creation or transfer settles. Reconciliation grants no management link. Only offer
organization creation with positive exposure and an available Auth destination. Auth owns software account
creation and opening.

Opening a detail page carries the two optional directory positions as `fromOrganizations` and `fromOperators`,
each bounded like its source cursor. The detail read uses only its own roster and responsibility cursors.
The **All your accounts** link returns to the localized directory at those positions, which are read again with the current
credential. A same-reader return can restore the two displayed page numbers only when the opener, locale and
directory coordinates match. It carries no page bodies or prior cursors. A new visit starts without inferred
Previous links. The [routed examples](../apps/web/src/stories/account/managed-accounts/account-directory.stories.tsx)
use the same guarded route for initial loading, denial, failure, ordinary access and review.

### Managed-account detail presentation

Standalone native reads have ten-second decoding deadlines with cancellation. Optional exposure gets two seconds;
failure returns unknown, preserving readable inventory and localized recovery.

Each directory, roster and responsibility list has its own position. Show the current number by its heading,
the first page, nearby visited destinations and the next page when offered. Repeat the controls below long
lists. Direct links with an unknown position use relative actions. Omit terminal or repeated continuations.
Share [visited positions](../apps/web/src/search/visited-pages.ts) and their
[controls](../apps/web/src/search/visited-page-navigation.tsx) with Editorial Contexts. Management still
owns each list’s addresses, reader checks, pending movement, permissions and focus.
Use the shared header to find a visible name, handle or exact admitted account ID on the loaded page.
A single match moves to its row. Preserve separate matches for different roles. Keep an inline finder for
large directories without a mounted header. Text stays local and clears with the admitted page.

Retain up to eight previous cursors and the current one per list, each at most 4096 characters, for the
mounted locale, target and reader. Changing a page rereads the native window of at most 20 rows per list.
The directory retains one optional exposure read. Do not prefetch or request totals. First removes only the
selected cursor. Advance position only on admission, including an empty last page. Retry rereads the exact
failed target. Refresh keeps the same position. Retire rows, cursors, pending reads and focus on identity,
credential, locale or target changes and unmount. After navigation, keep the selected section visible below
the shell header when the user has not moved focus elsewhere.

Settings' closed current-human viewer/navigation observations admit detail only through current membership or
management of an active, unfenced responsibility target. Concealed targets have no destination; reconciling holds
are coordination evidence. Accounts illustrative directory fixtures follow that installed observation: admitted
navigation for current visible managed targets, and concealed or unavailable navigation for reconciling
coordination evidence. Optional preparation failure preserves independently readable inventory with unavailable
navigation. A selected URL conveys no authority. The existing session-bound native management GET establishes
current admission before detail or actions are shown. Directory links consume native `navigation`. Detail
`authActions` retains authority. First duplicate wins. Next replaces its selected feed and a failed cursor-free
restart retries exactly. Settings inventory exposes Next, Previous and First for each feed;
its mounted reader retains only eight admitted predecessors and the current coordinate. Failed movement leaves
accepted rows and coordinates intact; full inventory refresh resets coordinates only on admission and fences older
feed responses. Keyboard movement hands focus to its feed heading only while the original activator owns it.

The standalone account directory, account detail and organization management pages use
[`ManagementIdentityRow`](../apps/web/src/accounts/management/pages.tsx) for memberships, responsibilities and roster
holders. The shared Content Item provides the list item, heading, public handle metadata and state. The page supplies
each admitted management link and public profile link independently. A missing identity renders a heading and state
without a destination. Wrapped management controls keep a 44-pixel touch target and a visible keyboard focus outline.
The [Account Directory](../apps/web/src/stories/account/managed-accounts/account-directory.stories.tsx),
[Account Management](../apps/web/src/stories/account/managed-accounts/account-management.stories.tsx) and
[Organization Management](../apps/web/src/stories/account/organizations/organization-management.stories.tsx) stories
use those pages and their existing management fixtures.

Organization management requires current membership and the exact organization target. Show the viewer's role,
link back to the original directory window and keep roster and operator windows independent. Filter only the
displayed roster. A denied roster exposes no rows, filter or cursor. Only a separately projected membership
action for that organization can open Auth, which rechecks every command and protects the last owner.
Show the organization name and handle on both sides of that handoff. An admitted organization without a
handle uses a short copyable reference beside its title. Its directory finder accepts that reference and
the full ID even when member management is unavailable. Mark a visible roster identity as the viewer
only when its account and membership IDs match the current session subject. Keep missing identities unlinked
and omit their IDs. Name who operates each current automated account from the enclosing account context. The managed
organization’s responsibilities section can propose that organization for software account creation in
Auth. Only the account reference travels in the fragment. An operator choice still needs fresh Auth
admission, review and explicit confirmation.
[Resource access](../apps/web/src/accounts/resource-access/README.md#review-and-return) checks its own grant authority.

Settings show supplied name/handle and initials avatar, unnamed if neither exists, Identity unavailable if absent.
Supplied target/operator/member/responsibility IDs stay copyable in closed detail disclosures. Localized
back/recovery labels wrap with phone-sized targets. No authority or action-catalogue change.

## 2. Operators and automated accounts

An automated actor has exactly one operator: a human actor without an operator, or an organization. Automation
cannot operate another account or join an organization; an operator chain cannot grow recursively. Public
identity, account pages and attribution must mark automation and identify its operator, for example
“Automated · operated by @handle”. The [operator commands][operator], [membership inverse][membership-inverse]
and [public projection][account-data] carry the relation and public fields. The website's
[profile reader][web-profile-reader] keeps `automated`, and its [profile header][web-profile-header] renders that marking.

The operator creates the account and controls whether it has independent credentials. Opening sessions,
changing credentials and managing it require current management authority: the human operator holds that
authority directly, while an organization's owners receive management defaults that can be delegated to other
members. Operator managers also hold `account:delete` through the current relation. Resource permissions are
separate grants to the automated actor; creating or transferring it copies none of its operator's grants.
See [operator.ts][operator], [permission.ts][permission] and [Trusted account effects][auth-effects].

A transfer needs two approvals of the same immutable subject, old relation version and destination: the
destination manager accepts first, then the source manager transfers carrying that acceptance. Each approval
uses its own actor, client, scopes and optional principal through the formula. One person may approve both only
with authority on both sides. The destination responsibility hold precedes publication; the source hold is
released only after terminal proof, and old sessions and relation approvals are invalidated. This is implemented
by [workflow-approvals.ts][approvals], [operator.ts][operator] and [account-workflows.ts][account-workflows]; see
[Account operation ports and ordering][auth-ordering].

Suspending an operator first fences that operator, then fences its operated accounts through receipt-bound,
signed pages. Pending responsibility holds cannot prevent suspension. Reinstatement lifts only fences raised
by that reversed suspension, on accounts still under the same operator reservation; unrelated, newer or
independent fences remain. Authentication floors never decrease. See [suspension.ts][suspension],
[operator-fence-work.ts][operator-fence-work], [reinstatement.ts][reinstatement] and
[Operator reinstatement fanout][access-reinstatement].

An AI assistant acting through someone's session is a client. An agent with its own identity is an automated
actor. The platform importer is an ordinary operated actor and follows the same contribution and permission
paths: [Auth session issuance][auth-service] and the [importer credential client][importer-credentials] provide
no service bypass.

Decision: compose the bounded native transfer acknowledgement with retained exact-attempt recovery. Approval
expiry uses the native canonical timestamp; execution acknowledges the exact subject UUID. Protocol fixtures
retain immutable snapshots through the persistence callback, separately from native and browser acceptance.
Native public-disclosure fixtures populate software private profile fields through the operator's management
session; the software session does not inherit that authority. Public absence assertions remain unchanged.
Explicit transfer step-up starts a fresh read lifetime after retiring the former view; successful sign-in restores
readiness only. The retained command still requires a separate review and confirmation before exact retry.
Unknown-result handoff inputs stay concealed until an explicit current recovery review; review never sends a command.

Imported transfer tuples are unverified source data. Proposed destination review establishes neither the source
relation nor its approval or execution; those require the original native source and exact-intent commands.

Decision: the organization and software-account journey walk uses the admitted stack host's persona provisioning
(native origin ready and `keys.json`), then creates extra named personas through public signup and membership.
It does not launch a second in-process Kernel/Auth assemble: that duplicate sits beside the live stack and exceeds
the 6 GiB check memory cap. Catalogue seed is not part of this journey: these account operations do not consume
catalogue identities. Auth HTTP for the walk uses native Auth. `REZICS_WALK_DEFER_FRONTENDS=1` keeps Vite, OpenSearch,
the Kernel worker and a second Kernel process off until native HTTP finishes. Kernel HTTP is served from the Auth host
that already assembled it. Issuer then Web start only for mounted pages. Kernel on a full walk slot runs `start` rather
than `--watch`. A single Chromium process covers desktop, phone, zh-Hant, ja, light and dark. The walk inlines the
public Auth page-operation and management client identities because Web cannot depend on auth-contract. Kernel
website bearers use the zero-scope `login` client and the confidential website OAuth code exchange; native `/signin`
never authenticates `rezics-website`.

Decision: this landing typechecks the written managed-account lifecycle, including OAuth website composition
cdae0566525fbbd87398c5f23dcfc5f2e54bed05. Native journey acceptance remains unaccepted: check
fe93067b-b74a-41fb-8f73-88d70dd89801 passed native-ready and developer-token, then organization creation returned
HTTP503 `account_operation_denied`/`effect_status:not_applied` at `managed-accounts-seeded-walk.ts:556`.
Decision: receive 433f320a native stack composition: Commerce, Stripe and Work runtime modules load only after
DATABASE_URL and environment setup. Organization walk assertions stay complete. This landing typechecks that
composed revision and does not add stories.
Decision: kernel typecheck repairs keep SearchService and PublicSearchPage assertions; duplicate
`savedCatalogueMembers` methods, a duplicate `matchEvidence` key, the missing catalogue-publication `record`
guard, and docker stdout encoding are fixture and helper shape updates. No new behaviour tests.
Decision: Web typecheck under workers-types keeps existing assertions. Duplicate reading and board fixture keys
are dropped while preserving runtime values; ReceivedValue accepts the full slot entry; Auth protocol JSON and
Kernel problem JSON keep their response shapes; bodyOf accepts the incoming request structurally; catalogue
byte counting uses Uint8Array; map and some callbacks are explicit. No new behaviour tests.
Decision: Accounts management projects native `authActions` and inventory DTOs locally so web-accounts does not
import Settings private reads.

## 3. Credentials, sessions and tokens

After an operator opening, continuing to Web starts its ordinary sign-in renewal at the configured website origin;
the website receives the newly selected actor through its usual Auth exchange. Navigation carries no management
command or approval.

Credentials belong to actors, never organizations. A session can be established only by the actor's own
credential or an approved operator opening; the session owner and token subject remain the operated actor.
Humans retain at least one interactive credential. Adding or removing an automated actor's independent
credentials changes neither its kind nor its identity. [Better Auth configuration][better-auth],
[credential effects][credential-effects] and [Auth session hooks][auth-service] implement this boundary.

The credential contract includes passwords, passkeys, TOTP with backup codes and account-owned keys used through
`private_key_jwt`, available to either kind of actor. Passkeys currently require a human's own account and verified
user presence and verification for `rp.id = rezics.com`. [Passkeys and credential freshness][auth-passkeys]

### Passwordless accounts and device approval

Make a discoverable passkey the first choice for a human account. Verify the contact address and
bind the pending registration, handle, account ID, first installation and WebAuthn ceremony together.
Keep signup admission and expiry. Verify user presence and verification at the Account issuer, then
exercise the new passkey before activation. Never generate a placeholder password. An existing owner
can switch after fresh authentication, a successful passkey sign-in, approval enrollment and verification
of the independent recovery plan. Retire the password, obsolete challenges, old sessions and refresh
authority through Access. Keep a working interactive credential and recovery path on every change.
An account's only bootstrap credential must be usable outside its own [Vault](vault.md#device-unlock).

| Protection | Returning sign-in | New installation | Security changes |
| --- | --- | --- | --- |
| Standard | Password or verified passkey, plus any configured phone factor | Same, with optional approval | Fresh verification under the current policy |
| Enhanced (default for new passwordless accounts) | Verified passkey and the enrolled installation's signature | Verified passkey and explicit confirmation from an existing approver | Fresh, action-specific approver confirmation |
| Advanced | Verified primary passkey and a separate external security key | Both proofs and existing device approval | Fresh hardware and approver confirmation |

An installation may use Account alone, also hold a Vault key, or be explicitly authorized to approve
another device. Show these permissions separately. Only the initial protected registration or upgrade
can bootstrap the first approver. Later enrollment requires an existing approver's authorization of
the exact key and scope. Losing the last device does not reopen bootstrap. Keep installation signing,
interactive approval and Vault decryption keys separate. Never synchronize the signing key for approval. An authenticator may synchronize the
primary credential or the separate user-verification credential. Neither can approve a device
without the enrolled installation's independent signature over that decision. Hardware assurance requires
verified provenance, non-exportability and user verification. A credential ID, backup flag or client
claim alone cannot establish this. Require a spare hardware key before enabling Advanced protection.

After primary verification hold the attempt without issuing any session, OAuth code or refresh grant.
A returning installation proves possession silently where supported. Otherwise show a QR code for a
trusted phone to scan. Show the target, time and requested powers before biometric or device-lock
confirmation. Allow denial and cancellation. Bind the one-use challenge to the pending sign-in,
issuer, subject, client, installation public key, current authorization generation and exact action.
Expire within ten minutes. A shared computer gets an optional temporary Account-only session without
long-lived renewal or enrollment. A combined [Vault transfer](vault.md#device-unlock) requires its own
proof even when presented in one review. An Account-only decision cannot release a Vault key.

Require the current policy for adding or retiring credentials, changing recovery details, promoting
devices and relaxing protection. No OTP, backup code or email reset can replace enhanced or advanced
approval. Revoke a lost device's authority, sessions, pending deliveries and future sync together.
Show remaining approvers and warn that previously decrypted copies cannot be recalled.

Bind public-client access and refresh tokens to proof of possession under [DPoP](https://www.rfc-editor.org/rfc/rfc9449).
Use short-lived browser cookies with [device-bound renewal](https://developer.chrome.com/docs/web-platform/device-bound-session-credentials)
where available. Always require independent installation evidence for protected enrollment, pairing
and sensitive actions. A copied cookie must not enroll its own replacement key.

Prefer another approver for recovery. After total device loss, require the separately saved Account
recovery key, proof of the previously verified mailbox and a 72-hour hold. Notify the old channels
and let the owner cancel. Unverified requests cannot lock out the owner. Advanced recovery requires
the independent recovery proof and registered spare hardware key with no email substitution. Recheck
the pending authorization and apply the Access fence before replacing credentials. Enroll a fresh
passkey and approver, retire prior sessions and approvals and rotate recovery material. Preserve the
original subject. Never set a password implicitly or supply a Vault key. Explain permanent loss if
no recovery route remains. Keep secrets out of logs, analytics, URLs and public profile data.

### Phone authenticator and backup codes

Auth keeps one verified authenticator and at most one pending setup per account. The service requires an exact direct
`gate:account_authenticator` Global grant for setup, management and interactive factor verification. The account must
also hold its ordinary `account:manage` authority through a consented client to manage the factor. An admitted
ordinary sign-in shows the Security step-up action without exposing factor status. Security shows the management
controls to the signed-in owner once the security profile and native management permission are current. The Auth API
accepts the interactive session of either actor kind. Operator openings and account-owned signing keys retain their
independent credential paths.

Setup shows a QR code and a manual key for a phone authenticator. The new six-digit code confirms the exact staged key
for the reviewed account, session and factor generation. Replacement requires a code from the current authenticator
before staging the new one. Confirmation displays ten backup codes once. Rotation accepts a current authenticator code
and replaces the whole backup set. Disabling accepts a current authenticator code and removes the factor and backup set.
Enable, replacement and removal advance the native Access authentication floor before the Auth transaction commits
and retire all existing sessions. If the floor advances but Auth cannot commit, the previous factor state survives and
the owner signs in against that state to make a new attempt.

Better Auth verifies the primary password or passkey before Auth returns a five-minute opaque challenge. Auth keeps
the original actor, client, scopes, factor generation, Access floor and presented session binding. A challenge cannot
establish any session, refresh freshness or carry token authority by itself. The same completion boundary serves
sign-in and step-up. Backup verification removes one keyed code digest in the same Auth transaction that consumes the
challenge and establishes the session. TOTP verification accepts a one-step clock skew on either side and consumes the
counter across the account, including setup confirmation and management. A previously accepted time step cannot be used
again. Verification also shares the actor's five-attempt, five-minute budget across methods, sessions and peers. Native
peer limiting uses the trusted transport address. Setup keys and backup codes go only in private no-store replies.
Completed MFA records the verified primary followed by `otp` and `mfa` with the completion time in the native session.
[Native authenticator evidence](areas/accounts.capabilities.md#phone-authenticator-and-backup-codes)

### Credential freshness and recovery

Passkey label rename binds the reviewed human account and exact credential ID, changes only the label, and preserves
sessions and the authentication floor. Its bounded acknowledgement confirms only the submitted label; a deliberate
current-label read after an uncertain response cannot settle the earlier operation. Human credential retirement must
retain a password or passkey; an account-owned signing key is not an interactive replacement.

Sensitive operations require fresh authentication from verified session evidence, never caller-provided time.
The standard step-up contract is `x-step-up` beside `x-action`, with maximum authentication age and acceptable
methods; failure is HTTP 401 with a Bearer `insufficient_user_authentication` challenge and `max_age`.
`auth_time` and `amr` carry freshness and methods (`pwd`, `hwk` for passkeys, `otp`, and `mfa` for two factors).
The base's [credential effects][credential-effects] enforce a 600-second own-human freshness bound and its
[website authorization][website] honors OIDC `max_age`; generic route step-up metadata/challenges are not yet
implemented in the [request contract][request-access], and [Auth][auth-service] currently records passkeys as
`pop` instead of `hwk`. See [Kernel claim and verification contract][auth-claims].

Password-based human recovery uses Better Auth's verified recovery token, a bound single-use proof and the Access-first barrier;
unknown, inactive and automated addresses receive the same start response without recovery mail. Automated
accounts have no email recovery: their operators reset credentials or revoke their sessions. Recovery cannot
upgrade a stale session, and only trusted new-establishment evidence can clear its fence. See
[service.ts][auth-service], [barrier-proofs.ts][barrier-proofs], [auth-barriers.ts][auth-barriers] and
[Guarded human recovery][auth-recovery].

Changing the private login/recovery email uses a dedicated Auth-owned mailbox-proof and exact address-generation
apply, with an Access-first `email-change` barrier. The fresh own-human Security profile and mailbox proof
admit Auth's immutable claim; first native execution additionally requires the existing full `account:manage`
grant/deny decision on that human, including the consented client scopes. The claim's principal snapshot is not
new authority, and exact committed continuation never approves another operation. Access advances the authentication epoch and fences the human
before the address CAS; only the exact committed Auth apply can clear that fence. Old sessions and API credentials
remain below the new floor, and the person signs in with the new address. A pending email fence cannot be replaced
by recovery or consent; an earlier committed credential/recovery transition wins against a stale email review.
Deletion and later protective fences remain authoritative. Lost-response continuation reuses the exact native
receipt after admission expiry, without renewing proof or granting a new operation. Auth must fence delayed
old-address sign-in and recovery at its own owner-locked admission boundaries. Addresses, mailbox tokens, delivery
and their custody stay in Auth; the native policy boundary is [Native Auth barriers][auth-barriers-owner].

Access tokens are ES256 JWTs with `typ: at+jwt` and a `kid`, issued for exactly five minutes. Claims are `iss`,
`aud`, `sub = account_id`, `client_id`, space-separated `scope`, `authn_epoch`, `iat`, `exp`, `auth_time`, `amr`
and optional `requested_by`. The production resource identifier and audience are exactly
`https://api.rezics.com`, without a trailing slash; the website sends that resource on authorization, code
exchange and refresh. Tests use `https://api.rezics.test`. No profile, email, birth date or bearer session secret
belongs in a token. See [signing.ts][signing], [website.ts][website] and [Kernel claim and verification contract][auth-claims].

The kernel verifies issuer, audience, signature, methods and lifetime locally against Auth's cached public JWKS,
then reads the actor's anchored account row once for authentication, rejecting inactive, fenced or below-floor
identities. Local walk stacks keep that JWKS URL on the issuer origin; native Auth is only the loopback transport
for that exact document, and a second loopback port is refused as the JWKS identity. Isolated slot 2 is issuer `:20021` with native Auth `:20022` and Kernel `:20023`. There is no request-path Auth introspection or consent lookup. Additional principal and command
freshness checks are authorization evidence, not a second authentication service. See
[authenticate.ts][authenticate] and [command-admission.ts][command-admission].

Suspension advances the authentication floor and fences the account before Auth revokes its sessions (section 11).
Auth issues tokens only for active accounts. The bearer held before suspension therefore receives `401
invalid_credentials` and `WWW-Authenticate: Bearer error="invalid_token"` on every route. Correct-password sign-in
receives `403 ACCOUNT_SUSPENDED` without a session. After reinstatement, a new sign-in bearer is admitted; earlier
credentials remain revoked.

Defensively, an otherwise verified bearer at or above the floor for an unfenced suspended account receives
`403 account_suspended`, titled "Account Suspended", with `retryable: false` and no `WWW-Authenticate` header.
This state cannot arise through native suspension or token issuance. Its effect status is `not_applicable` for
`GET`, `HEAD`, `OPTIONS` and read actions ending in `:read`, and `not_applied` otherwise. It has no per-operation
OpenAPI response or native persona. Other authentication failures retain their existing 401 answers: missing
credentials use `authentication_required`; invalid tokens, below-floor tokens, fenced, deleted and unknown
accounts use `invalid_credentials` with the invalid-token challenge.

If command preparation re-reads the acting account and finds it suspended after authentication, it returns that
same native `401 invalid_credentials` with the invalid-token challenge, before any effect or receipt. Other
account changes retain their current denial. Authentication's check order and single anchored account read are
unchanged.

Delegation never impersonates another account. `requested_by` is a verified assignment reference; `act` is
reserved for RFC 8693 exchange, not attribution of the delegator. Own-key sign-in produces short-lived tokens,
not personal access tokens. Device authorization provides cross-device approval for the first-party Launcher.
CIBA and token exchange remain unsupported. [Auth][auth-service] and the [kernel verifier][authenticate] reject
`act`. See [Public HTTP contract][auth-http].

Website refresh rotation is linearized per family across processes. Reuse permanently revokes that family, including a
child racing with replay, and triggers Access invalidation. The approved provider patch uses an exact family
key rather than scanning token history; bounded cleanup never revives a revoked or missing family. See
[website.ts][website], the [provider patch][refresh-patch] and [Refresh families][auth-refresh] for the defect,
two-process probe and removal condition.

The website is the confidential first-party client `rezics-website`, using authorization code, PKCE S256 and
`private_key_jwt`. Its Worker holds the private key and all access, refresh and ID tokens in a server-side
session; the browser holds the session cookie. Media reservation and completion use the uploader's token and
that client; only the website can receive `media:complete`, and completion must match the reservation's uploader
and container. See [Website client][auth-website], [session routes][web-session-routes],
[session store][web-session-store] and [media routes][media-routes].

## 4. Clients, consent, requests and permission

Keep account, operator, credential, client and grant distinct. The website and importer use first-party standing
consent within their registered ceilings. Each Launcher session needs explicit approval. Third-party clients
require explicit consent and can be revoked. A client or signed-in identity confers no resource grant.

### Shared publishing

An account can have several contributors. An owner grants publishing access to an individual Actor,
a specific organization role or an automated Actor. The contributor always signs in with its own
credentials. The author account owns the published content. Public attribution includes a delegate
marker. Private command evidence retains the actual executor, client and assignment reference.

Each grant names one publication place and permits starting discussions, replying or both. A grant
limited to one Thread only permits replies. Grants expire within 366 days. Revocation affects new
actions, including queued work at its next attempt. It leaves earlier Posts intact. An organization
recipient is the exact current role, so an owner and a member can have different permissions.
Each assignment stands on its own. Ending one grant leaves others in force.

A publishing reference selects an assignment for one Content command. It cannot open a session,
issue an assignment bearer, transfer account management or authorize another grant. The executor
needs the relevant client scope. Both the public author and the executor must pass the live posting
policy. A direct automated recipient requires review of its operator. A change to the operator
relationship of either Actor invalidates the assignment. Telegram adds a private one-time pairing
step before enabling the selected automated Actor.

Keep software identity in the semantic graph. An automated Actor's `schema:SoftwareApplication`
Subject can describe the software. A `rezics:clientOf` statement relates a software Subject to
a [platform](catalogue/media.md#browse-a-distribution-platform). A public entry, verified identity,
OAuth client registration or Telegram membership alone grants no publishing authority.

[Give and use access](products/community/posts.md#publish-for-another-account) ·
[Access contracts](../services/kernel/src/access/README.md#publishing-grants) ·
[Automated publisher setup](../packages/client/README.md#automated-publisher-setup)

### Sign in with REZICS

From the [Account home](../apps/auth/README.md#account-home) open Security to check credentials, sessions,
devices and connected applications. [Recent security activity](../apps/auth/README.md#recent-security-activity)
shows up to 20 recent successful events without collecting additional device identifiers. Home signals
new security activity until the person marks that exact history reviewed. Reviewing events never authorizes
the underlying actions or changes access. People can download their [sign-in and app data](../apps/auth/README.md#sign-in-and-app-data)
from Account. Profile, privacy choices, personal and Library downloads and the account directory remain
with Web. Developer console is a separate destination for creating and managing apps.

An **app** is a developer product with a stable ID and one or more registered **clients**. Each client
identifies one platform and exact callback. Choose the publisher when registering the first client.
A personal app belongs to the signed-in human. An organization app stays with the organization when
owners change. A client keeps its publisher throughout its lifetime.

For a team, open the organization from **Manage accounts** and choose **Manage organization apps**.
Each current owner needs a recent personal sign-in and `account:manage` on the organization to register,
submit, unlist or retire clients. Review the latest list after another owner or the reviewer changes it.
Personal downloads exclude team registrations. The directory and sign-in review show the publishing
organization’s live public handle and profile link without identifying its managers.

Before publication, only the personal owner or current members of the publishing organization can test
the client. Leaving the organization ends test access, including outstanding exchanges and UserInfo.
Former members can still disconnect. Publishing one HTTPS client opens only that client.
The shared name is a publisher label. A name, a catalogue entry or a link to a Subject never
establishes control of a publisher or a callback. Owners must register public service endpoints and
labels only. No third-party contact or personal data belongs in either field.

For publication, supply a public homepage, privacy policy and support page on the exact HTTPS callback
origin. [Operator review](../services/auth/review-apps.md) checks control and the complete submission. A
rejected client returns to testing with a reason. Only a fresh submission can then be approved. Published
clients show the reviewed links during sign-in. Suspension permanently retires that client.

The public [app directory](../apps/auth/README.md#app-directory) is opt-in for each published client.
Opening a service homepage grants no permissions. Unlisting one client leaves sign-in and existing connections
intact. The app remains visible if another eligible client is still listed.

A [Realm manager](../apps/web/src/community/realm-management/README.md) can select up to four listed
apps for readers. Open **Settings** to add, reorder or remove them. Home and About resolve the current
public listings. A reader opens the [app detail](../apps/auth/README.md#app-directory) to check the
publisher, destination and policies before visiting. Withdrawing the last eligible listing hides the
shortcut on the next read. The manager can remove its ID even while it is unavailable.

This selection grants no member, publishing or automation rights. It sends no Realm membership,
reading history or account identity to the app. Removing a shortcut leaves individual connections
unchanged. Each person controls their own sign-in and sharing.

A person can use REZICS to sign in to a service that uses no other REZICS product. A separate review shows
the account, app, callback, test status and existing access. On approval the service receives a pairwise
subject shared across clients of that app. Sign-in alone discloses no native account ID, membership,
Library data or authority to speak as the person. Changing the selected account requires another review.

Each client can declare optional requests at registration. **Profile** shares the current display name
and public handle where present. **Email** shares the sign-in address and whether it is verified. Either
can identify the person across services. Each starts unchecked on every request. Show the exact values,
including unverified status, before asking. Anyone can continue with sign-in alone.

**Reading status** shares a snapshot for one specified Book or edition. The reader can verify their
identity to preview the saved state, check the title and decide whether to share. Only the Subject ID,
type and reviewed state are sent. The title, notes, progress, history and later edits stay private. An
unavailable, missing or different item cannot be substituted. A changed preview requires a new decision.
Reading status never grants permission to browse or edit the Library.

An approval involving optional requests replaces the previous selection for that client. A sign-in
requesting nothing extra leaves earlier approvals unchanged. Declining changes nothing. A service can
read the approved snapshot and unchanged identity fields for up to five minutes from approval. At
[Manage sharing](../apps/auth/README.md#manage-sharing), stop any category without signing out.
Stopping access cannot recall a service’s saved copies. Removing the connection in Security also invalidates
its outstanding code and UserInfo capability. Connect never gives apps a Kernel bearer or changes the
authentication floor. Other account-wide reductions keep the barrier rules below. [Protocol and review](../services/auth/README.md#developer-clients-and-sign-in-with-rezics)

Public identity, personal data access, Realm recommendations, installation with resource permissions and autonomous operation
are independent decisions. The developer client does not create an automated account. Future data products
must admit explicit actions, exact resources, duration and revocation before their permissions appear in
a review. No automatic conversion of a sign-in into a data grant is permitted. A reader can also choose
to [export one book’s status](../apps/web/src/library/README.md#export-one-books-reading-status) without
an app connection. A file alone cannot establish which REZICS account supplied it.

### Launcher device authorization

The desktop Launcher and headless CLI share the public first-party client `rezics-launcher`. A trusted operator
registers the [Launcher ceiling](../packages/auth-contract/src/device.ts) and separately grants the human account
`gate:device_authorization` directly on Global. The gate starts closed. Auth checks the gate at review, approval,
redemption, renewal and API use. Normal API scopes, feature gates, grants and resource visibility still apply.

Sign in to Auth in a browser, enter the ten-minute code shown on the initiating device and check the selected
account, registered application, device label if supplied, duration and exact permissions. Only approve a request
you started. The label helps identify the request and can repeat across devices. Auth binds the review to this
human browser session. Switching accounts or sessions requires another review. Automated and operator-opened
sessions cannot approve. The verification URL contains no code.

Each approval binds a new [DPoP key](https://www.rfc-editor.org/rfc/rfc9449.html) before Auth issues the code.
Launcher proves possession for every poll, renewal, revocation and API call. An access or refresh token alone
cannot authorize a request. Remembering a device protects its private signing key alongside the refresh token.

- The Library CLI requests only `library_entry:list` and `progress_session:list`. It holds its credential in memory for the
  command and cannot renew. Its session lasts at most five minutes.
- [Settings sync](../apps/launcher/README.md#native-preference-sync) with `--device` uses a named approval
  for that command and requests revocation on exit. Remove the session in Security if the process is interrupted.
- A named approval creates a separate renewable session, even for the same account, installation or label. The
  application can renew for up to 90 days. After 30 days without renewal the person approves again. The session
  retains the original authentication time, methods and account epoch. Every access token lasts at most five minutes.
- Security lists sessions with the application and expiry. Each named session shows its label and approved
  permissions. Removing a permission invalidates broader access tokens and limits the next renewal. Adding permissions
  requires fresh approval. Sign out to remove the entire grant. Signing out the approving browser cancels pending
  approvals and leaves already established sessions independent.

A device sign-out or detected refresh reuse prevents new API admissions and renewal for that session. Other
devices and the browser stay signed in. Account-wide security actions and Sign out other sessions still have
their ordinary, wider effect. A device label or local installation identifier never identifies an account or
authorizes an API request. See the [issuer protocol](../services/auth/README.md#device-authorization).

### Importer and account-wide consent

The platform-owned importer authenticates as its automated actor through the ordinary key/token endpoint.
Its adopted authorities are `subject:create`, `subject:batch_write`, `source_fence:read` and
`media:import_from_url` on Global. The [current credential configuration][importer-credentials] additionally
requests `statement:propose` and `media:read_reservation`, plus `source_statistic:write` for VNDB; those scope
differences remain explicit gaps. Website-only `media:complete` is not importer authority. Ordinary Imports
requests stay proposal-only; explicit local review acceptance and adoption are separate exact-intent native commands.

Consent means current consent. Issuance requires a registered ready client and readable current consent. Every
account-wide reduction of API consent or API client rights is Access-first: prevent new issuance, fence each live credential owner and
advance its floor before the reducing Auth write. Deleted owners need no new barrier. Automated consent can be
widened only by an approved operator opening for its exact client/scopes; consent endpoints and an operator-opened
session may reduce it. Barrier completion clears only its own fence, and fresh sign-in while fenced is refused.
[Auth's HTTP contract][auth-http] owns pending ceilings, revisions, barriers and reviewed writes.

Allow binds the reviewed account, request and union of existing grants with requested registered scopes. It cannot
remove same-account grants added since review. A stale union requires a new explicit review, without automatic
retry. A nonempty Security reduction likewise binds reviewed intent or refuses a stale review; explicit remove-all
retains its meaning. Operated principals and pending reductions keep their existing restrictions. Browser leases
fence browser work only; native preparation and command admission remain authoritative.

The verified token selects the authenticated actor, client and any general delegating principal.
A publishing command can select a different public author only through a scoped assignment.
A principal creates an assignment binding actor and validity. Its canonical reference is
`urn:rezics:request:<principal-uuid>:<request-uuid>`. Attribution identifies actor, third-party client, delegator
when present and the native operator marking for automation. Delegation does not impersonate the principal.

`effective permission = actor grants ∩ current client-consented scopes ∩ principal grants (if delegated)`.

Decision: native policy consumes the declared deadline fact defined in [section 9](#9-time), while `live` fences read
freshness. Grant acceptance uses Auth-issued assignment tokens and checks grant/revoke with the same bearer.
Own-account authority remains explicit advice.

Each operand can deny independently. Unknown actions and missing evidence deny; native resource, time,
suspension, revocation and fence floors remain. Signed-in identity, a role label, page advice or review link
establishes no allowed action. Consumers use supported Access preparations rather than reproduce this formula.
Parent Kernel Content and worker `createWorkerAuthorization` share one Realm-aware wrap of that mounted Access.
Decision: resource Access retains an uncertain command with its original caller and transport across departure
and return; only explicit retry may send it, and a later refusal cannot settle the earlier unknown outcome.
Session replacement retires its callbacks and private observations; it never lends the replacement session to that command.
The existing anonymous public floor remains resource/catalogue-bound and subject to applicable denials; a
narrower token does not remove public visibility. Extraction introduces no baseline allowance or old/new allow-OR.

Creation is authorized on the existing parent at command T. Ordinary active-account creation comes through a
standing parent grant to `active_accounts`. Each declared new insertion initializes its type-defined roles exactly
once; a manifest admits at most 16 resources in one partition, rolls back missing initialization and initializes
none on replay. Creator ownership uses role IDs, never copied action lists. Communal templates may be empty.

The sole platform root is Global, route `0`, ID `00000000-0000-8000-8000-000000000000`. Its first governance
holder is an explicitly named active human installed by deployment bootstrap with a one-time marker and audit.
Subsequent grants use the formula. Only `moderation:takedown`, `moderation:read_reports`, `post:erase`,
`media:erase` and `access:grant` may use the same action held on Global instead of the target. Commands audit this
reach. Grantors need `access:grant` and cannot grant actions they lack. Renouncing one's own direct grant may omit
`access:grant` only when client scopes cover every revoked action; group or other-account grants have no exception.

[Native Access][access] owns released evidence preparation, authoritative time, replay/deadlines, currentness,
resource denials and bounded permission operands. [Kernel commands][command] own receipts and execution;
[History/Work](../services/kernel/src/history/README.md) owns durable execution rather than a second Accounts
mechanism. New person-attributed effects restore the immutable initiating identity's current authority; mechanical
completion of a committed platform decision remains narrowly bound platform work. Private result disclosure
requires current authority; a receipt or workflow approval is no durable permission.

Unavailability stays distinct from denial: exhausted deadlines, pool waits, connections or transaction retries
retain their retryable 503 domain answers and cannot become a permitting branch. Revoked callers cannot read a
stored result or repeat an effect. The native contracts retain authorization before receipt lookup, fixed request
deadlines, exact client/delegation digests, self-authority-removal replay restrictions and bounded cleanup continuations.

Composed native grant clients register scopes from the installed action catalogue that Access uses, including the
internal actions a delegated role needs. Mounted HTTP actions alone do not define that scope ceiling.

Decision: the mounted resource-access route imports only declared public entries: Accounts' resource data and recovery
visits, and the content-owned post-command session source. It keeps no second session observer.
The route owns recovery navigation; the session source owns the retained command. A grant or profile readback shows
current state but never acknowledges an unknown write. Only the exact original command response settles that write;
an acknowledged write with failed readback recovers its read without repeating the effect. Scope registration,
current consent, resource grants and recovery of an earlier command remain separate checks.

Decision: a 2xx grant response saves a write only when its body exactly acknowledges the submitted resource, subject,
actions or role, and validity. Preparation is the `preparing` problem code or type; `dependency_unavailable` is the only
other problem form, and it stays unavailable.

## 5. Organizations and memberships

Organizations cannot hold credentials, be a token's subject, or act through shared credentials. Human members
act with their own attribution, or an organization operates an automated actor. Organization roles are `owner`
and `member`, with at least one owner; resource-specific permissions remain ordinary grants. Creating an
organization requires `organization:create` on the Global Context and makes the initiating human its first
owner. See [lifecycle.ts][lifecycle], [operator.ts][operator] and [Organization creation][access-organization].

Permission evaluation starts from the actor's membership inverse on the actor anchor, which is a superset,
never membership authority. Join reserves the inverse first; leave removes authoritative membership first and
the inverse last, through durable work. Only resource-matched organizations or Realms are verified through their
own anchored current-membership reads, never a [cross-partition join](architecture.md#data-access). Missing inverse coverage or a missing Realm
adapter fails closed. See [membership-inverse.ts][membership-inverse], [membership-work.ts][membership-work] and
[permission.ts][permission]; [Membership work][access-membership] describes the Realm port.

The organization member page observes the current viewer role, disclosed public identities and a bounded current
roster through its dedicated native source. Roster admission and each role-change, removal or supported self-leave
advice are separate installed `organization:membership` checks. Read-only last-holder advice uses the existing holders predicate and explains the last-owner
restriction; it never authorizes a write, and the membership command repeats its current native checks under lock.
Missing public identity uses a presentation fallback, while an unavailable roster remains distinct from an empty one.
Show the full account ID before selection when no handle is disclosed. Otherwise keep it available beside
the handle. Review repeats the exact target ID and change consequences with any matching current public
identity. Name the requested action even when the roster lacks the target. Only show a role transition
when the current row supplies a distinct source role. Cancel returns to the initiating control when available.
Page cursors bind the current viewer and organization. The exact selected-member read remains the reservation/version
source for a command; roster rows and advice never replace it. Owner leave retains command locking and
pool-preflight restrictions. Unsupported leave remains unavailable.

An account may have at most 1,000 role-bearing organization and Realm memberships combined, admitted atomically
on its actor anchor; exceeding the cap returns `membership_limit`. Following a Realm is not membership and does
not consume a slot. This bounds candidates without dropping possible grants as a resource's ACL grows.
[membership-inverse.ts][membership-inverse] and [permission-inverse.sql][permission-inverse] enforce that limit.

Deleting an organization is a selected Auth account operation with its own private review, retained step-up key and
unresolved-command recovery; it is not account erasure. Auth owns its bounded response, browser descriptor and cleanup
rules in the [Auth page contract](../apps/auth/README.md#delete-organization) and
[Auth service contract](../services/auth/README.md#organization-deletion-review). Account erasure remains governed by
[Deletion](deletion.md).

### Realms and Spaces boundary

Content owns Space/Realm resources and their content; Accounts owns membership and Access, Semantic Contexts
and definitions, and Web the controls. A Space address or follow grants no membership or resource authority.
Realm participation can be public without membership. Direct owner/moderator resource roles are not membership
roles; creating a Realm does not create an owner membership. The
[Realms/Spaces report](research/accounts-design-realms-spaces.md) supports retaining the current public self-join
and direct manager-add model. There is no implicit invitation, recipient approval or request-to-join feature.
Decision: one current exact Realm manager can remove another ordinary member through the existing Accounts
membership workflow. The Realm command requires the reviewed roster authority and membership episode and
commits an attributable receipt. The worker rechecks current manager authority and direct owner/moderator
protection before ending the exact reservation. It creates no ban, changes no direct role and preserves the
Space follow. The former member can join again under ordinary admission. Self-leave and protected-ban cleanup
keep their installed authority and effects. Direct roles and tester gates remain resource grants.

Ban and membership publication retain current authorization. At commit, a protected ban hides ordinary member
reads and denies self-join and manager-add before native membership removal settles. Protected bans override
independent grants, own-list candidates and pending inverse cleanup; public reads retain anonymous disclosure.
Bounded durable cleanup removes membership and its follow. Unban restores neither membership nor follow;
explicit readmission can recreate both afterward. Decision: retain the existing protected-ban writer and test
ordinary-member pending cleanup separately from independent-grant and public controls. The transition producer owns settled hold retirement
and account deletion entry, proving the committed/cancelled generation. Inverse release, synthetic settlement
or leave to bypass a settled hold cannot replace that transition.

Web can settle pending join/leave using existing member and participation reads. Accepted 202 is not settled
membership; arbitrary participation denial is not evidence of a ban. No workflow-status API is selected here.
A sole explicit Realm owner cannot leave or hand back ownership before transferring it. Native role revoke,
demotion and interval closure use the same locked last-holder guard. Transfer establishes the new direct holder
before releasing the exact current source grant in one command. An already explicit recipient keeps its current
open-ended owner interval and its original transaction identity. Action copies and organization membership do
not establish explicit ownership. Community calls `assertRealmOwnerMayLeave` at leave acceptance and again
when publishing the membership change.

#### Realm succession after account erasure

An owner can create, receive or claim a Realm without joining. Community discovers direct ownership at the
committed erasure instant independently of membership. Access decides succession from current direct identity
grants on that exact Realm. Only roles installed in the service catalogue count.

1. Keep all remaining active explicit owners and their original grants. There is no primary-owner election.
2. If none remains, grant ownership to the longest-serving active `community.realm.administrator`, then
   `community.realm.moderator` if no administrator qualifies. The built-in catalogue has no administrator.
   Within a role, the earliest start of the current grant wins, then the lowest account UUID.
3. If neither role qualifies, mark the Realm orphaned. Ordinary read and discussion rules still apply.
   Governance stays read-only.

Neither ordinary membership nor direct `community.realm.member` or `community.realm.standing` grants confer
governance. Group roles, copied actions, creator history and Global grants cannot supply a successor. A missing,
suspended or temporarily fenced candidate keeps the decision pending. Excluding a deleted account requires its
committed erasure and tombstone. Retries recheck unsettled evidence and preserve a settled operation and episode.

The original orphan episode starts at the committed erasure instant. After 720 hours, an authenticated account
with current `realm:read` and `realm:participate` may request ownership once in that episode. Elapsed time and
request order grant no ownership. Approval requires direct Global `realm:approve_claim`, the same active orphan
episode, a pending request and an eligible claimant. Approval installs the native owner grant and clears the
orphan state atomically. Global `realm:manage` supplies no bypass.

[Access](../services/kernel/src/access/README.md#native-realm-ownership) owns grant evidence, bounded selection
and application. [Community](../services/kernel/src/community/README.md#ownership-succession) owns the erasure
participant, Realm state and claim requests. Only their joint Realm transaction can settle succession.

### Follows boundary

Commerce owns the [Library follow edge](../services/kernel/src/library/README.md#follow), derived maintenance
and Library erasure; Accounts supplies current actor/client/principal authority and membership/lifecycle
boundaries. Web owns controls. The [follow report](research/accounts-design-follows.md) supports this selected
own-edge removal rule: deleting an existing own follow requires current own-account `follow:delete` client
scope, actor grant and delegated principal authorization when applicable. Removal remains possible when the
target is hidden, deleted or otherwise unavailable, using the stored original edge without disclosing target
data. This does not waive account standing or fresh authorization before replay. Create/refollow still requires
current target eligibility bound to command T. Library preparation admits a stored removal without visiting the target,
so unavailable-target removal is allowed.

A follow grants neither membership nor access. Explicit negative intent survives delayed Library/membership
work; leaving a Realm does not unfollow its Space. Account follows address the agent Subject, not a new Account
edge type. [Private follow counts](library/private-follow-counts.md) remain manager-only aggregates with no follower
list or public-zero fallback; represented source metadata is not count readiness. Global gate ordering and
`403 platform_closed` remain unchanged. The exact count-only concealment exception needs Root adoption and
Library/HTTP coordination; this contract does not silently change it to a global 404.
Follow controls use the shared Kernel Client recognition to distinguish platform closure from target denial.
The disposable Library outcome fixture initializes its Definitions release through the Definitions owner and checks
the active digest through the mounted read.

The signed-in Profile toolbar reopens the active account at the current handle resolved from its immutable ID.
It offers incoming counts for the exact agent Subject only after the native private target read admits it.
The target read supplies count authority independently of Profile-edit advice. The toolbar receives only the destination.

Realm membership itself does not prevent account deletion. Its inverse survives until authoritative leave or
post-erasure cleanup; only its in-flight publication transition holds deletion. Exact native committed-publication
or cancellation proof closes that transition through the shared durable workflow. Fresh generations prevent an
old receipt from closing a later transition. [Realm transition coordination and deletion entry][access-transition]
owns the implemented proof binding, crash recovery and bounded legacy reconciliation protocol. Organization
ownership and operator responsibilities retain their existing deletion barriers.

## 6. Auth ownership and registration

Decision: retain the native account, session and consent contracts and catalogue-derived website scopes; qualify
the installed Auth renderer before replacing production behavior already supplied by those owners.

Deployment binds the installed `/auth/callback` and sign-out return to canonical website origins through
`createAuthDeployment`. It requires the native challenge and private recovery-delivery adapters, registers the
catalogue-derived website ceiling and starts the native host before publishing Auth/Web configuration. Security
uses the same catalogue for its response bounds; configured website scopes do not enlarge existing sessions.
Startup client matching observes the current registration under its existing native lock; a concurrent insertion
receives the same exact-match decision, and refused matches leave no pending consent transition.

Auth owns credentials, login/recovery email, native sessions, refresh families, authentication evidence, signing
keys/JWKS, client registration, consent and token issuance. Access owns handles, profiles, state, operator and
membership relations, grants, birth dates, content preferences and private account data. Better Auth's
`user.id = account_id` identifies a credential owner, with inert mandatory profile placeholders rather than a
second public user. Email stays in Auth; other services needing delivery use a trusted Auth port, not an address
copy. See [service.ts][auth-service], [Auth schema][auth-schema], [account schema][schema] and
[Application boundary and configuration][auth-boundary].

Private preferences are self-service account data: even a grant to another account does not bypass the
actor/path equality check. An operator-opened session changes the automated account's preferences as that
account. [Account preferences][preferences] owns spoiler, suitability, shelf, editor, sidebar and notification
settings. [Viewer preferences][access-preferences] defines their defaults and update contract. Content retains existing
notification delivery and storage; Web owns settings/inbox and consumes a bounded preference-page projection on the
existing GET/PATCH; Accounts remains the catalogue and command owner. The
[notification report](research/accounts-design-notification-preferences.md) is adopted with that ownership,
superseding its alternative delivery allocation. Minimal scope remains in-app replies, mentions, thread-watch
notices with a distinct default-on `thread_watch` preference, and required moderation/report/appeal outcomes, with no
quiet-hour, channel, sender or conversation expansion.

An optional-send decision becomes final at the actual recipient notice commit, using the current native
preference/account cut and existing current resource Access. Content must durably preserve suppression and
replay identity so crashes, retries or stale positive work cannot resurrect a suppressed send or duplicate a
notice. The current `notificationAllowed` helper is a boolean read, not a commit witness; its existence and the
notice unique key alone do not prove this selected race outcome. Required moderation, report and appeal
outcomes remain available independently of optional toggles, including the existing suspended-recipient policy;
missing, pending or deleted recipients retain their refusal. Inbox/target reads apply current disclosure again.
The manager coordinates this consumption boundary with Content and Web in their owner documents.
Notice fixtures provision sources with ordinary Global creation receipts, sequential native boards, and
`seedGovernanceAuthority` for `thread:read`/`post:read` because those actions are not Global-reach and Content
owner roles omit `access:grant`. Isolated notification effect hosts install native History and bind `KERNEL_RECEIPT_KEYS`
onto their pool from `workerTestEnv` before enqueue, matching the production worker; bun test
preloads and parent-pool WeakMap bindings do not apply to that child. Account-erasure notice fixtures consume
`post.published` as notice authority. Native source-set commands cannot return `noEffect` after begin registers
the seal-guard callback.

Turning an optional kind off affects future optional sends, not old inbox entries, content authority or follows.
Preserve effective defaults, null-reset merge patch, shared `expectedVersion` CAS, idempotency and self-only
session/CSRF behavior. A matching receipt is historical acknowledgement, not current readback. Web must keep an
ambiguous save distinct from Saved, retain its original input/key for resolution and use fresh GET/replay as
appropriate. When a current catalogue is available during restore-defaults review, the draft shows its defaults
for optional kinds. Sending a reviewed reset requires current reset advice. Failures cannot fabricate effective
defaults. Unavailable unread data must be distinct from real zero. Current count measures capped stored
candidates, not the Access-filtered visible inbox population.

Reading, notifications, shelf, editor and the sidebar share one preferences version. The
[sidebar](../apps/web/src/shell/sidebar-settings.ts) saves the signed-in account's layout across devices.
On a version conflict, Web reads the current layout. If it already matches the requested change, that read
confirms success. If only other preferences changed, Web can retry once with the current account version.
A competing sidebar edit requires review. Web confirms each successful save with a fresh owner read.
[Application Data](../services/kernel/src/application-data/README.md) stores Launcher choices under separate
record revisions and dedicated read and write permissions.
[Browser game save privacy](../apps/web/src/settings/README.md#browser-game-save-privacy) covers
per-game review and deletion in personal Account settings, independently of connection permissions.
Reading defaults to `spoilerLevel: 0` (0/1/2) and `suitability: blur` (blur/show). Summaries remain spoiler-safe.
Reset uses PATCH with those defaults, the reviewed `expectedVersion` and `account:update`. Shelf stores only
overrides. URL choices take precedence, absent fields inherit consumer defaults and `shelf: null` resets
overrides. A consumer may implement only part of the catalogue. Unknown or malformed advice stays unavailable.

Preferences are self-only, including an operator-opened session acting as its automated account. Another account's
grant does not bypass equality. GET needs `account:read`; PATCH needs `account:update`, the shared expected version,
ordinary idempotency and current authorization before replay. Unchanged values preserve version and absent storage;
returning to defaults after changes retains the advancing version. A stale version requires review. Merge patch
null removes overrides; unknown/mandatory notification keys or invalid values reject the whole patch. Native bounds,
closed catalogues, envelope fields and whole-call costs live in [Viewer preferences][access-preferences].

Growth fixtures retain maximal 32-layout shelves at every declared scale and prepare their JSONB value once per seed
transaction. They write every route-valid account, preference, grant and receipt row in serialized 2,048-account
batches, then commit before maintenance. Production preference SQL and cost bounds stay unchanged.

`board_activity` is a distinct optional in-app kind. Thread watch uses `thread_watch`, never an overloaded Follow.
There is no email delivery or backfill. Web and Performance own Settings/account-page presentation; Content owns
notice delivery. Consumers do not own native preference policy or infer success from an ambiguous response.
Settings verification keeps original-command retry only while the command is uncertain without a matching receipt.
[Download my data](../apps/web/src/settings/README.md#download-my-data) offers selected profile, preference
and watch data plus the separate private Library and Collections archive. For remaining categories and
after deletion use the published privacy contact. Auth's public `/privacy-contact` page links to the same configured
contact as deletion review and is available before or after account deletion. A complete cross-product archive, account block/mute
and expiry policy are outside these account interfaces.

Auth is the configured OIDC issuer at `auth.rezics.com`; signing keys and its database credentials stay out of
the kernel and clients. Login, consent and security pages belong to Auth, with main-site settings reached
through the website BFF. Cookie caching is disabled, so session revocation cannot be bypassed by a cached cookie.
See [issuer.ts][issuer], [better-auth.ts][better-auth], [Website client][auth-website] and
[Ordinary native host assembly][auth-host].

Approved account operations use the actual same-host Auth assembly: start `createAuthHost`, serve its wrapped
`handler`, and supply real native approval/admission ports and the owned Auth pool lifetime. Serving only
`service.handler` omits that transport; missing bindings remain unavailable. The fixed
`rezics-auth-account-operations` client has exactly two profiles, `organization:create` and `account:delete`,
with their deduplicated union as its ceiling. Login stays scope-empty; website scopes are not unioned into it.
Operation key/body, initiating account and normal confirmation survive step-up and are bound to fresh approval.
The [Accounts/Auth report](research/accounts-design-accounts-auth-deletion.md) distinguishes this implemented
assembly from missing production page triggers and general management UI. The authenticated [client inventory](../services/auth/README.md#security-and-deletion-preflight-inventory)
and [developer console](../apps/auth/developers.md) have dedicated transports. Other operations require their
own concrete adopted transport. Native
methods, descriptors or proposed ports are not callable page APIs. Comparative password, confirmation,
controller-review and security-notification recommendations do not change their existing policy here.

Registration is durable: reserve a pending account and handle in Access, install credentials in Auth for that
same ID, then activate the account and claim. Credentialless automation skips credential installation. Expired
pending reservations release their handle, and orphan credentials cannot authenticate without an active Access
account. See [registration-proof.ts][registration-proof], [lifecycle.ts][lifecycle] and
[workflows.ts][workflows]; [Durable account workflow host][auth-workflows] explains evidence and retry ordering.
Auth reads signup requirements and the current viewer after the page mounts through its same-origin POST BFF, so
the issuer receives the browser Origin and cookie under the existing private-read boundary.

Auth owns its bounded session, verification, key and consent-erasure maintenance in its own process and DBOS
system schema. Kernel modules share the kernel worker; they do not receive Auth database credentials or a new
maintenance RPC. [host.ts][auth-host-source] and [maintenance.ts][auth-maintenance] implement the Auth host;
the separate [website-maintenance.ts][website-maintenance] adapter still targets kernel worker composition for
protocol expiry and has not converged on that ownership rule.

### Native Auth metadata privacy

[Auth's native metadata contract](../services/auth/src/metadata-privacy-contract.md) owns client contacts,
client/resource free fields and private creation-record custody. A client owner is one party, never evidence
that no other person occurs. Personal writes require the actual source-approved subject and current native
actor, acting human, operator, delegated principal and issuer-client context before any copy is created;
JSON, email, handle and ciphertext inspection cannot establish those roles. These attribution fields grant
no permission, scope or credential authority.

Auth adopts whole-field purge of unclassifiable historical free metadata, after any actual consumer retires.
Unknown creation/release witnesses remain safely pending; encryption and expired credentials do not prove
consumer retirement. Native discovery uses role-first indexes and existing Auth erasure progress. Shared
copy handoff and the original delayed-consent lifecycle remain required. The contract labels its concrete
schema/caller proposal and missing owning interfaces explicitly; it adds no runtime personal metadata API,
retention exception or completion flag. Existing client registration and the dedicated two-scope Auth page
operation client retain their exact party/scope-set contract.

## 7. Controllers and catalogue identity

A controller is the private real person or legal entity behind an account. A person's default identity is one
unoperated actor; alternate human identities must declare the same controller, and undeclared alternates are
abuse. Neither public identity nor tokens disclose that association. Independent review
excludes the proposer's controller set, including an automated actor's operator and delegator; organization
managers act as their own controllers. Review approval binds controller and current `authn_epoch`, lasts ten
minutes and is invalidated by a raised floor; there is no separate `control_epoch`. The [account schema][schema]
has private `controller_id`, but [workflow-approvals.ts][approvals] implements operation approvals, not this
independent-review/alternate-controller registry. That part of the contract is not yet implemented.

Controller-domain budgets and reservations use quota accounting, separately from account-class write rate
limits. The base's [write-rate.ts][rate] implements only the latter; no controller-domain quota ledger is
implemented in Access.

Rating counting is a separate implemented relation: [rating-counter.ts][rating-counter] derives a private
counting key from the account's operator at T, or the account itself when unoperated, with relation history for
delayed votes. It does not consume `controller_id` or enforce declared alternate human identities. The
[Rating counting key][access-rating] and [rating README][rating] own the counting and voting details.

Catalogue people, publishers and groups are subjects, not login accounts. A claim needs reviewed representation
evidence, creates a public profile link and grants no catalogue editing rights. Verification is gated and may be
released by the account or revoked by governance; evidence remains private. See
[agent-verification.ts][verification], [agent-verification-work.ts][verification-work] and
[Agent verification policy][access-verification]. An account may claim multiple subjects for its pen names;
the base stores a single current verified subject on the account and does not yet implement that multiplicity.

Access records immutable verification and reversal source intents in those original account-home commands.
The original workflows now require native identity publication, including both fixed participants, before their
success stages. A missing coordinator or original historical custody retains the same retryable work and receipt;
it does not establish verification. The [Semantic source boundary](../services/kernel/src/semantic/identity-epoch-contract.md#accounts-source-intent-and-workflow-boundary)
records the delivered verifier and the remaining native delivery, historical recovery and erasure-custody gaps.
Each success stage (page write, completion, finish, and the reversal's page removal and finish) follows one bounded
publication of the exact original job, redriven while unavailable. Accounts owns the original-home reader
(`ACCOUNT_IDENTITY_SOURCE_DECLARATION`) and admits it at Source original/prepare/checkpoint/finish multiplicities;
runtime debits that body once. Source's reached-body declaration stays Source-owned. History selectedCommandCalls and Library's original
declaration compose as reached children. Whole original-work admission still names Core's
event-callback prepare/checkpoint/finish and History's Recovery/SDKPhysical operands; Accounts
does not substitute a partial declaration for that whole. Independent publication and readback
continue without waiting for those remaining owner operands.

## 8. Platform gates

Every mounted route declares `x-exposure: public` or `gate:<group>`; composition refuses missing or invalid
declarations. Groups use feature names matching `^[a-z][a-z_]{0,62}$`, excluding `any`, `open` and `close`.
An ordinary closed group needs `gate:<group>` or `gate:any` on the Global Context for both actor and optional principal,
within the route action's client scope. Anonymous and ungranted callers receive the same `403 platform_closed`
before domain reads. See [declaration.ts][gate-declaration], [admission.ts][gate-admission] and
[Platform gates][gates].

Ordinary grants administer gate access. On Global, `gate:any` covers delegation of individual gates.
Grant-only groups require an explicit account grant for entry and cannot open to the public. Opening or
closing a group changes temporal catalogue data through idempotent
`POST /v1/platform/exposure/{group}:open` or `:close`, authorized by `exposure:open` or `exposure:close`.
Gate state is read at each request's T without caching. Organization creation also uses the `organizations`
group through the internal admission port; deletion is never gated. See [gate routes][gate-routes],
[gate catalogue][gate-catalogue] and [account operation transport][account-transport].

The hosted [Vault](vault.md) beta requires an active, unfenced actor with a current direct `gate:vault`
grant on Global. A staff role, `gate:any`, group membership and a platform opening give no Vault access.
Revoking the grant stops future hosted use. Regranting or raising the authentication floor requires fresh
pairing. The gate has no effect on local unlock or offline use. See
[hosted Vault administration](../services/kernel/src/access/gates/README.md#hosted-vault).

The [Platform administration page](../apps/auth/README.md#platform-administration) on the Account origin
lets a human who currently holds the direct Global `platform.governance` role verify with a passkey, review
one account, change product admission and inspect recorded operator activity. The role allows management.
The governor still needs a direct grant to use each closed product. The page cannot install or transfer
the governance role. [Native authority and data limits](../services/kernel/src/access/README.md#platform-administration)

Decision: after a recorded open or close, an explicit new review can select the next operation in the same visit.
The previous operation and receipt remain visible until that selection. Failed current-state readback requires a
reload before another review; an unknown command remains bound to its original group, action, key, body and retry
continuation. A supplied local `WEBSITE_CONFIGURATION_FILE` remains the registered and requested scope ceiling;
mounted composition supplies the default only when no artifact is selected. Reconfiguration does not expand an
existing session or refresh grant: the operator signs in again for new consent.

OpenAPI and `visibleOperations(viewer)` omit operations the viewer cannot use. A future MCP adapter must build
its tool list from that same port. `GET /v1/platform/exposure` returns only sorted admitted mounted groups and
uses `no-store`; absence means closed, without revealing inaccessible group names. See
[visibility.ts][gate-visibility], [admitted-groups-route.ts][gate-groups] and [Platform gates][gates].

Accounts owns local persona, `seed.env` and exposure composition. Within `task seed:dev`/`task dev:persona`, showcase
setup opens required closed groups through existing platform commands, including POST Search `search` and
`search_advanced`. Failure stops setup with the native error and retry task. Production defaults, native checks and
deferred public scope remain unchanged; local opening does not admit production operations.

## 9. Time

One trusted [kernel clock][clock] supplies authoritative T for command attempts and non-command Access checks;
production uses the system clock, without request overrides. Grants, role assignments, memberships and denials
use native `tstzrange` validity at T, with `WITHOUT OVERLAPS`; cleanup is not an expiry correctness barrier.
See [permission-time.sql][permission-time], [permission-check.sql][permission-sql], [schema][schema] and
[Evaluator time][access-time]. Decision: `permission-check.sql` returns that deadline operand as one `deadlineLive`
column plus statement-level `live`. Native policy, scalar, explicit and batch deadline decisions read only
`deadlineLive`; statement freshness (`live`) stays separate, and the transport checks `live` independently. Native
receiving keeps the compiled SQL `deadlineLive` projection as the Access deadline fact. The native projection byte
bound reserves both returned fields.

Bearer credentials originate outside the kernel: `iat`, `exp` and every bearer-expiry comparison use wall time.
Kernel-issued approvals, operator openings, registration proofs, capabilities and cursors use kernel T. An
identity's expiry retains its issuing clock; crossing clocks carries remaining duration and reconstructs the
deadline on the receiving clock, never compares foreign instants. Thus a kernel approval capped by a bearer
stores its remaining bearer lifetime in kernel time. The base still uses the injected kernel clock for bearer
verification and stores absolute JWT expiry in approvals: [authenticate.ts][authenticate],
[Access composition][access-index], [approved-identity.ts][approved-identity] and
[workflow-approvals.ts][approvals] have not completed this separation; the credential opening in
[operator.ts][operator] also caps kernel expiry with an absolute bearer instant.

Request/evidence deadlines remain real-time budgets; database guards use the database clock and remaining
duration, separately from T. Retries retain the fixed request deadline. [deadline.ts][deadline],
[permission.ts][permission] and [unavailable.ts][unavailable] carry those checks; the
[Evaluator time][access-time] section describes their clock boundary.

## 10. Write rate limits

Write admission is a shared pipeline stage, using account class × operation family; ordinary writes spend one
unit and bounded request batches reserve their units once. Durable chunks restore their initiating identity and
spend once per immutable chunk index, without charging an exact retry twice. Authentication, gates and
authorization remain required even with rate budget. See [write-rate-stage.ts][rate-stage],
[write-rate.ts][rate], [write-rate-budgets.ts][rate-budgets] and [Write rate][access-rate].

Counters and chunk ledgers are partition-led `UNLOGGED` operational data: account route for an actor, a route
derived from the identity digest for anonymous traffic. Crash loss or partition movement may reset budgets;
they are not a global singleton. A standalone counter spend holds the authenticated account's deletion barrier
through commit and may defer the WAL flush for that tuple lock. A spend on a caller-owned transaction inherits its
durability setting. Bounded expiry retains the 48-hour cleanup grace. A spent budget returns 429
with `Retry-After`; unavailable limiting fails closed as retryable 503. See [write-rate-counter.sql][rate-sql],
[write-rate-expiry.ts][rate-expiry], [write-rate-stage.ts][rate-stage] and [Durable bulk][access-bulk].

Auth separately limits login, recovery and step-up attempts with native Better Auth rate limiting backed by
atomic `UNLOGGED` counters, and guards signup/recovery with Turnstile. Those controls do not replace kernel write
budgets. See [rate-limit.ts][auth-rate], [turnstile.ts][turnstile] and [Auth host][auth-host-source].

## 11. Suspension, takeover and deletion

Suspension and session revocation are Access-first: advance the epoch floor and commit the fence/receipt before
Auth revokes sessions and refresh authority. Revocation is the subject's own freshly authenticated action or
a governance action on the Global Context; an Auth failure returns `revocation-failed` while preserving the
committed fence. Takeover/recovery installs new credentials only against that exact receipt and clears its fence
only after trusted new-establishment proof. Reinstatement never restores old sessions or lowers the floor.
See [session-revocation.ts][session-revocation], [suspension.ts][suspension], [auth-barriers.ts][auth-barriers],
[recovery-completion.ts][recovery-completion] and [Session revocation][access-revocation].

[Deletion](deletion.md) owns erasure: account deletion is final at fresh, typed confirmation of the current handle
after NFC and case-folding (handleless accounts skip that field). Private data is purged by bounded durable work.
Public identity tombstones keep `{ id, state, kind }`; retained contributions carry `{ displayName: 'Deleted account' }`
with no account id, through [lifecycle.ts][lifecycle], [account-workflows.ts][account-workflows] and
[Account deletion policy][access-deletion].
Operators must resolve operated-account responsibilities and organizations their ownership constraints before
the barrier, while statutory erasure requests remain independent; expired cleanup cannot restore identity or
release a hold, and [Auth consent erasure][consent-erasure] removes consent after the access-token lifetime.

Immediate refusal at the barrier, native Auth local proof, shared-copy minimization, eleven-owner closure and
external/backup disposition are separate completion claims. As traced in the
[Accounts/Auth report](research/accounts-design-accounts-auth-deletion.md), native consumer proof may retire
after durable copy handoff without waiting for shared history's global acknowledgement; global completion still
requires that acknowledgement and every applicable owner. The existing receipt-key, preference-copy and universal
shared-history producers retain that dependency order. No new closure harness or substitute acknowledgement is
selected.

Retry and restore preserve the original source obligation/version/T, captured epoch floor, applicability and
original 310-second consent due time. Neither a new local receipt nor a restored timestamp renews the delay or
authority. [External custody](../services/auth/src/external-custody-contract.md) owns the selected disposition;
its restore-source tuple/feed and receiving-copy APIs remain explicit missing interfaces, not existing exports.
Database/deployment owners must isolate restored generations until current native and external replay admits
them. Local absence, enqueue, TTL, callback success and coordinator completion do not independently prove
external or backup erasure. No provider, retention schedule or deleted-account restoration policy is added.

[access]: ../services/kernel/src/access/README.md
[auth]: ../services/auth/README.md
[schema]: ../services/kernel/db/access/schema.sql
[account-data]: ../services/kernel/src/access/account-data.ts
[lifecycle]: ../services/kernel/src/access/lifecycle.ts
[authenticate]: ../services/kernel/src/access/authenticate.ts
[membership-work]: ../services/kernel/src/access/membership-work.ts
[handle-policy]: ../services/kernel/src/access/handle-policy.ts
[handle-reserve]: ../services/kernel/src/access/lifecycle-handle-reserve.sql
[web-agent-actions]: ../apps/web/src/features/pages/agent-actions.ts
[web-profile-reader]: ../apps/web/src/features/pages/account-read.ts
[web-profile-header]: ../apps/web/src/features/pages/account.tsx
[account-routes]: ../services/kernel/src/access/routes.ts
[public-views]: ../services/kernel/src/access/public-views.ts
[operator]: ../services/kernel/src/access/operator.ts
[membership-inverse]: ../services/kernel/src/access/membership-inverse.ts
[permission]: ../services/kernel/src/access/permission.ts
[approvals]: ../services/kernel/src/access/workflow-approvals.ts
[account-workflows]: ../services/auth/src/account-workflows.ts
[suspension]: ../services/kernel/src/access/suspension.ts
[operator-fence-work]: ../services/kernel/src/access/operator-fence-work.ts
[reinstatement]: ../services/kernel/src/access/reinstatement.ts
[auth-service]: ../services/auth/src/service.ts
[importer-credentials]: ../services/importer/src/api/credentials.ts
[better-auth]: ../services/auth/src/better-auth.ts
[credential-effects]: ../services/auth/src/credential-effects.ts
[passkeys]: ../services/auth/src/passkeys.ts
[website]: ../services/auth/src/website.ts
[request-access]: ../services/kernel/src/request/access.ts
[barrier-proofs]: ../services/auth/src/barrier-proofs.ts
[auth-barriers]: ../services/kernel/src/access/auth-barriers.ts
[signing]: ../services/auth/src/signing.ts
[command-admission]: ../services/kernel/src/access/command-admission.ts
[refresh-patch]: ../patches/@better-auth%252Foauth-provider@1.8.0-beta.13.patch
[web-session-routes]: ../apps/web/src/session/routes.ts
[web-session-store]: ../apps/web/src/session/store.ts
[media-routes]: ../services/kernel/src/content/media-routes.ts
[command]: ../services/kernel/src/command/command.ts
[permission-sql]: ../services/kernel/src/access/permission-check.sql
[access-index]: ../services/kernel/src/access/index.ts
[unavailable]: ../services/kernel/src/access/unavailable.ts
[permission-inverse]: ../services/kernel/src/access/permission-inverse.sql
[auth-schema]: ../services/auth/db/schema.sql
[preferences]: ../services/kernel/src/access/preferences.ts
[issuer]: ../services/auth/src/issuer.ts
[registration-proof]: ../services/kernel/src/access/registration-proof.ts
[workflows]: ../services/auth/src/workflows.ts
[auth-host-source]: ../services/auth/src/host.ts
[auth-maintenance]: ../services/auth/src/maintenance.ts
[website-maintenance]: ../services/auth/src/website-maintenance.ts
[rating-counter]: ../services/kernel/src/access/rating-counter.ts
[rating]: ../services/kernel/src/rating/README.md
[verification]: ../services/kernel/src/access/agent-verification.ts
[verification-work]: ../services/kernel/src/access/agent-verification-work.ts
[gate-declaration]: ../services/kernel/src/access/gates/declaration.ts
[gate-admission]: ../services/kernel/src/access/gates/admission.ts
[gates]: ../services/kernel/src/access/gates/README.md
[gate-routes]: ../services/kernel/src/access/gates/routes.ts
[gate-catalogue]: ../services/kernel/src/access/gates/catalogue.ts
[account-transport]: ../services/auth/src/account-operations-transport.ts
[gate-visibility]: ../services/kernel/src/access/gates/visibility.ts
[gate-groups]: ../services/kernel/src/access/gates/admitted-groups-route.ts
[clock]: ../services/kernel/src/clock.ts
[permission-time]: ../services/kernel/src/access/permission-time.sql
[approved-identity]: ../services/kernel/src/access/approved-identity.ts
[deadline]: ../services/kernel/src/request/deadline.ts
[rate-stage]: ../services/kernel/src/access/write-rate-stage.ts
[rate]: ../services/kernel/src/access/write-rate.ts
[rate-budgets]: ../services/kernel/src/access/write-rate-budgets.ts
[rate-sql]: ../services/kernel/src/access/write-rate-counter.sql
[rate-expiry]: ../services/kernel/src/access/write-rate-expiry.ts
[auth-rate]: ../services/auth/src/rate-limit.ts
[turnstile]: ../services/auth/src/turnstile.ts
[session-revocation]: ../services/kernel/src/access/session-revocation.ts
[recovery-completion]: ../services/kernel/src/access/recovery-completion.ts
[consent-erasure]: ../services/auth/src/consent-erasure.ts
[access-handles]: ../services/kernel/src/access/README.md#handles
[access-preferences]: ../services/kernel/src/access/README.md#viewer-preferences
[access-public]: ../services/kernel/src/access/README.md#public-identity-read
[access-speakers]: ../services/kernel/src/access/README.md#organization-speakers-page
[access-profile]: ../services/kernel/src/access/README.md#public-profile-by-handle
[access-reinstatement]: ../services/kernel/src/access/README.md#operator-reinstatement-fanout
[access-time]: ../services/kernel/src/access/README.md#evaluator-time
[access-organization]: ../services/kernel/src/access/README.md#organization-creation
[access-membership]: ../services/kernel/src/access/README.md#membership-work
[access-transition]: ../services/kernel/src/access/README.md#realm-transition-coordination-and-deletion-entry
[access-rating]: ../services/kernel/src/access/README.md#rating-counting-key
[access-verification]: ../services/kernel/src/access/README.md#agent-verification-policy
[access-rate]: ../services/kernel/src/access/README.md#write-rate
[access-bulk]: ../services/kernel/src/access/README.md#durable-bulk
[access-revocation]: ../services/kernel/src/access/README.md#session-revocation
[access-deletion]: ../services/kernel/src/access/README.md#account-deletion-policy
[auth-effects]: ../services/auth/README.md#trusted-account-effects
[auth-ordering]: ../services/auth/README.md#account-operation-ports-and-ordering
[auth-passkeys]: ../services/auth/README.md#passkeys-and-credential-freshness
[auth-claims]: ../services/auth/README.md#kernel-claim-and-verification-contract
[auth-recovery]: ../services/auth/README.md#guarded-human-recovery
[auth-http]: ../services/auth/README.md#public-http-contract
[auth-refresh]: ../services/auth/README.md#refresh-families-provider-patch
[auth-website]: ../services/auth/README.md#website-client
[auth-boundary]: ../services/auth/README.md#application-boundary-and-configuration
[auth-host]: ../services/auth/README.md#ordinary-native-host-assembly
[auth-workflows]: ../services/auth/README.md#durable-account-workflow-host
[auth-barriers-owner]: ../services/kernel/src/access/README.md#native-auth-barriers
