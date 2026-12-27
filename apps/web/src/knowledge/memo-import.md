# Bring writing into Notes

Finish the current draft, open **Import & export** in [Notes](README.md) and choose **Import files**.
Preview runs on this device. Expand a row to inspect the text, date and warnings before selecting it.

| Local source | What to choose |
| --- | --- |
| [Memos export](https://usememos.com/docs/usage/export-import) | One account ZIP up to 32 MiB. If the archive is too large or unsupported, select smaller groups of matching `.md` and `.json` files from its extracted `memos` directory. |
| Markdown or text | Each UTF-8 `.md`, `.markdown` or `.txt` file makes one memo. A combined reading export is also one memo. |
| [Notes JSON](memo-portability.md) | One file up to 8 MiB with up to ten separate saved bodies. |

Each copy is private. By default only the current writing travels. Notes JSON retains its Text
snapshot, including formatting. Comments and archived entries become ordinary active memos.
Attachments, link relationships, ownership, history, location and sharing settings stay out of
the copies. Keep the original files.

## Choose what to keep

The choices apply to unsaved entries across pages. You can save one group, then change the
choices for the next group. Saved entries show what went into each copy.

- **Keep tags and pins** uses the reviewed labels and pin from Notes JSON or Memos metadata.
  Expand a row to pin or unpin the copy. Open **Tags** to remove or replace labels. Save includes
  a valid tag still in the field. If the field has an error, correct it or turn the option off.
  The editor accepts 12 distinct tags of up to 48 characters each. It normalizes spacing and
  Unicode, and ignores case for duplicates. The preview shows how many source tags it skipped,
  with up to six examples. An invalid pin starts off. The body remains available throughout.
- **Use original dates** sets the capture date used for ordering and date filters. Notes uses
  the exported original capture, or the creation time if the original field is absent. Memos
  uses its creation time. Invalid or future dates are flagged and omitted. A missing or unusable
  capture falls back to the date of this import. File modification time is never used. The
  service still records the actual creation time and starts a new history.
- **Append filename and original date if known** adds a visible line to the text. This choice
  is independent of the capture date used for search.

## Review a second import

[Review](memo-import.tsx) starts with nothing selected. For a Memos ZIP, check the reported
account and export time. They describe the source only. Open **All items** to narrow the
list to possible repeats, issues, entries still to save or saved copies. Numbers refer to
the original file order across views. **Issues** includes unreadable entries and unresolved
save attempts. A missing attachment alone leaves the text available.

Matching text within the files is flagged even when names or formatting differ. Choose
**Compare with recent memos** for up to 20 private excerpts. **Compare older memos** reads
one more page at a time. This matters when you preserved the dates on earlier imports.
A failed read preserves the previous results. Retry that page or restart to refresh the
comparison. Reaching the end of the active list says nothing about edited or trashed copies.

Expand a possible match to inspect one saved example. **Check full text** compares its
current writing with the file, allowing for the optional source line. Formatting and filing
can still differ. If the example changed, restart the comparison. A different ending can
make the capture worth keeping even when its opening matches another memo.
[Switching examples](../../../../docs/research/product-visits/transfernotes.md)

**Select unmatched** checks the first occurrence of each text on this page unless an earlier
occurrence exists elsewhere in the review, a copy in the group was saved or a saved excerpt
matched. A comparison leaves existing selections alone. Use **Deselect matches** to drop
flagged selections on the displayed page or select entries individually to keep more copies.
A previous import is never overwritten.

**Save page** sends only checked rows visible on this page. The progress report covers the
whole review. Stop leaves unsent rows selected. A save already sent can finish. If its result
is unknown, retry the same save before continuing. The retry acts only on that row.
After a reload or sign-in change, compare again before choosing what to save.

## Reading untrusted sources

The [local reader](memo-import-preview.ts) follows the
[Memos 1.x format](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/docs/design/memos-export-format.md)
for account manifests and same-UID Markdown and metadata pairs. The
[ZIP index](../studio/hosted-import-archive.ts) accepts stored and deflated entries, up to 2,048
names. Only the manifest and memo pairs are read. Attachment paths and external URLs never supply
input. A count mismatch warns about missing entries. An invalid pair can be revisited as Markdown
alone, without a claimed source date.

Choose up to 128 loose files. Text and individual archive records allow 1 MiB each. Text allows
10,000 lines. Total expanded reads and total retained document bytes each have a 16 MiB ceiling.
The [writing codec](../threads/portable-writing.ts) handles ordinary Markdown up to 64 KiB.
Larger Markdown or markup with images, link targets or unsupported structure stays literal with
a warning. Notes JSON must contain validated Text snapshots without mention or link targets.
For each record the reader examines the first 128 source tags, each at most 96 UTF-16 code
units, and keeps the first 12 eligible labels in order. The skipped count includes everything
outside these bounds. The reader accepts UTC source dates and uses millisecond precision for
the optional capture field.

The first missed prior copy can be item 21. [Comparison](memo-import-overlap.ts) indexes
the local plain-text openings once, with and without the optional source line. Each requested
[active page](../../../../services/kernel/src/content/knowledge-contract.md#private-memo-operations)
adds at most 20 lookups plus processing for matching rows. Even if all openings coincide,
only one example per review row survives, preferring an equal capture instant. No account-wide
cache grows with the page count. A separate admitted read checks one requested example with
link resolution off and verifies its IDs before comparing trimmed plain text. Only the result and bounded excerpts
around the first visible difference are retained. The list reflects concurrent changes. A restart replaces the results on success.

Only one ten-row page and one expanded body are mounted. [Saving](memo-import-visit.ts) uses the admitted owner's ordinary private
[create operation](../../../../services/kernel/src/content/knowledge-contract.md#private-memo-operations)
with a 2 MiB canonical limit per memo. Each request has its own key. The exact pending intent,
tag drafts, choices and results live only in the current visit. The
[mounted examples](../stories/content/knowledge/knowledge-memo-import.stories.tsx) cover a
duplicate, an attachment, a second page and a Notes file with an invalid pin, malformed date
and excess tags. The repeat visit covers same-day Memos pairs, a lost first response, an
unavailable comparison and identical openings with different endings.
