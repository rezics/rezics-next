# Review progress, download data and control access

[Settings](README.md)

An admitted page can link to another owner without requesting that owner’s data.
Keep private downloads and account recovery on their own surfaces. The
[Library archive](../library/private-export/README.md) has separate admission
and custody rules.

## Trash

Open `/settings#trash` from a removal receipt to go directly to **Settings → Account → Trash**.
The shortcut opens and focuses the current viewer’s inventory. It carries no item or account identifier,
loads no previews and never opens a staff inventory. Other visits leave the panel closed.

In **Trash**, [review a withdrawn item](trash.tsx), restore selected items,
clear them or empty the current set. Show the deadline before confirmation. Surface a failed
item and completed count when a batch stops. Discard stale pages and previews on identity changes.
[Account retention policy](../../../../docs/capabilities/accounts/deletion.md) governs every route.
Staff can return a retained item from account administration with a reason. Only the owner can
choose to restore it.

## Sync across devices

In **Settings → Account**, [review automatic sync](../../../../docs/capabilities/accounts/device-sync.md).
The [selection](../account-sync/selection.tsx) starts enabled for each account in
this browser. Pause the listed categories or change one category immediately. Game saves and extensions remain independent. **Sync now** checks all
enabled features. Each result opens its ordinary controls for conflicts, pause
and erasure. Count completed passes separately from enabled categories.

## Contribution progress and daily activity

**Settings → Account → Contribution progress** shows the current recipient’s private first-post track.
The Check-in shortcut to `/settings#contribution-progress` opens Account and waits for the admitted
summary. Keep the link’s focus separate from ordinary Settings visits and from a returning reader’s
choice. A zero balance alone says nothing about earlier posts. The summary can report a correction,
a pending reward or a confirmed result independently. A source link needs current Content authority.

