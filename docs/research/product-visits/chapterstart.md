# Starting a chapter with one saved scene

[Current contract](../../../apps/web/src/studio/manuscript-workspace.md#start-a-chapter-from-a-scene)

A writer wants to try telling the second crossing from another character’s perspective.
Both crossings have the same heading. A letter and a list belong to the second one,
and a private note follows it. The existing chapter must remain available for comparison.
Start in the empty destination, choose the source once and review a structured copy.

## What the other tools do

These observations come from manuals and source. They describe documented workflows,
without an account session or desktop installation.

- The [Scrivener 3 Windows manual](https://www.literatureandlatte.com/docs/Scrivener_Manual-Win.pdf#page=335)
  describes splitting the text after the insertion point into a new document, using
  selected text as a title and merging documents. The
  [Mac manual](https://www.literatureandlatte.com/docs/Scrivener_Manual-Mac.pdf#page=386)
  explains that the selected words remain in the text. A title suggestion saves typing.
  A cut at the second heading would also take the next scene and change the original.
- [Obsidian Note composer](https://obsidian.md/help/plugins/note-composer) starts from a
  selection. The command offers an existing destination with append or prepend, or a
  new note. The original selection normally becomes a link. The writer can instead
  embed the note or remove the selection. This makes sense for maintaining a single
  passage referenced from several places. Our writer needs two independent readings.
- In [novelWriter at 9e6c771](https://github.com/saga-soft/novelWriter/blob/9e6c7716ed875fdf4e397d1c21b913dd0974bf1e/LICENSE.md)
  (GPL-3.0), the [split dialog](https://github.com/saga-soft/novelWriter/blob/9e6c7716ed875fdf4e397d1c21b913dd0974bf1e/novelwriter/dialogs/docsplit.py#L92-L122)
  offers heading depths from partition through section and a choice to trash the
  original. The [scan](https://github.com/saga-soft/novelWriter/blob/9e6c7716ed875fdf4e397d1c21b913dd0974bf1e/novelwriter/dialogs/docsplit.py#L225-L266)
  finds headings in lines. The [split operation](https://github.com/saga-soft/novelWriter/blob/9e6c7716ed875fdf4e397d1c21b913dd0974bf1e/novelwriter/core/coretools.py#L185-L211)
  works backwards over split positions with heading levels and labels. The useful
  distinction is position versus name. In Studio the equivalent boundary is a
  top-level document block, which can itself contain a complete list or quotation.

## Decision for Studio

**From file** handles writing on disk. **Find in drafts** takes the writer to the
original. **Reference** already pages through the current Book’s saved chapters
and resolves a specific revision. Its reading view projects plain text including
spoilers. Put the choice on the inventory row so the writer can skip that view.
Offer **From chapter** next to file intake, pointing to the same list so a phone user can
find it without recognising the book icon. Use the selected document tree for the copy. Keep
hidden or unsupported blocks out of search results and previews, and identify the
first block preventing a copy.

Check the chosen version again on application. A new paragraph inserted near the
start could shift every block number while leaving both headings identical.
Require a fresh choice after a revision. This costs another owner and head read
and can interrupt work on a changing chapter. A successful copy is immediately
editable. Saving it separately gives the writer time to remove the repeated
heading or change the voice before deciding where the chapter belongs.

**When the recommendation changes.** A novella author with 40 consecutive
scenes in one imported document wants every scene in reading order, each stored
only once. Repeated manual copies risk gaps and duplicate scenes. Prefer
novelWriter’s batch split on a working copy for that task. Studio’s single-scene
operation has no batch manifest, source rewrite or automatic ordering.

## What the Studio visit showed

In the Web editor with a synthetic Book, the heading search reached both crossings
in a 57-block chapter. The parent was the same. Opening words and positions separated
the noon scene at 46–49 from the dusk scene at 50–54. The latter included the letter
as a subheading, emphasis inside a quote and a two-item list. Selecting the next
section identified the blocked paragraph at 57 without printing its contents.

After a second save changed dusk to dawn under the same heading, the first selection
could no longer be applied. Choosing again exposed the change. On an unchanged
source the writer could undo, edit the list, save a private chapter and still decide
whether to add it to the outline. These observations use fixture responses on desktop
and a narrow touch viewport. They do not measure a live multi-author service.
