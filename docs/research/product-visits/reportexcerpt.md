# Which high tide belongs in the reading report?

[Current contract](../../capabilities/library/passage-notebook.md#reading-report)

A reader has seven entries in a report. Her 1,200-unit note on **The clock**
mentions high tide twice. The first observation names a friend. The later
one explains why the clock no longer matters. She wants to use only that
sentence, then try a different interpretation of the same paragraph.

## What travels with an observation?

[Zotero’s PDF reader](https://www.zotero.org/support/pdf_reader#adding_annotations_to_notes)
offers both a note assembled from all annotations and an action on selected
annotations. A writer working in an open note can drag one across. With the
default citation, [Show on Page](https://www.zotero.org/support/pdf_reader#working_with_annotations_in_notes)
helps the writer check the original context. The [default highlight
template](https://www.zotero.org/support/note_templates#annotations)
combines the quoted text, citation and comment. A template can separate
those fields. Even a template that keeps only the comment would still take
the friend’s name along. The writer needs to choose words within a field.

The [KOReader guide, sections 6.2 and 6.3](https://koreader.rocks/user_guide/)
describes separate display choices for highlights and notes and a choice
of local files or online destinations. Its [Markdown template at v2025.10](https://github.com/koreader/koreader/blob/v2025.10/plugins/exporter.koplugin/template/md.lua#L36-L60)
([AGPL v3](https://github.com/koreader/koreader/blob/v2025.10/COPYING))
writes chapter and page information, highlight text, an optional personal
note and an optional link back into the book. A reader collecting quotations
for a private archive could reasonably want that whole record. The report
has a narrower purpose. It can identify the approved paragraph without
reproducing the book or bundling everything written beside it.

These comparisons use published instructions and source inspection.
The following observations come from the Web Library with synthetic data.

## A selection has two positions

In Account bookmarks, a saved pair could already contribute an unchecked
observation. **Add to report** at a single bookmark opened a blank comment.
That is useful when the reader wants to write something new. A separate
[excerpt action](../../../apps/web/src/library/continue/passage-notes-view.tsx)
belongs near the saved status. On a narrow phone, the end of a long note
and its editing controls can be several screens away.

The first position is inside the reader’s words. A tap selects a sentence.
Keyboard or pointer selection can cross a sentence boundary or avoid a name
within a sentence. A browser can misread an abbreviation. Review the actual
words and their offsets before adding them. The second observation occupied
units 1,118–1,158. Even when two whole sentences are identical, searching
for the first match would show the wrong range. A selection one unit over
the limit needs another decision from the writer. Taking the first 240
could keep a name and drop the conclusion.

The other position is in the publication. Keep the bookmark, original
edition, body and block together. Checking that paragraph three still opens
would miss a bookmark moved to paragraph two. Adding the excerpt costs
one fresh [position check](../../../apps/web/src/library/continue/passage-notes.ts)
and one local read after it. An edit in another tab can change the version
even if the writer restores the same words. In that case retire the old
selection and let the reader reopen the note.

Entry eight starts unchecked. Its paragraph reference can already appear
in the file while the chosen words remain absent. Check the comment, amend
it, remove it and restore it. Add the closing sentence as entry nine.
Each comment can now be included independently. The note still holds both
observations. For a reader moving the whole editable note to another
browser, [passage note transfer](passagefile.md) remains the useful route.
