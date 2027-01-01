# REZICS Desktop

REZICS Desktop opens the existing Web app in its main Electron window. First-party links that
request a new window open a separate Web view in the same profile. Sign-in and sign-out use the
Website client and the same Auth issuer and callbacks as Web. The desktop window has its own
persistent Chromium profile for these sessions.

## Open a workspace

The [Workspace menu](../../docs/products/applications/desktop.md#open-a-workspace) opens
**All Products** in the focused window. The [native menu](src/workspace-menu.ts),
Web and the local `rezics_destinations` tool share [the same paths](../../packages/operations/src/entries.ts).
The menu supplies current window,
new window and startup choices. Only a supported language from the configured Website
carries over. Independent windows share the guarded Web session and can outlive their
source. Web owns sign-in and return.

[Native labels](src/native-words.ts) follow the focused window. Keep product names aligned
with [Web navigation](../web/src/shell/product-navigation.ts) and resolve dialogs for their
owning window. An exact Website locale or the local chapter’s interface locale wins. An
unprefixed Website page falls back to the first system language at launch, then English.
Auth never sets a language. Keep this display choice separate from workspace URLs, Windows
access keys, file names and saved startup settings. The local shell receives only the
language tag alongside its existing display state. It never reads a page title to name a product.

On cold launch, a workspace argument or an explicit shared link takes priority over **Workspace → At Startup**.
The optional choice stores only a key from the workspace table and an optional locale in the
site profile. It takes priority over reading recovery and leaves that checkpoint available.
An invalid choice opens Home once. Reactivating the app never reapplies the startup preference.

## Leave a Web window

The [Web editor](../web/src/threads/authoring-departure.tsx) decides when a draft or pending
operation needs a departure decision. An in-page change uses Web’s own prompt. When Web
prevents an actual document unload, [Desktop](src/web-departure.ts) offers **Stay** by
default. Only **Leave** overrides the veto. Cancelling a workspace switch also retires
that destination so a later shortcut can open it separately.

The main window hosts Web in a child view. Wait for that view to close before releasing
its shell. Independent Web windows own their own unload. On Quit, start with the focused
window and stop at the first cancellation. Desktop stores no draft or private address
for recovery. [Why closure order matters](../../docs/research/product-visits/nativeexit.md)

## Launch arguments

Pass the selected `desktop[].args` to the installed executable on any platform, for example
`rezics-desktop -- workspace=compare`. A supported locale can follow the key as in
`rezics-desktop.exe -- workspace=compare.zh-Hant`. Development Electron needs its absolute app
path before the separator. [Launch parsing](src/workspace-menu.ts) accepts the
fixed key and optional supported locale. Desktop reconstructs the start on its configured
Website. A second destination, private path, query or unknown key fails selection. A
rejected launch leaves a running visit alone and ordinary cold startup still applies.
The paste form and protocol handler keep their reading-only allowlist.

## Windows workspace shortcuts

[Create Windows Shortcut](../../docs/products/applications/desktop.md#return-from-windows)
writes a local `.lnk` in a folder the user selects. The choices follow the native menu,
including All Products. A shortcut can start the directory once without making it a startup
preference. Delete or rename the file in Windows. Recreate it if you move the executable.

For an open start, focus preserves even an unfinished comparison. A document under
`/knowledge`, a different language or a query can mean a different task. Keep that
window alive and open the start separately. Matching inspects at most one visible
product page per open window, without reading editor contents or scanning history.
A shortcut cannot recover edits after the process exits. Website sign-in still applies.
Keep the original start in memory through a failed redirect so retry cannot replay a
login URL. On a connection failure show the destination and let the reader choose
downloads explicitly. An unrelated offline library would hide the reason Compare
never appeared.

### Design evidence

- [Notion Desktop](https://www.notion.com/help/notion-for-desktop) separates workspaces
  by window and [startup preferences](https://www.notion.com/en-us/help/account-settings)
  separate previous tabs from a default page. Keep the distinction between a deliberate
  start and history. Restoring every tab would retain private addresses. In the official
  [Notion SDK](https://github.com/makenotion/notion-sdk-js/blob/ed3fc7e80108357e3f8cb07ff4d1fff663a53259/src/helpers.ts#L482-L526),
  `extractNotionId` prefers a path ID to a view parameter. Its fallback can find an ID
  elsewhere in a URL, so it cannot establish a trusted origin.
- [Obsidian URI](https://help.obsidian.md/Extending+Obsidian/Obsidian+URI) can focus
  an open vault by identity. Adopt focus without reload for exact starts. The official
  [plugin declarations](https://github.com/obsidianmd/obsidian-api/blob/3dd534d82a0bba0cc383657c95d83fa351646d72/obsidian.d.ts#L7348-L7354)
  describe action handlers. The official
  [Web Clipper](https://github.com/obsidianmd/obsidian-clipper/blob/048e5ba7d392b580818da71da97f0eb82d1e9207/src/utils/obsidian-note-creator.ts#L46-L93)
  builds outgoing actions with a vault, file and optional content or clipboard transfer.
  A reusable Windows shortcut must never contain a note address or payload.
- Both desktop receivers are closed source. The public SDK and extension illustrate
  adjacent behavior. The relevant runtime here is Electron 45.8.2. Its
  [shortcut writer](https://github.com/electron/electron/blob/829b69e8cb3579771a0412e5ba35f46aabc55de8/shell/common/api/electron_api_shell.cc#L110-L154)
  defaults to replacement, so [stage the link](src/windows-shortcut.ts) and copy it
  exclusively. The [instance callback](https://github.com/electron/electron/blob/829b69e8cb3579771a0412e5ba35f46aabc55de8/shell/browser/api/electron_api_app.cc#L1087-L1133)
  emits Chromium's argument vector. A Windows launch with no destination can still
  include switches. Use the separator to identify the shortcut.

## Open a shared link

Use **File → Open REZICS Link…** (Ctrl+L or Command+L) to paste a Subject or complete Book chapter
link into the main window. Choose **Paste** or use the usual paste shortcut. Desktop checks the text in
the field locally and suggests **Open Subject** or **Open chapter** for a recognized address. Desktop
does not monitor the clipboard. Only clicking Open or pressing Enter submits the address.
Escape, **Cancel** or **Back** dismisses the form without moving through history. If you started in
another Web window, Desktop [returns focus to that window](../../docs/research/product-visits/backwindow.md)
while the same page and Website session are still active. Switching away from the form, hiding the
original window or starting another task drops that return. Desktop never searches by address or title
for a replacement. Opening a valid link always uses the main window.

If the page fails to load, try again or go back when history is available. Each Web window has its own
Back, Forward and Reload commands. The windows share the Website session.

The registered `rezics-desktop://open/` protocol accepts the same Web path:

```text
https://rezics.com/en/subjects/0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01/kokoro
rezics-desktop://open/en/subjects/0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01/kokoro
```

The locale and slug may be omitted. The UUID identifies the Subject. The Web router resolves its
current address and controls what the signed-in account can see. A valid external activation
targets the main window, reopening it if only independent workspace windows remain.

Right-click an external web link and choose **Open link in browser…** to review its host and open
it in the system browser. **File → Open Collection Export…** selects one local Web Collection
JSON-LD export up to 4 MB and opens it in the system's associated app.

## Save a Web export

The [download handler](src/main.ts) offers one system Save dialog at a time per Web window.
The Web main frame must initiate one object URL from the configured Website origin. The
[filename and media type](src/export-download.ts) must match an explicit Web producer.
Collection ItemList uses JSON-LD. The following transfers use JSON.

- [Download my data](../web/src/settings/data-access.md#download-my-data) in personal Account settings.
  Save the prepared file before preparing another part. Cancel the second part of a 101-watch export
  and choose Save again. Verify both files and compare their subscription IDs with the original list.
- [Study cards](../web/src/library/continue/study-transfer.tsx), [passage notebook](../web/src/library/passage-notebook/controls.tsx),
  [reading status](../web/src/library/reading-status-transfer.tsx), [private Library](../web/src/library/private-export/README.md)
  and its selected personal notes. Goodreads [review progress](../web/src/library/personal-goodreads-import/resume.tsx)
  carries choices for a new review with the same account and a separate CSV.
- Open a [reading plan](../web/src/library/collections/plan/save.tsx) in Lists and an
  [ending guide](../web/src/features/catalogue/subject-comparison/endings/guide.tsx) in Compare.
  These files omit the reader’s progress and personal criteria.
- Notes [visitor document](../web/src/knowledge/memo-text-file.ts), [one to ten memos](../web/src/knowledge/memo-export.ts),
  [research table](../web/src/knowledge/table/files.tsx), [folder transfer record](../web/src/knowledge/folder-return.tsx),
  [one document revision](../web/src/knowledge/transfer-visit.ts), [notebook backup](../web/src/knowledge/restore-visit.ts),
  [manual](../web/src/knowledge/manual-send.tsx) and [acknowledgement](../web/src/knowledge/manual-receive.tsx).
- Studio [playtest report](../web/src/studio/narrata-report-view.tsx) and [chapter selection](../web/src/studio/manuscript-export.tsx).
  The editor also supports [portable writing and raw recovery](../web/src/threads/portable-writing.ts).
- [Dialogue](../web/src/conversations/download.ts) uses a fixed name for a conversation and a separate
  name for each reviewed side of a comparison.
- [Cite projects and CSL-JSON](../web/src/features/catalogue/cite/workspace.tsx).
- Rank suggests `editable.rezics-board.json` for a [reviewed board](../web/src/threads/subject-boards/README.md#editable-board-files)
  and `template.rezics-board.json` for a blank template. [Challenge and answer downloads](../web/src/threads/subject-boards/model.ts)
  use the fixed labels for each Web locale. Never match an arbitrary board title. Reopen the chosen
  JSON file in Rank. Use Web in a browser for PNG.

The dialog suggests the filename and requests overwrite confirmation. Cancellation releases the
window for another attempt. Web owns the preview, bytes and import checks. In a packaged client,
cancel a [Study transfer](../../docs/products/applications/desktop.md#move-study-cards-to-another-device),
retry it, save to a private folder and reopen the file under the same account.

The [page-specific exports](src/export-page.ts) also require a Chromium user gesture
on the loaded, visible, focused main frame of the active Web window. These files use only
their producer’s filename, media type and page. Web decides which records to include.

- [Loan due dates](../web/src/library/loan-calendar-download.tsx) use `loan-due.ics` up to 128 KiB
  from Loans or Copies. [Lists](../../docs/capabilities/library/collections.md#a-calendar-for-selected-readings)
  suggests `reading-YYYY-MM-DD.ics` for the first selected date. A [Realm agenda](../web/src/community/reading-schedule-copy-calendar.ts)
  uses `reading-agenda.ics` from About. Both allow 256 KiB. All three require `text/calendar`.
  [What happens after import](../../docs/research/product-visits/calendarout.md)
- In Research the [public sources](../web/src/knowledge/research/citation-list.tsx) use
  `rezics-citations.md` up to 128 KiB. The [complete checklist](../web/src/library/collections/reader/collection-export.tsx)
  uses `collection-<id>.md` up to 2 MiB on that exact collection. Both require `text/markdown`.
- [Film import progress](../web/src/library/activity/private-diary/film-transfer/resume.tsx)
  on History, [episodes](../web/src/library/episode-checklist/file-export.tsx) in one
  progress session and [Bangumi pairing progress](../web/src/library/episode-checklist/bangumi-review.tsx)
  in that same session. Save [shelf observations](../web/src/library/shelf-walk/files.tsx)
  on Copies, [reading pairs](../web/src/library/continue/comparison-transfer.tsx),
  [single-passage notes](../web/src/library/continue/passage-note-transfer.tsx) and one
  [saved study set](../web/src/library/continue/study-transfer.tsx) at Account bookmarks.
  Lists [preparation](../web/src/library/collections/reader/collection-public-reading/session-file-review.tsx)
  includes the question only on request.
- The [Fic diary](../web/src/library/fic/transfer.tsx) exports from
  `/collections?view=fic&task=transfer`. Use the [shared file names and byte limit](../../packages/operations/src/fic-file.ts)
  for the first and numbered parts. The link file from Connect is a separate input.
- Notes [import progress](../web/src/knowledge/memo-import-progress.tsx), text copies and
  [numbered parts](../web/src/knowledge/memo-export-panel.tsx), a [private writing draft](../web/src/knowledge/draft-recovery.tsx)
  on its notebook page and a [research comparison](../web/src/knowledge/research/working-file.ts).
  The [unfinished first page](../web/src/knowledge/first-page-recovery.tsx) uses
  `rezics-unfinished-page.json` up to 2 MiB only at `/knowledge/new?destination=notebook`.
  Reopen the file through Notes under the same account.
- [Chapter backups](../web/src/studio/chapter-checkpoint-view.tsx) and [text for review](../web/src/studio/manuscript-return-view.tsx)
  inside a Studio book. For a [manuscript](../web/src/studio/manuscript-contract.md#export-a-private-manuscript)
  allow up to 32 MiB of text at the opened Book or its drafts. Studio suggests
  `Studio-manuscript`, an optional chapter number, range or `-selection`, a hyphen,
  the last eight hex digits of the outline revision and `.txt`. Leave the Book title
  and language out of the Desktop filename.
- In Dialogue, [Review TXT](../web/src/conversations/transcript-review.tsx) offers
  `transcript.txt` up to 4 MiB in the local review or editor. The [format menu](../web/src/conversations/transcript.tsx)
  offers `conversation.txt` up to 8 MiB for the supplied record in an editor or a published
  conversation. Both require plain text. [Why the distinction matters](../../docs/research/product-visits/manuscriptout.md)
- [Profile links](../web/src/settings/profile-showcase-drafts.tsx) belong to the personal profile editor.
- [Recipe versions](../web/src/features/catalogue/recipe-version-files.tsx) and
  [shopping lists](../web/src/features/catalogue/recipe-shopping-view.tsx) use separate JSON and text copies.
  [Exploration](../web/src/atlas/progress-sync.tsx) offers the device or cloud file in Library and the atlas reader.
- [Download labels](../web/src/knowledge/memo-templates.tsx) on Notes, Templates or Journal.
- [Plain text](../../docs/products/applications/desktop.md#save-a-text-file) in Cite, including a direct Subject start.
  The [review of two projects](../web/src/features/catalogue/cite/project-review.tsx) uses
  `citation-review.txt` up to 128 KiB. [Compare](../web/src/features/catalogue/subject-comparison/export.tsx)
  offers up to 256 KiB of text for two distinct entries. A [single book citation](../web/src/features/catalogue/literary-reader/edition-citation-export.tsx)
  allows 128 KiB of JSON. Match its filename to the Subject on the overview.
- The [tracked shelf selection](../web/src/library/shelf/inventory/dialog.tsx) alone offers
  `rezics-shelf.csv` up to 1 MiB. A [copy label](../web/src/library/copy-reading-context/copy-label.tsx)
  allows 8 KiB of text in Copies. Match the holding in the filename on a detail page.
  In the filtered list Web checks the selected holding. The [inline Subject editor](../web/src/library/configured-profile-controls/copy-panel.tsx)
  has no Desktop label offer. Open the holding in Copies. [Why the IDs differ](../../docs/research/product-visits/readersave.md)
- [Reading report](../web/src/library/passage-notebook/report-view.tsx) on Library’s Continue page,
  including the direct Account bookmarks entry.
- [Export ratings and reviews](../web/src/ratings/own-votes/review-copy-dialog.tsx) on My ratings,
  including a filtered or paginated list.

For [a file you will reopen](../../docs/research/product-visits/filehost.md), check its size
before offering Save. Zero means empty or unknown. Shelf observations allow 256 KiB, Bangumi
pairing progress 32 KiB and the shopping list JSON 1 MiB. The same shopping file can be
requested while [leaving the recipe](../web/src/features/catalogue/recipe-shopping-departure.tsx).
On a scene or recording overview, the [cue sheet](../web/src/features/catalogue/music-sheet-view.tsx)
admits 64 KiB of text. On **Reports → Decision sheet**, the
[editable selection](../web/src/benchmarks/sheet-file.tsx) allows 16 KiB of JSON.
Desktop caps the [readable record](../web/src/benchmarks/decision-record.tsx) at 128 KiB.
For a longer record copy the preview.

If an access check outlasts the gesture, keep the review open. Request a fresh copy,
or use the offered text selection for ratings and reading reports. A dispatched click
does not confirm that a file was written.

Cite BibLaTeX, research CSV and the [notebook Markdown ZIP](../web/src/knowledge/notebook-export-panel.tsx)
stay browser-only. The first request for each per launch shows fixed recovery instructions
under the same gesture, page and object URL restrictions. Only the notebook outline can trigger
the ZIP notice. Web checks ownership and sharing. The notice omits notebook titles and addresses.
It never opens a browser or transfers data. Cancellation and unrelated blocks stay silent.

## Restore a window and pin Subjects

On restart, Desktop restores its window bounds. Ordinary startup can reopen the most recent
Subject by ID and locale. Web loads current data and permissions. The desktop workspace file holds these
coordinates and the maximized state. Auth credentials and page contents stay in their existing
Web and Auth paths. If a monitor moves or disconnects, Desktop fits the window on an available display.

Use **File → Pin Current Subject** from a public Subject overview in the main window or a second Web window.
The command uses the window where you invoked it. All windows share the list. **File → Pinned Subjects** opens or removes
up to five pins. Each pin shows the publicly verified title and language. A short reference distinguishes matching
titles or identifies a pin awaiting verification. Desktop saves only the exact Subject ID and language locally.
The existing anonymous check may supply a localized public title when you pin or reopen a Subject. That title
stays in memory until a new check, removal or window close. Opening delegates the
localized Subject route to Web. Confirmed withdrawal retires the pin. A temporary check failure leaves it
available for another attempt.

## Open a shared Book chapter

Desktop accepts a complete localized Web chapter URL when it is passed to the app. The registered
`rezics-desktop://open/` protocol uses the same path and query. A running instance opens it in the
main window. The hosted Book reader resolves the frozen publication and occurrence, checks
the selected body and its language, and applies the current viewer's authority.

A chapter link pins one source. An original uses `bodyDocument` for a chapter of the catalogue in
the path. A reused Post uses `bodyPost`. Both include `release`, `occurrence`, `bodyRevision`,
`bodySha256` and any selected `bodyLanguage`. Playback returns to this reader address.

[Read from chapter start](../web/src/books/reader/progress.md#reread-without-moving-a-saved-passage)
adds `start=chapter` to a pinned link with `view=chapter`. Desktop passes that choice to Web for
this visit. Only the exact chapter coordinates survive restart or identify a download.

Desktop can restore the last exact public chapter after restart. It retains the interface locale,
catalogue, publication, occurrence and exact body coordinates. Desktop asks Web for a fresh
anonymous admission when saving and restoring that location. Confirmed withdrawal removes it and
falls back to the saved Subject or the Web home. A temporary check failure opens Home and leaves
the chapter available for a later restart. Selecting a Subject makes it the next restore location.

## Downloaded chapters

Use **Download chapter** in the hosted Book reader when the Website offers an exact CC0 chapter for
retention. The Desktop process obtains and validates the Website's current offer, including its body
digest, before saving it. Use **File → Downloaded Chapters** to open the shared library and reopen or
remove individual copies. Each Website origin and verified account has up to eight retained chapters.
A confirmed signed-out Website session uses a separate library.

On download and reopen, the manifest must identify the same chapter by catalogue and document
or by thread and Post. The catalogue opening cannot be a chapter. A mixed target, mismatched
language or wrong digest prevents replacement and keeps an invalid record out of the library.

When the Website transport is unavailable, the packaged reader can open an exact current checkpoint
or the library under the last verified Website session. Account replacement retires the open local
view. Online chapter refusals stay with the Website. The library omits invalid retained records.
The packaged reader runs in a separate sandboxed session and uses the shared Web reader, document
renderer and download format.

Opening the library from a local chapter adds a step to that reader’s history.
Back at the first local entry reveals the existing Web page or its recovery view when available.
A Web unload veto keeps both views. Only the current exact chapter can retain its local history
during a Website retry. The host hides it and rejects its bridge calls until the signed-in or
signed-out session and transport state are checked again. A Website response, including a
refusal, ends that retry. A disconnected visit still has to read the exact copy again.

[Passage return](src/offline-book-place.ts) stores a scroll offset in the isolated reader’s
current navigation entry. Closing the reader drops that history. A retry of the same failed
chapter can reuse the original in-memory Website address with its return coordinates.
Choosing a different copy uses its canonical address.
[Why keep the two histories separate](../../docs/research/product-visits/carryover.md)

### Share one download reference

Use [`exportDownloadedChapterInfo`](../web/src/books/reader/offline.md#share-one-download-reference)
with `RezicsDesktopOfflineBook` on the current exact chapter. The trusted host reviews the
publication title, chapter title and canonical address. Only these three values can leave the reader.
The one-minute preview ends on use, cancellation, replacement by another preview, navigation,
reader close or a change of Website session. A fresh viewer observation and a second read
inside the store's write queue precede delivery. A removed or replaced record needs a new review.

A trusted TypeScript host with an admitted Website session can also call
[`selectOfflineChapter`](src/offline-book-selection.ts) without Electron. Pass the host's existing
`store`, `authority`, verified `scope`, selected `href` and an `active` predicate that becomes
permanently false on withdrawal or departure. Use the returned port in place of the native
bridge. Keep these host inputs private. Do not let a caller name a profile, account or directory.

## Preview the shell

In Web Storybook, open **Site Shell → Desktop → Shared Link → Open and Recover**. The story mounts
the packaged shell’s form and recovery controls. Select a fictional clipboard in Controls and choose
**Paste**. Try an incomplete or external link, replace it, open a chapter, then retry or go back.
The story simulates a failed connection and reports the handoff to Web. It never reads the system
clipboard. Use the Web stories for the destination pages and Electron for native menus and windows.

## Build and check

Install the repository's pinned dependencies, then run:

```sh
bun run --cwd apps/desktop check
bun run --cwd apps/desktop package
```

The regular package pins `https://rezics.com` and `https://auth.rezics.com`. On the corresponding
native hosts, it builds a Linux AppImage, macOS DMG, or Windows NSIS installer with scheme metadata.
The target desktop environment controls its installed protocol association. Desktop requires a
working Chromium sandbox on each host.

The [local shell](src/shell.html) shares [offline presentation](../../packages/ui/README.md#pages-outside-the-app)
with Android. The package includes its own stylesheet, mark and Manrope face. Keep Open next to the address
in a wide window. A validation message goes below the address so it cannot move the submit button during correction.

Both windows and the installers use [the REZICS mark](../../packages/ui/brand/rezics.svg).
The build renders the window icon under `.temp/app`. Packaging adds Linux launcher sizes or the
macOS app and disk image icon. Windows uses the same multi-size ICO for its executable, NSIS
installer and window icons. The registered link handler points to the installed executable's icon.

For a private Linux dev check, start the ordinary Web app in one terminal and build the package in
another. Without a Kernel origin, Web supplies its existing fixture Subject reads.

```sh
bun run --cwd apps/web dev --host 127.0.0.1 --port 3000
```

```sh
bun run --cwd apps/desktop package:dev
bun run --cwd apps/desktop accept:linux
```

The dev package bakes in loopback origins, defaulting to Web at `127.0.0.1:3000` and Auth at
`127.0.0.1:4200`. Set `REZICS_DESKTOP_WEB_ORIGIN` and `REZICS_DESKTOP_AUTH_ORIGIN` when packaging
against a different local stack. To exercise account flows, use the
[local Web and Auth stack](../../docs/development/local-stack.md). Each dev Web and Auth origin pair
uses its own desktop profile and running instance.

The Linux check uses GIO to dispatch the packaged executable through a temporary desktop entry
in an isolated profile. It checks two actual Web Subject routes, warm and malformed activations,
and restart restoration. Each release target needs its own installed protocol and packaging check.
Set `REZICS_DESKTOP_ACCEPT_BOOK_CHAPTERS` to run the optional live chapter witness with exact
`cold` and `warm` fixtures. Each fixture supplies its relative Web `path` and visible body `text`.
The fixture owner revokes the warm chapter's native source when the driver reports readiness.

## Native boundary

The bundled shell and the Web app run in separate sandboxed renderers. The shell bridge handles
link entry, retry and return from a failed load. Its handlers check the exact shell WebContents and
main frame. Only the bundled shell has the shell bridge. The main Web view has a separate, scoped chapter
download bridge when the packaged reader is available. Main-frame documents and redirects stay on
the exact Web or Auth origin. The Web view admits a new window only for a first-party Web destination,
and applies the same sandbox and navigation policy to that window. Both renderers deny embedded
webviews and permission requests. External browser and file-open handoffs originate from native
menu actions. The native Save dialog chooses destinations for admitted Web exports.
Native pin commands start from the application menu and use a credential-free Web `HEAD` request.
A pinned navigation allows canonical slug redirects for the exact Subject and language.
[Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security) ·
[Electron deep links](https://www.electronjs.org/docs/latest/tutorial/launch-app-from-url-in-another-app)
