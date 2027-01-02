# Control notices, watches and muted discussions

[Settings](README.md)

These controls answer different questions. Notification preferences govern delivery.
A [thread watch](../threads/actions.md#thread-watch) identifies a subscription.
Muting changes the treatment of an individual discussion. Keep the original
command separate from current advice throughout recovery.

## Notifications

The [Accounts catalogue](../../../../services/kernel/src/access/preferences-contract.md#viewer-preferences)
sets defaults. Reply alerts for watched threads, accepted answer changes and manager-controlled status
changes have separate switches. An answer author can opt into acceptance of their reply without watching
the thread. Saved-view notices apply only to views with an explicit subscription. Changing a switch or
restoring defaults leaves every watch and subscription intact. The Settings finder includes localized
labels from the current catalogue without indexing values. Native form saves return to the Notifications
section.

An Inbox reason addresses one optional row with `/settings?notification=<kind>#notifications`. The query selects a
preference only. The row identifies the last confirmed value separately from a retained draft and leads directly to
the existing recovery message. A disabled row can receive focus by name. Keeping the current values returns keyboard
focus to the addressed preference when still available. Browser Back keeps the existing draft decision and leaves
[return to the original notice](../inbox/README.md) to Inbox and its private, viewer-bound history receipt.

The signed-in Settings notifications section reads the Access preference `page`: current optional kinds, compulsory
notices as explained policy, honest defaults, and admitted `edit`/`reset` actions with the current version. Edit and
reset use that advice's version in the existing PATCH envelope; no separate version or inferred action is admitted. The
catalogue is the authority; the page does not invent kinds, title-case unknown keys, or promise email or push. The same
200 response carries current-viewer, read/update and Reading advice. Edit and reset appear only when its current
`account:update` observation allows them; a readable account with update denied keeps confirmed values and sees disabled
controls with the reason. Missing or malformed advice does not create a catalogue or an editable fallback. Watch
subscriptions stay at `/settings#watches`. Native notification controls are in the first Settings HTML so a no-JavaScript
save still works; after hydration the selected section is the only shown panel. Conflict reloads the current page and
version; a still-valid draft needs review. Removed or compulsory kinds stay as retained local choices until discarded or
current advice admits the whole patch; a filtered subset is not completion. Session change clears private
policy and draft. Uncertain saves keep the original patch and key. A confirmed matching recovery drops the spent intent.

Notification edit/reset advice follows the current `account:update` observation; commands still recheck
authority before receipt lookup.

A visible conflict without a usable current catalogue, a stale confirmation or a lost transport
response starts one current read. Keep the submitted command distinct from this comparison until the
owner acknowledges it. Reload remains available for blocked advice or failed readback.

A failed current read retires action advice and keeps a transport-uncertain original available for
inspection; only a successful reacquisition that supplies current advice can permit its exact replay. A validated
replay receipt ends replay actionability even if its follow-up read fails: retain it as historical confirmation, allow
deliberate read recovery only, then review current native values and later local edits.

Reviewed Save/Restore stays visible but disabled until current native advice admits its exact retained
intent; the unavailable state explains the denial and offers deliberate Reload to reacquire current advice.

Notification patches are admitted as a whole against the current optional catalogue; retained unavailable
kinds stay local and distinct until discarded or later advice admits the full set. Current switches follow
the fresh envelope; a retained local value is never shown as current compulsory state.

Native preference responses accept additive envelope fields while the consumed catalogue and action records
remain closed. Edit and reset advice may be supplied independently. Form recovery retains the complete merge
patch, including per-kind defaults, and requires current advice for the whole operation. An uncertain retry
keeps its original version and key; acknowledgement followed by a failed current read offers only Reload.

Recovered drafts project only retained deliberate choices onto adopted native optional values; acknowledging
a first send consumes its intent so only later edits can enter a reviewed patch. A failed read after a Save
or Restore receipt permits Reload, never another replay of that consumed command.

Each notification Save and current GET uses the existing ten-second managed deadline independently. A Save timeout
leaves its immutable original uncertain; a timed-out GET withdraws current advice and permits deliberate read recovery. Late
timed-out results cannot acknowledge, restore authority or start follow-up IO.

Notification recovery records deliberate choices made after dispatch separately from the submitted intent. Toggling
a choice away and back still preserves that later choice when an acknowledged original is consumed and a newer
current page is adopted. Failed current reads keep the receipt, offer Reload and never replay that original. A later
Save uses the adopted version and a new key. This retained intent is bounded by the current optional notification kinds.

## Watches

`/settings#watches` is the existing private destination for a signed-in viewer. It reads one replaceable page for the selected `thread` or `publication` kind through the generated `accounts({accountId}).watches.get` operation, with the exact opaque cursor and a limit of 20. The page supplies the current viewer, page-level remove advice and the command identity for each row. Available rows link through the current localized discussion or publication route. A withheld row omits target identity, title and destination; removal still uses the owned subscription command when advice is available. The sticky page controls number the traversal from its known start. Jump directly to a retained page by its
address or restart at the first page. When returning to a partial trail without a known start, show the current
page without inferring a number or total. Previous keeps up to eight exact addresses for the active kind and
rereads only the selected address; switching kind or deliberately restarting from the first page clears
them. A failed Previous or Next retains its exact kind and cursor for deliberate retry, with no prior page
body or write authority retained.

If access to [private discussion choices](../threads/board-watch.md#choose-the-scope) changes,
withhold the affected targets immediately. Remove their labels from search, selection review and
pending status. Keep removal and exact retry available under the account’s current advice. A
confirmation can retain a whole-place title. A scoped removal uses the generic confirmation.

Use the watch ID, supplied kind, expected revision, JSON-string idempotency
key and original caller authorization on the same DELETE. Keep the inventory
credential as the client default. Pass the removal credential on the explicit
request even with an injected client.

Within the selected watch kind, filter the current page by disclosed title or show only unavailable targets.
Publication titles include the displayed place label. Keep the filter local while paging through the same kind.
Switching kind resets it. A page without matches keeps the original paging controls.

For several removals, select individual subscriptions or all visible removable rows. The page selection
button reflects whether all are selected. Review and Clear stay available in the selection bar. Escape
from review returns focus to Review. Clearing returns focus to the page selection button.

Review the ordered list and confirm before sending anything. Changing the filter, page, kind or Settings
section clears the selection. Each selected subscription gets a separate key and the revision from that
page. Send one DELETE at a time while the same viewer, credential, advice and visit remain current.
Stop at the first missing or negative receipt. Show confirmed and unsent counts separately.
Only the unresolved command can be retried with its original key. Neither refresh nor retry resumes
the remaining selection.

Selecting all while only part of the visible page is selected includes the remaining removable rows.
A later page can return directly to the first page. If the original subscription was replaced, changed,
or is no longer disclosed, the current page cannot stand in for the earlier subscription. A confirmed
retry can settle the original removal while a newer subscription stays visible.

Keep the existing thread watch toggle on the thread page.

### Reconcile a removal

A withheld target can still have an admitted removal. The receipt clears
only a row matching its watch ID, kind and expected revision. Removing a
newer subscription requires another command.

After an uncertain stop or revision conflict, the visible panel checks its current kind and cursor
once unless a retry deadline applies. Hide superseded rows while checking. Preserve the original
revision, exact command and batch counts. A later subscription at the same ID needs a separate decision.

Keep a refused replay unresolved. Drop any denied disclosure and offer a
deliberate read to reacquire advice. A refresh cannot acknowledge a removal
even if the row is gone. Only a validated receipt settles the original.
A current session with current removal advice can replay the captured
command. Retirement clears its callbacks, rows and unresolved intent.

A valid removal Retry-After is one absolute endpoint deadline scoped to the installed Settings owner. Keep
the longest live deadline through reads, category changes and Watch view remounts; gate fresh removal and
exact-original replay in the controller and controls, show definite refusal waits, and let expiry enable
deliberate action without IO. Read waits remain independent.

A watch-only departure names removal recovery; watches combined with any other Settings draft use the shared
all-settings warning. Stay preserves the original intent and focus; Leave discards local recovery without
promising native cancellation.

Same-tab return keeps the current address, up to eight prior addresses and exact subscription ID, kind and
revision in the Settings history entry. Return rereads that window; keyboard focus goes to its current
disclosed stop control only after an exact native match and only if focus has not moved, while pointer
return never changes focus. Missing, changed or withheld rows leave the current watches region available
without scanning.

**Cost:** One accepted page is limited to 20 rows and 262,144 UTF-8 JSON bytes. The active cursor and next cursor are each at most 4,096 UTF-16 code units; the previous-address stack retains at most eight such cursor strings (65,536 UTF-16 payload bytes), and the private same-tab return receipt is capped at 65,536 UTF-8 JSON bytes. Each page read makes one native request with limit 20. A confirmed selection sends at most 20 sequential removals and never traverses a cursor. One controller keeps one active read, one accepted page and one unresolved original command; no earlier page bodies or background requests are retained. Native SQL and history growth are owned by Content. Browser growth coverage varies unrelated watches across 1, 10 and 100 sequential visits while checking request counts, retained rows and bytes, active controller release and command attempts.

## Muted discussions

The signed-in viewer can open Muted discussions in `/settings#watches`. An explicit link to
`/settings#muted-discussions` brings this inventory to the top of the same section and opens it directly.
Showing the inventory makes one private,
no-store request for up to 20 rows. Each page replaces the previous page. Next and Previous use the current account's
opaque cursors in memory. Refresh rereads the requested page and an expired cursor offers a return to the first page.
Available discussions use the current localized thread route. A withheld row receives a generic label and the mute
identity needed for its Unmute action.

Find a discussion searches the visible titles on the current page. Choosing a match focuses its existing link,
including when titles repeat. Cancel returns to the finder. Withheld rows stay in the inventory and provide no
searchable text. Finding a title neither opens a thread nor changes a mute.

Finder and inventory share page positions so readers can distinguish matching titles. After Unmute, focus moves
to the result, Refresh after a failed read, or an exact retry on the original row. Moving focus elsewhere cancels
the handoff. A neighboring Unmute never inherits focus.

Unmute submits one exact mute episode with the prepared Settings session and its CSRF token. The native receipt confirms
the request and the panel rereads its current page. If the response is lost, the panel retains the original mute ID
within that Settings visit and rereads the page without issuing a second write. The reader can retry that exact
ID even if the row has left the window, or dismiss recovery. A new mute on the same discussion has a different
ID and survives an earlier retry. Denied access or a change of owner clears recovery and retires pending
responses. Content owns the delivery cutoff and which notification producers a conversation mute affects.
