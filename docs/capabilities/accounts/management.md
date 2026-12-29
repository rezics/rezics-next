# Manage accounts and operators

[Account rules](README.md) · [Organizations](../../products/platform/organizations.md) ·
[Automated accounts](../../products/platform/automated-accounts.md)

The directory shows the signed-in person’s relationships. Opening an organization keeps that
person signed in. [Opening an automated actor’s session](#operators-and-automated-accounts)
changes the acting identity. Review the target and the current operator before offering a change.

## Accounts directory

The account menu opens `/accounts`. Group the current person, Edit profile (`#profile`), Settings (`#account`)
and verification status together, even with no memberships or responsibilities. The status page links to `#verification` and
the personal detail page links to `#profile` for editing. A separate [review entry](../../../apps/web/src/account-verification/README.md)
requires the current reviewer decision. Never make the directory wait for it.

On a wide canvas the personal identity and its links sit beside the directory of organizations and
responsibilities. Stack the identity first when the canvas narrows. Keep refresh with the page heading.
Show software account actions after the people and organizations they can affect. Personal, automated and
organization details keep the return link and refresh together above the identity. Keep the deletion review
separate from routine management actions.

On desktop and phone, keep each identity with its relationship, public handle when available and an explicit
detail destination only when admitted. Read the target
again before offering changes. Keep possible deletion blockers on the affected rows, including an unnamed
responsibility while creation or transfer settles. Reconciliation grants no management link. Only offer
organization creation with positive exposure and an available Auth destination. Auth owns software account
creation and opening.

Opening a detail page carries the two optional directory positions as `fromOrganizations` and `fromOperators`,
each bounded like its source cursor. The detail read uses only its own roster and responsibility cursors.
The **All your accounts** link returns to the localized directory at those positions, which are read again with the current
credential. A same-reader return can restore the two displayed page numbers only when the opener, locale and
directory coordinates match. It carries no page bodies or prior cursors. A new visit starts without inferred
Previous links. The [routed examples](../../../apps/web/src/stories/account/managed-accounts/account-directory.stories.tsx)
use the same guarded route for initial loading, denial, failure, ordinary access and review.

## Managed-account detail presentation

Standalone native reads have ten-second decoding deadlines with cancellation. Optional exposure gets two seconds.
Failure returns unknown, preserving readable inventory and localized recovery.

Each directory, roster and responsibility list has its own position. Show the current number by its heading,
the first page, nearby visited destinations and the next page when offered. Repeat the controls below long
lists. Direct links with an unknown position use relative actions. Omit terminal or repeated continuations.
Share [visited positions](../../../apps/web/src/search/visited-pages.ts) and their
[controls](../../../apps/web/src/search/visited-page-navigation.tsx) with Editorial Contexts. Management still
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

### Navigation and current authority

Settings’ current-human inventory permits navigation only through current membership or management of an
active, unfenced responsibility target. Concealed targets have no destination. A reconciling hold records
coordination only. If optional preparation fails, retain independently readable inventory with unavailable
navigation. Directory fixtures show both outcomes.

Directory links use native `navigation`. A selected URL grants no authority. Recheck admission through
the session-bound native management GET before showing detail or actions. Detail uses `authActions`.
Accounts projects these actions and inventory data locally without importing Settings’ private reads.

For duplicate entries keep the first. **Next** replaces only its selected feed. A failed cursor-free
restart retries that exact request. Settings exposes Next, Previous and First separately for each
feed, keeping up to eight admitted predecessors and the current position. Failed movement preserves
accepted rows and positions. Full inventory refresh resets positions only on admission and fences
older responses. Move keyboard focus to the feed heading only while the original activator owns focus.

The standalone account directory, account detail and organization management pages use
[`ManagementIdentityRow`](../../../apps/web/src/accounts/management/pages.tsx) for memberships, responsibilities and roster
holders. The shared Content Item provides the list item, heading, public handle metadata and state. The page supplies
each admitted management link and public profile link independently. A missing identity renders a heading and state
without a destination. Wrapped management controls keep a 44-pixel touch target and a visible keyboard focus outline.
The [Account Directory](../../../apps/web/src/stories/account/managed-accounts/account-directory.stories.tsx),
[Account Management](../../../apps/web/src/stories/account/managed-accounts/account-management.stories.tsx) and
[Organization Management](../../../apps/web/src/stories/account/organizations/organization-management.stories.tsx) stories
use those pages and their existing management fixtures.

### Organization management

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
[Resource access](../../../apps/web/src/accounts/resource-access/README.md#review-and-return) checks its own grant authority.

In Settings show the supplied name or handle with an initials avatar. Mark the identity unnamed
when neither exists, and unavailable when the identity itself is absent. Keep supplied target,
operator, member and responsibility IDs copyable in closed detail disclosures. Localized return
and recovery labels wrap with phone-sized targets. [Membership rules](memberships.md)

## Operators and automated accounts

An automated actor has exactly one operator, either a human actor without an operator or an
organization. An automated actor cannot operate another account or join an organization. Do not
allow an operator chain. Mark automation in public identity, account pages and attribution and
identify the operator when available, for example “Automated · operated by @handle”.
The [operator command][operator], [membership inverse][membership-inverse] and
[public projection][account-data] carry that relation.
[Public identity when an operator is unavailable](identity.md#automation-and-profile-presentation)

The operator creates the actor and decides whether it has independent credentials. Opening a session,
changing credentials and managing the actor require current management authority. A human operator
holds it directly. Organization owners receive management defaults that can be delegated to other
members. Operator managers also hold `account:delete` through the current relation. The automated
actor needs its own resource grants. Creation and transfer copy none of the operator’s grants.
[Operator policy][operator] · [Permissions][permission] · [Trusted account effects][auth-effects]

An AI assistant acting through someone’s session is a client. An agent with its own identity is an
automated actor. The platform importer is an ordinary operated actor. [Session issuance][auth-service]
and the [importer credential client][importer-credentials] use the ordinary contribution and
permission paths. [Importer scopes](clients.md#importer-and-account-wide-consent)

### Transfer control

Both approvals bind the same immutable subject, old relation version and destination.

1. The destination manager accepts. Establish the destination responsibility hold before publication.
2. The source manager transfers using that acceptance. Each side needs its own actor, client, scopes
   and any principal to pass the [permission formula](access.md#effective-permission).
   One person may approve both only with authority on both sides.
3. Invalidate old sessions and relation approvals. Release the source hold only after terminal proof.

[Approvals][approvals] · [Operator relation][operator] · [Auth account workflows][account-workflows] ·
[Ports and ordering][auth-ordering]

Use the native canonical approval expiry and require the exact subject UUID in the bounded execution
acknowledgement. An explicit transfer step-up retires the previous view and begins a new read lifetime.
Successful sign-in restores readiness only. Keep unknown-result handoff inputs concealed until an
explicit current recovery review. Review sends no command. Require separate confirmation to retry
the exact retained attempt.

Imported transfer tuples are unverified source data. Reviewing the proposed destination cannot establish
the source relation, approval or execution. Use the original native source and exact-intent commands.

### Operator suspension

Suspend the operator first, then fence its operated accounts through signed, receipt-bound pages.
Pending responsibility holds cannot block suspension. Reinstatement lifts only fences raised by the
reversed suspension on accounts still under the same operator reservation. Other, newer or independent
fences remain. Authentication floors never decrease.
[Suspension][suspension] · [Fence work][operator-fence-work] · [Reinstatement][reinstatement] ·
[Operator reinstatement fanout][access-reinstatement]

## Evidence

Protocol fixtures retain immutable snapshots through the persistence callback. Check native and
browser acceptance separately. Native public-disclosure fixtures set private software profile fields
through the operator’s management session. The software session cannot inherit that authority.
Verify the private fields stay absent publicly.

The [managed-account acceptance record](../../areas/accounts.capabilities.md#authentication) preserves
the seeded journey setup and its limits. In the recorded run, organization creation returned HTTP 503
`account_operation_denied` with `effect_status: not_applied`. The earlier successful setup steps and
typechecking do not establish completion of that journey.

[account-data]: ../../../services/kernel/src/access/account-data.ts
[operator]: ../../../services/kernel/src/access/operator.ts
[membership-inverse]: ../../../services/kernel/src/access/membership-inverse.ts
[permission]: ../../../services/kernel/src/access/permission.ts
[approvals]: ../../../services/kernel/src/access/workflow-approvals.ts
[account-workflows]: ../../../services/auth/src/account-workflows.ts
[suspension]: ../../../services/kernel/src/access/suspension.ts
[operator-fence-work]: ../../../services/kernel/src/access/operator-fence-work.ts
[reinstatement]: ../../../services/kernel/src/access/reinstatement.ts
[auth-service]: ../../../services/auth/src/service.ts
[importer-credentials]: ../../../services/importer/src/api/credentials.ts
[access-reinstatement]: ../../../services/kernel/src/access/authentication-contract.md#operator-reinstatement-fanout
[auth-effects]: ../../../services/auth/effects.md#trusted-account-effects
[auth-ordering]: ../../../services/auth/effects.md#account-operation-ports-and-ordering
