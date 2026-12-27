# Can an author take one correction from a returned chapter?

[Current contract](../../../apps/web/src/studio/manuscript-contract.md#review-a-returned-chapter)

An editor sends back *Missing passengers*. They changed how many times the purser
checked the list, corrected a map and gave the boy a blue coat. The author has
already rewritten the purser’s entrance. The map should stay as written. **Use
Studio for the coat correction if the editor started from a chapter review copy.**
The author can keep writing while the copy is away, but a new saved revision
ends this comparison. Use Word or Writer if the editor already returned a
formatted document.

## What the comparison tools actually compare

I read public help for Word, Writer and Meld, the Windows Scrivener manual and
the tagged Meld implementation. The desktop applications were not run.
The following are documented operations and source observations.

- **Scrivener 3 for Windows.** [Synchronised Folders, §14.3](https://www.literatureandlatte.com/docs/Scrivener_Manual-Win.pdf#page=311)
  can restrict the draft to a collection and take snapshots before importing
  changes. The numbered prefix is for ordering. The [bracketed suffix](https://www.literatureandlatte.com/docs/Scrivener_Manual-Win.pdf#page=313)
  links a file to a binder item. Changing the filename can change the title.
  File modification time helps decide which side changed. The
  [format settings](https://www.literatureandlatte.com/docs/Scrivener_Manual-Win.pdf#page=312)
  warn that editing plain text can lose formatting in changed paragraphs.
  RTF retains more. This is a separate workflow from compiling a reading copy.
- **Word for Windows.** In [Review → Compare](https://support.microsoft.com/en-gb/word/compare-document-differences-using-the-legal-blackline-option),
  select original and revised files, choose the kinds of changes and word or
  character granularity. The default result is a third document with revision
  marks. Saving over a source is a different destination choice. Microsoft
  directs multi-reviewer work to Combine.
- **LibreOffice Writer.** [Comparing Versions](https://help.libreoffice.org/latest/en-US/text/shared/guide/redlining_doccompare.html)
  starts with the returned document open. Select the older original, accept or
  reject differences in the newer document and choose a new name when saving.
  Reversing the inputs reverses the meaning of an insertion. This works even
  when the reviewer did not enable tracking.
- **Meld.** [Dealing with changes](https://meldmerge.org/help/file-changes.html)
  treats corresponding groups of lines as navigable changes. Replace, insert
  and delete have distinct effects. In
  [3.22.2 filediff.py](https://gitlab.gnome.org/GNOME/meld/-/blob/3.22.2/meld/filediff.py)
  (GPL-2.0-or-later), `replace_chunk` reads one source range, groups deletion
  and insertion in the destination as a user action and marks the result.
  [Saving a file](https://meldmerge.org/help/file-mode.html) remains separate.
  Only the behavior informed this design.

## Which copy goes back where?

Studio’s [manuscript export](draftdesk.md) assembles a saved opening, outline
placements, optional translated versions and source notes. It may contain
chapter 5 called *The night watch* and omit an unfinished chapter 13 with the
same heading. A later private draft of chapter 5 can differ from the version
placed in the outline. Picking a document by heading or diffing the assembled
text against the latest draft can undo a correction the editor never saw.

Instead, open one document through **Chapter drafts**. The author chooses the
destination before opening a file. The chapter review copy identifies one saved
source and numbers the paragraphs. Only that chapter leaves Studio. The
reviewer can rename the file. Keep the first line, title and paragraph numbers.
Studio uses the open document to verify the source, never to find another
chapter on the reviewer's instructions.

On return, compare the saved and proposed paragraphs, then check the separate
working draft. If the author inserted a paragraph at the top, the old seventh
paragraph can still be found by its block ID. A changed or missing local block
is protected. A new paragraph number in the returned file has no such identity.
Reject that file and let the reviewer correct it. Selection starts empty.
Apply only the coat correction, inspect the working draft and undo or save.
The outline, excluded chapter and publication remain separate decisions.

## When to switch tools

Suppose the editor split paragraph 7 in two and italicized a foreign word, then
the author saved chapter 5 on another device. Neither the document version nor
the paragraph correspondence holds. A numbered text file cannot carry the
formatting decision. Compare the two complete rich files in Word or Writer,
review the local draft in Studio and make the agreed edits there. A writer
who routinely moves a whole collection between editors should also consider
Scrivener’s folder workflow. Studio has no watched directory, attributed
revision stream or unattended merge.

The [local example](../../../apps/web/src/stories/content/studio/studio-manuscript-export.stories.tsx)
uses a synthetic private book. It separates paragraph choice, draft save and
outline placement. It cannot establish desktop interoperability with tracked
changes or real concurrent accounts.
