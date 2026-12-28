# Which Index.md belongs to this note?

[Current contract](../../../browser/docs/notes.md#collect-references)

A surveyor saved two local links named `Index.md` in one Browser workspace.
One is under East and the other under West. While writing about the west
bank, the surveyor needs to attach the right index, check it and later
remove just that reference from the draft.

## What the chooser lost

In the local Browser fixture the two choices both read **Index.md Local
file**. Searching for West gave no result. Choosing the second and then
the first saved two different keys in that order. Back in the editor, both
buttons for removing a reference announced **Detach Index.md**. The keys
were sufficient to open distinct tabs. The labels gave the reader no way
to predict which one would open.

Workspace search already pairs a [saved link with its folder](../../../apps/browser/src/workspace/destinations.ts).
For a note, carry the same clue through the whole decision. Searching in
Notes should also find the surveyor's note by the folder of its reference.

## What to borrow

- [Obsidian's alias guidance](https://obsidian.md/help/aliases) shows a
  suggestion for an alternate name. Choosing it inserts a link with a
  destination and separate display text. That is useful when a reader
  recalls a nickname. Here the two names are exactly alike. Keep the
  saved key separate from the words used to find it, and use the folders
  already assigned by the surveyor.
- In [VS Code 1.100.0, MIT](https://github.com/microsoft/vscode/blob/19e0f9e681ecb8e5c09d8784acaa601316ca4571/LICENSE.txt),
  Quick Open's [resource choice](https://github.com/microsoft/vscode/blob/19e0f9e681ecb8e5c09d8784acaa601316ca4571/src/vs/workbench/contrib/search/browser/anythingQuickAccess.ts#L1005-L1013)
  pairs the ordinary filename with its relative parent when there is no
  custom label. The [accessible name and accept handler](https://github.com/microsoft/vscode/blob/19e0f9e681ecb8e5c09d8784acaa601316ca4571/src/vs/workbench/contrib/search/browser/anythingQuickAccess.ts#L1041-L1069)
  combine the visible clues for speech and pass the actual resource to the
  opening operation. A project path is useful inside an editor with project
  access. Browser only needs a workspace folder. Asking for the device path
  would reveal unrelated information and would fail for a saved site.

These are a manual and a source reading. The visits below used synthetic
Browser records and simulated extension APIs.

## Keep the same choice across filters

Search `West / Index.md`, check the result, then change the filter to
collect another link. **Show selected** brings the checked links together.
Return to the results to adjust the choice. **Add** changes the open draft.
Saving records the ordered keys. The folder trail wraps through the last
segment on a narrow screen and identifies the open and detach controls.
Canceling detachment returns to the original control. Confirming it leaves
the saved link in the workspace.

A counterexample changes the design. Two links called `Count.csv` can
both live in East. Even the complete folder trail fails. Two sites can
also share all visible address text but differ in a private query. Compare
the [visible facts](../../../apps/browser/src/workspace/note-references.ts)
across the note's workspace before excluding attached links. Only ties
need a short key. In the fixture the keys even had matching first and last
characters. The distinguishing middle characters survived a reordered list
and a second visit to attach the other file. An ordinal within the current
results would have called each one the first choice.

A short key distinguishes records, but cannot tell a new reader what either
file contains. If that distinction matters, name the links or organize them
under different folders before attaching. The picker does not inspect files,
fetch sites or search private address fields.

## When the choice changes

In the fixture another edit removed the east link and renamed the west
folder while a third link was checked. The picker identified both affected
choices. Unchecking them kept the third selection and the unsaved writing.
Searching again found the new west trail. Renaming a link during detachment
also stopped the pending action. A replacement with the old name and a new
key left a missing reference that the surveyor could detach explicitly.

After saving, the reference follows the current saved link. It does not
preserve a historical copy of the folder, address or content. The local
visit verified the requested tab identifier only. The destination retains
its own access checks.
