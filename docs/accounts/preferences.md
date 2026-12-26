# Personal settings, notifications and exports

[Account rules](../accounts.md) · [Account guide](../products/platform/accounts.md#get-your-data-before-leaving) ·
[Native preferences][access-preferences]

Use the account named by the session. Private preferences require the acting account and path
account to match, even if another account holds a grant. An operator-opened session acts as the
automated account and changes that account’s preferences.

## Read and save preferences

[Accounts][preferences] owns the catalogue and commands for spoilers, suitability, shelf, editor,
sidebar and notifications. Web and Performance own Settings and account-page presentation.
[Viewer preferences][access-preferences] defines defaults, closed catalogues, native bounds,
envelope fields and whole-call costs.

- GET requires `account:read`. PATCH requires `account:update`, the shared `expectedVersion`,
  ordinary idempotency and the current session and CSRF checks. Authorize again before replay.
- All categories share one version. Unchanged values preserve the version and any absence of storage.
  Returning to defaults after a change advances and retains the version. A stale version requires review.
- Merge-patch null removes overrides. Unknown keys, mandatory notification keys and invalid values
  reject the whole patch. An unsupported or malformed action stays unavailable.
- A receipt acknowledges an earlier command. Read current state separately. An ambiguous save must
  stay distinct from Saved. Preserve the original input and key. Use a fresh GET or exact replay
  as appropriate. Retry an uncertain Settings verification command only until a matching receipt arrives.

### Reading and layout

Reading defaults to `spoilerLevel: 0` (0, 1 or 2) and `suitability: blur` (blur or show). Summaries
stay spoiler-safe. Reset with those values, the reviewed version and `account:update`. Shelf stores
only overrides. URL choices take precedence. Missing fields inherit consumer defaults.
Use `shelf: null` to reset overrides. A consumer may implement part of the catalogue.

The [sidebar](../../apps/web/src/shell/sidebar-settings.ts) saves the signed-in account’s layout across
devices. After a version conflict, read the current layout. If it already matches the request, that
read confirms success. If only other preferences changed, Web can retry once with the current account
version. A competing sidebar edit requires review. Confirm each successful save with a fresh owner read.

Launcher keeps choices in [Application Data](../../services/kernel/src/application-data/README.md)
under separate record revisions and dedicated permissions. [Browser game save privacy](../../apps/web/src/settings/data-access.md#browser-game-save-privacy)
covers per-game review and deletion independently of connection permissions.

## Notification decisions

Content owns notification delivery and storage. Accounts owns preferences and Web owns Settings and
the inbox. Web consumes the existing bounded GET and PATCH projection.
[Notification design evidence](../research/accounts-design-notification-preferences.md)

Optional in-app kinds include replies, mentions, `board_activity` and the default-on `thread_watch`.
A thread watch is independent of Follow. Optional choices do not add email, backfill, quiet hours,
channel, sender or conversation controls. Turning off a kind affects future optional sends. Existing
inbox entries, content permissions and follows stay unchanged.

Use the current catalogue’s defaults when it is available during a restore-defaults review.
Send a reviewed reset only with current reset advice. Never invent effective defaults after failure.

### Decide at delivery

Make the optional-send decision at the actual recipient notice commit, using the current native
recipient preferences, account state and resource Access. Content must durably preserve suppression
and replay identity. A crash, retry or stale positive decision must never resurrect a suppressed
send or duplicate a notice. A boolean `notificationAllowed` read and a unique notice key alone
cannot establish that outcome.

Required moderation, report and appeal outcomes remain available independently of optional toggles,
including the existing suspended-recipient policy. Refuse missing, pending or deleted recipients.
Apply current disclosure again on inbox and target reads. Distinguish unavailable unread data from
real zero. The count covers capped stored candidates before Access filters the visible inbox.

### Evidence boundaries

Growth fixtures preserve maximal 32-layout shelves at every scale. They prepare the JSONB value
once per seed transaction, serialize batches of 2,048 route-valid accounts with preference, grant and
receipt rows and commit before maintenance. Production preference SQL and cost bounds stay unchanged.

Notice fixtures use ordinary Global creation receipts and sequential native boards. Provision
`thread:read` and `post:read` via `seedGovernanceAuthority` because these actions lack Global reach
and Content owner roles omit `access:grant`. Isolated notification hosts install native History
and bind `KERNEL_RECEIPT_KEYS` from `workerTestEnv` to the child pool before enqueue, as the production
worker does. Test preloads and parent-pool WeakMap bindings do not reach that child. Erasure fixtures
use `post.published` as notice authority. A native source-set command cannot return `noEffect` after
begin registers the seal-guard callback.
[Notification acceptance](../areas/accounts/lifecycle.md#notification-preferences)

## Download personal data

[Account](../../apps/auth/README.md#sign-in-and-app-data) supplies sign-in and app records.
Web’s [Download my data](../../apps/web/src/settings/data-access.md#download-my-data) offers selected profile,
preference and watch data plus a separate private Library and Collections archive.

For other categories or after deletion, use the published privacy contact. Auth’s public
`/privacy-contact` page uses the same configured contact as deletion review. It remains available
before and after deletion. These interfaces do not provide a complete cross-product archive,
account block or mute controls or an expiry policy.
[Closing an account](sessions.md#close-an-account)

[preferences]: ../../services/kernel/src/access/preferences.ts
[access-preferences]: ../../services/kernel/src/access/README.md#viewer-preferences
