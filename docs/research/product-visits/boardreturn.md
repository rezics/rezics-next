# Can the next reader keep editing this exact board?

[Current contract](../../../apps/web/src/threads/subject-boards/README.md#editable-board-files)

A writer reviews September's reading board in Rank. Both editions of Sea
glass sit in Favorites. One note identifies the large print copy. The
unfinished book has a note about page 24 and no placement yet. To continue
elsewhere, the writer needs the actual entries and the opinions attached to
each one. A snapshot of the screen answers a different question.

## Which parts travel?

[TierMaker's instructions](https://tiermaker.com/how-to/#classic-tier-list)
offer an image download and a separate profile save. Its
[Media guide](https://tiermaker.com/how-to/#media) describes a useful
property of an image download. It can include pictures from the user's
device even where the profile cannot save that list. This is a good choice
for preserving the appearance of a finished board. I read the guide without
publishing a list or using an account.

[Excalidraw](https://github.com/excalidraw/excalidraw/blob/65d0ecd9010eb5aaba3e504ca7c5bf851e36489e/README.md)
distinguishes PNG and SVG exports from an editable JSON drawing. In the
[local writer](https://github.com/excalidraw/excalidraw/blob/65d0ecd9010eb5aaba3e504ca7c5bf851e36489e/packages/excalidraw/data/json.ts#L27-L69),
the versioned document contains elements, selected application state and
files still referenced by live elements. The
[save and open operations](https://github.com/excalidraw/excalidraw/blob/65d0ecd9010eb5aaba3e504ca7c5bf851e36489e/packages/excalidraw/data/json.ts#L72-L109)
use the serialized scene and load a selected file through a blob reader.
These are source observations at that [MIT revision](https://github.com/excalidraw/excalidraw/blob/65d0ecd9010eb5aaba3e504ca7c5bf851e36489e/LICENSE).
A self-contained scene is stronger when someone must continue offline with
the same image assets.

Rank can keep placement, style and crop choices. Its Post uploads belong to
another context. An upload reference alone supplies neither the image bytes
nor permission for another author to use the attachment. Keep the originals
separately. A linked Subject can show a different picture on the next visit,
or none. **Download PNG** in a browser when the visible picture matters.

## Why did the same board fail in Desktop?

The old writer suggested `September.rezics-board.json`. It exposed the title
in the file list and missed [Desktop's list of Web exports](../../../apps/desktop/src/export-download.ts).
A tempting workaround is to allow any name with that ending. That would admit
arbitrary titles and leave the privacy problem in place. Renaming a rejected
download inside Save is impossible because the chooser never opens.

[Electron's download API](https://www.electronjs.org/docs/latest/api/download-item/#downloaditemsetsavedialogoptionsoptions)
distinguishes a suggested name in the chooser from a predetermined save path.
Rank suggests `editable.rezics-board.json` for the reviewed copy, including
when its title is blank. [Desktop](../../../apps/desktop/README.md#save-a-web-export)
recognizes this one additional JSON filename. The writer chooses where to
save it and can keep two revisions under different names. Cancellation must
leave the board available for another attempt.

## The misleading case

Call the board **Challenge**. That title used to produce the same suggested
name as an English challenge download, even when the file contained private
notes. Conversely, choosing **Download answer** to get through Desktop
would discard the notes and regenerate occurrence keys. Choosing a blank
template would reset placements as well. With identical titles and no shared
keys, Rank could no longer pair the two editions reliably in an
[earlier-version comparison](rankhistory.md).

Choose [Download editable board](../../products/community/boards.md#keep-an-editable-copy)
from the review. Open the saved file in a new Rank visit. In the September
example both editions must remain in the same tier with their own keys and
notes. Page 24 belongs to the unplaced book. Editing the title now must leave
that arrangement intact. The download contains private text in plain JSON.
It carries no undo history, local save version or publishing permission.
