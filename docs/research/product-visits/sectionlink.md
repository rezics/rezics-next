# Keep one ferry timetable

[Current contract](../../capabilities/knowledge/objects.md#keep-a-heading-and-a-live-reference)

A survey has two headings named *Crossing*. The first records a bridge
closure. The second contains sailing days and a *Timing* subheading.
A writer files the second section under *Ferry timetable*. Which page
should a colleague update before the next trip?

## What readers expect after a split

On 28 December 2026 I read first-party guides and inspected public source.
These comparisons concern interaction and identity. I did not access
private accounts or run third-party plug-ins.

- [Obsidian Note composer](https://help.obsidian.md/Plugins/Note+composer)
  starts with a selection. Enter appends to a destination, Shift+Enter
  prepends and Ctrl+Enter creates a note. The default replacement links
  to it. The writer can also choose an embed or no replacement. Reuse
  the immediate link decision. Here the destination is always a new
  child and replacement needs its own review.
- [Craft grouping](https://support.craft.do/en/introduction/documents#grouping-blocks-into-pages)
  turns selected blocks into a nested page with Group or Cmd+G. The
  enclosing block gives readers a way back into that part of the
  document. Keep the original heading in the outline for the same
  reason. Our child has independent block IDs and revision history.
- In [Note Refactor (MIT)](https://github.com/lynchjames/note-refactor-obsidian/blob/7505c0a1e8aca24a8a0390a1b93770744206ff60/LICENSE),
  [the editor operations](https://github.com/lynchjames/note-refactor-obsidian/blob/7505c0a1e8aca24a8a0390a1b93770744206ff60/src/doc.ts#L19-L43)
  replace a selection directly. The heading operation reads the editor
  value and replaces the original string. Two identical passages can
  match the same string. Retain the block identity, exact interval and
  admitted revision through confirmation.

## The missing decision

In the original Web flow I placed the caret on *Ferry runs on Sundays.*,
copied blocks 4–7, named the child and chose **Add reference to draft**.
The second heading gained the right marker. After **Save revision**,
*First sailing at six.* still appeared in the original. Updating the
child to eight would leave conflicting instructions. A writer who wants
to preserve the earlier account should still be able to choose that flow.

## Choosing one maintained destination

In the English Web example I used keyboard controls at 1280 px and
touch on a 390 px viewport. Local examples simulate private operations
and concurrency. No live notebook, server or sharing change was involved.

1. In *River survey*, put the caret in the second *Crossing*. Use
   **Copy to new page**, verify the heading, days, *Timing* and first
   sailing, then **Create child page**. Check the child ID on the receipt.
2. Choose **Keep heading and link only**. The dialog lists the three
   departing blocks (5–7) and retained heading (4). I cancelled back
   to the receipt and saw both options again.
3. **Replace in draft** focuses the second *Crossing*. The bridge closure
   stays under the first, and *Departure* follows the live reference.
   **Undo** brought back the three blocks with their original IDs.
   **Child page created** reopened the same receipt without another write.
4. I applied the edit again, chose **Save revision**, followed the first reference and
   chose **Read in this notebook**. I saw the four-block timetable.
   **Open current note** pointed to the document ID on the receipt.

In the changed child example, confirmation refused the proposal. Following
the receipt showed *First sailing now at eight.* A missing child yielded
the normal unavailable reading. A newer survey stopped confirmation as
well. A reference elsewhere in the survey anchored to the sailing line
also blocked removal. A stale proposal must never detach that reference.

## Cost and recovery

No lookup by title, descendant walk or implicit sharing is needed. The
private editor compares two bounded documents at each decision and
validates the remaining reference manifest. The staged edit stays in
preview until the writer undoes or saves it. Exporting it as a loose
draft would lose the child receipt. If the child changes before Save,
Undo still returns to the original. A simultaneous parent save is
guarded by the expected revision. A later change to the child can
still land after the last read because these saves are independent.

If a save reply goes missing, the exact parent command remains available
in the open visit. A retry that could still write checks the child again.
A superseded parent can only acknowledge an earlier write or reject the
request. The child remains separately addressable even when the parent
edit fails. Choose a regular link when the local wording should survive,
for example when the survey records the actual departure on the day.
