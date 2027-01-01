# Organizations, Realm membership and follows

[Account rules](README.md) · [Organizations](../../products/platform/organizations.md) ·
[Manage accounts](management.md#organization-management)

Check the relationship on the resource where it was granted. A person can own a Realm without
joining it, join without holding a direct governance role, or follow the Realm without joining.
Each operation changes only the relationships specified below.

## Organizations and memberships

Organizations cannot hold credentials, become a token’s subject or act through a shared login.
Human members act with their own attribution. An organization can also
[operate an automated actor](management.md#operators-and-automated-accounts).
The organization roles are `owner` and `member`, with at least one owner. Resource-specific
permissions remain ordinary grants. Creating an organization requires `organization:create` on
the Global Context and makes the initiating human its first owner.
[Lifecycle][lifecycle] · [Operators][operator] · [Organization creation][access-organization]

### Find current membership

Permission evaluation starts from a candidate list on the actor anchor, called the membership inverse.
This superset cannot establish membership. Join reserves the inverse first. Leave removes authoritative
membership first and releases the inverse last through durable work. For each resource-matched organization
or Realm, verify current membership on its own anchor. Avoid a [cross-partition join](../../architecture/scale.md#data-access).
Missing inverse coverage or a missing Realm adapter fails closed.
[Inverse][membership-inverse] · [Membership changes][membership-work] · [Evaluation][permission] ·
[Realm port][access-membership]

Admit at most 1,000 role-bearing organization and Realm memberships combined on the actor anchor.
Admission is atomic. Exceeding the cap returns `membership_limit`. A follow consumes no slot.
This bounds candidates without dropping possible grants as a resource’s ACL grows.
[Membership inverse][membership-inverse] · [Permission SQL][permission-inverse]

### Review a member

The native member page reads the viewer’s current role, disclosed public identities and a bounded
current roster. Check roster admission, each role change, removal and supported self-leave separately
through `organization:membership`. Explain the last-owner restriction using the holders predicate.
Repeat native checks under lock when executing. Advice cannot authorize the write.

Distinguish an empty roster, an unavailable roster and a missing public identity. Show the full account ID
before selection when no handle is disclosed. Otherwise keep the ID beside the handle. Review repeats
the exact target ID and consequences with any matching current public identity. Name the requested
action even when the target is missing from the roster. Only show a role transition from a distinct
current role supplied by the row. Cancel returns to the initiating control when available.

Bind the page cursor to the viewer and organization. Ordinary browsing can follow up to three more
empty pages under the same authority to find members. Keep the address of the displayed page for
Previous and for command review. Never follow a continuation during command recovery.

Use the selected-member read for the exact
reservation and version. Roster rows and advice cannot replace that read. Owner leave retains command
locking and pool-preflight restrictions. Unsupported leave stays unavailable.

### Delete an organization

Deleting an organization is a selected Auth operation with its own private review, retained step-up
key and recovery for unresolved commands. See [Auth pages](../../../apps/auth/deletion.md#delete-organization)
and the [native review](../../../services/auth/management.md#organization-deletion-review) for response,
browser descriptor and cleanup rules. [Account erasure](deletion.md) is a separate operation.

## Realms and Spaces boundary

[Space](../../products/model.md#spaces) groups products with different participation rules.
A Realm owns community participation. A Page gives contributors publishing roles. A Zone has curators.
Accounts owns membership and Access. Semantic owns Contexts and definitions. Web owns controls.
A product address or follow grants no
membership or resource authority. Realm participation can be public without membership. Direct owner
and moderator resource roles are separate from membership. Creating a Realm creates no owner membership.

The [Realm policy](../../../services/kernel/src/community/docs/settings.md#discovery-reading-and-joining)
controls self-service admission. Immediate join requires an open public Realm. A request needs a
manager's approval. An invitation needs the named account's acceptance. A manager can still add another
account directly under the existing authority, including when applications and invitations are closed.
Each route to membership shares the same publication and inverse limits. Self-leave remains independent.

[Requests and invitations](../../../services/kernel/src/community/docs/admissions.md) record the human
decision separately from membership settlement. A successful decision returns HTTP 200.
Direct join and manager-add can return HTTP 202 while membership is still processing. A request, invitation, receipt or successful decision grants no membership by itself.
Reread the current membership after processing. An arbitrary participation denial cannot establish a ban.

### Remove a member or impose a ban

A current manager of the exact Realm can remove another ordinary member through the Accounts workflow.
The command requires the reviewed roster authority and membership episode and commits an attributable
receipt. The worker rechecks manager authority and direct owner and moderator protection before ending
that exact reservation. Removal creates no ban, changes no direct role and preserves the Realm follow.
The former member can rejoin under ordinary admission. Self-leave and protected-ban cleanup retain their
existing authority and effects. Direct roles and tester gates remain resource grants.

Ban and membership publication require current authority. At commit a protected ban hides ordinary
member reads and denies self-join and manager-add before removal settles. It overrides independent
grants, own-list candidates and pending inverse cleanup. Public reads retain anonymous disclosure.
Bounded durable cleanup removes membership and its follow. Unban restores neither. Explicit readmission
can recreate both. Exercise pending cleanup for ordinary members separately from independent-grant and
public controls using the existing protected-ban writer.

### Transfer ownership and settle transitions

A sole explicit Realm owner cannot leave or hand back ownership before transferring it. Native role
revocation, demotion and interval closure use the same locked last-holder guard. Transfer establishes
the new direct holder before releasing the exact source grant in one command. An existing explicit
recipient keeps the open-ended owner interval and original transaction identity. Action copies and
organization membership cannot establish explicit ownership. Community calls `assertRealmOwnerMayLeave`
at both leave acceptance and membership publication.

Realm membership alone cannot block account deletion. Its inverse survives until authoritative leave
or post-erasure cleanup. Only an in-flight publication transition holds deletion. The transition
producer retires the settled hold and admits deletion using native proof of the exact committed
publication or cancellation generation. A previous receipt, inverse release, synthetic settlement or
leave cannot close a later transition. [Realm transition coordination and deletion entry][access-transition]
owns proof binding, crash recovery and bounded reconciliation. Organization ownership and operator
responsibilities retain their independent deletion barriers.

### Realm succession after account erasure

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

[Access](../../../services/kernel/src/access/memberships-contract.md#native-realm-ownership) owns grant evidence, bounded selection
and application. [Community](../../../services/kernel/src/community/docs/ownership.md#ownership-succession) owns the erasure
participant, Realm state and claim requests. Only their joint Realm transaction can settle succession.

## Follows boundary

Commerce owns the [Library follow edge](../../../services/kernel/src/library/cost-follows.md#follow), derived maintenance
and Library erasure. Accounts supplies current actor, client and principal authority and membership and
lifecycle boundaries. Web owns controls.

Deleting an existing own follow requires the current own-account `follow:delete` client scope,
actor grant and delegated principal authorization when applicable. Library can remove a stored edge
without visiting the target, even when it is hidden, deleted or unavailable. Disclose no target data.
Recheck account standing and fresh authority before replay. Creating or restoring a follow requires
current target eligibility at command time T.

Follows grant no membership or access. Preserve explicit negative intent through delayed Library
and membership work. Leaving a Realm keeps its independent follow. Account follows use the agent Subject.
[Private follow counts](../library/private-follow-counts.md) remain manager-only aggregates. Never expose
a follower list or present a missing count as public zero. Source metadata cannot establish count
readiness. Retain Global gate ordering and `403 platform_closed`. The proposed count-only concealment
exception awaits a decision with Library and HTTP. It cannot authorize a general 404 response.

Follow controls use shared Kernel Client recognition to distinguish platform closure from target denial.
The disposable Library outcome fixture initializes its Definitions release through the Definitions
owner and checks the active digest through the mounted read.

The signed-in Profile toolbar reopens the active account at the current handle resolved from its immutable ID.
It offers incoming counts for the exact agent Subject only after the native private target read admits it.
The target read supplies count authority independently of Profile-edit advice. The toolbar receives only the destination.

[Membership and ban acceptance](../../areas/accounts/authority.md#membership-and-ban-protection) ·
[Follow counts acceptance](../../areas/accounts/authority.md#follow-owner-counts)

[lifecycle]: ../../../services/kernel/src/access/lifecycle.ts
[membership-work]: ../../../services/kernel/src/access/membership-work.ts
[operator]: ../../../services/kernel/src/access/operator.ts
[membership-inverse]: ../../../services/kernel/src/access/membership-inverse.ts
[permission]: ../../../services/kernel/src/access/permission.ts
[permission-inverse]: ../../../services/kernel/src/access/permission-inverse.sql
[access-organization]: ../../../services/kernel/src/access/creation-contract.md#organization-creation
[access-membership]: ../../../services/kernel/src/access/memberships-contract.md#membership-work
[access-transition]: ../../../services/kernel/src/access/memberships-contract.md#realm-transition-coordination-and-deletion-entry
