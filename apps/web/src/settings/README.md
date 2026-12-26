# Settings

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

The header’s Find a setting field uses the signed-in workspace’s local list preset. It matches the current section names and a short list of translated control labels. For example,
an avatar match points to Profile, a contrast match to Display and a cover size match to Shelf settings. Only the existing sections are searchable.
Password and passkey terms in the localized security guidance lead to Account.
A managed account omits personal security shortcuts. The finder never searches user data or drafts. Matching sections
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

Visited panels stay mounted, hidden and inert for the same viewer. Back and Forward preserve drafts, unresolved
original commands and failed requests. Withdrawing admission removes the affected panel. A retired session removes
the private navigation, identity and all its panels. The shell never receives account data for navigation state.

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
A responsibility window with a continuation can be empty before later holds appear.
Account security opens the configured Auth
destination. Payment methods and contribution progress keep their own access checks. An author opens
[withdrawn proposals](../features/catalogue/README.md#returning-to-a-recovered-proposal) on the same private
page as the encyclopedia. Settings never loads the author's proposal list.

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
profile, saved preferences and watches, then choose **Download selected data**. Keep every JSON file private.
Managed accounts do not offer this action.

Without watches, the file is `rezics-account.json`. A download with watches starts at
`rezics-account-part-1.json`. If more watches remain, choose **Download watches, part 2** and continue
one file at a time until the page identifies the last part. Keep the files in the same set together.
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

One deliberate download sends one private, uncached POST. The server checks the origin, CSRF token and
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
browser storage. The [connection window](../../../../docs/launcher/player-services.md#games-that-request-saves)
is independent. Closing or disconnecting one window ends its permission and leaves other windows alone.

The active personal Account panel needs the current session, CSRF token and `game_save.read`.
Entering Settings makes no game data requests. Each deliberate action sends one same-origin, uncached
POST to `/api/game-saves` with redirects disabled. The game origin is a value to verify, never a
destination. Denial or a missing registration removes both the registry and slot details. Leaving the
panel, losing read access or retiring the session discards this review and ignores late replies.

With `game_save.write` and current writable advice, confirm deletion for the displayed game and origin.
The command carries the reviewed generation and revision and a fresh UUID. It removes only that game's
cloud saves. Other games, local copies and connection permissions remain unchanged. A connected writer
can save again after reading the new version. Stale writes cannot restore deleted slots.

Only a matching receipt acknowledges deletion. A conflict, unexpected receipt or ten-second timeout
requires an explicit reload and a new review before another deletion. Reload reads current state and
never resends a command. [Transport scenarios](../../tests/settings-game-saves.test.ts) and the
[Account interactions](../stories/account/security/game-saves.stories.tsx) cover these controls.

## Publishing access

The signed-in account opens `#publishing` to issue and revoke grants and inspect private
invitations. See [Publish for another account](../../../../docs/products/community/posts.md#publish-for-another-account).
Grant management always targets the current session. An exact private reference can open
an invitation for that viewer. Store only the explicitly saved reference and display
name in that account’s browser storage. Recheck the native grant when choosing an author.
General Settings visits and authors with no saved invitation need no recipient lookup.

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

## Settings capabilities

Search settings exposes the Search owner's browser preference for query operators. It defaults to enabled
and is available in signed-in, signed-out and session-recovery Settings.

Settings departure and Collection privacy's Stop Tracking decision use the
[account confirmation dialog](../accounts/confirmation-dialog.tsx), shared with the managed profile editor and
resource access. Focus starts on the safe action, Escape invokes it and long content scrolls inside the prompt.
Each caller supplies its decision, confirmation details and callbacks. Settings departure keeps its existing return
focus and one pending decision across mounted editors. Stop Tracking preserves the distinction between an
unacknowledged save and a known receipt.

**Decision:** Settings consumes session observation, exposure admission, heading, appearance and subject addresses through a consumer-owned shell port. AppShell binds AppearanceControls, PageHeading, subjectHref and exposure. The adapter binds `sessionQuery` and `useSession` from the session public entry (`session/index.ts`); it does not import shell or kernel leaves. One `adapters/shell.ts` owns that binding and the React provider; a same-basename `.tsx` is not kept because both emit `shell.js`. Platform-closed, session-unavailable, personal-read and heading classifiers are Settings vocabulary. Auth management hrefs live beside trusted issuer URLs. AppearanceControls and subjectHref stay shell/subject leaves rather than new web-app public entries. The installed session query key remains `['session']`. Fewest tests: pin port identity, the public session bindings, bound appearance and the existing display HTML; wrap isolated display renders with the composed port; no extra stories.

**Decision:** Settings recovery consumes explicit `SettingsAmbient` (`now`, `id`, `timer`). `Date.now`, `crypto.randomUUID` and `setTimeout` live only in the named browser/server adapters; root composition binds `createPerformanceAmbient()`. Recovery, retry admission, draft lifetimes and command creation take the capability or an observation. Constructors have no ambient fallback. Original-command identities, absolute Retry-After deadlines, current-reader retirement and deliberate retry stay unchanged. Existing focused suites pin this by passing the adapter; no extra stories. React providers live in `adapters/ambient-view.tsx` so Bun transpile does not collide with `adapters/ambient.ts`.

**Cost:** One process-wide adapter. No extra native round-trips. Retry-After is still observed once as an absolute deadline; expiry enables deliberate recovery only.

Eliminated ambient sites: Profile/avatar, Watches, verification, notifications, Reading/Shelf/Collection privacy, managed-account inventory/detail/actions/rename, and HTTP handlers (those bind `createServerSettingsAmbient` / `serverSettingsTimer`). Remaining adapter sites: `settings/adapters/ambient.ts` (clock, UUID, timer) and `settings/adapters/ambient-view.tsx` (route-bound provider).

**Decision:** Collection privacy uses the existing private owner inventory and native `collection:update` advice; logical built-ins remain inspectable and read-only without a command revision.
Selecting visibility starts a local choice. Show the confirmed audience, the proposed audience and who can
see curator notes before the owner saves that row. Returning to the confirmed choice cancels an unsent draft.
An uncertain request keeps its original input and key. During recovery, show the last confirmed value
alongside the request and any newer draft. The title opens the collection, and Back can focus the same
admitted link in the freshly loaded owner window. The shared URL carries no account or draft state.

The Privacy section is available when record preferences or the collection inventory are admitted.
Record defaults have a separate Save and departure decision. A default applies to a future action.
For example, choosing Public for Likes leaves the built-in Liked collection private. Changing one collection
does not update any future default. From Privacy, open earlier public records
in the owner’s list with the appropriate filter. Keep the departure decision for unsaved settings.
After Back, restore the originating link only for the current owner. See [Public and private records](../../../../docs/library-and-collections.md#public-and-private-records).

**Decision:** Settings consumes private Collection owner windows, privacy command/readback and Shelf type/default/column preferences through the typed Library port (`ports/library.ts`). Visibility, occurrence, frontier and preference vocabulary live in Library `settings-contract`; transport binds at `settings-adapter` and `adapters/library.ts`, presentation at `adapters/library-view.tsx`, composed from ordinary `/settings`. Exact failed cursors, independent command/read deadlines, drafts and acknowledged-original recovery stay on that port. Fewest tests: keep the existing Collection privacy and Shelf recovery suites and add one port-composition pin rather than a second suite.

### Cost: private Collection owner window

- Touches: one signed-in `GET /v1/collections?curatorAccountId&ownerManagement=true&limit=20` with the exact opaque cursor. Nested Library work is the owner inventory page plus native `collection:update` advice on each returned row. Dynamic titles use the existing Collection title helper; there is no member, pin or Shelf scan.
- Bound: one 20-row window; the first occurrence of a Collection ID wins; a successful page replaces the retained rows. Retry repeats the exact failed cursor; Restart is cursor-free. One controller keeps one accepted page, one failed request and independent row command/read deadlines.
- Growth check: focused Collection privacy suites pin retained rows, exact failed cursors and released callbacks. Native examined-row evidence stays with Library Collection directory growth; Settings does not add a Settings-owned SQL suite.

### Cost: Collection privacy command and current readback

- Touches: one `PATCH /v1/collections/{id}?ownerManagement=true` of the frozen original visibility, revision, credential and idempotency key, then one independent FULL owner GET for current readback. Nested Library work is the Collection update and point read.
- Bound: one unresolved original; later drafts cannot rewrite it. Command and current-read each use the existing ten-second deadline and their own Retry-After. A validated receipt stays acknowledged through a failed current read.
- Growth check: existing Collection privacy recovery suites. Native Collection update/point examined-row evidence stays with Library.

**Decision:** Within each native page, the first row for a Collection ID wins; every successful page replaces the current 20-row window.

**Decision:** One mounted Collection privacy viewer keeps the longest Retry-After deadline for its list endpoint across cursors; Retry retains the failed request and Restart stays cursor-free, with expiry enabling deliberate recovery only. Row reads and commands keep independent deadlines.

**Decision:** Collection privacy page reads, row Saves and current reads each use the existing ten-second managed deadline independently. A page timeout keeps the current window and exact failed cursor; Retry repeats that request and Restart stays cursor-free. A Save timeout leaves the immutable original uncertain without proving cancellation or commitment. A valid replay receipt permanently settles that original, and a timed-out current read stays read-only recovery. Late timed-out results cannot acknowledge, replace a later window, clear a successor loading flag, bypass unresolved-row protection or start follow-up IO.

**Decision:** Deliberate Collection privacy drafts survive current reads, including preexisting review, conflict and refusal intent. Clean fields adopt native values. A validated receipt consumes the acknowledged original and keeps only later edits. A denied read withdraws native advice while the exact row remains available for deliberate reload. Use current or Discard local choice retires only the draft. Only an explicit Save submits the reviewed choice against current advice.

**Decision:** Collection privacy pins stalled Save and page deadlines, late-result isolation, retained drafts and receipt consumption in the existing focused tests. Conflict reload now reviews the kept choice; Use current discards it.

Each title opens the corresponding Collection. Visibility applies to that Collection independently of personal
Library view defaults. During recovery the row distinguishes the last confirmed visibility, the original request
that Retry replays and any later unsaved choice. A replay confirmed by a newer read with different visibility
reports the subsequent change. Denied reads hide the title and all three values until current access returns.

**Decision:** Profile and public-view commands share one response-time admission deadline, separate from the current-read deadline; section changes, remounts and local edits cannot shorten it, and expiry only enables deliberate recovery.

**Decision:** After a Profile command is acknowledged, a failed current read retains that fact and offers deliberate read recovery only; a successful read adopts newer native values and preserves only edits outside the command or made after it for review.

**Decision:** A current Profile projection matching an unacknowledged command changes displayed values only; it is neither acknowledgement, denial nor commitment. Only the exact command response acknowledges the original. An independent current read, later draft, remount, original retry and viewer retirement remain distinct. Leaving ends local recovery without claiming cancellation or nonapplication.

**Decision:** Private Profile reads consume the installed `{ profile, editing }` GET and PATCH `{ accountId }` acknowledgement; setup, serialization and unknown native bodies stay in the existing success/failure envelope. The original intent keeps its immutable credential, key, version and body for exact retry. Local preview stays local until the original acknowledgement; only later edits remain for review.

**Decision:** Browser Profile values, projection, admission and recovery live in `profile-model.ts`; native record I/O lives in `profile-data.ts`, and Worker request/session handling stays behind the ordinary Settings `createServerFn` actions. The startup fixture overlay applies only to Vite's `ssr` Worker environment. This boundary adds no native calls: one Profile dispatch still performs the exact-account advice GET, captured PATCH and independent current GET. Fewest pins are the transformed `/settings` client graph (including managed-account capabilities), one dispatched Profile read using the real Worker binding wrapper, and the existing Profile recording/recovery suites. Receiving remains the six post-editing cases and the original Settings/Profile/Watches journeys; native, browser and root acceptance stay with integration.

Profile controls and whole-patch admission consume each field's `applicable` value and each admitted public-view
flag. Null advice closes changes while preserving the local draft. Before every self or delegated dispatch, including
an original retry, the server rereads the selected immutable account's private native advice without replacing the
captured body or key. Advice preflight and PATCH share one ten-second deadline. Failed current reads after receipt
remain read-only recovery; current values never manufacture command acknowledgement. The local preview labels a
clean, confirmed current profile as saved and retains its draft label while command readback is unresolved.
Show the publishing guidance on draft previews only. During recovery put Reload with the affected panel's
alert, keeping the other panel independently usable when Settings shows one section at a time.

The preflight adds one exact-account private GET per dispatch; there is no directory, watch or profile-history
scan. Profile editing retains one bounded profile, one draft and one original command; public-view admission examines
at most four flags. Native Accounts and Content own the GET's nested authority and avatar work. Existing native
watch listing, removal identity/revision and receipt contracts remain unchanged.

**Decision:** Apply native Profile field and public-view advice in controls and both write paths, keep action results
serializable, and preserve deliberate post-dispatch notification intent. Pin these corrections, saved-preview state
and ten-second recovery in the existing focused suites without adding stories. The combined Profile–Watches–Profile
and public Profile journeys remain unaccepted; integration owns their native, browser and root verification.

**Decision:** Pin the installed Profile–Watches–Profile walk with the existing focused suites plus return, draft, keyboard
focus and exact-account cost assertions. Named phone and desktop admission, recovery and keyboard-return stories stay;
no extra pages. Native, browser and root acceptance remain with integration.

**Decision:** Combined Profile–Watches–Profile focused suites consume the installed `{ profile, editing }` GET recording and Settings Structured Field command-key encoding; they do not import Kernel SQL modules. Existing named suites remain the fewest pins for edit/save/readback, draft/focus return, Watch admission and original removal. Canonical account batches, handles and agent selectors pin Settings exact-scene isolation; thread mention identity is the reading-page projection, not a second accounts GET. Save Retry-After gates only the command retry; current-read reload uses its own deadline. Bun fake-route discovery selects globbed files whose relative import graph resolves, then loads them with relative `import()` so those suites execute the installed recordings rather than a Settings-local stub; a selected-module failure still propagates. Vite and the browser keep eager glob of every installed route. A kernel-only copy still loads new route files. No extra stories.

Same-tab Watch visits carry the current Profile draft and last keyboard field. Return restores that draft onto the
current native profile. Keyboard section return focuses only that exact current field; pointer return leaves focus
alone. A missing Watch row focuses the admitted watches region without scanning neighbours.

**Cost:** One Profile dispatch examines only the signed-in account: one private advice GET, one PATCH of the captured body
and key, and one GET readback. There is no directory, watch or profile-history scan. Public-view admission examines at
most four flags. One editor keeps one bounded profile, one draft and one original command. Nested native GET work stays
with Accounts `accountEditProfileReadWork` and Content avatar growth. Browser sequential Profile and Watch visits
release the previous page, requests and callbacks; retained Watch windows stay twenty rows and eight predecessor
addresses while unrelated accounts and history grow independently.

The profile reader accepts additive top-level response fields while keeping the consumed profile and editing advice
closed, bounded and identity-bound. Editing advice stays in the private reader result; the command retains its strict
profile projection and frozen idempotency key.

The Settings section notice observes the same current viewer exposure operation authority as its controls. Unknown
admission stays pending, denied admission stays closed, and a failed exposure read stays unavailable; an empty
admitted Watches page settles through its existing reader without a second exposure fetch.

Embedded inventory, detail, action-entry and rename-entry reads use a ten-second deadline including response bodies, composed with caller cancellation; timeout releases pending state into the existing localized retry views, and only deliberate recovery rechecks the current account. Independent feeds retain valid cursors and usable pages on transient failure; session retirement discards late replies. Cancellation never proves that a dispatched command had no effect and never replays a mutation.

Applicant verification requests use the same ten-second account budget, including headers and bodies, with caller cancellation and explicit recovery only. The private status read carries the native `{ verificationRequest, viewerActions }` envelope; Request and Withdraw follow returned admission plus local CSRF and lifetime, never browser-inferred state. A readable status may admit no command. Unavailable or malformed advice is never no request and never unlocks Request. Review and command readback never await optional subject titles: a separate cancellable title read enhances the existing generic label and cannot empty an admitted request. Subject suggestions require a fresh caller-bound eligibility release; unavailable reads remain retryable failures, never empty or definitive ineligibility. Withdrawal confirmation binds the current request identity, state and advice; a newer request or pending-to-approving transition needs a fresh decision. Uncertain commands retain their exact original input and key, and cancellation grants no replay or completion authority. Reviewer transport remains separate.

**Decision:** A validated command receipt remains historical acknowledgement through failed current reads; the next readable snapshot at the ordering floor retires the attempt regardless of current request identity. Without a receipt, matching request payload does not prove success, and withdrawal recovery still requires the exact request identity and native advice. Receipts offer only current-status recovery and never show original-command retry guidance. Uncertain 503 without a receipt still offers original retry; that is not a contradiction of the lifetime contract.

**Decision:** Viewer preparation, client construction and native transport or body failures for current-status, request and withdraw return the same private success/failure envelope as subject search, with native wait metadata when the response supplied it. A timeout or matching current fields still does not prove native cancellation or commitment.

**Decision:** Pin the combined Settings safety→subject request→revisit→withdraw→safety walk in the existing named suites. Keep current-status, recovery and safety stories. Native, browser and root acceptance stay deferred until that seeded walk passes under existing Auth-app login and admission.

**Decision:** Applicant verification is a typed application over supplied status, request, withdrawal, eligibility, title and suggestion operations. Contract/core own draft, identity, recovery and current-term selection; adapters own native faults. Recovery and subject search require SettingsAmbient (`now`, `id`, `timer`) with no constructor fallback. React mounts it via an explicit Settings-bound capability; Search retry is Settings-owned vocabulary, not a private Search import. Native transport stays in `adapters/verification.ts`; React capability binding and the subject chooser live in `adapters/verification-view.tsx` so landing transpile cannot emit both to the same `.js` path. The chooser still receives search from the card; recovery still runs real action exports. Existing suites plus one composition pin; named stories stay.

### Cost: session preparation

- Touches: one current website session credential read through `prepareSession`, including headers and body, under the existing ten-second managed deadline and the caller's cancellation.
- Bound: constant work on the current session identity. Settings does not list Auth sessions, passkeys or consent pages.
- Growth check: Auth `test/growth-sessions.test.ts` measures native session inventory, not this website credential lookup. Examined-row evidence for the website session read as unrelated Auth sessions grow is unavailable here.

### Cost: exact-account verification status and advice

- Touches: one `GET /v1/accounts/{accountId}/verification` for the signed-in account. Nested Accounts work is the latest-request point read plus closed `viewerActions` for `account.request_verification` and `account.withdraw_verification`. Empty advice is a complete negative. Missing authority still returns the latest request.
- Bound: one exact account; independent of other accounts' request history. One current snapshot; a later read replaces it. Ten-second deadline, independent of command and title reads.
- Growth check: Accounts `test/access/growth-agent-verification.test.ts` names request insert (`agent verification request stays bounded as decided requests grow`) and the pending review page, not this latest GET. Examined-row evidence for the consumer status read as unrelated request history grows is unavailable. Do not infer it from browser call counts.

### Cost: admitted Subject suggestion

- Touches: one `GET /v1/subjects:suggest` at limit 8 for the current 100-code-unit term, then one active-definition digest and one matching release read only when that page is nonempty. Ineligible types are dropped in memory. A newer term aborts the previous search.
- Bound: at most one in-flight suggestion read, at most eight returned subjects, no shared cache across sessions. Empty native pages skip eligibility. Unavailable eligibility is a retryable failure, never an empty catalogue.
- Growth check: Search Suggest (`test/search/service.test.ts` “typeahead suggests only subjects that pass the final check”; `test/search/disclosure.test.ts` “partitions are read once each with bounded concurrency”; `test/semantic/growth-search-source.test.ts` Source snapshot bounds). Eligibility uses Semantic `test/semantic/growth-definitions.test.ts` “Active definition lookup stays within its bound as D grows” and “Definition read stays within its bound as D grows”. Settings adds no Settings-owned native growth suite.

### Cost: request and withdraw commands

- Touches: one `POST /v1/accounts/{accountId}:requestVerification` or `:withdrawVerification` with the frozen original body, credential and JSON-string idempotency key. Nested Accounts work is the anchored account read, unique pending probe and insert on request, or the exact pending-request decision on withdraw.
- Bound: one unresolved original; later draft edits and later advice cannot rewrite it. Ten-second deadline, independent of status and suggestion reads. Cancellation does not prove completion.
- Growth check: request insert as above; withdraw is `Agent verification decisions stay within their bound as decided requests and pointer history grow` in the same Accounts suite. Review, revoke and release commands are not this consumer.

### Cost: current-read and title enhancement

- Touches: the same exact-account status GET after an acknowledged command. Optional `GET /v1/subjects/{id}` for labels is a separate cancellable read and cannot empty an admitted request.
- Bound: one current snapshot; a validated receipt remains acknowledged through a failed readback. Matching current payload without a receipt does not manufacture one. Ten-second deadline, independent of the original command wait.
- Growth check: status GET evidence is unavailable as named above. Title enhancement uses Semantic `test/semantic/growth-subjects.test.ts` “Anchored subject read stays within its bound as N grows”. Browser call counts are not examined-row evidence.

### Cost: verification consumer recovery

- Touches: one controller keeps one active read, one accepted snapshot, one optional title, at most eight suggestions and one unresolved original. Viewer, account or CSRF replacement aborts the lifetime, drops the query and ignores late callbacks.
- Bound: retained original bytes are the captured subject, statement, ≤5 links, key and request identity. Sequential visits 1, 10 and 100 replace that window; they do not accumulate prior pages, searches or commands. Unrelated account or request history is not read.
- Growth check: focused Settings suites pin call counts, retained snapshots and released callbacks. Native SQL growth stays with Accounts, Search and Semantic.

Subject lookup carries a private success/failure envelope with a safe localized message and supported native status details. A valid native Retry-After becomes a response-time deadline: edits retain only the current term, and retry remains deliberate after expiry. Refusal, closed service and unavailable reads stay visible failures; only a successful eligible suggestion can be selected.

**Decision:** Private verification status uses owner verification authority for request and withdraw advice; a missing authority handle returns the latest request with empty viewerActions and never treats that read as no request.

**Decision:** A transient failed status read neither grants nor proves denial of native admission; original-command retry stays unavailable until a fresh readable snapshot supplies that exact operation.

**Decision:** Subject search maps native 403 `platform_closed` to closed, other native 4xx responses to refused, and malformed, deadline, transport or server failures to unavailable; valid Retry-After gates only a deliberate retry.

Notification recovery records deliberate choices made after dispatch separately from the submitted intent. Toggling
a choice away and back still preserves that later choice when an acknowledged original is consumed and a newer
current page is adopted. Failed current reads keep the receipt, offer Reload and never replay that original. A later
Save uses the adopted version and a new key. This retained intent is bounded by the current optional notification kinds.

## Profile avatar

Settings Profile reads Content `GET /v1/media/avatar-upload-advice` for current `media:create` admission, independently of profile-reference `account:update` advice. Missing, malformed or wrong-viewer advice hides upload while name, biography and avatar-reference edits stay usable. One in-memory reservation intent binds the original File, avatar purpose, self container, request body, CSRF credential and idempotency key; a lost first acknowledgement retries that exact intent, and a known media id resumes it. A changed file, crop export or target mints a new intent. Uncertain reservations are retained without automatic cleanup or account-update acknowledgement. Eden supplies the Content callable at runtime; the existing reflective transport seam trusts that callable while the official [Kernel client declaration publication](../../../../services/kernel/README.md#client-declaration-output-placement) is unavailable because of unrelated producer compilation errors. Advice bodies still pass the HTTP-boundary decoder.

The routed Storybook profile checks `GET /media/avatar-upload-advice` through the site session and Media handler.
The recorded kernel fixture binds its response to the signed-in example viewer and the personal Settings scene.
The ordinary self profile can choose an image. The `avatar-denied` and `avatar-unavailable` profile scenes keep
that control disabled while other admitted fields remain editable. This preview exercises the read only.
The isolated avatar stories own simulated file transfers. The native reservation still requires current authorization.

**Decision:** An exact reservation replay may already return uploaded or available media; transfer bytes only for a reserved result, retain rejected media as rejected, and continue processing with the original File and credential. The 256 KiB bound applies to PNG/JPEG crop headers; native upload admission retains five image types and 20 MiB. Focused regressions cover installed advice and settled replay; seeded browser/native acceptance is deferred to integration.

**Decision:** Web advice decoding binds the current viewer, self target and native constraints without a second UUID grammar; Content schemas remain the identifier authority.

**Decision:** During an unresolved avatar upload, a separate availability check may reread current `media:create` advice without changing the retained file, reservation identity or upload retry deadline; only the existing upload retry resumes it.

**Decision:** Avatar reservation, transfer and processing waits keep the longest Retry-After deadline captured at the failing response, including 503 and HTTP dates; expiry enables deliberate retry only, and local replacement cannot bypass it.

**Decision:** Avatar crop reads at most 256 KiB of PNG/JPEG header. Advice, preparation, crop export and upload observation use the existing ten-second Profile deadline; timeout ends local busy presentation while retaining the exact upload identity and native waits, and late results cannot alter a successor.

## Notifications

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

**Decision:** Notification edit/reset advice follows the current `account:update` observation; commands still recheck
authority before receipt lookup.

**Decision:** A failed current read retires action advice and keeps a transport-uncertain original available for
inspection; only a successful reacquisition that supplies current advice can permit its exact replay. A validated
replay receipt ends replay actionability even if its follow-up read fails: retain it as historical confirmation, allow
deliberate read recovery only, then review current native values and later local edits.

**Decision:** Reviewed Save/Restore stays visible but disabled until current native advice admits its exact retained intent; the unavailable state explains the denial and offers deliberate Reload to reacquire current advice.

**Decision:** Notification patches are admitted as a whole against the current optional catalogue; retained unavailable kinds stay local and distinct until discarded or later advice admits the full set. Current switches follow the fresh envelope; a retained local value is never shown as current compulsory state.

**Decision:** Native preference responses accept additive envelope fields while the consumed catalogue and action records remain closed. Edit and reset advice may be supplied independently. Form recovery retains the complete merge patch, including per-kind defaults, and requires current advice for the whole operation. An uncertain retry keeps its original version and key; acknowledgement followed by a failed current read offers only Reload. Focused transport, editor and form regressions pin these cases; seeded browser/native acceptance follows integration.

**Decision:** Recovered drafts project only retained deliberate choices onto adopted native optional values; acknowledging a first send consumes its intent so only later edits can enter a reviewed patch. A failed read after a Save or Restore receipt permits Reload, never another replay of that consumed command.

**Decision:** Each notification Save and current GET uses the existing ten-second managed deadline independently. A Save timeout
leaves its immutable original uncertain; a timed-out GET withdraws current advice and permits deliberate read recovery. Late
timed-out results cannot acknowledge, restore authority or start follow-up IO.

**Decision:** Existing focused Settings notification, recovery and native-form suites pin the installed page lifecycle; no extra stories.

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

Retry-After is captured once on receipt as an absolute deadline in the mounted editor. Read and unresolved-write delays
remain separate: editing or reading current values does not clear a command wait. Expiry only enables deliberate
recovery; it never sends automatically, and a retired viewer episode cannot pass its deadline to a new one.

**Decision:** Reading saves and current reads each use the existing ten-second deadline; a save timeout preserves the
exact original for deliberate retry, while a timed-out read remains unavailable and never replays a validated command.

A refreshed choice list can stop admitting a retained draft value. The editor keeps and labels that local intent, then
requires every changed value in a new patch to be admitted before sending. A singleton suitability choice is shown as
read-only while the native effective and default values remain visible, even when the default is not currently offered.
Reset is available only when both native defaults are admitted. This admission check never changes an uncertain
original patch or its retry.

**Decision:** Retained unsupported choices stay local until explicitly changed or discarded; new patches are admitted
as a whole against current advice, uncertain originals retry unchanged, and a singleton suitability choice is read-only.

**Decision:** A current Reading read rebases fields without local intent onto native values. A matching receipt consumes
only that command's fields. Edits outside the command or after dispatch, including an edit back to an earlier value,
stay for review; Use current clears them. Explicit edits made during conflict or review remain intent even when they
equal the older baseline. A successful acknowledgement needs a separate current read before it can establish current
values; a live read Retry-After may defer that read without blocking replay of the original write, and the write
acknowledgement does not erase the read's absolute wait. A clean read does not open review or save.

**Decision:** Reset PATCHes the admitted native defaults with the reviewed version; missing or malformed choice/default
advice leaves reset unavailable. Viewer state and read/update actions live as additive siblings of the notification
catalogue `page` on the same preference 200, without a second preference version. Catalogue `page.actions` use the same
current `allowedActions.update` observation. A 409 returns catalogue `page` only and does not imply complete Reading
advice.

## Watches

`/settings#watches` is the existing private destination for a signed-in viewer. It reads one replaceable page for the selected `thread` or `publication` kind through the generated `accounts({accountId}).watches.get` operation, with the exact opaque cursor and a limit of 20. The page supplies the current viewer, page-level remove advice and the command identity for each row. Available rows link through the current localized discussion or publication route. A withheld row omits target identity, title and destination; removal still uses the owned subscription command when advice is available. The sticky page controls number the traversal from its known start. Jump directly to a retained page by its
address or restart at the first page. When returning to a partial trail without a known start, show the current
page without inferring a number or total. Previous keeps up to eight exact addresses for the active kind and rereads only the selected address; switching kind or deliberately restarting from the first page clears them. A failed Previous or Next retains its exact kind and cursor for deliberate retry, with no prior page body or write authority retained.

Removal uses the generated watch ID delete operation with the owner-supplied kind, expected revision, JSON-string idempotency key and the caller authorization on that same DELETE. KernelClient default authorization remains the inventory credential; an injected client still receives the selected removal credential on the explicit request headers. A confirmed removal applies only to that subscription episode; creating a later watch has a new identity. An uncertain result retains the original command, credential, idempotency key, expected revision and kind, and retries that episode rather than authority from a later render, row, session or kind selection. A refused replay also retains that original and its response-time retry deadline, but withdraws the current page disclosure and advice. A later deliberate read can reacquire advice without settling the original, even when the row is absent, present or revised; only its validated receipt settles it. Transient read failures retry the same kind and cursor; an invalid or expired cursor offers a deliberate first-page restart. Denied advice and native problem metadata stay visible. Refresh may update the visible page but never claims the command succeeded. Original retry requires current native removal advice plus the current session and its captured Retry-After deadline; read recovery has a separate captured deadline. The existing dirty-departure recovery guards a pending removal. Session, account or route retirement clears rows, unresolved intent and callbacks before another visit can act.

Within the selected watch kind, filter the current page by disclosed title or show only unavailable targets.
Publication titles include the displayed place label. Keep the filter local while paging through the same kind.
Switching kind resets it. A page without matches keeps the original paging controls.

For several removals, select individual subscriptions or all visible removable rows. Review the ordered list
and confirm before sending anything. Changing the filter, page, kind or Settings section clears the
selection. Each selected subscription gets a separate key and the revision from that page. Send one DELETE
at a time while the same viewer, credential, advice and visit remain current. Stop at the first missing or
negative receipt. Show confirmed and unsent counts separately. Only the unresolved command can be retried,
with its original key. Neither refresh nor retry resumes the remaining selection.

Selecting all while only part of the visible page is selected includes the remaining removable rows.
A later page can return directly to the first page. If the original subscription was replaced, changed,
or is no longer disclosed, the current page cannot stand in for the earlier subscription. A confirmed
retry can settle the original removal while a newer subscription stays visible.

Keep the existing thread watch toggle on the thread page.

**Decision:** Settings removes the exact current thread or publication subscription, including when its target is withheld; opening, returning or starting a later subscription does not acknowledge or replay that removal. The credential selected for that episode travels on the DELETE itself; factory defaults cannot replace it, and retirement drops the unresolved intent before another viewer can retry it.

**Decision:** A confirmed original removal clears only a displayed row matching its watch ID, kind and expected revision. A refreshed row with another revision stays current, and stopping it is a new command.

**Decision:** A refused replay preserves the original removal as unresolved, drops denied page authority, and permits only a deliberate current read or exact replay; only a validated removal receipt settles it.

**Decision:** A valid removal Retry-After is one absolute endpoint deadline scoped to the installed Settings owner. Keep the longest live deadline through reads, category changes and Watch view remounts; gate fresh removal and exact-original replay in the controller and controls, show definite refusal waits, and let expiry enable deliberate action without IO. Read waits remain independent.

**Decision:** A watch-only departure names removal recovery; watches combined with any other Settings draft use the shared all-settings warning. Stay preserves the original intent and focus; Leave discards local recovery without promising native cancellation.

**Decision:** Same-tab return keeps the current address, up to eight prior addresses and exact subscription ID, kind and revision in the Settings history entry. Return rereads that window; keyboard focus goes to its current disclosed stop control only after an exact native match and only if focus has not moved, while pointer return never changes focus. Missing, changed or withheld rows leave the current watches region available without scanning.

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

## Shelf defaults

Open Shelf settings at `/settings#shelf` from Library, the preferences group or the settings finder.
Use this same destination for a pending shelf draft. Display and editor settings remain separate.
The account preference `bookAction` selects Read, Details or Contents when opening a shelf book.
Read is the default. Follow [the Library destination](../library/shelf-destination.ts) for named
actions and other work types. Keep opening, layout and size next to Save. Offer per-status sort,
columns and per-type layout under their own disclosures. Each change uses the same versioned
shelf patch, including conflict review, reset and retry. An unrelated write preserves the choice.

### Layout defaults by type

The existing shelf editor adds exact type-URI layouts to its versioned dirty-field draft. Global and type layout controls share the current native `shelfAdvice.supported.layouts` and parent label formatter; edit callbacks and dispatch recheck changed choices against current advice. Unsupported stored layouts remain labeled and removable, and untouched values survive unrelated valid edits. The shelf editor reads the native preference-page `shelfAdvice` on the same envelope as Reading: current viewer, shared read/update actions, stored-value catalogues, empty native defaults, 32-scope limits and the effective stored shelf. Missing, malformed or stale shelf advice is unavailable for editing; independently valid saved values stay inspectable. Native stored choices such as rating or creator stay distinct from Library execution. A bounded Library owner-index page supplies released type choices and batch-localized names; unavailable discovery never means an empty library and never erases valid global advice. Stored scopes absent from that page remain inspectable and removable, with their original URI and no invented name. Keys longer than the owner-returned preference limit cannot create an override. The merged layout map remains within the owner-returned maximum. Single-type removal sends `{ layouts: { [type]: null } }`; the existing global reset still sends `shelf: null`. Conflict reload refreshes clean fields and advice together and preserves dirty ones for review, including choices no longer admitted. Unknown outcomes keep the original payload and command key until replay and current readback resolve them. A later catalogue cannot rewrite that original. Installed account/credential ownership retires private choices, drafts, advice and late completions on replacement. The Library resolver and score currentness fence remain shared.

**Decision:** Selecting a type is a view operation; a missing saved type offers removal, while setting a new override requires that type in the current admitted choices. Open Library links omit layout overrides to show the saved result. Shelf edit/reset use shared `allowedActions.update`; reset remains the existing null patch.

**Decision:** Shelf-only departure names the retained Library view choices and recovery information; mixed drafts use the shared Settings warning. Leaving discards only local recovery, and an already-sent command may still finish.

**Decision:** A refused current Shelf read clears actionable advice and marks retained values unconfirmed; dirty choices and any unresolved original command remain until a deliberate admitted read or exact retry resolves them.

Shelf recovery leads with the save outcome, any active wait and the actions that are still available.
The Settings technical details disclosure retains the original request and response diagnostics for inspection.
Opening it never selects a command or changes the retry deadline.

**Decision:** Shelf writes and current reads use independent ten-second managed deadlines and native Retry-After deadlines. A local Save timeout retains exact original custody without claiming cancellation and supplies no Retry-After; a current-read timeout clears busy state and advice, keeps a validated receipt acknowledged and permits only deliberate current-read recovery. A confirmed original write remains complete when its follow-up read fails, so recovery reloads current values without replaying that command.

**Decision:** Keep unsaved Shelf choices is a local review resolution beside Discard. It rebases clean fields onto the current snapshot and retains only later local intent. It never writes, mints a command key, or treats matching current values as a committed original. Save stays a separate command against that version. An unresolved original is unchanged. A confirmed receipt consumes its operands so they cannot roll back a newer current snapshot; a later edit remains. Reset review keeps later edits and drops pre-reset choices.

**Decision:** Type discovery uses the [Library retained-coordinate contract](../library/README.md#saved-shelf-presentation)
independently for each current defaults editor. Browsing Previous, Next, First or exact Retry never edits a layout,
selected override, global scope, unsent draft or original command. Only the current admitted 20-row page supplies
new choices; absent saved overrides remain visible and removable within the existing 32-layout/256-scope bounds.
The editor keeps eight predecessor coordinates and one staged target, never historical rows, labels or counts.
Existing Save, uncertain original custody and the single Stay/Leave owner remain unchanged.

### Cost: Shelf type defaults discovery

- Touches: one private Library type-index GET at limit 20 with the exact cursor, plus the existing optional label batch for that page. Settings does not read counts, historical type rows or a shared QueryClient cache.
- Bound: one current 20-row DTO, eight predecessor coordinates, one staged target. Previous, Next, First and exact Retry are view operations; they never edit a layout, draft or original command.
- Growth check: existing Shelf type-defaults recovery and type-window suites. Nested native type-index work stays with Library; Settings reports request and retained-coordinate bounds only.

## Account safety

Managed detail captures Retry-After at response receipt in its immutable viewer/target reader. The longest observed
endpoint deadline guards every new detail read, including captured callbacks, feed recovery, first-page restart and
whole-detail refresh. Already admitted sibling responses may settle without shortening that wait. Expiry only enables
deliberate controls; it never dispatches. Missing or malformed headers add no delay. Failed first-page reads retain a
cursor-free recovery request, and blocked controls preserve failure feedback, retained pages and native action advice.
Directory navigation and direct detail selection use the native observations described below; detail response-wait recovery remains with its existing reader.

While the session is unavailable, any requested account selection shows only its Back link; invalid and valid selections share that view.

The managed directory retains one successful page of at most 20 rows per feed; Next replaces only that feed and the first duplicate identity within the native page wins. A failed cursor-free restart retries cursor-free, while Retry-After keeps either recovery action unavailable until its original deadline. Successful replacement focuses that feed's heading. Credential, viewer or client replacement retires both feeds before late callbacks can install.

A session credential replacement, including a CSRF token change, retires both feeds before late callbacks can install, and the replacement reader reads once. A retired session observation is replaced only by a fresh observation that matches the current session, so an unavailable session keeps the retired reader without re-creating it.

The directory captures Retry-After once at response observation as an absolute endpoint deadline. The longest
outstanding deadline guards both feeds, first-page recovery and whole refresh, including captured callbacks. An
already admitted sibling may settle under its current reader generation without shortening the wait. Blocked
actions preserve the exact failed request, page and feedback; expiry only enables deliberate actions. One
presentation timer serves all directory controls, and reattachment never restarts the delay. Retirement clears
the observation with the private pages; detail, Auth and independent Settings endpoints remain independent.

**Decision:** Directory Refresh is a separate deliberate cursor-free action; Retry preserves the failed feed request,
and both obey the longest response deadline. A successful Refresh resets both feed coordinates; a failed Refresh retains usable pages and coordinates for deliberate recovery.

Managed action reads publish their response-time Retry-After deadline in the viewer/target snapshot. The recovery
control uses that same absolute deadline after reattachment; expiry enables deliberate retry only.

**Decision:** Managed-detail identity, role, operator and target characteristics follow the latest admitted read.
An older sibling may settle its selected feed page and loading state without replacing newer shared detail or
navigation observations, including when that older feed fails. Native restrictions still withdraw proof and invalidate sibling reads.

Directory identities, membership roles and responsibility holds supply no detail admission. Settings consumes the native current-viewer and per-row navigation observations: only admitted disclosed rows link to detail. A direct selection reads the native management endpoint without fetching the directory; that endpoint independently enforces current viewer and target authorization. The installed client declarations are published only by the official Kernel emitter.

The isolated inventory reader retains one page per feed, exact failed requests, deadlines and eight predecessor
coordinates while hidden. Session, credential or client replacement retires that reader. Keyboard return restores
the originating admitted row or its feed heading when absent. A newer cross-feed observation retires older
navigation admission while retaining each feed’s bounded rows and exact recovery coordinates.

## Personal Account handoff

Use **Settings → Account** to compare the signed-in website account with the one shown by REZICS Account
before confirming a change. The website identity appears again beside deletion because the heading may have
scrolled away. Auth independently establishes the account and confirms the operation. The Security, handle and
deletion links contain only fixed issuer paths. If the trusted issuer is unavailable, show the failure once
and keep website sign-out independent.

A first handle uses the same admitted destination as a change. The 30-day redirect applies only to a former
handle. **Check handle again** refreshes the session and rereads the profile and viewer actions. While checking,
clear the old handle and destination together. A refusal, failed read or wait leaves the other account actions
available. Where the session cannot supply a sign-out token, use the single session recovery control before
requesting handle access. Sign-out remains a website POST with ordinary browser redirect. Reload checks the session
without repeating the POST.

The [Account handoff story](../stories/account/settings/account-identity.interaction.tsx) uses the installed
Settings route and fictional current-account responses. The preview shows the handoff destination and returns to
the triggering control. The [sign-out recovery interaction](../stories/account/settings/installed-settings-recovery.stories.tsx)
captures the prepared form separately to verify the explicit session check and absence of a second POST.

**Decision:** A retired managed observation may leave its rendered card visible until React removes it, but every Account destination and recovery callback is synchronously fenced by that original observation; only a newly established session context restores actions.

**Decision:** Account rename server setup, native result consumption and serialization faults return the same plain AccountRenameResult envelope. Framework redirects and not-found still throw. Private no-store is set whenever the response helper loaded.

**Decision:** Session preparation for the rename read uses the existing ten-second managed deadline; timeout neither cancels the lookup nor enables rename. Profile and viewerActions remain the two exact current reads.

**Decision:** Mixed native failures in one envelope present unavailable before denied before failed, keep the longest Retry-After, and never leave a previously available destination clickable.

A valid Account or shell sign-out POST can leave without a draft warning. This exception applies to one
document departure. A failed submission, deliberate recovery or new interaction clears it. If the document
stays open, normal navigation still reviews unresolved drafts and never resubmits the POST.

**Decision:** Sign-out recovery bounds the existing session query with that same deadline. Timeout keeps original uncertainty visible, unlocks only the deliberate Reload, and never submits sign-out or treats a late session as idle for an obsolete viewer.

**Decision:** Account safety recovery is proven by the existing region, link and card checks plus setup-envelope, non-cooperative session recovery, old-viewer late completion and deliberate current destination assertions. No extra timer-test family or stories.

**Decision:** Reuse the retained directory and native management GET for selection, with regressions for installed GET serialization, current-viewer binding, cross-feed admission retirement and keyboard return. Browser/native seeded acceptance remains with integration; fixtures and focused checks do not establish it.

### Cost: account destination reads

- Touches: session preparation as in verification, then two exact-account reads in parallel: private `GET /v1/accounts/{accountId}/profile` and `POST /v1/viewerActions` for `{ type: "access.account", id }`. Nested Accounts work is the full-key editable profile statement plus at most one Content avatar-summary composition, and one viewer-actions observation for that exact resource.
- Bound: constant Settings requests per reload. Ten-second deadline covers preparation and both bodies independently of verification, sign-out and Auth pages. Mixed native faults keep the longest Retry-After and never leave a previous destination clickable.
- Growth check: Access documents the private profile GET as one `account_pkey` seek whose unrelated-account population does not change the bound; `test/access/growth-account-handle-read.test.ts` “public profile by handle stays bounded as accounts and handle claims grow” is the public handle path, not this private GET. Examined-row evidence for the private editable GET as unrelated accounts grow is unavailable. Viewer-actions uses `test/access/growth-viewer-actions.test.ts` “viewer actions keep bounded work for mixed types and every outcome over independent growth axes”.

### Cost: Auth-owned safety navigation

- Touches: Settings builds `/`, `/developers`, `/security`, `/account/rename` and `/account/delete` only from the trusted issuer origin. It does not read `GET /security-page`, passkeys, sessions or consent, and supplies no account, scope, approval or return target.
- Bound: constant URL construction. Rename availability still requires the current native `account:update` observation plus the configured issuer route.
- Growth check: Auth `test/growth-pages-reads.test.ts` measures consent and sessions GETs, not these Settings handoff URLs. Native Auth page examined work is not consumed and is unavailable as Settings nested evidence.

### Cost: sign-out recovery

- Touches: ordinary `POST /auth/sign-out` with the captured CSRF token. Deliberate Reload rereads the current website session under the same ten-second deadline.
- Bound: one in-page attempt; timeout unlocks only Reload and never resubmits. Viewer replacement fences the form and destination links before late session completion.
- Growth check: Auth session-list growth is not this POST. Examined-row evidence for website sign-out as unrelated session history grows is unavailable here.

### Cost: account-safety consumer recovery

- Touches: one rename region keeps one loading snapshot, the current context or bounded failures, and one absolute Retry-After. Directory selection remains the existing 20-row feeds with eight predecessor coordinates.
- Bound: sequential visits replace that snapshot; retired viewers drop destination hrefs and ignore late module loads. Verification status, suggestions and commands are independent endpoints and independent deadlines.
- Growth check: focused region, link and card suites pin call counts, retained identity and released callbacks. Native SQL growth stays with Accounts and Auth.

## Composed account capabilities

**Decision:** Settings owns `ports/accounts.ts`: exact-account Profile destination, managed action/detail reads,
rename navigation, current session observation and deliberate session recovery. `adapters/accounts.ts` owns the native
management/viewer-actions requests, cookie-viewer binding and server-function envelopes. `adapters/accounts-browser.tsx`
binds those operations and observes the installed session query through the Settings shell port. Ordinary Settings route composition supplies Accounts'
`profile-editor/address.ts` destination and public profile actions. The editable read supplies the address alongside
field advice. Keep it out of drafts and commands. Show the link and signed-out preview only for a canonical
handle on the current actor's own admitted read. Withdraw them during saving, recovery and readback.
A missing handle leaves local preview available. After a confirmed profile save, group the published actions
with Saved. The visitor dialog uses an independent anonymous read and returns to its trigger. Settings and Inbox have no dependency on Accounts page or request implementations;
web-performance no longer declares web-accounts as a dependency.

`managed-account-vocabulary.ts` owns action names and availability; `managed-account-contract.ts` owns detail wire
validation; `managed-account-projection.ts` projects native management advice through a supplied destination resolver;
`managed-account-failure.ts` classifies failure values. Neither action nor detail reader imports the other. This removes
both recorded value-cycle edges and splits their two-file SCC into individual files. Native management GET remains the
only source of Auth action admission/navigation. Profile entry still requires its independent exact-resource operation
observation; identity, role, selection and a deployed destination never manufacture authority.

The session source supplies stable snapshots and removal events, without credentials. Viewer, immutable target, token
or client replacement permanently retires the original observation before retained callbacks or late responses can
restore action advice. Retry preserves the original request and the longest observed endpoint deadline. Expiry enables
deliberate recovery only. Rename and Safety consume the composed lazy read and refresh capabilities; their current-viewer
checks fence module loading, dispatch and completion. Security/deletion remain fixed trusted-issuer handoffs.

The shared Profile owner contract is `ports/profile-editor.ts`; presentation is `ports/profile-editor-view.ts`. Accounts'
delegated journey consumes that narrow command/read contract and receives the actual cards and navigation from its route.
Confirmation, immutable command custody, original retry, private advice preflight and current readback retain their
existing owner semantics. Profile address construction is a separate leaf and does not load an editor.

Both profile routes group display name, biography and avatar together and present public links as separate editable
rows. The save area carries local draft feedback while field and validation-summary links retain their focus targets.

**Verification choice:** Extend the existing managed-session, managed-action/detail, rename and delegated Profile suites
with composed-capability coverage, retain their behavior assertions and existing named stories, and add no story states.
Worker landing runs the Web workspace typecheck, including both official programs, through the check wrapper. Integration
owns runtime, native/browser walks, architecture counters and growth evidence; none is inferred from a fixture.

Design sources: this README, Inbox and account-specific Profile editor READMEs, development verification, architecture,
and the Web and migration-under-a-ratchet sections of the adopted architecture research. The shared reference index was
consulted; this behavior-preserving migration needs no new external product decision.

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

**Decision:** Settings and Inbox own the Content ports; route composition binds Content adapters; only pure upload
lifecycle and identity vocabulary is shared.

**Boundary result:** Against this worktree's baseline, this migration removes 17 web-performance rule-2 records: 8
`media/kernel`, 4 `threads/upload`, 2 `threads/initials`, 2 `threads/write-prompts` and 1 `threads/thread-href`.
The remaining web-performance baseline has 43 records. The existing web-performance-to-web-content module edge is
unchanged (module-edge delta 0); affected SCC and reachable import-closure deltas are both 0. No module cycle or
baseline growth was introduced. Runtime/native/browser and growth evidence remains with the post-landing verifier.

The receiving contracts remain pinned by the existing Profile avatar, editable Profile, Preferences, managed-account,
verification, Watch and Inbox focused suites. Landing checks the Web workspace's two official TypeScript programs;
native, browser, root and growth acceptance are deferred to integration.

### Requesting representation

Start with a person or organization and a statement. Add supporting links on demand. Keep the
owner-bound chooser mounted after submission. Once the current application matches, show the
receipt and shared evidence disclosure. Keep later changes editable, and distinguish the original
command from those edits throughout recovery. Approval links to the separate public identity read.
