# Library sources on the desktop

Open **REZICS online → Library sources** on a connected device. Choose **Load saved sources** to review
the selection for this account. **Browse without saving** starts with an empty temporary selection and
works without application data permission. Leaving the panel discards unsaved changes and page results.
The [local game library](library.md) remains available offline.

## Choose and read sources

1. Add **Video games** or **Visual novels**, or choose **Browse my Collections**. The picker lists your
   private, unlisted and public Collections, including manual, saved dynamic and built-in sources.
   Add the ones you want. A directory page lists up to 24 Collections without member previews.
2. Move sources up or down or remove them. You can choose up to 32 distinct sources. A Collection ID
   distinguishes two that share a title. Renaming a Collection in REZICS preserves the selection.
3. Choose **Read** on a selected row. Only this action and paging request entries. Each source retains
   its native order and occurrences. A dynamic Collection uses the current result of the native reader.
   Reading another source replaces the displayed page. A failed source leaves the other choices intact.
4. **Installed only** filters the current page of up to 24 entries. A sparse or filtered page can be
   empty and still offer **Next page**. **First page** restarts the current source.
5. Choose **Open** on a linked installation to visit its local game. Two editions of a visual novel
   sharing one Subject have separate buttons. Opening a game leaves the panel, so save any edits first.

**Save selection** replaces the ordered list on this account. Expand **Previously saved order** to
compare IDs with the current selection. Removing every source makes **Clear saved selection** available.
This deletes just the source profile. The original Collections, Library entries and local games stay intact.
Reload saved sources on the next device to resolve their current names there.

## Access and recovery

The [reader](../../apps/launcher/src/main/library-source-reader.ts) requests owner metadata with
`collection:read` on `GET /v1/collections` and `GET /v1/collections/:collectionId`, using
`ownerManagement=true` and `view=BASIC`. Opening a saved profile resolves only the selected Collection
headers, in groups of four. Opening a Collection rechecks its header and requests its native
`/members` page with `collection:read` and `subject:read`. Typed shelves use
`library_entry:list` and `progress_session:list`. Native access decisions still apply on every page.

- **Missing or no longer visible** covers a removed source and any source hidden by a native 404.
  Launcher does not probe other routes to distinguish them. Retry or remove the ID.
- **Access denied** means the required permissions are unavailable. A rejected bearer reports expired
  or revoked access. Review the device permissions and sign in again. An ended account session closes
  access to all its source results.
- **Preparing** means the dynamic result is pending. Retry later. A stale cursor requires restarting
  at the first page. Neither response supplies evidence of an empty Collection.
- Titles use the Launcher's language preferences. A full read reporting `semantic_not_ready` retries in
  basic view. When labels are unavailable, Subject IDs still identify local matches.

The [main process](../../apps/launcher/src/main/library-cloud.ts) holds the account review, active
directory page and one continuation per directory and result page. The renderer receives single-use
handles in place of native cursors. Edits invalidate previous selection handles. A read requires a
selected ID. A Collection can enter the selection only through the current picker page or a saved
profile. The [panel](../../apps/launcher/src/renderer/library-cloud.tsx) indexes active installations
by Subject ID on this device. Matching costs one pass over installations plus the displayed results and
their matches. Names, launch paths, local associations and member lists stay out of the profile.

## Saved data and retry

The account's [application data](../../services/kernel/src/application-data/README.md) record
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

[Main process fixtures](../../apps/launcher/src/main/library-cloud.test.ts) cover selection boundaries,
continuations, rename, failed sources, teardown and replay. [Panel fixtures](../../apps/launcher/src/renderer/library-cloud.test.tsx)
exercise the ordered review and local matching across relinks. For packaged qualification, save a mixed
selection on one device, rename a Collection and reopen on another device with two editions. Change
the order concurrently, interrupt an upload and withdraw read permission during paging. Confirm the
stale revision requires review and no result survives an account switch.
