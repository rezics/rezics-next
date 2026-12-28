# Keep writing while a private note saves

[Current contract](../../../apps/web/src/knowledge/writing.md#preview-and-save-a-working-draft)

In River survey, a writer adds “Wait for the lantern.” under the first
Crossing and then learns the tide time. The first save can still be on its
way when they type “Tide at dawn.” They need to know which sentence is safe
to leave behind.

## Comparison

[Notion’s version history](https://www.notion.com/help/duplicate-delete-and-restore-content)
lets a writer revisit changes and deliberately restore an earlier version.
Its [offline guide](https://www.notion.com/help/use-pages-offline) explains
the limits of reconciling simultaneous changes. Keep ordinary writing
continuous and make recovery a separate choice. Here, a changed saved
version calls for comparison. There is no offline copy or automatic merge.

[Joplin’s desktop editor](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/app-desktop/gui/NoteEditor/NoteEditor.tsx#L116-L130)
coordinates pending saves when switching notes. Its
[save callbacks](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/app-desktop/gui/NoteEditor/utils/useScheduleSaveCallbacks.ts#L30-L56)
check for reloads and serialize work. Use the existing revision command and
navigation decision here. A second sentence must wait for the version
returned by the first save. A lost response needs the original command
again, even if the writer has since changed the text.

## Writing visit

The [River survey stories](../../../apps/web/src/stories/content/knowledge/knowledge-private.stories.tsx)
use the private editor and an in-memory notebook with a delayed reply.
Previously the first sentence stayed unsaved after a pause. In **Write
Continuously**, the selected period at the end of the second sentence
stayed selected through confirmation. Undo removed that sentence alone. Redo restored it.
Pausing Autosave allowed a further change under the other Crossing to wait
for Save now. Returning through the notebook reopened both passages.
Using the save shortcut and leaving during the request showed a decision
until the receipt arrived. The notebook then opened automatically.
**Retry While Writing** lost the first reply. Retrying the frozen save and
then saving the newer draft preserved both sentences on return.

These visits cover the editor and its command boundary. They make no claim
about production latency or recovery after closing the tab.
