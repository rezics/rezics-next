# Can an author move a linked Markdown folder to Notes?

[Current contract](../../products/personal/knowledge.md#bring-a-markdown-folder-into-a-notebook)

**Move a selected set of linked text notes into an unshared notebook. Keep
the source workspace for media, plug-ins, block references and repeat sync.**
A usable move should let a writer follow the second of two identically named
pages, close the editor and find it under the right parent.

## What the other products do

These are public help pages and source files inspected directly. No account
import or hosted conversion was performed.

- [Obsidian internal links](https://help.obsidian.md/links) describes wiki
  and URL-encoded Markdown paths, embeds, heading targets and automatic
  updates when a file is renamed. A display label can differ from the file
  name. Resolve the address before looking at the label.
- The [Obsidian Importer 3.2.0 Notion file importer](https://github.com/obsidianmd/obsidian-importer/blob/fa9444a188459f227b07ec121ad03d26bd6b301a/src/formats/notion.ts)
  ([MIT](https://github.com/obsidianmd/obsidian-importer/blob/fa9444a188459f227b07ec121ad03d26bd6b301a/LICENSE))
  checks ZIP contents, supports excluding branches, indexes names before
  converting pages and accounts separately for attachments and failed files.
  It detects a Markdown export and cancels that conversion. A ZIP alone
  cannot identify the writer's source format. Adopt local inventory and
  exclusions. Leave database conversion and remote attachment intake out.
- [Notion’s import guide](https://www.notion.com/help/import-data-into-notion)
  distinguishes choosing several Markdown files from converting a zipped
  folder into pages. The latter carries hierarchy. It warns of partial
  imports even below its byte ceiling, problems with hidden files and
  uncertain anchor conversion. Offer ZIP on phones without a folder picker,
  show the actual page count including parents and ask for a new
  confirmation at each batch boundary.
- [Joplin’s directory import](https://joplinapp.org/help/apps/import_export/)
  maps directories to nested notebooks. Its [Markdown importer](https://github.com/laurent22/joplin/blob/b976a52a673b1a5820c663558ae8cb6364fefc32/packages/lib/services/interop/InteropService_Importer_Md.ts)
  imports notes before a local file pass. Its [Obsidian importer](https://github.com/laurent22/joplin/blob/b976a52a673b1a5820c663558ae8cb6364fefc32/packages/lib/services/interop/InteropService_Importer_Obsidian.ts)
  ignores configuration and trash folders, builds a case-insensitive suffix
  index and handles wiki targets outside code. See the repository’s
  [AGPL-3.0-or-later terms and exceptions](https://github.com/laurent22/joplin/blob/b976a52a673b1a5820c663558ae8cb6364fefc32/LICENSE).
  Use a path index. Keep one notebook audience and an explicit file set.
  A path in a note cannot authorize another file read.

## The decision in Notes

The [one-page editor](../../../apps/web/src/knowledge/notebook-page-import.tsx)
can format a single draft but drops link destinations from formatted text.
[Backup restore](../../capabilities/knowledge/references.md#restore-authoring-files) can
remap an entire graph atomically. It requires an admitted REZICS backup and
a separate grant. A Markdown folder supplies neither native identities nor a
reason to change that grant.

From the owner outline, choose **Import folder**. Review file paths, open
the original text and check skipped items. The [local reader](../../../apps/web/src/knowledge/folder-source.ts)
takes the chosen directory or a single ZIP, up to 128 files, 32 MiB archived,
1 MiB per note and 4 MiB of Markdown. The wrapper directory is the input
root. Folder names below it become parent documents only for selected notes.
The content stays editable as text, including any sensitive paths. Attachments
are never uploaded. The confirmation shows the new pages and references
before the first write. Without a [transfer record](vaultreturn.md), repeat imports create new pages.

**Worked example.** Select `Start.md`, `North/Index.md` and `South/Index.md`.
Leave `Diary.md` unchecked. Keep the CSV and beacon image locally.
`[[North/Index|old wall]]` and `[pier](South/Index.md)` should open different
notes. From North, `[pier](../South/Index.md)` should reach that same southern
note. Deselect South. Its link remains text and `[[Index]]` remains ambiguous
because both candidates existed in the input. Matching only checked files
would silently redirect a possibly private reference to North.

The [plan](../../../apps/web/src/knowledge/folder-plan.ts) puts targets before
sources. Live references use receipt IDs, with a path label for recognition.
A cycle needs a return edge before its target has an ID. Put that edge on
an explicit **Links** child created last. This avoids a second edit without
the creation command’s unshared condition. Open a saved page and choose
**Read in this notebook** on the reference to check the current target.

**When to keep the original.** If the author needs the exact paragraph under
`[[South/Index#Fog]]` and an embedded chart to verify a tide reading, a
working page link would still fail the task. Neither the fragment nor
the chart becomes a managed target. Stay in the source workspace. For a
REZICS backup with cycles and an admitted restore, prefer that atomic path.

## Work and failure boundaries

For F input files and B source bytes, inventory sorts F paths and examines
bounded lines and links. The review retains text and validated blocks locally.
For at most 128 input files and 64 recognized links per note, the dependency
walk visits each selected page and link once. Each native reference insertion
revalidates its growing body. Cost can therefore reach one body pass per
distinct selected target. A first import needs no scan of existing notebook pages.

One metadata read and one root outline read precede confirmation. The
[writer](../../../apps/web/src/knowledge/folder-transfer.ts) prepares and
sends one command at a time. The Kernel checks unshared status and the
expected structure revision in the write transaction. A lost reply keeps
the same intent and key for retry. A changed structure or audience stops
the batch. Earlier receipts remain valid. Closing the sheet pauses work,
but leaving the visit discards the local plan and retry. For another visit,
keep the [private transfer record](vaultreturn.md) and check the current
destinations before reusing them. There is no automatic rollback.

[Web examples](../../../apps/web/src/stories/content/knowledge/knowledge-folder.stories.tsx)
exercise the owner route against synthetic receipts, including a lost reply
and a shared destination. They establish no native timing or grant coverage.
