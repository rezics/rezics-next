# Can a writer finish a private folder import after losing the tab?

[Current contract](../../products/personal/knowledge.md#bring-a-markdown-folder-into-a-notebook)

**Move linked prose in reviewed batches when the writer can keep the source
and a private transfer record.** The decisive operation is opening the right
Index from a newly arrived note after the original visit has ended. Counting
pages or matching filenames cannot establish that.

## What comes across

I read these public guides and pinned source files. The conclusions about
REZICS are design choices. I did not run an account migration or observe
recovery inside another product.

- [Joplin’s directory import](https://joplinapp.org/help/apps/import_export/)
  starts at a chosen directory and preserves the hierarchy in notebooks and
  subnotebooks. Mirror relative paths within one unshared notebook. Creating a
  new notebook per branch would introduce independent destinations to verify.
- [Notion’s Markdown & CSV export](https://www.notion.com/help/export-your-content)
  can include separate subpages in nested folders or flatten the files. Full
  databases produce CSV, while callouts can include HTML.
  [Importing a ZIP](https://www.notion.com/help/import-data-into-notion)
  can fail partway even below the byte limit. Keep the ZIP intact when the
  operating system cannot extract long paths. In a synthetic export with
  `Log 12ab.md`, `Log 12ab/Wind 34cd.md` and `Kit.csv`, follow the encoded
  relative path from Log, retain both suffixes, and report the CSV as skipped.
  The Log file and the directory are separate. A similar stem offers no proof
  that those two objects share an identity. Flat input stays flat.
- [Craft’s vault importer](https://support.craft.do/en/import-and-export/import/obsidian)
  asks for a Space and optional folder, carries folder structure and links,
  and reports embeds converted to links. Its
  [Notion flow](https://support.craft.do/en/import-and-export/import/notion)
  distinguishes workspace access from selected pages and excludes mirrored
  database views. Keep the destination visible and the selection explicit.
  A local file provides no authority to import other resources. Leave embeds
  literal and avoid collecting service credentials.
- Obsidian Importer [3.2.0](https://github.com/obsidianmd/obsidian-importer/blob/fa9444a188459f227b07ec121ad03d26bd6b301a/manifest.json)
  ([MIT](https://github.com/obsidianmd/obsidian-importer/blob/fa9444a188459f227b07ec121ad03d26bd6b301a/LICENSE))
  [routes Notion HTML by source ID](https://github.com/obsidianmd/obsidian-importer/blob/fa9444a188459f227b07ec121ad03d26bd6b301a/src/formats/notion.ts)
  and detects a Markdown export as the wrong input for that conversion.
  Its [shared writer](https://github.com/obsidianmd/obsidian-importer/blob/fa9444a188459f227b07ec121ad03d26bd6b301a/src/format-importer.ts)
  distinguishes copies, skips, unchanged content, preservation and updates.
  Ordinary Markdown gives us no durable upstream ID. Offer omission or a
  separate copy when the old mapping cannot be confirmed. Never update the
  earlier document from the folder.

## Walk past the interruption

From the [original folder visit](vaultimport.md), choose only
`North/Index.md`. Download the record before creating its parent and note.
Suppose the server saves both but only the parent's reply arrives. Keep an
updated record if possible. The existing retry is exact only inside that
visit. Later, choose the folder again with `South/Index.md`, a new `New.md`
and 35 survey notes. Check the record in the **same** notebook.

The [record](../../../apps/web/src/knowledge/folder-record.ts) carries
relative paths, account, notebook and Subject IDs, page fingerprints and
available receipts. Keep it private even though it contains no note bodies,
credentials or replay keys. The fingerprint covers the
canonical paragraphs with their generated IDs. It can identify a candidate
even if the receipt was lost.
A fingerprint is a comparison aid. Anyone who holds the file can edit it.

The [reader](../../../apps/web/src/knowledge/folder-recovery.ts) starts at
fresh metadata and the current structure. It checks actual parent listings
through their last cursor and rereads private heads inside that notebook.
It checks parents first. A receipt adds placement and revision checks.
Without one, inspect same-title candidates under that parent and require
one matching fingerprint and source. A missing result cannot prove that
the original write failed. A positive trash read differs from an unavailable
address. Keep moves, changed heads, changed files, absent sources and
unconfirmed saves outside automatic reuse. A missing source never requests
deletion. New and unrecorded files remain choices.

Select New and the remaining notes. Check that `[[North/Index]]` points
to the verified earlier destination and that `[[Index]]` stays literal.
The [plan](../../../apps/web/src/knowledge/folder-plan.ts) orders parents
and targets before dependants. Confirm at most 32 creations, including
folders and cycle children. Recheck the record before another batch. A
missing outgoing reference on a verified page can go on a separately
selected Links child. The parent keeps its original content and revision.

**Counterexample.** The writer renamed North to South, edited the saved
page, then removed the North file. Even identical prose in the new path
cannot establish a move. If continuity of that edited page or its backlinks
is essential, use the existing notebook editor and move operation. If the
source is a live database with a chart and mirrored views, retain the
original workspace. A reviewed text copy cannot carry that behavior.

## Cost and limits

The first 33-page selection formerly required manual partitioning and
could recreate the parent. Inventory and link bounds remain those of the
[local reader](../../../apps/web/src/knowledge/folder-source.ts). A record
is limited to 2 MiB, 512 input paths and 512 page claims. Each check reads
metadata and the root, then up to 512 outline windows of 20 rows cached by
parent, one private head per acknowledged address and up to 128 candidate
probes without receipts. A missing acknowledged head can add one lifecycle
read. Before confirmation, reread the verified heads needed by
this batch, including parents and ancestors. Failed or unstable scans cannot
justify reuse. Checking every batch
can reread earlier pages repeatedly. This deliberate cost avoids storing
private content or treating old reads as current.

The writer still prepares one command at a time with the unshared condition
and expected structure revision. There is no atomic snapshot across reads
and writes. A target may be edited later and live references follow it.
Keep the newest record. An earlier file cannot identify subsequent batches
or reconstruct missing keys. The [Web examples](../../../apps/web/src/stories/content/knowledge/knowledge-folder.stories.tsx)
use synthetic notebook responses. They do not measure service latency or
establish native file delivery.