Use **Check-in** for today’s Global or Realm attendance and its own eligible claim. The
[check-in rules](../../../../services/kernel/src/incentive/README.md#global-and-realm-check-in)
define both the UTC day and claim eligibility. Re-read the current scope at UTC rollover and after
an interrupted claim. The signed balance and completion state come from that read. A recent-activity
window can be empty or contain a correction without its original award. Never sum it into a balance.

**All achievements** opens the member’s separate inventory. A selected Inbox notice opens the
[original award proof](../../../../services/kernel/src/achievement/README.md), including its UTC day.
Expand an individual contribution for the exact time and private reference. Keep repeated references
in order and unlinked. Back to inbox can return to the original filter and notice on the same visit.
A direct proof link has no such origin and opens the full Inbox on return.

## Download my data

Open **Settings → Account → Download my data** on your personal account. Choose any combination of
profile, saved preferences and watches, then choose **Prepare selected data** and save the named file. Keep every JSON file private.
Managed accounts do not offer this action.

Without watches, the file is `rezics-account.json`. A download with watches starts at
`rezics-account-part-1.json`. If more watches remain, choose **Prepare watches, part 2** and continue
one file at a time until the page identifies the last part. Check that the current file arrived before preparing another.
If you cancel Save or the file is missing, choose Save again to retry with identical bytes.
Only the current prepared file stays in memory. Preparing another releases it. Keep the files in the same set together.
Closing the download section, changing categories, leaving Account or replacing the session clears the
position. **Start over** returns to the first part. A failed continuation offers the same part again.
If the position is invalid or has expired, restart with a new set of files.

Every account file identifies the account, export time, format `rezics-account`, version 1, private
audience and `fullExport: false`. The `categories` field lists only the data in that file.

- `profile` includes the handle, display name, biography, links, avatar reference and public activity choices.
- `preferences` includes reading, notifications, Library views, editor and sidebar settings confirmed by
  the current account read. Browser-only preferences and unsaved drafts stay on the device.
- Each watch file has a numeric `part`. Under `data.watches`, each included kind has `items` and
  `truncated`. A true flag means more pages remain for that kind. The first part reads both `thread`
  and `publication`. Later parts contain only the unfinished kinds. A concealed target remains null.
  These pages reflect the current inventory at each read. Changes during the download can affect later parts.

Preparing one file sends one private, uncached POST. The server checks the origin, CSRF token and
expected account against the session. It uses one native read for each selected profile or preferences
category and up to five pages of 20 watches per unfinished kind, including empty continuation pages.
All reads share one ten-second deadline. The server checks the current session again before returning
any bytes. A failed read produces no file and advances neither kind. The browser also checks the original
owner before dispatch and delivery. It keeps at most two opaque positions in memory, each at most 4,096
UTF-16 units. Only the private request and response carry these positions between the browser and server.
The native [watch listing](../../../../services/kernel/src/content/watch-management.ts) checks each one
against its viewer, kind, page size, client, authorization context and generation. Files, browser storage
and browser URLs contain no continuation state.

**Sign-in and app data** opens `/data` on the validated Auth issuer origin without a referrer,
account selector or return target. Auth checks its own signed-in account. Posts, messages and purchases
remain outside these downloads. Use the [privacy contact](../features/feed/community-feed-layout.tsx)
to request other records, including after account deletion.

**Export Library and Collections as a separate file** opens the existing
[private Library export](../library/private-export/README.md) in place. This separate action preserves
the original manifest, native limits and recovery format. It requires current Library export, Library,
Collection and reading progress access. Opening Settings starts neither export.

## Browser game save privacy

Under **Settings → Account**, open **Browser game cloud saves** and choose a registered game by name
and HTTPS origin. This loads up to 64 registrations including retired games. An entry says nothing
about whether the player has played that game. Selecting one loads only its slot names and byte counts
(up to 16 slots). No save contents, account IDs or personal game lists enter the finder, URLs or
browser storage. The [connection window](../../../../docs/capabilities/launcher/player-services.md#games-that-request-saves)
is independent. Closing or disconnecting one window ends its permission and leaves other windows alone.

The active personal Account panel needs the current session, CSRF token and `game_save.read`.
Entering Settings makes no game data requests. Each operation sends one same-origin, uncached
POST to `/api/game-saves` with redirects disabled. The game origin is a value to verify, never a
destination. Denial or a missing registration removes both the registry and slot details. Leaving the
panel, losing read access or retiring the session discards this review and ignores late replies.

With `game_save.write` and current writable advice, confirm deletion for the displayed game and origin.
The null write carries the reviewed generation and revision and a fresh UUID. It moves only the
displayed game's cloud saves to [Trash](#trash) and advances the deletion revision. Other games,
local copies and connection permissions remain unchanged. A connected writer can save again after
reading the new version. Stale writes cannot restore withdrawn slots or overwrite a replacement.

Only a matching receipt acknowledges deletion and offers a direct link to personal Trash. Following it
opens or refreshes that list without interrupting any review. A conflict, unexpected receipt or ten-second timeout
starts one separate list POST for that same game and origin, subject to the current viewer, permission,
rate limit and retry deadline. Hide a replaced generation or older listing. Closing the disclosure cancels
this check. Reopening it resumes the metadata read. Keep an uncertain deletion distinct from an empty
list. Another deletion always requires a fresh review and confirmation. Reload reads current state and
never resends a command. [Transport scenarios](../../tests/settings-game-saves.test.ts) and the
[Account interactions](../stories/account/security/game-saves.stories.tsx) cover these controls.

## Publishing access

The signed-in account opens `#publishing` to issue and revoke grants and inspect private
invitations. See [Publish for another account](../../../../docs/products/community/posts.md#publish-for-another-account).
Grant management always targets the current session. An exact private reference can open
an invitation for that viewer. Store only the explicitly saved reference and display
name in that account’s browser storage. Recheck the native grant when choosing an author.
General Settings visits and authors with no saved invitation need no recipient lookup.

The [route binding](../routes/-settings-accounts.tsx) installs the [Accounts panel](../accounts/publishing/settings.tsx)
for Settings and its connected examples. Settings owns [draft departure](ports/navigation-draft.ts)
and supplies the current session owner. The panel owns grant review and commands.

The [reference format](../accounts/publishing/contract.ts), [saved invitations](../accounts/publishing/saved.ts)
and [pairing fragment](../accounts/publishing/pairing.ts) work without a profile lookup.
Use the [browser adapter](../accounts/publishing/browser.ts) for site links and requests.
The [grant summary](../accounts/publishing/summary.tsx) renders only the supplied review.

The owner's list includes past grants. Show each status beside the recipient and label the
original permissions and expiry on ended grants. Revoking one grant leaves every other grant
independent, including grants to the same recipient. Keep the acknowledged grant and its scope
visible through list refresh or failure. Within the signed-in visit, an older list cannot restore
that grant's actions. A lost response leaves revocation unconfirmed until the original command
is resolved. Keep its retry separate from refreshing the list. Never include the private
invitation or retry key in the receipt.

For a direct grant, accept a handle or profile link. Parse the link locally and send only the handle or an
explicit account reference to the authenticated review. A discussion or Realm link must identify a route
on this site. A fragment pointing at one reply still scopes the grant to its discussion. Review the resolved
account, destination and permitted actions before issuing access. Keep the exact automated account and
operator available for verification when pairing a bot.

A Telegram connection starts at `/{locale}/settings#publishing?bot={actorId}&pairing={challenge}`.
Keep both values in the fragment, remove it on entry and carry only `#publishing` through sign-in.
An anonymous document may keep the fragment in this tab for one return within 15 minutes.
When the automated account has a public SoftwareApplication Subject, link to its entry
from the review. Only the public verified flag can label that link as a verified identity.
Verify the exact automated Actor and operator in a separate review. Bind creation to that
operator and the original pairing challenge. The connection stays pending until the bot
claims the submitted reference. Direct grants start immediately.
