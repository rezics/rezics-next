# Platform gates

Every mounted route declares `x-exposure` as `public` or `gate:<group>`. Group names match
`^[a-z][a-z_]{0,62}$`; `any`, `open`, and `close` are reserved. The kernel validates declarations when it is composed.

Decision: mounted route declarations keep the underscore-only group grammar, while native opening and gate-action
inputs keep the existing underscore-or-hyphen grammar; neither profile changes its admitted set.

Decision: gate acceptance fixtures configure the dedicated receipt ring on every command pool and pass it to each
composed Kernel before fixture commands. Discovery and admission bootstrap children use `testReceiptKeysEnv(receiptKeys)`
after inherited environment values so the same fixture ring overrides ambient keys; existing journey assertions remain
unchanged. Admission growth asserts the measured account-first erasure indexes, and
discovery growth relies on `checkGrowth`'s per-scale settle and `ANALYZE` instead of repeating fixture scans.

`@rezics/access` is the pure public policy surface for normalized declarations, the installed exposure catalogue and
the shared public/open/closed combining rule. Kernel's `declaration.ts` adapter reads trusted mounted metadata and
parses the primary `x-exposure`. [Visibility](visibility.ts) includes `x-action` and the complete sets of
unconditional actions and gates. Discovery and management compile the same immutable catalogue through the
public entry. Admission and discovery use the same exact `gate:<group>` / `gate:any` action alternatives and
decision function. The package has no router or runtime imports. Opening changes exposure only; resource permission,
native authority, currentness and audit remain with their existing Kernel owners. Unavailable opening or authority
reads continue to fail unavailable rather than becoming closed state.

### Discover operations

`GET /v1/openapi.json` serves the full generated contract under the current viewer's exposure decisions.
For a directory use `?view=index` to keep the paths, methods, operation IDs, actions and exposure values
without the full request and response schemas. Use `?operationId=conversation.publish` to inspect exactly
one visible operation. Combining both parameters yields its directory entry. An unavailable or unknown ID
returns empty `paths`. Shared components remain independent of route selection.

Both selectors apply after the same visibility decision as the full document. Each request observes the
current viewer and gate state. The response is always `no-store`. Reading a descriptor grants no authority
over the resource. The compact and full views preserve `x-required-actions` and `x-required-exposures` when
declared. Each list includes its primary value. Discovery requires all gates. A closed gate requires every
listed client scope and current gate authority. When all gates are open the contract is visible to everyone.
An authenticated control can still require a scoped operation marker from `GET /v1/platform/exposure`.
[Exposure cases](../../../test/access/gates/discovery.test.ts)

### Admission

An ordinary gate is closed when `access.exposure_opening` has no row for its group containing the request's T. A closed route
first checks the actor's authentication, then checks `gate:<group>` or `gate:any` on the Global Context for both the
actor and any authenticated principal. The check uses the route's `x-action` scope and happens before the route's own
authorization and domain reads. Anonymous and ungranted account callers receive the same `403 platform_closed`.
Public routes do not read the exposure catalogue. Gate state is read for each request and is never cached.

The HTTP stage checks the primary gate. Native owners use the same declared requirements for additional checks
at the existing permission boundary, including in-process entry and retry. For example, [Continue](../../library/continue-routes.ts)
checks the account and both list scopes before admitting `reading_progress`. [Export](../../library/library-export.ts)
checks six scopes and three further gates after `library_portability`. Requirements that depend on a filter,
an ordering option or a particular target stay with the code that selects that branch.

Economy is a grant-only group. Route admission, operation discovery and viewer actions require the actor's direct,
current `gate:economy` identity grant on the Global Context, plus the regular native authorization and client scope.
The account grant uses one temporal full-key probe. The group remains closed to platform-wide opening and to
wildcard and broad-account grant admission. Govern individual grants through the ordinary Global access controls.

Library device authorization uses the grant-only `device_authorization` group at review, approval, exchange,
renewal and each Launcher request. Assign `gate:device_authorization` directly to the human through
ordinary Global access controls. The bounded native probe uses one read-only checkout and at most two partition
keys, one active account and floor check and one exact temporal grant. Revoking the gate closes admission even
for previously signed tokens. Product gates, scopes and resource grants remain independent.

