# Did my reading order change since last month?

[Current contract](../../../apps/web/src/threads/subject-boards/README.md#comparing-saved-copies)

Use a named Rank copy when the reader made one in this browser. Compare it
with the board on screen before deciding what to move. If the reader updated
their only save in place, ask for an earlier editable download. Rank cannot
recover a month of revisions from the current save.

## Where to start

In the local Web visit I saved **Harbour · May** and **Harbour · May II**.
Both rows showed the same first three names. On desktop even the times agreed
to the second. I changed the title again and added another entry without
saving. Choosing the older title brought up a decision to discard my edits.
Staying kept them, but the earlier-version action in Challenge expected a
file. A saved row and a file could hold the same board with different ways
to reach it.

[LibreOffice Versions](https://help.libreoffice.org/latest/en-US/text/shared/01/01190000.html)
documents opening a version read-only, seeing its comment, comparing or deleting
it as separate choices. The versions belong to the document. Its help warns
that **Save As** leaves that history behind. Rank has independent device saves.
Putting **Compare** beside a title works here, but presenting every save as
part of one document's history would overstate the relationship.

[VS Code's local history guide](https://code.visualstudio.com/updates/v1_66#_local-history)
distinguishes comparisons with the local file and the previous entry, and
lists restore separately. I inspected [VS Code 1.100.0](https://github.com/microsoft/vscode/tree/1.100.0)
([MIT](https://github.com/microsoft/vscode/blob/1.100.0/LICENSE.txt)).
Its [compare command](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/workbench/contrib/localHistory/browser/localHistoryCommands.ts#L52-L71)
resolves the selection and opens a difference view with the working resource.
[Resolution](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/workbench/contrib/localHistory/browser/localHistoryCommands.ts#L657-L674)
looks up the resource's entries and matches an entry ID to the selected handle.
[Restore](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/workbench/contrib/localHistory/browser/localHistoryCommands.ts#L261-L284)
has its own confirmation and write path. These are manual and source readings.
I did not run either editor or assume their behavior during a concurrent save.

## Which copy, and which Finch?

In the [local reading list](../../../apps/web/src/stories/community/authoring/rank-snapshot.stories.tsx),
the first edition of Finch shares the top tier with Old Pier. Move the revised
edition into that tie and move the first edition down. A name-based comparison
can show Finch above Finch in both months and miss the reversal. Check the
two occurrences against the [version comparison](rankhistory.md), including
the reader's current notes. If one edition was removed and a fresh entry added
under its name, the two entries belong on separate sides. A changed label also
breaks the match.

In my comparison, the first copy and the working list had four placed entries
in common. Of their six pairs, three kept their order. The two editions reversed
and each changed its tie with Old Pier. The working list had Canoe and an
unplaced Evening. The save had an unplaced Inlet. Those three appeared on
one side each and contributed no pairs. Comparing the second copy instead
gave five shared placements, nine agreements and one shared tie. The same
working list produced both results. Moving the revised edition down reduced
its disputed pairs from two to one. Undo brought back both disputes.

The [snapshot review](../../../apps/web/src/threads/subject-boards/rank-snapshot.tsx)
shows the selected placements before confirmation. Another tab can update that
very save between selection and comparison. Rank checks its version again. A
newer row, even one with an identical title, requires another review. After
confirmation the comparison stays fixed so that a later save cannot change
the baseline during a correction. To see a newer save, choose again.

A second device changes the recommendation. Without access to that browser’s
storage, use [an editable file](boardreturn.md) with retained occurrence keys.
An independently created answer requires the [friend comparison](rankchallenge.md).
Neither a filename nor shared labels establish that two entries are the same copy.
