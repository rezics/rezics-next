# Which crossing did Rivera describe?

[Current contract](../../capabilities/knowledge/research-table.md)

Choose the second *Crossing*. Cite the line about a lighthouse, keep the table
on another computer and open the row after the writer corrects the note.
A useful result can answer two questions. What did the writer say then?
What do they say now?

**Use an exact passage for evidence and a live reference for follow-up.**
Keep each relationship with its research record. Let the notebook decide what
the reader can see on every visit. The [Windows table study](../reading-and-writing/windows-tables.md)
found that REZICS already kept record numbers across view changes. A number
on its own could identify neither the note nor the edition.

## Following a link across applications

I followed **Link to note**, **External URL links** and **Note History** from
Joplin’s public help. The [internal picker](https://joplinapp.org/help/apps/link_to_note/)
inserts a link where the author is writing. The [external command](https://joplinapp.org/help/apps/external_links/)
launches Joplin and opens the note by ID. A desktop callback can even return a
title and URL for the selected note. The documented open command has no revision
operand. [Desktop history](https://joplinapp.org/help/apps/note_history/) lets
the reader choose an earlier version separately.

Follow that restore through Joplin **v3.3.13**, whose
[core library declares AGPL-3.0-or-later](https://github.com/laurent22/joplin/blob/v3.3.13/packages/lib/package.json).
The [revision query](https://github.com/laurent22/joplin/blob/v3.3.13/packages/lib/models/Revision.ts#L211-L213)
orders one item's versions by update time. The
[restore service](https://github.com/laurent22/joplin/blob/v3.3.13/packages/lib/services/RevisionService.ts#L263-L289)
counts backwards from the end, reconstructs a note, drops the ID and saves a
copy in the restore folder. A consequence I infer from that code is that an
instruction to choose “one version back” changes meaning after another save.
The original open command still names the original item. Restoring a copy
cannot repair the reference in the researcher’s table.

## Which side remembers the relationship?

Notion's [relation guide](https://www.notion.com/help/relations-and-rollups)
allows the reader to show additional properties of a related page, limit
a relation to one page and optionally create the reverse property. A researcher
could show the edition beside *Crossing* and reach related books from the note.
The same guide says CSV reimport cannot recreate the relation from exported
URLs. A database with both sides under one authority can make a stronger promise
than a file whose owner might have made another copy yesterday.

That distinction changes the REZICS operation.

1. From **Research table**, edit Rivera’s #2 and start a finding. Open the
   [notebook chooser](../../../apps/web/src/knowledge/table/note-picker.tsx).
   Two *Crossing* placements have different short identifiers. Check their
   actual text before choosing. A writer with the exact private note link
   can bypass directory browsing. Neither route sends the finding to Notes.
2. Choose the seventh passage, then apply the record. Give #14 a live reference
   to the same document. Keep a copy with identifiers and reopen it under
   **Witness accounts**. #14 is outside the filter. The references to this note
   in this file still include it. Opening the file cannot tell whether that note
   is still readable.
3. Suppose the writer changes “extra stop” to “return trip only” and renames
   the note. **Check note** on #2 should show the original line and flag the
   newer title. Selecting the latest text is a new decision. Close the review
   to keep the draft. Check #14 for the correction. If #2's digest or passage
   fails, the corrected text cannot stand in for the missing evidence.

The [local examples](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx)
use synthetic saved versions. They illustrate the difference between changing
a name and changing evidence. The external observations above cover public
manuals and source code. They establish no private account, sync, Windows
installation or production behaviour.

## When to choose a different tool

Move #14 into a separate file on a colleague's computer and revoke their
access to the note. The local count can now miss a citation, and neither side
can retract an identifier already downloaded. If every affected writer must
be found before a correction goes out, use a managed source collection with
reverse lookup, such as [saved revision backlinks](../../capabilities/knowledge/references.md#backlinks-to-a-saved-revision)
within one authorized source notebook. For a team that needs reciprocal
editable columns, prefer a shared relational database and retain the relations
there. Achieving that in REZICS would require a table collection, permission
checks in both directions and continuation over authorized occurrences.
An extra account scan at file open could provide none of those guarantees.
