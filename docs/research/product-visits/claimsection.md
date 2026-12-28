# How do I add the second finding to my paper?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#add-a-section-to-an-existing-note)

In the [Research example](../../../apps/web/src/stories/content/knowledge/research.stories.tsx),
an author already has a section defining a flood, a link to the survey protocol and a
managed reference. The second question is whether summer peak flow fell by at least
10%. The answer draws on four readings with different conclusions. The author needs
to keep writing the same argument.

Continuing in a new note puts the question in its title. Even choosing the original
notebook creates a separate page. Pasting text into the paper would leave the new
assessments without the managed links from their paragraphs. The title of the paper
should survive. The second question belongs in a heading.

## What an open Zotero note makes possible

The [Zotero notes guide](https://www.zotero.org/support/notes) distinguishes notes
attached to one library item from independent notes. The [reader guide](https://www.zotero.org/support/pdf_reader)
shows how to open an existing note in the Notes pane. A writer can drag one annotation
into the text, select several and use **Add to Note**, or drag into a separate note
window. By default the inserted material links back to the page and includes a citation.
That gives a writer a way to assemble a paper across readings without starting over.

I followed that command in the public Zotero 7.0.15 source, under
[AGPL-3.0-or-later](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L1-L22).
The [reader](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/reader.js#L1336-L1350)
associates the attachment with each annotation and looks for the active note editor.
Without that destination the operation stops. The [insertion method](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L259-L266)
ensures the note exists, imports images and sends serialized material to the editor.
The [drop handler](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L461-L484)
also checks read-only state and passes the drop position. The
[serializer](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L1421-L1510)
tracks the annotation key, page label and position separately from the parent item URI,
citation locator and displayed text. These are observations from the manual and released
code. I did not run the Zotero client.

## What to carry across

Research knows the public readings and the writer’s decisions. It has no active editor
in another window. Choose one saved owner note in an unshared notebook. Check its
location, version and last visible text. Review the heading, judgments, exact locators
and conclusion together. All active sources in the comparison count, including any
left out of a public download. Only the writer’s text and managed citations join the
draft. Existing links keep their destinations.

The [section composer](../../../apps/web/src/knowledge/research/section.ts) uses the
same paragraphs and source anchors as the new-note path. It adds a heading and checks
the combined body and manifest together. A repeated citation is legitimate. Replaying
a complete section with the same words, order, targets and paragraph attachments
is a duplicate even when the editor allocated fresh IDs.

The extra checks cost another owner read and up to four public reads at confirmation.
That cost matters when a publisher withdraws a result or the author edits the paper
on a second device while the preview is open. Returning to the comparison lets the
author decide again. A successful handoff opens the unsaved paper with a single undo
for this section. Later edits belong to the editor. Saving still requires a fresh
location review and the ordinary conditional revision.

**When to keep separate notes.** Suppose the four readings are a dissenting assessment
for the author’s eyes and the paper is already shared with the field team. An append
could disclose the dissent to every member. Keep it in a new unshared note and bring
only the agreed conclusion to the team. For a writer arranging many PDF excerpts at
precise cursor positions, the open Zotero editor also has a clear advantage. This
operation appends one structured section to the end of a saved note.
