# Find a setting and keep drafts safe

[Settings](README.md)

The selected fragment, active viewer and retained edits have different lifetimes.
Use the [section finder](section-finder.tsx), [return context](settings-return-context.tsx)
and [session owner](settings-session-owner.ts) to trace a visit.

## Personal settings navigation

The guarded route and connected page examples use `SettingsWorkspacePage` to bind one [shell workspace](../shell/README.md#current-workspace-navigation).
The heading identifies the signed-in reader even when the selected target is an organization. The personal
Account panel places this identity at its own heading and uses its current profile read. Other panels use the
route's current viewer. Only show a handle for that exact reader. Otherwise show a short reference that copies the full account ID.
A reader with a handle can copy the full reference under Account details. Opening it never requests rename access.
The desktop rail and phone Menu share grouped links and a return to Accounts. On phones the section button opens
that same Menu. Accept a section link before dismissing the Menu so the drawer cannot unmount the link
before its router handler runs. The navigation host can close or change size without owning an editor or
issuing a personal read.

The header’s Find a setting field uses the signed-in workspace’s local list preset. It matches the current
section names and a short list of translated control labels. For example,
an avatar match points to Profile, a contrast match to Display and a cover size match to Shelf settings. Only the existing sections are searchable.
Password and passkey terms in the localized security guidance lead to Account.
When a trusted Security destination exists, the localized [personal assistant](account-safety.md#connect-my-assistant)
setup, guide and connection controls also lead to Account. A managed account omits personal security shortcuts.
The finder never searches user data or drafts. Matching sections
appear above the selected editor. Enter activates the first match through the same section selection as the
rail. Arrow Down focuses it. Selecting clears the query. Cancelling restores the reading position in the same
section. The Watches title filter acts only on the current private page and stays with its rows.

An admitted fragment selects one panel. Keep Search and the other known sections in the sign-in return
for client navigation and cold document entry with scripts enabled. Reading is the default for unknown or unavailable sections.
An explicit section takes precedence over a query-only managed detail.
The server cannot see a fragment, so its local links target only sections in the HTML. Reading, native notification
forms when available, Auth security and POST sign-out work with the existing script-free constraints.
Hydration applies the fragment without router scrolling. The notification panel's Watches link and the section rail
use the same selection, preserving the query. A keyboard activation returns to the last usable field or the
section heading. Pointer selection, history and access changes do not replay an earlier focus request. An
addressed notification still focuses its own switch on direct entry.

### Recover a panel and return to a draft

Visited panels stay mounted, hidden and inert for the same viewer. Back and Forward preserve drafts, unresolved
original commands and failed requests. Withdrawing admission removes the affected panel. A retired session removes
the private navigation, identity and all its panels. Mount Sync and Trash together for the current viewer while Account is visible.
Returning to Account restores exactly one of each. The shell never receives account data for navigation state.

When the account preferences read fails, Reading, Shelf settings and the editor in Display share one retry deadline
from the response's Retry-After header. Language and appearance remain available in this browser. Do not load
the account editor separately or show defaults as current. With no valid delay the reader can retry immediately.
Expiry only enables retry. Keep the selected panel and other drafts through the read. If retry loses focus,
return it to the failure or the recovered heading while that panel is still active.

The Settings header links back to other admitted sections whose mounted editors still require a departure
decision. These links use the existing section selection and show only labels. They never replay a save or
expose draft values. Shelf drafts return to Shelf settings and Collection privacy returns to Privacy.
On phones show the admitted Profile, Public activity and Privacy destinations together above these panels.
Use the same fragment, focus and draft rules as the rail. Keep public list choices separate from record
defaults and per-Collection visibility. Offer one retry for an initial failed Collection read. Once a page
has loaded, keep refreshing from the start available separately from retrying a continuation.

### Choose a privacy or Profile destination

New Favorites are always private. Privacy links to existing public saves for individual review.
**New collection** sets the starting visibility of an empty curated Collection.
Save only edited choices and compare them with a fresh read before confirming.
A conflicting read leaves the draft for review. Resetting Display must preserve these choices.

Profile and Public activity share one editor, but either can open first. Confirm each save against its own
fields. A draft in the other section retains its departure warning without changing the confirmed result.
Only the active section mounts the signed-out preview. Back closes it when the section changes.
Each edit or unresolved command
points to its own section. Canceling departure preserves the current section and restores the initiating
control. If that control disappeared with the phone Menu, focus falls back to the first review link or the
Settings header.

### Return to Account safely

Session recovery places Retry and any requested return to Accounts before browser preferences. If the same
account signs back in immediately, the return link and local controls remain available. Private drafts and
commands from the retired session never pass to the new session. Signed-out visitors see the sign-in action
first. Display, editor and Search controls stay local. A current reader without a write credential sees the
confirmed Reading choices disabled with read-only guidance.

The [Accounts directory](../accounts/management/pages.tsx) owns organization and responsibility lists.
Personal Account opens no inventory. Direct `?managedAccount=` destinations still check their own target and
return to the localized directory with the remaining query context. Management links belong to the selected
account. A link opens a review and conveys no authority. **Manage organization apps** opens the selected
publisher in Auth. **Help with a pending change** explains where to resume an uncertain operation.
Organization and member pages can lose every candidate when the current roles are checked. The
[account reads](../accounts/management/data.ts) and [selected Settings detail](adapters/accounts.ts) follow
up to three more empty windows under the same credential and ten-second deadline. A displayed page keeps its
requested address for Back, Retry and links. Only the membership cursor advances. A responsibility request
in Settings ignores the incidental roster. Preparation, denial, a changed viewer or target, a wait or a
broken cursor stops the scan. Each response keeps its [native work bounds](../../../../services/kernel/src/access/management-contract.md#verify-the-current-management-scope).
If more candidates remain after four reads the page offers Next.
Account security opens the configured Auth
destination. Payment methods and contribution progress keep their own access checks. An author opens
[withdrawn proposals](../features/catalogue/README.md#returning-to-a-recovered-proposal) on the same private
page as the encyclopedia. Settings never loads the author's proposal list.

## Settings capabilities

Search settings exposes the Search owner's browser preference for query operators. It defaults to enabled
and is available in signed-in, signed-out and session-recovery Settings.

Display keeps the personal book introduction choice available locally. For a signed-in reader, the
[platform access check](../ai/hosted-access.ts) asks once for the current account's quote and run
permissions without sending a prompt. Display and the finder share the resulting label. Neither shows
the paid option or its notice while access is unknown, unavailable or denied. Readers with access can
turn offers back on even after hiding them in this browser. Hiding an offer leaves a submitted payment
available for review.

Settings departure and Collection privacy's Stop Tracking decision use the
[account confirmation dialog](../accounts/confirmation-dialog.tsx), shared with the managed profile editor and
resource access. Focus starts on the safe action, Escape invokes it and long content scrolls inside the prompt.
Each caller supplies its decision, confirmation details and callbacks. Settings departure keeps its existing return
focus and one pending decision across mounted editors. Stop Tracking preserves the distinction between an
unacknowledged save and a known receipt.

The [shell port](ports/shell.ts) receives session observation, exposure,
heading, appearance and Subject addresses. AppShell supplies the presentation.
[The adapter](adapters/shell.ts) uses `sessionQuery` and `useSession` from
the public Session entry with the existing `['session']` key. Settings classifies
closed platforms, unavailable sessions, personal reads and headings. Auth owns
management addresses on trusted issuer origins.

[SettingsAmbient](ports/ambient.ts) supplies a clock, command identities and
timers for recovery, dispatch and draft lifetimes. Root composition installs
`createPerformanceAmbient()`. Keep browser and server clocks, UUIDs and timers
at the [adapter](adapters/ambient.ts). Constructors receive the capability
or an observation. Preserve original command identities, absolute Retry-After
deadlines and deliberate retry.

**Cost:** One process-wide adapter. No extra native round-trips. Retry-After is still observed once as an absolute deadline; expiry enables deliberate recovery only.

The Settings section notice observes the same current viewer exposure operation authority as its controls. Unknown
admission stays pending, denied admission stays closed, and a failed exposure read stays unavailable; an empty
admitted Watches page settles through its existing reader without a second exposure fetch.

## Content capability boundary

Settings receives Content behavior through the typed `SettingsContentPort` in `ports/content.ts`. Ordinary `/settings`
route composition supplies `settingsContent` from `adapters/presentation.tsx`; existing server-function entrypoints bind
the matching native adapter from `adapters/content.ts`. Settings readers and components do not import `media/kernel`,
`threads/upload`, `threads/write-prompts` or `threads/thread-href`. The presentation adapter binds initials
from `@rezics/ui/avatar-initials`.

The Profile avatar controller owns crop state, local preview, selection, upload stages and retry lifecycle. Content owns
the native Media reservation, upload, resume and advice transport behind the public `threads/profile-avatar-upload.ts`
entry. The only shared upload contract is the pure `threads/upload-vocabulary.ts` vocabulary for reservation intent,
stage and response-wait callbacks, and refusal reason. `media/content-failure.ts` recognizes Content's `MediaProblem`
inside Content and projects its status, problem and headers into Settings' failure contract without exposing the Content
error class. Unknown errors retain the consumer's existing failure behavior.

Settings retains the native/application decisions for avatar crop, upload and advice; editable Profile reads, drafts and
saves; preferences and Collection privacy; managed-account reads, actions, detail and rename; verification; and Watches.
Accounts and Kernel retain their current reads and commands. Content supplies avatar transport and media-failure
recognition, plus shared identity formatting, sign-in prompt presentation and canonical thread URL construction. Native
result envelopes, owner labels, media admission and upload lifecycle retain their current meaning.

| Surface                 | Settings-owned work                                                              | Nested owner work                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Avatar                  | Crop choice, local preview, target ownership, retry and Profile draft/save       | Content reserves, uploads, resumes and reads advice through Media; Content projects `MediaProblem` at the boundary                           |
| Editable Profile        | Current Profile projection, section draft, admission and original write/readback | Accounts and Kernel retain Profile and viewer-action endpoints; Content composes admitted avatar summaries and recognizes its media failures |
| Preferences and privacy | Preferences, Collection privacy, current-page recovery and writes                | Existing Accounts/Kernel native reads and commands stay in their readers; Content contributes media-failure recognition                      |
| Managed accounts        | Directory/detail reads, action admission, rename handoff and viewer retirement   | Accounts and Auth retain management and issuer-owned safety behavior; Content supplies shared identity formatting and failure projection     |
| Verification            | Status, suggestions, Request/Withdraw admission and recovery                     | Existing Accounts/Kernel read and command contracts stay installed; Content contributes media-failure recognition                            |
| Watches                 | Cursor pages, removal identity/revision and current native row                   | Content formats thread destinations with `threadLocation`; board paths remain Settings-localized                                             |

Settings and Inbox own the Content ports; route composition binds Content adapters; only pure upload
lifecycle and identity vocabulary is shared.
