# Set activity and Collection privacy and reading defaults

[Settings](README.md)

Choose between changing a single Collection, setting defaults for future views
and changing how sensitive material is displayed. A default cannot retroactively
publish an existing record. The [Library](../library/README.md) owns membership
and the interpretation of a saved view.

## Local drafts

Open **Settings → Privacy → Local drafts** to control automatic saving and recovery for posts, reviews and replies.
The switch affects every tab and account using this browser profile. Other users of the same profile can read
local storage. Switching it off keeps existing copies. [Writing recovery](../threads/writing-recovery.md#browser-only-writing-recovery)
covers the title and body. Choose **More tools → Clear draft** in the editor to remove a draft.

**Recover unfinished chapters in the same tab** is a separate browser setting. A previous opt-out
from automatic writing recovery also starts this setting off. Turning off chapter recovery clears
this tab’s copies and invalidates copies elsewhere in this browser profile. Anyone with access to
this tab’s storage may read the unencrypted text, including concealed passages.
[Chapter recovery and limits](../studio/manuscript-workspace.md#recovery-and-private-access)

## Online status and activity

Open **Settings → Privacy** to manage the signed-in account's [Presence controls](../accounts/presence.tsx).
Mutual follows can see the account online or recently active by default. Replying, editing, private typing and
anonymous participation in Realm and discussion counts each have an independent switch. Invisible mode pauses
all five without overwriting the saved choices. Hidden accounts cannot see each other's named activity.

Each change saves immediately against the last confirmed version. If the server cannot confirm the change,
reload before choosing again. The private list accepts up to 64 people. The picker resolves one exact
account at a time. A single bounded public identity read supplies the list labels. Each entry remains
removable by its disclosed account ID when its public label is unavailable.

## Collection privacy

Collection privacy uses the existing private owner inventory and native `collection:update` advice; logical
built-ins remain inspectable and read-only without a command revision.
Selecting visibility starts a local choice. Show the confirmed audience, the proposed audience and who can
see curator notes before the owner saves that row. Returning to the confirmed choice cancels an unsent draft.
On a conflict or lost response, check that Collection once when the owner still has read access.
Keep the proposed choice for review. A service refusal, failed read or active retry delay keeps
manual recovery. An uncertain request keeps its original input and key. During recovery, show the last confirmed value
alongside the request and any newer draft. The title opens the collection, and Back can focus the same
admitted link in the freshly loaded owner window. The shared URL carries no account or draft state.

Presence, record preferences and the Collection inventory each make Privacy available independently.
Record defaults have a separate Save and departure decision. A lost reply checks the same account’s
current preferences once when visible. Show the confirmed audience next to each submitted choice.
Even a match cannot confirm the write. Keep its exact key for an explicit retry. A failed check
offers a read retry first. Respect a refusal or requested wait. A default applies to a future action.
For example, choosing Public for Likes leaves the built-in Liked collection private. Changing one collection
does not update any future default. From Privacy, open earlier public records
in the owner’s list with the appropriate filter. Keep the departure decision for unsaved settings.
After Back, restore the originating link only for the current owner. See [Record visibility](../../../../docs/capabilities/library/visibility.md#public-and-private-records).

Settings consumes private Collection owner windows, privacy command/readback and Shelf type/default/column
preferences through the typed Library port (`ports/library.ts`). Visibility, occurrence, frontier and
preference vocabulary live in Library `settings-contract`; transport binds at `settings-adapter` and
`adapters/library.ts`, presentation at `adapters/library-view.tsx`, composed from ordinary `/settings`.
Exact failed cursors, independent command/read deadlines, drafts and acknowledged-original recovery stay on
that port.

### Cost: private Collection owner window

- Touches: one signed-in `GET /v1/collections?curatorAccountId&ownerManagement=true&limit=20` with the exact opaque cursor. Nested Library work is the owner inventory page plus native `collection:update` advice on each returned row. Dynamic titles use the existing Collection title helper; there is no member, pin or Shelf scan.
- Bound: one 20-row window; the first occurrence of a Collection ID wins; a successful page replaces the retained rows. Retry repeats the exact failed cursor; Restart is cursor-free. One controller keeps one accepted page, one failed request and independent row command/read deadlines.
- Growth check: focused Collection privacy suites pin retained rows, exact failed cursors and released callbacks. Native examined-row evidence stays with Library Collection directory growth; Settings does not add a Settings-owned SQL suite.

### Cost: Collection privacy command and current readback

- Touches: one `PATCH /v1/collections/{id}?ownerManagement=true` of the frozen original visibility, revision, credential and idempotency key, then one independent FULL owner GET for current readback. Nested Library work is the Collection update and point read.
- Bound: one unresolved original; later drafts cannot rewrite it. Command and current-read each use the existing ten-second deadline and their own Retry-After. A validated receipt stays acknowledged through a failed current read.
- Growth check: existing Collection privacy recovery suites. Native Collection update/point examined-row evidence stays with Library.

Within each native page, the first row for a Collection ID wins; every successful page replaces the current 20-row window.

One mounted Collection privacy viewer keeps the longest Retry-After deadline for its list endpoint across
cursors; Retry retains the failed request and Restart stays cursor-free, with expiry enabling deliberate
recovery only. Row reads and commands keep independent deadlines.

Collection privacy page reads, row Saves and current reads each use the existing ten-second managed deadline
independently. A page timeout keeps the current window and exact failed cursor; Retry repeats that request
and Restart stays cursor-free. A Save timeout leaves the immutable original uncertain without proving
cancellation or commitment. A valid replay receipt permanently settles that original, and a timed-out
current read stays read-only recovery. Late timed-out results cannot acknowledge, replace a later window,
clear a successor loading flag, bypass unresolved-row protection or start follow-up IO.

Deliberate Collection privacy drafts survive current reads, including preexisting review, conflict and
refusal intent. Clean fields adopt native values. A validated receipt consumes the acknowledged original and
keeps only later edits. A denied read withdraws native advice while the exact row remains available for
deliberate reload. Use current or Discard local choice retires only the draft. Only an explicit Save submits
the reviewed choice against current advice.

Exercise stalled Save and page deadlines separately, then change the active viewer
before a late result returns.

Each title opens the corresponding Collection. Visibility applies to that Collection independently of personal
Library view defaults. During recovery the row distinguishes the last confirmed visibility, the original request
that Retry replays and any later unsaved choice. A replay confirmed by a newer read with different visibility
reports the subsequent change. Denied reads hide the title and all three values until current access returns.

## Shelf defaults

Open Shelf settings at `/settings#shelf` from Library, the preferences group or the settings finder.
Use this same destination for a pending shelf draft. Display and editor settings remain separate.
The account preference `bookAction` selects Read, Details or Contents when opening a shelf book.
Read is the default. Follow [the Library destination](../library/shelf/shelf-destination.ts) for named
actions and other work types. Keep opening, layout and size next to Save. Offer per-status sort,
columns and per-type layout under their own disclosures. Each change uses the same versioned
shelf patch, including conflict review, reset and retry. An unrelated write preserves the choice.

### Layout defaults by type

Use the selected Type URI as the key in the versioned layout draft. The
[editor](shelf-preferences.tsx) reads `shelfAdvice` in the same envelope as
Reading. It needs the viewer, current read and update advice, stored catalogues,
defaults, scope limits and effective Shelf. A missing or stale response
disables edits. Keep independently valid saved values visible.

- Global and per-Type controls share `shelfAdvice.supported.layouts` and
  the same labels. Recheck changed choices at dispatch. A stored sort does
  not promise Library can currently execute it.
- Discover Type choices one bounded owner page at a time. A failed lookup
  leaves Global advice intact. Retain unsupported stored choices and absent
  scopes by URI. Keep them removable and preserve untouched values. The
  returned limits govern key length and the merged map of up to 32 scopes.
- Remove one override with `{ layouts: { [type]: null } }`. Reset the
  whole Shelf with `shelf: null`. A conflict checks current fields
  and advice once while preserving dirty choices for review.
- Keep the exact original payload and key through an uncertain outcome.
  A later catalogue cannot rewrite them. An account or credential
  replacement retires private choices, drafts, advice and pending callbacks.

Selecting a type is a view operation; a missing saved type offers removal, while setting a new override
requires that type in the current admitted choices. Open Library links omit layout overrides to show the
saved result. Shelf edit/reset use shared `allowedActions.update`; reset remains the existing null patch.

Shelf-only departure names the retained Library view choices and recovery information; mixed drafts use the
shared Settings warning. Leaving discards only local recovery, and an already-sent command may still finish.

A refused current Shelf read clears actionable advice and marks retained values unconfirmed; dirty choices
and any unresolved original command remain until a deliberate admitted read or exact retry resolves them.

Shelf recovery leads with the save outcome, any active wait and the actions that are still available.
The Settings technical details disclosure retains the original request and response diagnostics for inspection.
Opening it never selects a command or changes the retry deadline.

Shelf writes and current reads use independent ten-second managed deadlines and native Retry-After
deadlines. A local Save timeout retains exact original custody without claiming cancellation and supplies no
Retry-After; a current-read timeout clears busy state and advice, keeps a validated receipt acknowledged and
permits only deliberate current-read recovery. A confirmed original write remains complete when its
follow-up read fails, so recovery reloads current values without replaying that command.

Keep unsaved Shelf choices is a local review resolution beside Discard. It rebases clean fields onto the
current snapshot and retains only later local intent. It never writes, mints a command key, or treats
matching current values as a committed original. The ordinary Save button also accepts a reviewed draft directly at that version. An
unresolved original is unchanged. A confirmed receipt consumes its operands so they cannot roll back a newer
current snapshot; a later edit remains. Reset review keeps later edits and drops pre-reset choices.

Type discovery uses the [Library retained-coordinate contract](../library/shelf/README.md#saved-shelf-presentation)
independently for each current defaults editor. Browsing Previous, Next, First or exact Retry never edits a layout,
selected override, global scope, unsent draft or original command. Only the current admitted 20-row page supplies
new choices; absent saved overrides remain visible and removable within the existing 32-layout/256-scope bounds.
The editor keeps eight predecessor coordinates and one staged target, never historical rows, labels or counts.
Existing Save, uncertain original custody and the single Stay/Leave owner remain unchanged.

### Cost: Shelf type defaults discovery

- Touches: one private Library type-index GET at limit 20 with the exact cursor, plus the existing optional label batch for that page. Settings does not read counts, historical type rows or a shared QueryClient cache.
- Bound: one current 20-row DTO, eight predecessor coordinates, one staged target. Previous, Next, First and exact Retry are view operations; they never edit a layout, draft or original command.
- Growth check: existing Shelf type-defaults recovery and type-window suites. Nested native type-index work stays with Library; Settings reports request and retained-coordinate bounds only.

## Shared account preferences

Reading, Notifications, Shelf, visibility defaults and editor preferences share one account version.
A current Settings read can update untouched fields with the values and advice returned together for this
viewer. A version alone cannot supply another section's values. If the active form lacks the
matching response, Reading, Notifications, Shelf and visibility defaults each request one current read
on selection. Overlapping sections share an in-flight read until a command completes. Hidden sections wait. An unsuccessful read retains explicit retry. A delayed response
cannot lower the shared version or reach a replacement viewer. Mounted Settings and editor reads
with a browser credential bind the account and exact session in private request headers. A changed
account or credential stops before the native read. These reads do not refresh a session. Initial
route reads and read-only sessions keep their existing authorization.

A sibling update never submits or discards a local choice. Keep a pending command, conflict or draft
with its editor. A visibility receipt remains final if the subsequent current read fails. Retry reads
only, under the same account and a separate ten-second deadline.

## Reading

`/settings#reading` inspects the confirmed spoiler and suitability pair, changes an allowed setting, and recovers a
lost acknowledgement or conflict against the current confirmed result. The page decodes the native preference-page
envelope: viewer state, bounded supported choices, effective/default values, and owner `read`/`update` actions. Missing
or malformed choice data is unavailable; the form does not guess the enum. Signed-out local display appearance stays on
the Display section. The optional sample follows the controls and save feedback. It shows the selected spoiler and
image choices and distinguishes the draft from confirmed behavior. Reset, when shown, PATCHes native defaults with the reviewed shared version.

Write authority is the owner `update` action composed with the current session credential, re-evaluated at send and
after the response. An unresolved original patch and key stay until acknowledgement is certain. A readable-but-not-editable
result can refresh current values without clearing that original. Session retirement clears private drafts; a stale
response cannot restore edit authority.

A visible conflict or transport loss starts one current read without a second click. A matching
value alone cannot settle an unacknowledged command. Its original retry remains deliberate. A failed read,
a structured server refusal or a retry delay leaves the appropriate recovery with the viewer.

Retry-After is captured once on receipt as an absolute deadline in the mounted editor. Read and unresolved-write delays
remain separate: editing or reading current values does not clear a command wait. Expiry only enables deliberate
recovery; it never sends automatically, and a retired viewer episode cannot pass its deadline to a new one.

Reading saves and current reads each use the existing ten-second deadline; a save timeout preserves the
exact original for deliberate retry, while a timed-out read remains unavailable and never replays a validated command.

A refreshed choice list can stop admitting a retained draft value. The editor keeps and labels that local intent, then
requires every changed value in a new patch to be admitted before sending. A singleton suitability choice is shown as
read-only while the native effective and default values remain visible, even when the default is not currently offered.
Reset is available only when both native defaults are admitted. This admission check never changes an uncertain
original patch or its retry.

Retained unsupported choices stay local until explicitly changed or discarded; new patches are admitted
as a whole against current advice, uncertain originals retry unchanged, and a singleton suitability choice is read-only.

A current Reading read rebases fields without local intent onto native values. A matching receipt consumes
only that command's fields. Edits outside the command or after dispatch, including an edit back to an earlier value,
stay for review; Use current clears them. Explicit edits made during conflict or review remain intent even when they
equal the older baseline. A successful acknowledgement needs a separate current read before it can establish current
values; a live read Retry-After may defer that read without blocking replay of the original write, and the write
acknowledgement does not erase the read's absolute wait. A clean read does not open review or save.

Reset PATCHes the admitted native defaults with the reviewed version; missing or malformed choice/default
advice leaves reset unavailable. Viewer state and read/update actions live as additive siblings of the notification
catalogue `page` on the same preference 200, without a second preference version. Catalogue `page.actions` use the same
current `allowedActions.update` observation. A 409 returns catalogue `page` only and does not imply complete Reading
advice.
