# Finish the train note after closing the tab

[Current contract](../../products/personal/knowledge.md#finish-a-new-page-later)

The [first page](firstpage.md) has a title and two train memos. The last
task is open. I want to finish it tomorrow, before deciding where it belongs.
The [private editor](../../capabilities/knowledge/objects.md) keeps its working draft only
for this visit. A [changes file](../../../apps/web/src/knowledge/history-recovery.md#keep-unsaved-writing)
needs a saved base revision. Here there is no base.

## Why one file

[Obsidian File recovery](https://obsidian.md/help/plugins/file-recovery)
uses complete local snapshots. A complete copy fits the job. Automatic
retention would outlive this visit. [Joplin export](https://joplinapp.org/help/apps/import_export/)
keeps structured notes and metadata for reimport. We took the narrower
case of one editable page. The author controls when to take a copy and
when to delete it.

[ProseMirror model 1.25.4](https://github.com/ProseMirror/prosemirror-model/blob/1.25.4/src/node.ts#L303-L346)
([MIT](https://github.com/ProseMirror/prosemirror-model/blob/1.25.4/LICENSE))
preserves marks and nested nodes in JSON and checks them against a schema.
The [file reader](../../../apps/web/src/knowledge/first-page-file.ts) uses
the installed REZICS document validator and checks the reference manifest.
Plain text would lose the quote, task state and Reader link. An unencrypted
file exposes its contents to anyone who can open it. The account check
helps avoid importing the wrong file. An editable ID cannot prove ownership.

## Close, reopen and keep writing

In [Write from a memo → First Page](../../../apps/web/src/stories/content/knowledge/knowledge-memo-insert.stories.tsx)
I wrote an opening line, added *The empty platform* and *The return journey*
and approved the link in **Keep draft file**. Chrome downloaded 3,118 bytes.
After a reload, **New private note** opened blank. A copy with a different
account ID revealed no preview. The actual file showed one of two tasks
left. I approved the chapter link, chose **Continue writing**, added Robin’s
answer and checked the remaining task. Only then did I create **Timetable
group**, confirm the destination and save. The readback kept the headings,
quote, emphasis and chapter address.

This was a local Web visit at 390 and 1280 px with synthetic account and
storage responses. The browser file transfer and reload were real. The
file contains no save attempt. Keep an uncertain save open for its own retry.

## Find a second download

Desktop previously had no destination for a draft from the new-page route.
The [Desktop handler](../../../apps/desktop/src/export-page.ts) now accepts the
reviewed JSON on that route. A controlled page used the Web download helper
with the 3,118-byte example above. On Linux, the native chooser saved the
same bytes. In [Products](../../../apps/web/src/products/README.md#open-an-export),
enter `rezics-unfinished-page (2).json`. The [numbered name](fileway.md)
still led to just one choice. Select the copy in the editor and approve
the chapter destination. At both widths I added a sentence above the two
headings. The checklist and the chapter link survived.
