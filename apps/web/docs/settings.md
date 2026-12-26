# Account actions and settings

Start with the [Settings interface](../src/settings/README.md) for the page's controls.
The website relies on [Auth registration](auth.md) for the scopes it can request. A link to an Auth form
does not authorize the operation.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Visiting a category

The settings page at `/settings` presents one category at a time using the existing hashes: `reading`, `display`,
`notifications`, `privacy`, `verification`, `profile`, `public-activity` and `account`. Reading is the default, including
unknown or unavailable hashes; a managed-account query without a hash opens Account. Explicit category hashes,
reload and Back/Forward retain their destination and unrelated locale/query state. The wrapping phone grid and
desktop rail mark the current destination. Deliberate changes focus its heading; initial rendering leaves focus and
scroll alone. Signed-out and failed-session recovery keep browser Display choices available.

Each admitted category mounts on its first visit. Visited panels remain mounted but hidden and inert while another
category is selected, preserving drafts, upload reservations, unresolved originals and restart guards. Their shared
navigation provider guards leaving Settings and beforeunload, permits category changes without a discard dialog and
never blocks native sign-out. Changing the current viewer or CSRF session epoch releases all mounted categories and
their guards. No unseen category starts its producer; selection adds no native IO or command identity.

Reading saves spoiler level and cover suitability when chosen, with the version it read; a stale version keeps the
choice on screen and offers a reload. Reload keeps the draft for review; only “Use confirmed settings” replaces it,
and an unresolved write still requires its separate exact retry. Privacy reads the signed-in person's Collections
after selection and hydration, one page at a time, and lets them change visibility. Account links to security settings
on the Auth site and offers sign-out. Controls stay disabled until the page hydrates.

`pages-account-settings--focused-categories` is the default `PageStory` regression for “Settings shows one selected
category and retains the same viewer's drafts and unresolved commands across category navigation”. It edits the
actual Profile field, visits Reading, uses Back/Forward and checks retained text, heading focus, one visible/current
category, zero Profile saves, no repeated Profile read and an identical explicit retry of an unresolved Reading
original. Existing page-story assertions visit their real categories before checking their controls.

## Settings page

Verification recovery starts a fresh private status query and rejects request identities or revisions older than the latest observed read or receipt; receipts remain unresolved until an identified current readback, and rendered diagnostics use bounded public identifiers and standard Retry-After forms.

Profile name, biography, links and avatar remain a local draft until **Save profile**. The visible live unsaved
indicator compares only those Profile fields, never Public activity. It yields to pending or unknown command
outcomes; existing save, confirmed readback and recovery announcements retain their separate meanings.
Local preview requires both supplied link approval and a safe HTTPS destination; stale approval keeps invalid destinations inert without rewriting them.
Link labels must contain non-whitespace text; validation preserves the exact draft for correction before saving.
Notifications and Collection visibility explain automatic saving inside their own sections.
Public activity choices remain local until **Save activity choices**; its unsaved announcement compares only activity fields.
An uncertain activity save keeps its original operation for explicit retry; later choices remain editable and require a separate save after recovery.
Opening, closing or updating the local Profile preview neither saves nor replaces activity choices.
Recovery still requires the existing explicit review and confirmation controls when indicated.
Save and reload readbacks retain later explicit field edits, including a return to the original value; retries
retain that same draft protection for the original command.

Profile callers give short inputs and actions a minimum 44px target. Actions wrap long labels and grow in height;
biography keeps its multi-line control. No shared primitive defaults or save transports change.

The focused default-composition regression is `pages-account-settings--saving-boundaries`, using the installed
`PageStory` route and recorded fake-fetch boundary. It checks initial guidance, a live unsaved announcement with
zero writes, one explicit Profile PATCH with confirmed status, and one separate Public activity PATCH with no
Profile resend, plus the rendered short controls' minimum-target classes and styles.

- **Touches:** One session read and `GET /v1/accounts/<id>/preferences` for the signed-in account. Each change is one
  `PATCH /v1/accounts/<id>/preferences` after that session read, carrying the version the person read and an
  idempotency key. A reload after a stale version repeats the page's two reads.
- **Bound:** A view is 1 D and 1 K, 0 R and 0 A. A change is 1 D and 1 K write, 0 R and 0 A. The account is the
  session's own, so no cost depends on the number of accounts, preferences or earlier changes.
- **Growth check:** `tests/settings-page-cost.test.ts`: `the settings page stays within its bound as the stored version grows`,
  `a settings change is one write however often the settings changed before` and
  `three repeated loads each cost the same`

## Collection privacy settings

- **Touches:** One session read and one owner `GET /v1/accounts/<id>/collections?limit=20` for each page the person requests.
  A visibility change is one `PATCH /v1/collections/<id>` with its revision and an idempotency key. Reloading after a
  conflict reads only that Collection.
- **Bound:** At most 20 Collection rows per requested page and one kernel read per page. A visibility change is one
  kernel write. No read cost depends on Collections beyond pages the person opens.
