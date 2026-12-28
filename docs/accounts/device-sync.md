# Sync across devices

Use **Settings → Account → Sync across devices** to move saved work between trusted
browsers. Sign in to the same account on each device. Website access to
[private Application Data](../../services/kernel/src/application-data/README.md#selected-website-data)
is required. Desktop and Mobile use these controls when showing that Website.
Each browser profile has its own choices for each account.

1. On the original device, choose the items you want to take with you.
   **Select all** includes every category below. **Clear selection** only edits
   the list of choices. **Cancel** discards those edits.
2. Choose **Save and sync**. Check the results below the list. The top count
   shows permission on this device. **Synced** counts categories that completed
   a pass, including empty ones. Use **Sync now** to check saved choices again.
   Wait for the categories you need before leaving the original device.
3. On the other device, enable the same categories. Alternatively, open one
   feature and enable **Sync with account** there. Its ordinary editor and
   Settings use the same local store. Check access to books and sources again
   before reading them.

Changes to saved items, including removals, travel automatically while the
feature or its sync results are open. A return to the foreground, reconnecting
or reopening checks for missed changes. Work offline where the product allows
local saves. Keep the browser data until the account has accepted them.
Closing a tab can interrupt delivery. Reopen it and check the status.
An open unsaved editor still needs a deliberate save.

## Choose what to carry

The [Web controls](../../apps/web/src/account-sync/README.md) share the same choices across Settings and the individual features.
The [installed list](../../packages/operations/src/account-sync.ts) is closed.
Existing items saved for this account can join its private copy. Some products
also have a **shared browser** or **device** shelf. Select those items separately
as described below, even after choosing every category.

| Choice | What follows this account | What needs a separate choice |
| --- | --- | --- |
| [Reading orders](../../apps/web/src/library/continue/chapter-queue.md#use-another-device) | Named orders and exact chapter choices across editions | Save a temporary order first. |
| [Chapter marks](../../apps/web/src/library/continue/chapter-queue.md#use-another-device) | Explicit read marks tied to the chapter text and version | The reading position has its own owner. A changed text needs review. |
| [Study deck](../../apps/web/src/library/continue/study.md#sync-the-study-deck) | Questions, schedules, saved sets, an optional review log and an explicit pause | A collision on the same card can require choosing the whole deck. Transfer a local copy first if needed. |
| [Passage notes](../library/passage-notebook.md#passage-notes) | A private observation and its bookmark coordinates | The source still requires access. |
| [Comparison notes](../../apps/web/src/library/continue/parallel-reading.md#keep-an-observation) | Notes on an ordered pair of passages | Enable these independently from single notes. |
| [Research projects](../../apps/web/src/knowledge/public-reading.md#return-on-another-device) | Named projects, the question, selected sources and saved comparisons | Name the project. Copy unsaved writing before reopening a newer version. |
| [Read letters](../../apps/web/src/feeds/README.md#syncing-author-updates-marks) | Which version of an author's update you marked as read | Reading a later version can change its status again. |
| [Shortcuts](../../apps/web/src/products/README.md#choose-shortcuts) | The order of this account's chosen product destinations | The guest menu and transient routes stay here. |
| [Saved boards](../../apps/web/src/threads/subject-boards/README.md#my-boards) | Editable Rank boards saved to **My boards** | Open an older browser board and use **Save to My boards**. |
| [Club readings](../library/collections.md#sync-selected-club-readings) | Personal assignments, completion, questions and selected dates | **Review for my account** copies a shared reading. Include your question by choice. Calendar files stay independent. |
| [Quotation bookmarks](../../apps/web/src/books/reader/progress.md#passage-bookmarks) | A name, chapter version, block, selection range and digest | **Preview match** then **Copy for sync**. The selected prose stays out. Ordinary account bookmarks already return to a passage. |
| [Starred letters](../../apps/web/src/feeds/README.md#syncing-saved-letters) | Saved issues and their known save times | Opening a saved issue checks current availability. Starring and reading are independent. |
| [Benchmark sheets](../../apps/web/src/benchmarks/README.md) | Requirements, evidence versions, targets and private notes for each ordered pair | Check current evidence when you return. The last pair on screen is local. |
| [Ending guides](../../apps/web/src/features/catalogue/subject-comparison/endings/README.md#continue-on-another-device) | Per-title guides, route choices, checklist positions and personal rules | Revealing spoilers is a new decision. Saved games have separate custody. |
| [Reader display](../../apps/web/src/books/reader/reading.md#reading-display-preferences) | Chosen text size, width, face, indentation, spacing, line and paragraph spacing and punctuation | Choose whether to copy this browser's appearance. Stop on a small screen to use that device's own layout. |
| [Opening scenarios](../products/guides/openings.md#continue-a-scenario-on-another-device) | The saved planning scenario for this account | Open it separately. Importing a scenario cannot publish a listing, invite participants or book seats. Keep large scenarios as files. |

## Review, stop or clear

- **Review changes** shows both versions of one decision, including a deletion.
  Compare them before choosing. Independent records can sync while this decision
  is open. Disjoint changes can merge where the feature understands them.
  If either version changed during review, check the new pair. Device clocks
  never settle a conflict.
- **Stop on this device** or deselect a category and save. Both copies remain.
  A product with a separate shared shelf can show that shelf again. Enabling
  later reconciles changes since the last common version.
- **Clear account copy** asks for confirmation for one entire category.
  It requires a current account read. It stops sync here and leaves local
  copies on each device. Other enrolled copies pause when they next see the
  reset. Check local work before deliberately enabling again.
- If access is unavailable, storage is full or a save failed, keep the original
  device. Reconnect, reduce the affected selection or use its file transfer.
  A document can use up to 1 MiB in sync. Product limits and the account's
  encoded storage quota also apply. A larger local file can still be useful.
  Signing out hides account-specific controls. It does not erase browser data.

## Other account and device stores

Use the existing owner whenever an item already has account identity, permissions
and deletion. The [design comparison](../research/product-visits/devicesync.md)
explains why the browser profile alone cannot identify an owner.

| Surface | Current owner and handoff |
| --- | --- |
| Web Library, Lists, Atlas and games | Saved progress, ordinary account bookmarks, favorites, curated lists and their revisions keep their native owners. [Atlas](../../apps/web/src/atlas/progress.md) and [browser game saves](../../apps/web/src/settings/data-access.md#browser-game-save-privacy) have separate review and erasure controls. |
| Web Notes, Tables, Studio and Community | Use [Copy selected memos](../products/personal/knowledge.md#copy-selected-memos-into-your-account), saved notebook pages, [account tables](../knowledge/research-table.md) and account drafts. Table edits can resume on reconnect in the open tab. Before closing offline, keep a device copy. [Studio recovery](../../apps/web/src/studio/drafts.md) and [unsent posts](../../apps/web/src/threads/writing-recovery.md) need the original author and destination to be checked. |
| Web preferences and browsing | [Account settings](preferences.md#reading-and-layout), editor preferences and [recent searches](../../apps/web/src/search/reuse.md) follow their own rules. Keep browser-wide feed loading, search operators, screen geometry and temporary catalogue tools such as recipe steps, cue sheets and shortlists with the current device or tab. |
| [Desktop](../../apps/desktop/src/workspace-restore.ts) and [Mobile](../products/applications/mobile.md) | Window bounds, local pins, sign-in return, downloaded files and cache availability belong to each installation. Reconcile a saved offline position against current Library access. |
| [Launcher](../launcher/cloud-sync.md) and [Overlay](../../apps/overlay/README.md) | Launcher already moves selected profiles, shelf references, collections, journals, mod selections and Overlay preferences. Use the game's own save transfer. Local paths, running processes and attachment permissions remain on the machine. |
| [Connect](../../apps/browser-extension/README.md#private-library-backups) | A browser profile can contain several people's clips, conversations and highlights. Use reviewed excerpts in Notes or a private backup. Backups of clips and sets do not restore every named highlight selection and resume point. |
| [Browser](../../apps/browser/README.md) | Use a reviewed Notes import or a selected Vault handoff. A text copy cannot recreate every source link. The workspace has no Website credential. Do not infer identity from hostnames or transfer signed URLs. |
| [Vault](../vault.md) | Paired replicas have their own custody and recovery rules. Keep keys, local profiles and unlock state out of Website storage. |
| [Local Editor](../products/applications/local-editor.md) | A manuscript, proof and working copy are user-selected files. The editor has no account shelf. Keep paths, handles and recovery inputs with the file owner. |
| [Scripts](../../apps/browser-scripts/README.md) | Each installation owns script grants, local values and execution policy. A public lookup never authorizes a transfer. |
| [Auth](management.md) and [Handbook](../../apps/handbook/README.md) | Account operations and grants use the issuer. Sessions, sign-in state, device credentials and documentation viewing state stay local. |

A Website sign-in cannot authorize a background read of another application's
profile. An account transfer from a separate client needs its own identity,
a reviewed selection, a stable association with the source and a way to
withdraw that association.