[Personal agents](../../../../auth/device-authorization.md#personal-agents) have a different registered
client. The same live admission port checks the active human and exact epoch in the account partition.
Kernel admits only mounted operations covered by the reviewed personal capabilities. The current
product gates and native resource checks apply. The personal client cannot use Launcher authority.

Provision `rezics-library` through trusted Auth `registerClient` using `create-or-match`,
the display name **REZICS Library**, the first-party flag
and `LIBRARY_DEVICE_SCOPES` from `@rezics/auth-contract`. Each verified Library device JWT requires one bounded
[issuer status check](../../../../auth/device-authorization.md#grant-lifetime-and-enforcement) even on a signature cache hit.
No live decision is cached. Removing or narrowing one device leaves the account floor and other devices intact.

[Application Data](../../application-data/README.md) requires the direct `gate:application_data`
Global identity grant plus the requested action scope on the signed-in owner's approved client.
Device approval and this grant have independent lifetimes. Website game saves and Launcher records
use separate client and scope pairs. Discovery reports `game_save.read` and `game_save.write`
independently for an admitted, nondelegated Website credential.

Content favorites use the same direct-account rule via `gate:content_favorites`, scoped to the mounted list and
manage actions. Exposure discovery includes each visible `content_favorite.*` operation so a read-only first-party
session can open its list while save, note, move and remove controls still require command scope. The exact grant
is checked independently of current source disclosure. Grant management uses the normal Global Context controls.

Geo has three independent grant-only groups. `geo_read` admits disclosure surfaces, `geo_import` admits ingestion,
and `geo_manage` admits Geo administration. The actor and a distinct authenticated delegation principal each
need the current direct grant for the operation's group on the Global Context. Admission reads at most two exact
temporal grant keys followed by the existing native gate formula. The formula checks current identity, delegation
and the mounted client scope. A direct grant does not replace resource authorization.
Ordinary grant commands issue Geo gate grants to individual active accounts on the Global Context. Governance can
assign them through its existing delegation authority. A platform opening, a wildcard, a resource role, or a
group grant confers no Geo admission. In-process Geo call sites use the same gate for every protected result.

### Drive

Every row starts closed. Use the exact client scope and Global action together with its direct Global gate.
A delegated request needs separate gate grants for the represented account and the principal.
The [file service](../../content/files/README.md) checks ownership and release state on each operation.
Use account:read for current capabilities and reads whose role depends on the selected item.

| Scope and action | Direct Global gate | Capability |
| --- | --- | --- |
| `drive:read` | `gate:drive_read` | Browse private files, storage, visible Subject allowances, sent links and changes |
| `drive:write` | `gate:drive_write` | Organize, restore, retire and revoke |
| `drive:upload` | `gate:drive_upload` | Reserve, resume, settle or cancel uploads |
| `drive:transfer` | `gate:drive_transfer` | Offer, receive or decline ownership |
| `drive:share` | `gate:drive_share` | Share one version with a named account |
| `drive:download` | `gate:drive_download` | Retrieve a received share or signed-in release |
| `drive:publish` | `gate:drive_publish` | Create project roots and submit releases |
| `drive:review` | `gate:drive_review` | Inspect pending bytes and review a specific digest |
| `drive:anonymous` | `gate:drive_anonymous` | Request guest delivery in addition to publishing |
| `drive:admin` | `gate:drive_admin` | Inspect storage and traffic, set limits and calculation rules, review and apply repricing |

Start with private storage for a pilot group. Add named recipients and transfers independently.
Enable publishers and reviewers before admitting signed-in downloads. Issue guest distribution to selected
publishers last. Remove the relevant direct grants to stop subsequent deliveries. A quota change never opens
a gate. [Display capacity](../../content/files/capacity.md) also checks the current Subject read.
Native music, video, image and save workflows keep their own operation authority.

### Interactive Posts

Use [Account administration](../../../../../apps/auth/home.md#platform-administration) to invite one person.
There are four independent direct grants on the Global Context, initially absent. Give reading first.
Keep the ordinary Post scopes on the client. Require current authority over the destination and Post.

| Direct Global grant | Client scope | Effect |
| --- | --- | --- |
| `gate:interactive_post_read` | `post:read` | Find and read the text of otherwise readable pilot discussions and replies |
| `gate:interactive_post_run` | `post:read` | Run an eligible, approved version or request an authorized preview |
| `gate:interactive_post_author` | `post:revise` | Stage, submit and manage one's own candidates under ordinary writing authority |
| `gate:interactive_post_review` | `moderation:takedown` | Inspect and decide on submissions or suspend execution under destination moderation authority |

Every branch needs reading, including private previews. Cancellation and withdrawal also require
`account:read` for the owner. A preview requires execution and the matching author or reviewer
authority. Removing execution alone leaves the text available. Revoking
reading blocks the pilot even when other grants remain. Review those grants before restoring reading.
Thread enrollment survives removing the presentation. Public Post routes check enrollment natively.

An actor and a distinct delegated principal each need their own current grant. Openings, broad roles,
group grants and `gate:any` cannot admit a reader. A governor can delegate each gate through the
existing grant writer. Each check reads at most two exact temporal keys before the native gate formula.
Metered reads reserve one `access.exposure-grant` probe per represented account. Notification delivery
checks the recipient's direct key and standing authority, including Global denials.

Discovery returns exact `interactive_post.*` markers for visible operations covered by the current
scopes. Use `interactive_post.begin` for the author entry, `interactive_post.decide` for review and
`interactive_post.admission` for execution. Shared list, inspection and source reads check the
requested author or reviewer branch again in Content. Their markers alone cannot authorize a queue.

### Hosted music

The [three music actions](../contract/hosted-media.ts) use independent gates. Each represented
account needs a direct, current Global gate grant plus the corresponding Global action. A client
also needs the exact action scope. Installing a client, opening an unrelated product, permission
wildcards and group membership leave these individual gates closed.

| Client scope and Global action | Direct Global gate | Request |
| --- | --- | --- |
| `music:upload` | `gate:music_upload` | Submit a pinned file and its rights evidence or withdraw an owned file |
| `music:review` | `gate:music_review` | Preview and independently publish or reject a pending digest |
| `music:view` | `gate:music_view` | Resolve, play or download a currently approved release |

[Content](../../content/music/operations.md) checks the queue or part purpose on every shared
read. Catalogue access and About Post search operate independently of access to hosted files.

### Hosted video

The [six video permissions](../contract/hosted-media.ts) start closed. A caller needs the exact action in the
current client scope and on the seeded Global Context. The same account also needs a direct, current
identity grant for the matching gate on Global. A distinct delegation principal needs its own gate and
action authority. Access checks the assignment, account state and denials at the same operation time.

| Client scope and Global action | Direct Global gate | What the holder can request |
| --- | --- | --- |
| `video:view` | `gate:video_view` | Resolve hosted sources and play a currently authorized publication |
| `video:upload` | `gate:video_upload` | Create and manage the owner's submission, transfer, erasure and appeal |
| `video:master` | `gate:video_master` | Retain a master during upload and restore the owner's private master by exact digest |
| `video:review` | `gate:video_review` | Preview a submission and review its exact revision and digest |
| `video:publish` | `gate:video_publish` | Release a reviewed package to a specific audience or withdraw its publication |
| `video:moderate` | `gate:video_moderate` | Apply or lift a restriction on a submission or work |

Use ordinary Global grants for a named account. Select the action and its matching gate separately.
The grantor needs `access:grant`, the actions being delegated and matching client scopes. A grantor's
`gate:any` can cover delegation of a gate. Openings, wildcards, roles and group grants cannot admit a
video request. The [governance role](../platform-governance.json) supplies only the mounted actions.
There is no standing grant. Revoke the gate to stop admission, or revoke the action to remove its authority.

[Content](../../content/video/authority.ts) rechecks the selected branch for shared reads, each protected
media request and every command attempt including receipt replay. A review preview uses review authority.
Master retention also requires upload authority. Private restoration is limited to the owner. A locator
identifies a selection and carries no authority.

Public catalogue access is independent of hosted admission. Check the requested Context and any matching
Realm, the canonical work and the exact disclosed gallery statement on its holder. The [Semantic reader](../../semantic/video.ts)
verifies both releases, the original target, current selection and source fences. It reads the role from
the selected statement. Removing one occurrence leaves the standalone work intact. Public publication
requires anonymous readability as well as the caller's access. A members-only publication requires
a configured, readable Realm in that Context and current, unbanned membership for each represented account.
Content still checks ownership, rights, publication state, trusted territory and permitted use.

### Ordinary grant management

Ordinary entries without mounted routes apply the same rule through `admitGroup` (`admission.ts`), which `admitExposure`
also calls: an open group admits everyone, a closed one only an account holding `gate:<group>` or `gate:any` on the
Global Context. The `organizations` group closes organization creation. The Auth host's account-operation approval for
an `organization` request calls `admitGroup` for it before approving and answers `403 platform_closed` to an ungranted
person. No other account operation is gated, and deletion never is.

The ordinary grant routes manage `gate:<group>` and `gate:any` as direct actions on the Global Context. Platform staff
receive `gate:any`, `access:grant`, `exposure:open`, and `exposure:close` through the additive
`platform.governance` action list.

For Realm classification, book labels, Economy, Platform Agent and Interactive Posts, follow the operator page to
[Account administration](../management-contract.md#platform-administration). A governor verifies
with a passkey on the Account origin, looks up one person and grants or revokes each product.
The dedicated profile permits delegation through existing Global governance authority. The default
Website client has no gate delegation scopes.

The operator page also links to ordinary Global resource-access management for scoped grantors. That
reader prepares the current native Context owner, forwards authoritative T, and offers installed mounted gate
actions, device authorization and hosted Vault when current native grant authority can delegate them, including the
existing `gate:any` covering rule.
The link supplies no authority; grant refusal remains independent of management-read and open/close advice.

Opening and closing are idempotent commands:

- `POST /v1/platform/exposure/{group}:open` starts `[T, infinity)` when closed.
- `POST /v1/platform/exposure/{group}:close` ends the open row at T.

Both commands run on the Global Context through the native command executor, require an idempotency key, and use
`exposure:open` or `exposure:close` authorization respectively. Repeating open while already open or close while
already closed is a no-op catalogue change.

`GET /v1/platform/exposure` is a public read (`exposure:read`) with optional bearer authentication. It returns
`{ admitted: string[] }`: the sorted mounted gate groups the caller is admitted to at T. Closed groups the caller
cannot enter are omitted, so their names are never disclosed; consumers treat an absent group as closed. The read
shares the open-groups read and `authorizePlatformGate` port with `visibleOperations`: a closed group is admitted
only when at least one mounted operation is in the caller's scopes and the formula allows its gate, including the
actor and principal requirement for delegated callers. Both served discovery routes use the kernel's Access instance,
which holds the viewer's authenticated identity evidence. The read additionally advertises `commerce_sale.list`,
`subject.create`, `realm.create` and `provider_review.list` when each exact mounted operation is visible. These
operation markers enable shell journeys without inferring endpoint support from group admission; native exposure and
authorization stay unchanged. The [shared Library marker list](../../../../../packages/operations/src/protocol.ts)
requires a signed-in viewer with every declared scope, even when the gates are open. In particular, bulk preview,
confirmation and cancellation require `library_entry:update`. The operation and its outcomes require `library_entry:list`.
Target permissions still apply. These markers add no Access or SQL calls. The read sends `cache-control: no-store`.

The [exposure read](admitted-groups-route.ts) checks the signed-in account's grant for
`realm_discussion_classification` or `realm_book_labels`. It returns an operation ID only
when the credential covers every scope declared by that operation. Each operation below
requires `realm:read` and the listed scope.

| Operation marker | Additional scope |
| --- | --- |
| `realm.discussion_subjects`, `realm.discussion_classifications`, `realm.discussion_links`, `realm.discussion_search` | `realm:read_discussion_classifications` |
| `realm.discussion_classifications_set` | `thread:classify` |
| `realm.discussion_fields_set`, `realm.discussion_links_set`, `realm.decide_book_label` | `realm:manage` |
| `realm.book_labels` | `realm:read_book_labels` |

Use each marker independently. A management scope alone cannot supply a private directory read.
The public directory keeps its separate `realm_discussion_directory` group check.
[Partial scope cases](../../../test/access/gates/admitted-groups.test.ts)

Studio calls this read with `X-Rezics-Studio-Feature: studio_device_drafts` or `studio_book_import` for a
fresh, targeted admission. The response contains only the requested group when the current account holds its
direct Global identity grant. Device drafts require the installed `post:revise` scope. Book import requires
`thread:create` and `post:revise`. These groups appear in Global grant management and stay closed to broad grants
and platform opening. The normal discovery read has no Studio feature probes. The receiving Studio operation still
checks the selected Post or Book with the existing native owner.

## Platform Agent

The [reader adapter](../../ai/README.md) is optional. Quote and run require the installed
Website action, its client scope and current own-account authority. The caller must be a
direct human session, active and unfenced at the current authentication epoch, with both
`gate:platform_agent` and `gate:economy` on Global. Each is a direct identity grant.
An opening, role, delegation, wildcard or operator session cannot substitute. The service
checks both groups for discovery, viewer advice and execution. A grant permits the reader
to request a price. It approves no disclosure or payment.

Use [Platform administration](../../../../../apps/auth/home.md#platform-administration) for
one account. Review Economy separately because it also admits other installed financial
products. Withdraw Platform Agent to stop new requests and keep Wallet history available.
The [admission check](platform-agent-share.sql) shares locks on one account and two
exact temporal grant keys, then checks their common validity after any wait. Quote, first
dispatch decision, replay and answer delivery all use this check. If either grant is missing
at delivery, Kernel withholds the answer. The committed dispatch still settles and the caller
keeps the receipt. Staff reconciliation retains its own authority.

## Hosted Vault

Hosted Vault Web and [Sync](../../../../vault/identity.md) ask the private [Access listener](../../vault-access.ts)
to check the REZICS account on each admission. Only an active, unfenced actor with an individual, current
`gate:vault` identity grant on Global qualifies. Wildcards, roles, broad grants and openings give no admission.
The [native read](vault-admission.ts) uses one read-only snapshot, at most two active partition keys, one
account key and one temporal grant key. The opaque generation binds the account, grant transaction and minimum
authentication epoch. A new grant or higher floor invalidates earlier generations even if Sync missed the
intervening denial. Keep all authority in Access. Never cache the decision or store a separate beta list.

### Run the listener

Run `bun services/kernel/src/vault-access.ts` in the private Platform network. Supply the migrated Platform
`DATABASE_URL`, a dedicated random 32-byte `VAULT_ACCESS_SECRET` in unpadded base64url shared only with the
dedicated hosted Vault Web server and Sync, and `VAULT_ACCESS_ENABLED=true`. The secret stays off browsers
and devices. The container listens on `HOST` and `PORT`, defaulting to `0.0.0.0:8080`.
Do not expose this listener publicly or log request headers or bodies. The read-only service needs no
governance keys. Set `VAULT_ACCESS_ENABLED=false` and restart every instance to stop hosted admission.
This returns 503 without changing grants. Revoke individual grants to invalidate existing pairings permanently.
An unset or invalid switch prevents startup. Enabled instances also refuse missing or malformed configuration.

- `GET /health` returns 200 for liveness, including during a deliberate stop.
- `POST /internal/vault/access` takes `Authorization: Bearer <VAULT_ACCESS_SECRET>` and `application/json`
  with exactly `{"account":"<routed UUID>"}`. It returns 200 with `{"generation":"<opaque string>"}`
  or 403 for an ineligible account. A wrong service credential returns 401. A failed authority read,
  timeout or overload returns 503. All responses are private and uncached.
- Each process allows eight concurrent requests with a two-second deadline and at most 256 request body bytes.

### Grant or revoke without Main

Run the operator commands from the repository root on a trusted deployment host with `DATABASE_URL`,
`KERNEL_RECEIPT_KEYS`, `AUTH_ISSUER`, `AUTH_AUDIENCE` and `AUTH_JWKS_URL` for the same deployment.
For the first governor only, use [the one-time bootstrap](../../../docs/access.md#first-governance-grant)
after that human registers. Governance confers authority to administer the gate. The governor needs a
separate direct grant to use hosted Vault.

1. Configure [Auth](../../../../auth/production.md) for hosted Vault so it registers the first-party
   [grantor client](../../../scripts/vault-grantor.ts) `rezics-vault-grantor` with `access:grant`, `gate:any`
   and `gate:vault`. The last scope allows the governor to renounce their own grant. Set `AUTH_JWKS_URL`
   to `${AUTH_ISSUER}/.well-known/jwks.json` on the HTTPS issuer. Use the API audience configured in Auth.
2. Set `GOVERNOR_ID` and `ACCOUNT_ID` to the governor and recipient UUIDs. Select one operation and set
   `KEY` to a new UUID for each intentional change. Pipe the governor's password on standard input. For a
   governor with an authenticator, supply the current six-digit code on a second line. This example uses
   hidden prompts and keeps credentials out of arguments, shell history and files.

   ```sh
   # Grant with password sign-in.
   systemd-ask-password 'Governor password' |
     bun services/kernel/scripts/vault-grant.ts grant "$ACCOUNT_ID" "$KEY" --governor "$GOVERNOR_ID"

   # Revoke with password and authenticator sign-in. Use a fresh KEY.
   { systemd-ask-password 'Governor password' && systemd-ask-password 'Authenticator code'; } |
     bun services/kernel/scripts/vault-grant.ts revoke "$ACCOUNT_ID" "$KEY" --governor "$GOVERNOR_ID"
   ```

3. The command calls [Auth](../../../../auth/protocol.md#public-http-contract) at `POST /signin`, completes
   any `/signin/authenticator` challenge and sends the session cookie with JSON `{}` to `POST /token`.
   It uses the resulting bearer in memory and signs out in cleanup. If sign-out fails, revoke the grantor
   session from Account settings. To use another supported sign-in method, omit `--governor` and pipe the
   raw `access_token` from a trusted Auth client directly to the command. That client owns sign-out.
4. Record the returned operation, account, transaction ID and replay flag. After an ambiguous failure,
   repeat the identical operation with the same key and a fresh bearer if needed. A replay confirms the
   original commit. It does not restore a subsequently revoked grant.

The [operator command](../../../scripts/vault-grant.ts) uses the ordinary Global grant writer, its
authorization checks, receipts and audit events. It targets the unbounded `(,)` interval. Use the ordinary
grant controls for other intervals. No write route is mounted on the private Access listener.
[Grant and generation coverage](../../../test/access/gates/granting.test.ts)

## Current management configuration

`GET /v1/platform/exposure/management` (`exposure.read_management`) declares public exposure and the nonanonymous
action/scope `exposure:manage_read`. It checks that exact action directly on the fixed Global Context, before reading
configuration and again before disclosure. The additive `platform.governance` role supplies this action; neither
`gate:any` nor discovery admission supplies management authority. This action has no Global reach or default grant.
The role's native definition is `access/platform-governance.json`; `resource-roles.json` does not define it.

The native export is
`readExposureManagementPage({ pool, access, clock?, cursorKeys, routes }, actor, { cursor?, limit? }, { deadline })`.
`cursorKeys` is the existing `KeyRing` from `tokens/seal.ts`; `routes` is a readonly array of native `MountedRoute`.
The closed result is `{ viewer: { accountId, clientId }, actions: { open, close }, exposureGroups: [{ group,
grantOnly, open, at }], next }`. Viewer context contains only the admitted acting account and client IDs. Each action is true
only when its installed command operation targets the fixed Global authority and passes independent native checks
before and after the configuration read. The result contains no identity labels, session data, proofs, grants or
inferred roles. `limit` is an integer from 1 through 100, defaulting to 20. The signed native list cursor binds the
current viewer, query and immutable mounted catalogue digest; malformed, expired and old-definition cursors return 400.

The catalogue combines nonhidden mounted gates and Studio admissions, sorted and deduplicated.
The cursor binds the grant-only policy for each group. `grantOnly` describes how that group can
be exposed, independently of the viewer’s grants. A grant-only row always has `open: false`.
Offer a platform-wide action only for an eligible row with current command advice.
Both native and HTTP opening commands enforce the same grant-only restriction.

Each selected group reads one temporal opening at the same authoritative Kernel T.
The `at` string preserves that
database instant, including submillisecond precision; it is not an opening's change time. An absent opening means
closed. Failed or moved sources return a typed 503, never a closed configuration. Checkouts are sequential and released
before the final ordinary authority check. No group-specific account or role data is returned, and responses use
`cache-control: private, no-store`.

The existing management page's adapter is `apps/web/src/platform/exposure/data.ts`, rather than a separate
`source.ts`. It calls this exact GET independently of optional generated OpenAPI discovery, validates the closed
bounded page, ordered unique groups and common T, and preserves the safe viewer context, native action advice,
timestamp and next cursor. `invalid_cursor`, refusal and dependency failure stay distinct. The generated OpenAPI
document remains its own viewer-filtered source of partial visible-group context; it cannot authorize management or
open/close actions. Native management remains usable when optional discovery is missing or malformed.

## Cost

`G` is the fixed mounted group count. `M` is the fixed mounted route count, `K <= 1,000` the Access formula's admitted-key cap, and `E` the exposure-opening index size. Gate checks reuse the Access formula bound: O(log E + (1 + K) log G) with constant rows and statements for a fixed request.

The complete Kernel call remains bounded: admission performs one temporal opening point read and, for a closed
in-scope account, one native formula over exact Global gate actions. Discovery performs one open-groups read and at
most one such formula per in-scope closed group while projecting the fixed M mounted operations. Management keeps
one immutable deployment catalogue, pages at most 100 groups by signed keyset, reads each selected current opening
once, and retains its fixed before/after authority checks. The pure package adds no database work or request cache.

| Operation                                  | Touches                                                                                                                                                                                                                                                                                                                              | Bound                                                                                                                                                                         | Growth check                                                                                                                                                                                                                    |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Per-request exposure decision              | One `access.exposure_opening` temporal primary-key lookup at request time T.                                                                                                                                                                                                                                                         | One row and statement; logarithmic blocks in E; no range scan.                                                                                                                | `test/access/gates/growth-admission.test.ts`: “checkGrowth keeps gate admission bounded as unrelated accounts, grants, and other openings grow separately”                                                                      |
| Closed-group authorization                 | For each closed group, checks exact `gate:<group>` and `gate:any` actions for the actor and, when present, authenticated principal on the Global Context; this is the shared Access formula.                                                                                                                                         | Constant rows/statements per check; logarithmic blocks in Global grants and assignments, with K capped at 1,000.                                                              | `test/access/gates/growth-admission.test.ts`: “checkGrowth keeps gate admission bounded as unrelated accounts, grants, and other openings grow separately”                                                                      |
| Open and close exposure group              | One exposure-opening point read and at most one opening-row write, plus the native command receipt/event. No scan; no-op repeats do not change catalogue rows.                                                                                                                                                                       | Constant rows and statements; logarithmic blocks in E.                                                                                                                        | Missing: existing admission growth coverage measures reads and unrelated opening growth, not the native open/close command writes.                                                                                              |
| Admitted groups read                       | One open-groups read for the mounted groups and at most G closed-group authorizations for in-scope operations.                                                                                                                                                                                                                       | Constant statements and rows for fixed G; O(M log E + G(1 + K) log G) indexed blocks; G and M are deployment constants.                                                       | `test/access/gates/growth-discovery.test.ts`: “admitted groups read stays bounded as unrelated accounts, gate grants, and openings grow”                                                                                        |
| Current management configuration           | One independently released time mint, two ordinary Global `exposure:manage_read` preparations/checks, up to four independent Global open/close preparations/checks (each installed action before and after configuration), and one partition-key plus temporal-opening point per selected group; no opening history or account scan. | At most 100 selected groups; O(log G + limit) catalogue selection after one immutable deployment capture; O(limit log E) opening probes plus six fixed shared formula bounds. | Focused `test/access/gates/management-read.test.ts` covers exact scope, configuration versus admission, final denial and signed keysets. Native and growth proof is deferred.                                                   |
| Operation discovery and served OpenAPI     | One open-groups read and at most G gate authorizations while filtering the fixed mounted route catalogue; OpenAPI projects that decision.                                                                                                                                                                                            | Linear in mounted routes M; constant rows/statements for fixed M; logarithmic opening and grant probes.                                                                       | `test/access/gates/growth-discovery.test.ts`: “discovery stays bounded as unrelated accounts, gate grants, and openings grow”                                                                                                   |
| Gated account-operation workflow approvals | Exact approval/account keys and up to K command events at each approval step; no approval-history scan.                                                                                                                                                                                                                              | Constant rows/statements for fixed K; logarithmic blocks in account and receipt history.                                                                                      | `test/access/growth-workflow-approvals.test.ts`: “${mode} stays bounded as ${population} grows with K fixed”                                                                                                                    |
| Membership joins and leaves                | Current member and inverse keys per affected member, processed in fixed durable work steps.                                                                                                                                                                                                                                          | Constant rows/statements per member step; logarithmic blocks in membership history; total work linear in affected members.                                                    | `test/access/membership-work-growth.test.ts`: “real durable joins and leaves keep reserve join leave and release command and history work within the same bounds through the shared growth harness at scales 256 1024 and 4096” |
