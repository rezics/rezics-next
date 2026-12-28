# Which file holds the second week of observations?

[Current contract](../../../apps/web/src/knowledge/memo-portability.md)

A field worker needs the last 23 reports from one trip. Other notes in the same account
include home addresses. Two days have the same opening line. An older observation arrived
through an import, so its filing date and the day in the field differ.

**Choose Notes JSON for this handoff.** Filter by tag and capture date, check the selection,
then take three separately reviewed files. The receiving writer can examine one file and
keep the original dates and labels. A plain text export makes a useful reading copy, but
even ten dated sections return as one memo.

## What counts as a selection?

I read the public guides and the versioned source below. I did not sign in to any of
the four products or run their exporters.

- **[Memos](https://usememos.com/docs/usage/export-import)** gives the instance administrator
  the export action since 26.10. Selecting an account streams one ZIP across Spaces,
  including archived writing, authored comments and stored attachments. Only one export
  runs on an instance at a time. The [0.31.0 format](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/docs/design/memos-export-format.md)
  pairs Markdown and metadata by UID. The [round-trip case](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/core/memoexport/memoexport_test.go#L164-L178)
  checks the manifest first, ZIP entry times and the recovered fixture
  ([MIT](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/LICENSE)).
  A complete personal archive is useful for moving instances. Asking for that archive
  would put the unrelated addresses in the first copy.
- **[Day One](https://dayoneapp.com/guides/settings/exporting-entries/)** lets an iPhone
  writer choose a journal, dates and tags before choosing the format. On Mac, switch to
  List view, narrow the list and select individual entries or a range. On the Web, journal
  settings offer JSON for the whole journal. An entry's menu exports just that item.
  For the field worker, the Mac sequence best separates finding likely matches from
  deciding which records may leave.
- **[Joplin](https://joplinapp.org/help/apps/import_export/#exporting)** recommends JEX for
  restoring notes and metadata such as tags and update times. Raw export produces a
  directory. The [v3.4.12 JEX writer](https://github.com/laurent22/joplin/blob/v3.4.12/packages/lib/services/interop/InteropService_Exporter_Jex.ts)
  stages items and resources through the raw exporter, refuses an empty result and packs
  the files into a tar archive before removing the temporary directory
  ([repository license](https://github.com/laurent22/joplin/blob/v3.4.12/LICENSE), AGPL-3.0-or-later
  by default). Notes can keep the distinction between a reading file and a recoverable
  data format without staging the account on disk.
- **[Obsidian](https://obsidian.md/help/data-storage)** starts with Markdown files already
  present in a local folder. Use [tag search](https://obsidian.md/help/tags) to find notes
  before copying files. A parent tag can include descendants. Links are vault-relative.
  A file manager can copy a folder quickly, but folder membership, a tag hierarchy and
  the exact label on a Notes memo answer different questions.

## The eleventh report

In the mounted [volunteer logs](../../../apps/web/src/stories/content/knowledge/knowledge-memo-tags.stories.tsx)
I could page through a hundred private examples, yet the eleventh checkbox stayed empty.
After one download I had to remember where to resume and which ten versions I had requested.
Ten is a sensible ceiling for a single review. It was doing a second job as the size of the
writer's entire selection.

The export picker now uses the same page and tag choices as bulk tagging. A page action
selects only the displayed summaries. Revisiting a page or mixing filters cannot add the
same memo twice. Each file shows its capture range. Expand it for membership and save times.
Open one file to check its heads. Only the writer can request the download. A later file
can fail independently, and an oversized selection can be split without discarding a row.
The other files retain their numbers. Returning to the list distinguishes preview, clipboard
copy and download request. The writer still has to check the device.

In a synthetic Web visit, `trip/2025` from October 29, 2026 in New York returned 20 reports
and then three. Three JSON downloads contained 23 distinct IDs. The second file began with
log 16 and ended with 29 because the interleaved logs belonged to another trip. Importing
that actual file into a different visit, keeping tags, pins and original dates, yielded ten
new IDs. Reading those copies back as JSON preserved each body, tag list, pin value and
capture time. The visit used local browser downloads and in-memory account operations.

For these 23 entries, three previews and three download requests cost 46 checked head
reads, plus list pages. Opening the full contents of the second file costs ten more.
An account with a million unrelated memos needs the same file reads once the writer
has made this selection. Finding the matches still costs the pages visited. Reads are
sequential and a later edit can arrive between them.

## When to choose differently

A researcher moving an entire Memos account needs the audio recording attached to
report 16 and a comment that corrects the site location. Even perfect agreement on all
23 text bodies would miss the evidence. Keep the original Memos ZIP and check the restored
relationships at the destination. If colleagues instead need a folder of independently
editable Markdown files, start with the local vault. Notes exports neither an instance
backup nor a live folder.
