# Can a novelist check chapter 3 without leaving chapter 19?

[Current contract](../../../apps/web/src/studio/manuscript-contract.md#read-a-second-chapter)

**Choose Studio when the question is what one saved chapter said.** Keep the sentence in
progress under the writer’s hand. A separate editor makes sense when the earlier chapter
also needs work. A note about a scene and the words the author actually saved can disagree.

## What stays open

These are observations from public instructions and source. I did not use a signed-in
competitor workspace or run a desktop application.

- Literature & Latte’s [split editor guide](https://www.literatureandlatte.com/blog/see-more-of-your-project-splitting-the-scrivener-editor)
  shows a horizontal or vertical split. Choose a document from the Binder for one pane.
  Each pane has its own history and editing controls. The
  [Mac manual’s Lock in Place command](https://www.literatureandlatte.com/docs/Scrivener_Manual-Mac.pdf#page=751)
  can send navigation to the other pane. That distinction matters more than the divider.
  Selecting the third chapter should leave chapter 19 alone.
- Scrivener’s [Quick Reference windows](https://www.literatureandlatte.com/blog/use-quick-reference-windows-to-view-multiple-parts-of-scrivener-projects)
  can show character sheets or project documents while the editor stays put.
  The [Windows manual, §12.6](https://www.literatureandlatte.com/docs/Scrivener_Manual-Win.pdf#page=263)
  describes multiple windows with editing and media support. A phone writer looking up
  one line should have one obvious way back to the sentence. I would leave multiple
  independent windows and save decisions to a desktop workspace.
- [Reedsy Studio’s FAQ](https://reedsy.com/studio/resources/book-writing-software-faq/)
  describes pinning a Boards card beside the manuscript on the Outline plan. The writer
  can edit that card there. This fits an evolving character profile. The FAQ does not
  establish that the card follows an exact manuscript revision. Asking the writer to
  copy each change of costume into a second record would create another source to check.
- The [novelWriter 2.4.1 guide](https://novelwriter.io/_downloads/168ff01729a0e2642ebf277b1dc3dadc/novelWriter-2.4.pdf#page=40)
  describes opening a document in the viewer, refreshing it and going back through
  previous views. In the later v2.7 source, [loadText and reloadText](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/docviewer.py#L211-L281)
  rebuild the preview and restore scroll on a same-document refresh.
  [Viewer history](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/docviewer.py#L529-L586)
  tracks document handles and scroll positions. The [file header](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/docviewer.py#L12-L25)
  specifies GPL-3.0-or-later. I took the explicit refresh decision. A scroll offset
  alone could return a hosted author to a different line after a new save.

## Follow a disputed detail

In the [Studio example](../../../apps/web/src/stories/content/studio/studio-manuscript-fixture.ts),
start a sentence in *Night 19*. **Reference** opens another chapter without using the
chapter switcher. Two entries called *The crossing* have the same timestamp. Check the
document reference and the prose. One has a bus, the other a crowd on the opposite bank.
Changing the reference leaves the writer’s unsaved sentence and undo history in place.

A page of recently updated drafts can end before the desired chapter. Continue to
*Night 1* and search for “bell”. The thirteenth occurrence changes what brings Mara
home. A first-hit excerpt would miss it. Read the surrounding lines, then choose
**Write**. On a phone the author can move back up to the same match using **Reference**.
Closing it returns to the draft. Only the writer decides what to type and save.

Now another session changes *Night 3* from a crossing to a lighthouse. **Check again**
asks for the same revision. If still available it can show the crossing with a notice
that another save exists. Open **Versions** and choose the lighthouse by revision.
A failed read clears the passage. Retry the exact choice or change chapters. This is a
local fixture scenario with an intervening save and simulated failures. It establishes
the interface behavior, without measuring a live service or proving simultaneous access.

## When the answer changes

Suppose the published third chapter says *brass*, a later private revision says *copper*
and a translation uses the same title. A sequel must agree with what a particular
audience read. The most recent private save could produce exactly the wrong answer.
Check the [released Book and its membership](../../products/creation/publishing.md)
before writing that line. For parallel corrections to both manuscripts, keep a split
editor with two independent edit histories. For an unknown chapter use Studio’s
[Find in drafts](../../../apps/web/src/studio/manuscript-contract.md#find-a-passage-in-saved-chapters)
from the list. An explicit one-chapter lookup should never start that broader scan.
