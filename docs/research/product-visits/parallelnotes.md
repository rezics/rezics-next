# Two edits to the ferry rota

[Current contract](../../capabilities/knowledge/access.md#private-notebook-collaboration-pilot)

**Use Notes for occasional collisions between writers editing existing paragraphs.**
When people regularly restructure the same page together, use a live collaborative
editor. A review after a failed save cannot tell a colleague that you are typing.

## The paragraph nobody meant to replace

A writer changes the title. While the page is open, a colleague revises the second
paragraph. The [private editor](../../../apps/web/src/knowledge/private-page.tsx)
rejects the stale save with HTTP 412, keeps the local draft and requires a fresh
read. In the earlier Web visit I chose **Keep editing my draft**. Save became
available with the old second paragraph still in the editor. The warning was
accurate, but keeping one title required manually repairing the rest of the note.

The owner's [paragraph recovery](revisiondesk.md) starts from two saved versions.
Here one version has never been saved. A co-editor can compare the exact pair of
saves during review and has no history browser or owner recovery file.

## What to borrow

I read the public guides and tagged implementation below. I did not use a signed-in
workspace or run the other editors.

* [Notion version history](https://www.notion.com/help/duplicate-delete-and-restore-content)
  lets an editor inspect grouped versions, copy chosen material back to the current
  page or restore a version. Its highlights can miss changes. On mobile a writer
  can inspect a version and take selected content. Keep that small choice on a
  phone, with the saved and local wording stacked. A saved snapshot alone cannot
  recover the pending title.
* [VS Code’s merge editor](https://code.visualstudio.com/docs/sourcecontrol/merge-conflicts)
  separates Current, Incoming and Result, offers the common base and tracks unresolved
  conflicts. The user can edit the result before completing the merge and staging
  the file. The [1.100.0 merge model](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/workbench/contrib/mergeEditor/browser/model/mergeEditorModel.ts)
  ([MIT](https://github.com/microsoft/vscode/blob/1.100.0/LICENSE.txt)) examines
  changed ranges against their base. A one-sided edit or equal edits can be handled
  directly. Different changes on both sides need attention. In Notes the current
  save supplies the starting result. Show the common wording at each dispute and
  require a deliberate choice to replace saved text. Return to an editable draft.

## From collision to the next save

In the [Web example](../../../apps/web/src/stories/content/knowledge/parallel-writing-fixture.ts)
both piers say “Call the harbour office.” Add “Bring the key.” at the north pier.
Change the title and add “Ask for Sam.” to the first office instruction. Another
writer changes the title, inserts a tide check at the top and replaces that same
instruction with “Radio the north supervisor.”

1. After the rejected save, reread and **Choose edits to keep**. The key starts
   checked. The disputed title and instruction start unchecked. Choose the local
   title and leave the radio call alone.
2. **Use in draft** opens Preview. Check the tide, key, radio and unchanged south
   office instruction. **Undo choices** brings back the original wording. Repeat
   the review, then **Save revision** and check the private readback.
3. Try again with both writers choosing the same title. Only the disputed
   instruction needs a decision. Choosing the local sentence changes block
   three, even though it started second and the south sentence looked identical.

The [review](../../../apps/web/src/knowledge/parallel-review.tsx) shows four changes
at a time. It indexes stable IDs across the full note. Replaying every local edit
on the base must reconstruct the canonical draft and title. A selection costs one
comparison of the exact saved pair and one current read before application. A new
revision restarts review. Ordinary Save still checks the expected revision.

I used the mounted Web editor with synthetic operations on phone and desktop.
A simulated third save changed the title to “Storm closure” and required a fresh
choice. A temporary comparison failure kept the selection. Lost access closed
the editor. These observations cover the interface and simulated readback only.
They establish no live concurrency or release eligibility.

## When the answer changes

Delete the north instruction and recreate its words at the south pier. Neither
matching words nor the old position identifies a safe destination. The
[recovery guide](../../../apps/web/src/knowledge/history-recovery.md#when-another-writer-saves-first)
explains why even one unsupported local change blocks selective replacement.
When the task is to move rich material across a reorganized page, Notion’s
manual block selection is more useful. It lets a person choose a new destination.
