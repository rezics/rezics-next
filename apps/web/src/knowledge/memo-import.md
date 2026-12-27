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

[Review](memo-import.tsx) starts with nothing selected. Matching text across the files is flagged
even when the names or formatting differ. **Compare with recent memos** optionally reads one page
of up to 20 private excerpts. Matching a prefix can give a false positive and older entries can
be missed. **Select unique** on a page skips later duplicates and matching excerpts. Select any
of these individually to keep another copy. A previous import is never overwritten.

**Save page** sends only the checked rows on this page. Check the results beside each item and
move to the next page for item 11. Stop leaves unsent rows selected. An in-flight save can still
finish. If the result is unknown, keep this visit open and retry the same save. The retry acts
only on that row. After a reload or sign-in change, check recent memos before choosing files again.

## Reading untrusted sources

The [local reader](memo-import-preview.ts) follows the
[Memos 1.x format](https://github.com/usememos/memos/blob/main/docs/design/memos-export-format.md)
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

A single pass indexes trimmed text for duplicate review. Only one ten-row page and one expanded
body are mounted. [Saving](memo-import-visit.ts) uses the admitted owner's ordinary private
[create operation](../../../../services/kernel/src/content/knowledge-contract.md#private-memo-operations)
with a 2 MiB canonical limit per memo. Each request has its own key. The exact pending intent,
tag drafts, choices and results live only in the current visit. The
[mounted examples](../stories/content/knowledge/knowledge-memo-import.stories.tsx) cover a
duplicate, an attachment, a second page and a Notes file with an invalid pin, malformed date
and excess tags. The first save loses its response.
