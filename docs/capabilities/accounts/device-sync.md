# Sync across devices

Sign in with your **REZICS account** on both devices. On the Website, saved work
for that account syncs automatically wherever the account has private
[Application Data access](../../../services/kernel/src/application-data/README.md#selected-website-data).
The same settings apply inside Desktop and Mobile when they show the Website.
There is no separate sync account.

In **Settings → Account → Sync across devices**, every supported category starts
on. **Pause listed categories** or uncheck a category to stop on this device. **Enable listed categories** or
check a category to resume. Changes take effect immediately. This browser
remembers the choice for each account, including after you sign out and back in.
The top count shows what is enabled. This choice covers the listed Website categories, including
ending guides. Open **Browser game cloud saves** separately when available. For installed games,
choose **REZICS Library → REZICS online → Cloud saves**. Each extension has its own switch. Use **Sync now** to check delivery. **Synced**
counts categories that completed a pass, including empty ones. Open a result to
review a disagreement, pause or clear that category.

A visible signed-in page checks for changes even when the original editor is
closed. Returning to the foreground or reconnecting checks again. Open the
product to see its latest status or save offline where supported. Closing a tab
can interrupt delivery. Keep the original browser data until the save succeeds.
An unsaved draft still needs a deliberate save. If browser storage fills up,
free space without clearing this site's data. Reopen the product or use
**Sync now** on the original device and check its status before leaving.
The new device checks access again before opening a book or source.

## Use the same account in Browser and Connect

In each extension, open **REZICS account → Use REZICS account**. Allow access
to the REZICS site when the browser asks. If the site is already signed in, the
extension uses that account. Otherwise finish signing in on the site and return.
Sync starts automatically for the private library. Browser permissions and
cookie settings can prevent the extension from confirming a sign-in. In that
case you can still use the device library.

- [Browser Workspace](../../../apps/browser/README.md#account-notes-and-site-sets)
  carries private notes, selected public references and named sets of sites.
  Review a device-only note before copying it. Restore a site set deliberately.
  Open tabs, window layouts, history and local files stay on the device.
- [Connect](../../products/applications/connect.md#read-a-clip-on-another-device)
  carries saved text editions, selected highlights, annotations and reading
  positions. Review the text before copying a device clip. Original addresses,
  page context, conversations and device sets stay outside the private library.

**Pause on this device** keeps the signed-in local copy. **Disconnect** hides it
and stops this extension using the account. It leaves the Website signed in.
A different Website account cannot inherit that library. Reconnect to choose
the current sign-in. Closing the extension can interrupt delivery. Reopen it to
confirm the save. **Clear account copy** only affects the current product.
The Website category switches control the Website. Each extension manages its
own site access and pause setting.

## Choose what to carry

The [Web controls](../../../apps/web/src/account-sync/README.md) share the same choices across Settings and the individual features.
The [installed list](../../../packages/operations/src/account-sync.ts) is closed.
Existing items saved for this account can join its private copy. Some products
also have a **shared browser** or **device** shelf. Select those items separately
as described below, even after choosing every category.

| Choice | What follows this account | What needs a separate choice |
| --- | --- | --- |
| [Reading orders](../../../apps/web/src/library/continue/chapter-queue.md#use-another-device) | Named orders and exact chapter choices across editions | Save a temporary order first. |
| [Chapter marks](../../../apps/web/src/library/continue/chapter-queue.md#use-another-device) | Explicit read marks tied to the chapter text and version | The reading position has its own owner. A changed text needs review. |
| [Study deck](../../../apps/web/src/library/continue/study.md#sync-the-study-deck) | Questions, schedules, saved sets, an optional review log and an explicit pause | A collision on the same card can require choosing the whole deck. Transfer a local copy first if needed. |
| [Passage notes](../library/passage-notebook.md#passage-notes) | A private observation and its bookmark coordinates | The source still requires access. |
| [Comparison notes](../../../apps/web/src/library/continue/parallel-reading.md#keep-an-observation) | Notes on an ordered pair of passages | Enable these independently from single notes. |
| [Research projects](../../../apps/web/src/knowledge/public-reading.md#return-on-another-device) | Named projects, the question, selected sources and saved comparisons | Name the project. Copy unsaved writing before reopening a newer version. |
| [Read letters](../../../apps/web/src/feeds/README.md#syncing-author-updates-marks) | Which version of an author's update you marked as read | Reading a later version can change its status again. |
| [Shortcuts](../../../apps/web/src/products/README.md#choose-shortcuts) | The order of this account's chosen product destinations | The guest menu and transient routes stay here. |
| [Saved boards](../../../apps/web/src/threads/subject-boards/README.md#my-boards) | Editable Rank boards saved to **My boards** | Open an older browser board and use **Save to My boards**. |
| [Club readings](../library/collections.md#sync-selected-club-readings) | Personal assignments, completion, questions and selected dates | **Review for my account** copies a shared reading. Include your question by choice. Calendar files stay independent. |
| [Quotation bookmarks](../../../apps/web/src/books/reader/progress.md#passage-bookmarks) | A name, chapter version, block, selection range and digest | **Preview match** then **Copy for sync**. The selected prose stays out. Ordinary account bookmarks already return to a passage. |
| [Starred letters](../../../apps/web/src/feeds/README.md#syncing-saved-letters) | Saved issues and their known save times | Opening a saved issue checks current availability. Starring and reading are independent. |
| [Benchmark sheets](../../../apps/web/src/benchmarks/README.md) | Requirements, evidence versions, targets and private notes for each ordered pair | Check current evidence when you return. The last pair on screen is local. |
| [Ending guides](../../../apps/web/src/features/catalogue/subject-comparison/endings/README.md#continue-on-another-device) | Per-title guides, route choices, checklist positions and personal rules | Revealing spoilers is a new decision. Saved games have separate custody. |
| [Reader display](../../../apps/web/src/books/reader/reading.md#reading-display-preferences) | Main layout choices for text size, width, face, indentation, spacing, line and paragraph spacing and punctuation | Choose whether to copy this browser's main layout. A second layout stays in the browser. Each tab can select it independently. |
| [Opening scenarios](../../products/guides/openings.md#continue-a-scenario-on-another-device) | The saved planning scenario for this account | Open it separately. Importing a scenario cannot publish a listing, invite participants or book seats. Keep large scenarios as files. |
| [Video positions](../../products/personal/progress.md#continue-watching-a-video) | A saved millisecond, title and duration for each exact cut, with its Realm when selected | Choose **Save position** in the hosted player. Opening a link or a preview leaves your save alone. |

## Review, stop or clear

- **Review changes** shows both versions of one decision, including a deletion.
  Compare them before choosing. Independent records can sync while this decision
  is open. Disjoint changes can merge where the feature understands them.
  If either version changed during review, check the new pair. Device clocks
  never settle a conflict.
- **Stop on this device** or uncheck a category. Both copies remain.
  Private work stays with the signed-in account. Resume later to reconcile
  changes since the last common version.
- **Clear account copy** asks for confirmation for one entire category.
  It requires a current account read. It stops sync here and leaves local
  copies on each device. Other enrolled copies pause when they next see the
  reset. Check local work before deliberately enabling again. The server moves
  the category to Trash. Restore within 30 days while the category is empty,
  unless you clear its Trash item earlier. Edits to fields inside a saved
  document, such as switching off a Study log, have no separate Trash entry.
- If access is unavailable, storage is full or a save failed, keep the original
  device. Reconnect, reduce the affected selection or use its file transfer.
  A document can use up to 1 MiB in sync. Product limits and the account's
  encoded storage quota also apply. A larger local file can still be useful.
  Signing out hides account-specific controls. It does not erase browser data.

## Other account and device stores

Use the existing owner whenever an item already has account identity, permissions
and deletion. The [design comparison](../../research/product-visits/devicesync.md)
explains why the browser profile alone cannot identify an owner.

| Surface | Current owner and handoff |
| --- | --- |
| Web Library, Lists, Atlas and games | Saved progress, ordinary account bookmarks, favorites, curated lists and their revisions keep their native owners. [Atlas](../../../apps/web/src/atlas/progress.md) and [browser game saves](../../../apps/web/src/settings/data-access.md#browser-game-save-privacy) have separate review and erasure controls. |
| Web Notes, Tables, Studio and Community | Use [Copy selected memos](../../products/personal/knowledge.md#copy-selected-memos-into-your-account), saved notebook pages, [account tables](../knowledge/research-table.md) and account drafts. Table edits can resume on reconnect in the open tab. Before closing offline, keep a device copy. [Studio recovery](../../../apps/web/src/studio/drafts.md) and [unsent posts](../../../apps/web/src/threads/writing-recovery.md) need the original author and destination to be checked. |
| Web preferences and browsing | [Account settings](preferences.md#reading-and-layout), editor preferences and [recent searches](../../../apps/web/src/search/reuse.md) follow their own rules. Keep browser-wide feed loading, search operators, screen geometry and temporary catalogue tools such as recipe steps, cue sheets and shortlists with the current device or tab. |
| [Desktop](../../../apps/desktop/src/workspace-restore.ts) and [Mobile](../../products/applications/mobile.md) | Window bounds, local pins, sign-in return, downloaded files and cache availability belong to each installation. Reconcile a saved offline position against current Library access. |
| [Launcher](../launcher/cloud-sync.md) and [Overlay](../../../apps/overlay/README.md) | Launcher already moves selected profiles, shelf references, collections, journals, mod selections and Overlay preferences. Use the game's own save transfer. Local paths, running processes and attachment permissions remain on the machine. |
| [Vault](../vault.md) | Paired replicas have their own custody and recovery rules. Keep keys, local profiles and unlock state out of Website storage. |
| [Local Editor](../../products/applications/local-editor.md) | A manuscript, proof and working copy are user-selected files. The editor has no account shelf. Keep paths, handles and recovery inputs with the file owner. |
| [Scripts](../../../apps/browser-scripts/README.md) | Each installation owns script grants, local values and execution policy. A public lookup never authorizes a transfer. |
| [Auth](management.md) and [Handbook](../../../apps/handbook/README.md) | Account operations and grants use the issuer. Sessions, sign-in state, device credentials and documentation viewing state stay local. |

A Website sign-in cannot authorize a background read of another application's
profile. An account transfer from a separate client needs its own identity,
a reviewed selection, a stable association with the source and a way to
withdraw that association.
