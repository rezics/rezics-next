# Move a private reading library to another browser

[Current contract](../../../apps/browser-extension/README.md#private-library-backups)

**Use Connect for a one-time move of saved reading copies.** The decisive
test is opening the second marked occurrence from an offline copy after
changing browsers. Reopening a URL cannot establish which words the reader
marked or where they stopped. Keep a separate way to share a passage.

## What the other products preserve

These observations come from public help and source. No account recovery,
upload or live import was attempted.

- Raindrop's [Export & backup](https://help.raindrop.io/backups) distinguishes
  a whole-account snapshot under Settings from a collection or selected
  bookmarks. It describes an email notification, a later download and a
  separate archive for uploaded files. The [Import guide](https://help.raindrop.io/import)
  describes uploading a file and checking counts before starting. Its
  duplicate disclosure says the first URL wins within a file and existing
  bookmarks are skipped. Keep the review and the protection for local work.
  An address is too broad a match for two separate captures.
- In wallabag 2.6.12 ([MIT](https://github.com/wallabag/wallabag/blob/2.6.12/composer.json)),
  [EntriesExport](https://github.com/wallabag/wallabag/blob/2.6.12/src/Wallabag/CoreBundle/Helper/EntriesExport.php)
  serializes entries to JSON using the user entry group.
  [WallabagV2Import](https://github.com/wallabag/wallabag/blob/2.6.12/src/Wallabag/ImportBundle/Import/WallabagV2Import.php)
  prepares stored content and archive and star flags. Its
  [parent importer](https://github.com/wallabag/wallabag/blob/2.6.12/src/Wallabag/ImportBundle/Import/WallabagImport.php)
  checks the user and file, decodes JSON, skips a URL already held by that
  user, calls a content helper and assigns tags. The call alone does not
  establish that every import contacts the site. Keep the saved body and
  reading state together. Connect needs neither a server user nor a content
  lookup to perform this operation.

## Follow the file

| Reader's decision | Connect operation and return |
| --- | --- |
| Send one sentence to someone else | Use the [passage file](../../../apps/browser-extension/src/capture/reading.ts) for one selection and its place. Review the full citation address. The recipient opens a draft under Read later. Clip and highlight notes, context, linked Subjects and sets stay private. |
| Move personal records | In Saved → Backups, review the complete device library, including earlier pages, inspect numbered copies and their notes, then explicitly include private information in the download. This file is readable by anyone who gets it. |
| Restore into an occupied profile | Choose a file and compare additions, matches and conflicts. Open a set to inspect its ordered copy numbers. Refuse incomplete references. Cancel leaves the library alone. Confirmation adds reviewed copies and sets together. Return to Saved and resume through Read later or jump through Highlights. |
| Recover from interruption | Choose the same file again. Match full copies one-to-one. A lost completion screen can be followed by a review showing zero additions. An intervening local edit requires another review. |

**Worked decision.** Two copies of the same article have different private
annotations. Each marks the same sentence twice. A set puts copy B before
copy A. The destination holds A and a different set with that name.
URL deduplication would discard B and break the order. Add only B, reuse
A and give the incoming set a distinct name. On a phone, the part and
character distinguish the second mark even when the excerpt looks identical.
The saved string and offsets belong to [Connect's reader](clipdesk.md).

**When the recommendation reverses.** Suppose the collection consists of
one bookmark per URL and the reader lost the old device before exporting.
A previously enabled Raindrop daily backup covering the deletion could
restore that collection. Connect has no copy to recover. Likewise, a reader
who expects two devices to reconcile edits continuously needs synchronization.
A later Connect import may keep both versions and cannot infer deletions.

## Cost and evidence boundary

The backup owns a bounded snapshot and a second local read for confirmation.
It pays for complete bodies, matching and a transaction across both stores.
Ordinary searches still page independently. A large library can exceed the
transfer budget even when the browser can store it. Failing before a partial
transfer is preferable to reporting a complete backup that omits an old set.

Local Chromium exercises used fictional notes, a locally authored article,
isolated profiles and the real clip stores. They cover the file chooser,
download, repeated words, a later results page, duplicate copies, a name
collision, an aborted transaction and a retry. They establish no claim
about another product's recovery, installed extension grants or physical
disk failure.
