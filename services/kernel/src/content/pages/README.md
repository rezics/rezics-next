# Publisher Pages

A Page owns its name, audience, team and [classification](classification/index.ts).
Its routed UUID remains stable through renaming, enabling Blog, taking Blog offline and restoration.
`createPage` creates the identity and its owner grant in one transaction. Set
`settings.blogEnabled` to start Blog immediately. Use `updatePage` with the current
`versionId` to enable or disable it later. The [article desk](publication/README.md) and
Page entries remain available when Blog is off. Export requires a public Page with Blog enabled.

## Choose a caller

Use the [wire model](../../../../../packages/blog/src/operations.ts) with the
[mounted operations](routes.ts). Reads use `GET /v1/pages`. Send the signed-in account's
commands to `POST /v1/accounts/{accountId}/pages` with a fresh idempotency key per intent.
Retry the same intent using its original key. A stale expected version returns 412.
Reload and reconcile local changes before issuing a different command.

The [read](index.ts) resolves current account authority, the active owner, team membership,
visibility and article selection in one repeatable-read snapshot. A public or unlisted Page
has a direct address. Private Pages need a current team role. Trashed Pages return no public
or management detail. The trash inventory retains the version needed to restore them.
The [discussion](social/README.md) resolves each author from a current public profile.
Use [Library](../../library/README.md) to follow or unfollow a Page. A saved follow confers no permission.

## Team and replay

The owner is an account or organization. An organization's current owners can create and
manage its Page. A separate grant to an organization extends to its current members.
Each Page has one owner and up to 32 distinct additional grantees. The [role query](roles.sql)
uses one effective role. Ownership wins, followed by a direct account grant. For several
organization grants the order is admin, editor, author, designer, analyst, with account ID
breaking ties. Only owners and admins can inspect or replace the roster.

| Role | Operations |
| --- | --- |
| Owner, admin | Manage settings, team, appearance and fields, publish, moderate, view analytics, trash and restore |
| Editor | Edit and publish any article, moderate comments |
| Author | Create, read and revise own drafts |
| Designer | Customize the theme |
| Analyst | View engagement counts |

[Command authorization](authority.ts) checks the authenticated account's update authority
and its live team role before receipt lookup. Settings, publication and roster changes take
an exclusive Page lock. A draft or comment shares the Page lock and pins its article separately.
Revocation cannot race through the decision. Personal device actions also require the specific
[agent scope](../../../../../packages/auth-contract/src/personal-agent.ts) for the selector.

## Work per request

A list may return an empty result with a continuation. Keep the same filters and viewer and
follow `next` until it is null. A change in native partition coverage invalidates prior cursors.
The [inventory](inventory.sql) seeks the signed-in person first, then their organization
membership inverse by ID. At most 51 sources contribute 51 indexed grant keys apiece.
Only 51 candidates need current owner and settings data. A second query resolves up to
50 teams with at most 33 grants each. An unavailable source or duplicate role advances
the cursor without disclosing a card. This bounds a return visit even when the first
organization with a Page lies beyond fifty inactive or empty memberships.

[Public listings](reading/window.ts) examine at most 64 releases per request plus a lookahead.
A text query admits up to 2 MiB of search text per window. Narrowing the search can leave
several successive windows empty. Exact article reads use the reserved Page slug and
select the currently effective revision. Linked Subjects are checked separately after
the Page checkout closes. [Contributor and owner erasure](erase.ts) drains one bounded
dependency batch per transaction. Only IDs enter the command receipt. The
[history consumer](../../history/adapters/page-consumers.ts) tracks both the owner and
the authenticated writer for erasure.
