# Move dusk before dawn in a working chapter

[Current contract](../../../apps/web/src/studio/manuscript-workspace.md#arrange-scenes-in-a-chapter)

Mira boards an empty boat at dawn. At dusk she recognises the ferryman. The
novelist wants to open with the recognition and let the earlier trip explain it.
Both scenes are titled “The crossing” and each has a subsection called “Tickets”.
The second includes a quotation headed “A warning” and a list. The last line of
the book must stay at the end.

## Where the writer gets stuck

I added a sentence to an open chapter in Studio and opened **Outline and
statistics**. I could set a word target and jump to a heading. To move the
scene I would have had to select the whole passage by hand. Moving only the
heading would leave the tickets behind. On a phone the end of a passage can
be several screens away.

[Insert scene](scenereturn.md) can recover a section of an earlier save. It
would create fresh blocks and miss the latest sentence. Reordering the Book's
table of contents changes where the chapter appears. This edit belongs to
the open chapter, including the author's unsaved changes and undo history.

## What the writing tools do

Microsoft's [Navigation pane for Word on Windows](https://support.microsoft.com/en-us/office/use-the-navigation-pane-in-word-394787be-bca7-459b-894e-3f8511515e55)
separates clicking a heading to navigate from dragging it to move the associated
part. The pane excludes headings in several containers, including tables. Its
guidance warns that protected regions can restrict movement. In Studio the
quoted heading can be useful for navigation while the quotation remains one
unit when a surrounding scene moves.

[LibreOffice Writer's Navigator](https://help.libreoffice.org/latest/en-US/text/swriter/guide/arrange_chapters.html)
offers up and down commands as well as dragging. Its 26.8 guide advises
showing all levels first. A modifier allows the heading to move without
subordinate text. In the [Writer 25.2.0.3 source](https://github.com/LibreOffice/core/blob/libreoffice-25.2.0.3/sw/source/uibase/utlui/content.cxx)
the outline move makes hidden outline content temporarily available and starts
an undo action for the move. The file carries MPL 2.0 terms and identifies
incorporated Apache 2.0 work. I read these public guides and source separately.
The hands-on visits used Studio's routed Web editor with synthetic data.

The more useful choice for an author here is one reversible operation with a
named destination. A large touch target for moving the complete passage avoids
holding a drag while scrolling. Choosing a heading alone remains a navigation
action. A text selection inside the passage should still cover the same words
in the same direction.

## Which crossing?

The [Notes section picker](pagecraft.md) already reads the editor's live heading
ranges. Studio supplies it to the author's working chapter alongside the existing
word target. Opening it reads no revision or other document. Search spans the
current chapter and displays twenty matches per page. Numbering identifies a
location in this particular review. The editor moves the original nodes and
keeps their identities.

In the [chapter example](../../../apps/web/src/stories/content/studio/studio-scene-fixture.ts),
compare blocks 2–5 and 6–11 by their opening words. The concealed text in the
second paragraph contributes no revealing excerpt. Search for block 8 to edit
the second “Tickets”. To move the whole scene instead, select text backwards
inside that passage and choose the move button for 6–11. Pick the dawn scene
as the destination. The paragraph link, quotation and list should travel with
the dusk scene. Undo once, redo and inspect the ending. Saving the draft still
leaves the prior chapter version in the Book.

## When moving the heading would change the story

Imagine a reader chooses to keep the tickets in the dawn scene and a later
passage uses that choice. Moving the later passage first can change the story
even if every identifier survives. The ordinary outline remains available to
navigate this chapter. Review reader choices and their consequences together
before rewriting. Similarly, the two “Tickets” headings have different parents.
A command to promote a subsection or move it into another scene would need a
separate decision about the resulting hierarchy.