- **Growth check:** `tests/settings-privacy.test.ts`: `first-page cost stays fixed for 5 and 50 Collections, then grows
  by one read per requested page`; the paging test also checks one additional read for Load more.

## Settings notifications

- **Touches:** The preferences read the page already makes; one PATCH per change. An uncertain save retains its
  original input, expected version and idempotency key. Each explicit retry replays that PATCH and, after success,
  makes one fresh private preferences GET. A historical receipt never replaces newer native values. Draft edits
  remain separate until the original outcome is known; conflict reload and newer readback require review before
  deliberate resubmission. Preferences affect future optional sends, never notices already in the Inbox.
  Moderation decisions, report outcomes and appeal outcomes remain mandatory.
- **Recovery choice:** Native failures retain their immutable operation in a private response body; reviewed retries write only deliberately changed kinds, and Restore remains a null patch.
- **Bound:** The map holds a few kinds; rendering is linear in it. Missing or malformed notification preferences show an unavailable state; the client never supplies enabled values for absent native fields.
- **Growth check:** The acceptance test counts kernel requests for one settings render: equal to base.

## Rename and sign-out recovery

Account recovery refreshes the browser session before an explicit rename retry; sign-out recovery only refreshes the
session and requires another explicit native form submission, preserving failed or uncertain outcomes without replay.

The private Settings Account section offers handle rename at exactly `<AUTH_ISSUER origin>/account/rename`,
only when `/account/rename` is declared in `AUTH_MANAGEMENT_PAGE_ROUTES`. Its self context comes from the existing
session account key, `GET /v1/accounts/{accountId}/profile` and `POST /v1/viewerActions`; only an exact self
`account:update` entry advertising installed `account.update`, together with deployment availability, enables
navigation. Missing context, issuer, route declaration or capability stays unavailable. Handleless accounts use
the same private key, never a public handle lookup.
This is navigation only: no target, scopes, approval, return URL, website credentials or operation body travel
to Auth, and the anchor suppresses the referrer. Auth owns `GET /account/rename`: it must load its actual native
account/session, choose a separate exact rename management profile, and require explicit confirmation and current
native authorization before execution. The fixed organization and deletion profile is independent.
See [Auth's rename route](../../auth/src/routes/account.rename.tsx) and [the native page](../../../services/auth/src/account-rename-page.ts).
Former handles forward for 30 days and remain permanently unavailable to other accounts.

## Organization app access

On the private `/{locale}/organizations/{organizationId}` management page, the current owner can open
**Manage organization apps** beside the organization settings. The link requires a matching signed-in Web
viewer, the selected organization's native `auth.organization.apps` entry with `account:manage` on that exact
resource, and a deployed `/developers` route. A role label alone cannot enable it. Settings accepts the same
management response and leaves console navigation to the organization page.

The link suppresses the referrer and sends only the selected UUID to
`<AUTH_ISSUER origin>/developers?organization_id={organizationId}`. Auth verifies its own session, current
ownership and management permission. When verification is required, the console's step-up link returns to
that exact local organization. Opening the console authorizes no third-party app and submits no registration.

## Publishing for another account

Register the mounted `publishing_grant:manage` and `publishing_grant:read` actions for the website.
The automation client alone requests `publishing_grant:claim`. Existing sessions need a new
sign-in to acquire the new scopes. The [Settings journey](../src/settings/data-access.md#publishing-access)
uses same-origin, session-bound requests. A selected author travels with the original creation
command, including its retry. The public byline uses only the owner and the native
`publishedByDelegate` marker.

## Follow controls

The control placement from [follow research](../../../docs/research/accounts-design-follows.md) is adopted for existing
Subject, linked agent Subject, Realm, curated/dynamic Collection and private Following pages. An agent page uses its
actual catalogue Subject ID; there is no Account target or required handle navigation. Removal uses `follow.delete`
independently of `follow.put`, edge-read or target-read availability. It retains the stored original edge ID,
including when Following's embedded target is unavailable. Native own-edge removal corrections belong to Commerce;
the interface preserves a refused removal and never bypasses the native command.

Controls mount after browser session preparation. A new target control shares one keyed private BASIC edge read;
Collections and Following reuse their existing private read, with no read per row or per button. A Collection
curator gets one browser BASIC read. Missing edges and failed reads remain distinct. Each write uses one prepared
session and one native PUT/DELETE with CSRF and an idempotency key retained across ambiguous retries. Conflicts and
permission failures stay visible. Follows convey no read grant, membership, Library fact or entitlement, and these
controls read no follower counts.

`Patterns/Following/Follow control` uses the real presenter in `Pages`, with IDs
`patterns-following-follow-control--follow-and-remove`, `--delete-only`, `--unavailable-target`, `--loading`,
`--pending`, `--ambiguous-retry`, `--conflict` and `--revoked`. Review the same IDs at 390/1280 through locale and
theme globals. `Pages/Library/Following` adds `--remove-unavailable-target` using the recorded list plus its existing
contract-shaped DELETE fake.
