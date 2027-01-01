# Library sources on the desktop

In a desktop [workspace](workspaces.md), choose **Library → Add to library → Find a game**.
The [picker](../../../apps/library/src/renderer/library/unified/index.tsx) opens **Video games** for a connected
account. Choose **Visual novels**, **Games I own**, **Collections** or the public **Catalogue** to look
elsewhere. Browsing leaves the workspace and your [saved source order](#choose-and-read-sources) unchanged.

## Find and open a game

A title can have several local copies. Choose **Open** beside the installation you want. Return from
game details to the same source, page and filters. Collections keep each game in page order. Repeated games show their separate entry numbers.
Posts, lists, unavailable targets and other types of work are skipped without dropping the next page.
A game with no linked installation still appears on its online page.

Use **Filter this page** to search titles and linked installations locally. Use **Next page** even if
the page is empty or nothing matches. **First page** restarts the current source. A failed read offers
**Retry**. You can still choose another source. A failed local read leaves online titles available.
Changing accounts discards the previous selection and any pending review.

Close the picker to return to the workspace. The [Library shelf](library.md) already includes local
games, including those without a Catalogue link. Importing a local game works offline.

## Start with a Catalogue game

Choose **Catalogue** to look up a game even when it has no private record or installation. In offline
mode, choose **Browse Catalogue online** when the network is available. Public search and saving on
this device work without signing in. Reconnecting by itself sends no search. The public field starts
blank and the private page filter stays on the device.

Enter a title, REZICS link or Subject ID and choose **Find game**. Each page offers up to eight
matches. Use **Next page** or Page Down for later namesakes. **Choose game** shows the exact
Catalogue reference and any linked local copies. **Back to search** restores the same search and
page. A public match says nothing about ownership.

## Save a private game

Choose **Save** beside a result to create a private [game resource](../../products/applications/library.md#keep-a-game-of-your-own).
Review the Catalogue reference and name. **Save on this device** keeps the definition local.
With a connected account, **Save to my account** makes it available to your other devices. If the
Catalogue ID is unsupported, the picker explains that the game will have no Catalogue link.
Retry the same choice in the picker if saving is interrupted.

Saving opens the new resource from the workspace. Choose its installation separately. The definition
contains no installation ID, path or ownership claim. Return to the same result and use **Resource**
to reopen it. **Close** returns to the workspace.

## My assets

In **REZICS online → Assets**, check the connected account above the list. A browser can use another account.
Allow **Read online collections** and **Read Subjects for collections and activity** on this device.
The [same four Types as Web](../../../packages/client/src/distribution.ts) come from your private
[Everything Collection](../library/copies.md#personal-asset-library). A wish or Copy alone can put a
version here. Neither a game installation nor a progress entry is required.

1. **View versions** or **View releases** opens the exact Subject on the Web. Check the files, terms
   and source there. Save the desired version or release in Library. Returning to the desktop refreshes My assets.
   Get the file separately from a source you can use.
2. On that version or release, **Choose file** opens the system picker. Review the filename, format,
   size, SHA-256 and the selected Subject. A catalogue digest match identifies bytes. If there is no
   checksum, review the association yourself. A conflicting digest or size blocks that copy.
3. **Add to project** opens a folder picker. Choose a private project outside the source folder.
   Library verifies the selection again and creates a fresh directory. Open the copy under
   `files/` in your tool. Keep the [local snapshot](../../../packages/distribution/PROJECT.md)
   `project.json` with `source.json`, which records the version or release ID and revision,
   file format, matching catalogue file if known and snapshot digest. Both remain usable offline.
   Existing project files stay intact. The copy includes one file. Obtain any sidecars separately.

The [account reader](../../../apps/library/src/main/library-source-reader.ts) checks `collection:read`
and `subject:read`, then reads one owner header and up to 24 filtered members. It repeats the owner
check on every continuation. An empty page can have **Next page**. A different Everything ID invalidates
the private continuation. A page change clears the previous file selection. No application-data write,
purchase, grant, publisher download or installation occurs.

[File review](../../../apps/library/src/main/asset-project.ts) reads the selected Subject and up to
12 linked files through the [bounded catalogue reader](../../../packages/client/src/distribution.ts).
The [local picker](../../../packages/distribution/src/local.ts) hashes one supported regular file up to
2 GiB in 1 MiB chunks without listing its directory. Format inspection reads at most 16 MiB. Larger
files use the extension as a hint. Copying requires hard links on the destination filesystem and one more
pass over the file. The source path and file bytes stay on the device. Leaving the panel or changing
accounts invalidates the review. [Host coverage](../../../apps/library/src/main/library-cloud.test.ts)

## Games I own

In **Find a game → Games I own**, search for Steam, then choose **Owned on Steam**.
Use **Change platform** to read a different inventory. The list uses
your private Library records even when no game is installed. It includes games of every genre, game
releases and add-ons. Public availability on a store and local installations never create ownership.

Use **Installed only** to keep games linked to any installation on this device. Leave **Any source**
selected to include standalone and unknown installations. Choose **Steam** to keep only local Steam
installations. For example, a game owned on Steam with only a GOG installation appears under **Any source**
and **GOG**. The join uses the game Subject ID. The title and Steam AppID alone cannot create a match.

With that ID, [`check-installations`](../../../apps/library/backups.md#review-an-installation) can list
the linked installation sources and flag those matching the requested platform in one call.
It runs locally after you identify the game.

The same installation filters apply to shelves and Collections. Named [custom installation
sources](library.md#installation-and-ownership) are also selectable by their local display names.
The host never adds an installation source to a Library or ownership query.

This view requires a named device with **List private Library copies and their details** and **Read
Subjects for collections and activity**. Approve those permissions when connecting or changing device access. Searching uses the public
catalogue restricted to platform Subjects. Use **Next page** for later platforms or paste a platform link.
Changing the platform results clears the previous inventory. Only a selection from the current platform page can request a private
page. The host requests `GET /v1/copies` with the selected `platformId`, `status=owned` and up to 24 rows.
It checks the returned platform and status on each copy and displays each game Subject once per page.
If it cannot classify a copy, a warning marks the page incomplete. A sparse page can still have a next
page. Copy notes, platform accounts, external IDs and private cursors stay out of the renderer. The platform
selection and results expire with the review and never enter the saved source profile.

## Choose and read sources

Open **REZICS online → Library sources** on a connected device. Choose **Load saved sources** to review
the selection for this account. **Browse without saving** starts with an empty temporary selection and
works without application data permission. Leaving the panel discards unsaved changes and page results.

1. Add **Video games** or **Visual novels**, or choose **Browse my Collections**. The picker lists your
   private, unlisted and public Collections, including manual, saved dynamic and built-in sources.
   Add the ones you want. A directory page lists up to 24 Collections without member previews.
2. Move sources up or down or remove them. You can choose up to 32 distinct sources. A short reference
   distinguishes Collections with the same title and type. Renaming a Collection in REZICS preserves the selection.
3. Choose **Read** on a selected row. In this panel, only reading and paging request entries. Each source retains
   its native order and occurrences. A dynamic Collection uses the current result of the native reader.
   A page still being prepared gets up to three further checks while visible and online.
   An expired page cursor restarts the source from its first page. Reading another source replaces the displayed page. A failed source leaves the other choices intact.
4. **Installed only** filters the current page of up to 24 entries. A sparse or filtered page can be
   empty and still offer **Next page**. **First page** restarts the current source.
5. Choose **Open** on a linked installation to visit its local game. Two editions of a visual novel
   sharing one Subject have separate buttons. Opening a game leaves the panel, so save any edits first.

**Save selection** replaces the ordered list on this account. Expand **Previously saved order** to
compare source names with the current selection. Removing every source makes **Clear saved selection** available.
This deletes just the source profile. The original Collections, Library entries and local games stay intact.
A confirmed save updates the revision in place, keeping the current source page and filters.
An interrupted upload stays in the sync queue. Load saved sources on another device to see the order there.

## Access and recovery

The [reader](../../../apps/library/src/main/library-source-reader.ts) requests owner metadata with
`collection:read` on `GET /v1/collections` and `GET /v1/collections/:collectionId`, using
`ownerManagement=true` and `view=BASIC`. Opening a saved profile resolves only the selected Collection
headers, in groups of four. Opening a Collection rechecks its header and requests its native
`/members` page with `collection:read` and `subject:read`. Typed shelves use
`library_entry:list` and `progress_session:list`. Native access decisions still apply on every page.

- **Missing or no longer visible** covers a removed source and any source hidden by a native 404.
  Library does not probe other routes to distinguish them. Retry or remove that source.
- **Access denied** means the required permissions are unavailable. A rejected bearer reports expired
  or revoked access. Review the device permissions and sign in again. An ended account session closes
  access to all its source results.
- **Preparing** means the dynamic result is pending. Retry later. A stale cursor requires restarting
  at the first page. Neither response supplies evidence of an empty Collection.
- Titles use the desktop app’s language preferences. Collections and **Video games** can retry
  `semantic_not_ready` in basic view. The [Visual novels](rezics-shelf.md) shelf requires
  `view=FULL` with the genre filter. When labels are unavailable, Subject IDs still identify local matches.

The [main process](../../../apps/library/src/main/library-cloud.ts) holds the account review, active
directory page and one continuation per directory and result page. The renderer receives single-use
handles in place of native cursors. Edits invalidate previous selection handles. A read requires a
selected ID. A Collection can enter the selection only through the current picker page or a saved
profile. The [panel](../../../apps/library/src/renderer/library/sources/library-cloud.tsx) indexes active installations
by Subject ID on this device. Matching costs one pass over installations plus the displayed results and
their matches. Names, launch paths, local associations and member lists stay out of the profile.

The [game picker](../../../apps/library/src/renderer/library/unified/matches.ts) indexes up to
24 results by Subject ID and checks the local list once. Only exact matches appear. Each installation
appears once even when a Collection repeats a Subject. The picker shows up to six linked copies per
title. **Next copies** reaches a seventh installation. A local filter or relink repeats the join without
another private read. Explicit game and platform searches use
the public Catalogue reader with the entered query or ID, locale, type filter and any cursor.
The [picker](../../../apps/library/src/renderer/platform-picker.tsx) keeps these searches separate
from the local filter and private Library reads.

## Saved data and retry

The account's [application data](../../../services/kernel/src/application-data/README.md) record
`sources/default` stores only ordered source kinds and IDs. The application data gate
and `app_data:read` are required to load it. Saving requires a writable review and `app_data:write`. A selection can look like this.

```json
{
  "sources": [
    { "kind": "collection", "id": "018943aa-abcd-4abc-9abc-0123456789ac" },
    { "kind": "shelf", "id": "visual-novels" }
  ]
}
```

The [sync queue](sync-queue.md) stages the reviewed generation and revision, then attempts only that
record. A lost response leaves the original command available for retry under its existing key.
Review conflicts under **Data and sync**. Reload after saving to see the latest order before editing
again. A replay receipt may precede another device's changes.

[Main process fixtures](../../../apps/library/src/main/library-cloud.test.ts) cover selection boundaries,
continuations, rename, failed sources, teardown and replay. [Panel fixtures](../../../apps/library/src/renderer/library/sources/library-cloud.test.tsx)
exercise the ordered review and local matching across relinks.
[Game picker fixtures](../../../apps/library/src/renderer/library/unified/game-picker.test.tsx) cover namesakes
and switching accounts during a pending read. [Stories](../../../apps/library/src/renderer/library/unified/game-picker.stories.tsx)
include a sparse owned page, a repeated Collection member, an interrupted save, a seventh copy
and a ninth Catalogue match saved locally without signing in. Return from each detail to check
the current page and focused action.

For packaged qualification, save a mixed selection on one device, rename a Collection and reopen on another device with two editions. Change
the order concurrently, interrupt an upload and withdraw read permission during paging. Confirm the
stale revision requires review and no result survives an account switch.
