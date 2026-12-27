# Move a reading set without the rest of the library

[Current contract](../../../apps/browser-extension/README.md#private-library-backups)

**Use a Connect set backup when the next browser needs the same annotated
copies in the same order.** A researcher has three captures of one passage.
Two belong in a field comparison. The third names a confidential source.
All three share the title, URL and words. A URL list cannot express this
choice and a [library backup](clipmove.md) includes the third note.

## What the other products select

The evidence comes from public help, the expanded duplicate explanation
in Raindrop and versioned project files. It covers no signed-in sessions
or third-party imports.

- Raindrop distinguishes [exporting a collection, checked bookmarks or
  highlights](https://help.raindrop.io/export) from a whole-account backup.
  Export is available from the collection itself. Its [import help](https://help.raindrop.io/import)
  says the summary counts duplicates, the first copy of a URL wins within
  a file and existing bookmarks are skipped. Put the action on the set and
  disclose matches before committing. The URL rule would lose a field note.
- In wallabag 2.6.12 ([MIT](https://github.com/wallabag/wallabag/blob/2.6.12/composer.json)),
  [ExportController](https://github.com/wallabag/wallabag/blob/2.6.12/src/Wallabag/CoreBundle/Controller/ExportController.php)
  selects entries by tag, search term and current route, or presence of
  annotations, among other choices. It resolves results for the current
  user and hands them to the exporter, which accepts formats including
  JSON. Resolving a whole query avoids dependence on visible rows. Here
  a query for annotated passages would pick up the confidential copy too.
- Readeck 0.20.0 describes [highlights, saved searches as collections and
  exporting a collection as one EPUB](https://codeberg.org/readeck/readeck/src/tag/0.20.0/README.md)
  in its project guide (AGPL v3). Its example filters by label and recency.
  A single book is a useful reading destination. That documentation alone
  does not establish round-trip recovery of editable marks or order.

## Follow the second copy

1. In **Saved → Research sets**, open the field comparison. Move B ahead of
   A and update the set. **Back up set** takes the saved order even if a
   search currently shows only A. On a phone the action sits beside the
   Markdown shortcut. The latter prepares a separate shareable text.
2. Review the set name, full addresses and annotations. Expand B to check
   context, marked words and their locations. On a wide screen the consent
   remains beside the records. A narrow panel stacks the same decisions.
   The private download includes both notes even if Markdown excluded them.
   It omits the third capture and every other set, including sets containing A.
3. On the other browser choose the file under **Backups**. Suppose A is
   present and another set has the same name. Inspect the numbered name
   in **Conflicts**, restore and open the resulting set. B comes first,
   A keeps its local key. Under **Highlights** reopen the later occurrence
   [by its position in the saved text](clipdesk.md). Choosing the file again
   should require no additions if nothing changed.

The [set review](../../../apps/browser-extension/src/capture/sets.tsx)
checks the saved revision and reads at most 32 members in one transaction.
A changed note requires another look. A missing member blocks export until
recovered or explicitly removed and the order saved. An unrelated broken
set does not enter the read. The [writer](../../../apps/browser-extension/src/capture/backup.ts)
uses the same field projection, file positions and 16 MiB ceiling as the
private library transfer. Restore still compares the bounded destination
library. The smaller source read cannot raise destination capacity.

## When to choose something else

Suppose a commuter wants every article tagged “coast” from the last two
weeks in one book each Friday. Next week five articles should disappear
and three new ones should arrive without editing membership. Choose a
Readeck saved search and export the collection again. A fixed Connect
set will still contain last week's choices. And if the recipient should
never see private notes, use a reviewed Markdown excerpt. A set backup is
unencrypted and offers no redaction within a chosen clip.

Local Chromium work used a fictional page, isolated stores and the actual
download and file chooser. The two matching passages kept distinct notes
and the later mark after reload. A full set reached a fourth review page.
A quota override interrupted the write, leaving both stores unchanged.
These observations cover the local transfer, without testing an installed
extension grant, third-party interchange or physical disk failure.
