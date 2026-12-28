# Can a writer move one chapter out of a long file?

[Current contract](../../../apps/web/src/studio/manuscript-workspace.md#start-from-a-file)

**Use Studio when a writer wants to review one passage before saving an opening or a
chapter.** Keep a local master for the rest of the book. A manuscript can contain a
cover letter, two chapters with the same name, a code example that looks like a third
and a private note below the last paragraph. Knowing how many chapters a tool found
does little to establish what the writer will send.

## Three different decisions about where to split

I read public instructions and inspected the named open-source revision. I did not
upload files, sign in, run those programs or measure their conversion fidelity.

- [Scrivener’s Binder guide](https://www.literatureandlatte.com/blog/merge-and-split-files-in-the-scrivener-binder)
  offers Import and Split by outline or a marker in the text. The
  [Mac manual, section 9.1](https://www.literatureandlatte.com/docs/Scrivener_Manual-Mac.pdf#page=200)
  describes removing heading lines on an outline split and recognizing a separator
  at the beginning of a line. The writer can work with the resulting Binder items
  independently. That is a good fit for restructuring a book. A separator can also
  be prose. Studio lets the writer inspect the boundary first and move a simple
  heading to an empty title only by choice.
- [Reedsy Studio](https://reedsy.com/faq/studio-app/about-reedsy-studio/find-studio-app)
  makes importing a document a peer to starting an empty book on the Bookshelf.
  Its guide lists DOCX and ODT up to 50 MB. Its
  [ebook walkthrough](https://reedsy.com/blog/guide/ebook/how-to-make-an-ebook/)
  suggests numbered chapter names or heading styles for automatic division, and
  pasting one chapter at a time as an alternative. Someone holding a Word manuscript
  with styled chapter names already has useful structure. Turning that into text
  just to find the same chapters here would throw useful information away.
- [Pandoc’s split level](https://pandoc.org/MANUAL.html#option--split-level)
  controls the division of EPUB and chunked HTML output. In
  [Chunks.hs at 3.6.4](https://github.com/jgm/pandoc/blob/3.6.4/src/Text/Pandoc/Chunks.hs#L45-L112)
  ([GPL-2.0-or-later](https://github.com/jgm/pandoc/blob/3.6.4/COPYING.md)),
  section construction precedes chunk creation. Missing section identifiers are
  disambiguated, internal references are repaired and navigation is derived for
  the resulting chunks. This matters if a later chapter links to an earlier one.
  A private Studio draft has no authority to create those other chapters or assume
  their future addresses. Keep such a conversion together in Pandoc.

## Where the writer starts

Studio’s ordinary new Book form asks for a title and an introduction. **New chapter**
under an existing Book opens a separate body. Pasting into the editor assumes the
writer already found the right range. [Paste body JSON](../../../apps/web/src/studio/manuscript-workspace.md#recover-a-save)
is for recovery. The [chapter importer](../../../apps/web/src/studio/works.md#book-manuscript-import)
has its own grant, accepts ordered Markdown files or one EPUB and can create and
place chapters. A single Markdown file proposes one chapter there.

[Local Editor’s chapter proof](../../products/applications/local-editor.md#make-a-chapter-proof)
already distinguishes reading order, parents, line numbers and heading levels.
The same source maps let Studio offer both occurrences of a name, keep a nested
scene with its chapter and ignore headings in fenced examples. Local Editor still
owns editing the master, preserving its source and making multi-range proofs.
Studio owns the new unsaved draft and its existing save, licence and placement decisions.

## Try to select the wrong crossing

In the synthetic manuscript *The short crossing*, a preface precedes two shores.
*Night watch* starts at line 6 under West shore. Its namesake is an underlined
heading at line 20 under East shore, beyond the first five choices. A fenced example
at line 28 repeats the heading. The passenger answers on line 31. An editing note
on line 32 has no heading.

Search for *Night watch*. Two results are right, yet choosing the second alone is
**still wrong**. Its scope runs through line 33. Read the note, change the last line
to 31, and verify that 32 is outside. Move the heading to the title. Compare literal
asterisks with formatted emphasis, keeping the fenced example in the selected text.
Apply, then undo before saving. Try again with just line 2 as the introduction.
Create the private Book, start a new chapter and choose its file independently.

In the mounted Studio desktop and compact views, the original line numbers made the
note visible beside the answer. Adjusting the range moved the note to **Left out**.
Starting again from the preface kept a manually entered Book title. For the next
chapter, two identical line prefixes in a plain text file led to different passages.
The second kept its indentation, literal stars, blank line and emoji through private
draft save. Cancelling placement review and choosing **New chapter** opened a blank
form. The writer chose the same file again for the following chapter. These visits
used synthetic writing and local responses. They establish neither live permissions
nor the behavior of a particular phone’s file picker.

## When to split elsewhere

If the writer instead needs all 700 chapters arranged automatically, repeating the
operation 700 times is a poor trade. Split locally, check the divisions and use the
authorized importer for eligible batches. If a private footnote or a link target
falls outside a range, keep the surrounding source until the writer can reconcile
it. A line boundary alone cannot establish that a passage stands on its own.
