# What becomes reference 1 when the introduction stays private?

[Current contract](../../products/knowledge/cite.md#write-from-selected-chapters-in-notes)

The [chapter project](citedraft.md) starts with a paperback in the introduction.
Chapter 2 cites a hardback on page 10 and the paperback on page 45. The writer
needs only chapters 2 and 3 in an editable outline. Copying the selected markers
alongside a shorter reference list could send a reader to the wrong printing.

## Rebuild the selection before numbering it

[Zotero’s Word plugin](https://www.zotero.org/support/word_processor_plugin_usage)
updates a bibliography as the document’s citations change. Authors can make
exceptions by adding uncited items. The [citeproc-js processor guide](https://citeproc-js.readthedocs.io/en/latest/running.html#makebibliography)
also describes filtering a bibliography from the current registry. Filtering
the final bibliography alone leaves earlier markers in the body untouched.

In [jgm/citeproc 0.8.1.3](https://github.com/jgm/citeproc/blob/0.8.1.3/src/Citeproc/Eval.hs#L152-L205)
([BSD-2-Clause](https://github.com/jgm/citeproc/blob/0.8.1.3/citeproc.cabal)),
the processor indexes citations in document order, retaining the first position
of each item for initial numbering. Style-specific sorting can change that
order. For Cite’s numbered outline, run the existing formatter on the kept
occurrences in chapter order. Both the markers and the bibliography come from
this single result. Removing a second mention leaves the original number in
place. Removing a first mention can change several numbers.

## Continue the argument

The chapter ordinal and optional title help the writer locate each excerpt.
An opening paragraph and the markers remain ordinary editable paragraphs.
Only the reviewed text goes into the memo. Keep the project separately for
later revisions. If two authors need a reference list to follow live changes
throughout a manuscript, choose a document integration with refreshable
citations. A standalone copy has no connection to later Cite edits.

In the signed-in Web example, the two English editions had the same ISBN.
The introduction also cited a Japanese edition. Omitting the introduction
and one later passage left four citations in two chapters. The first marker
changed from `[2, p. 10]` to `[1, p. 10]` for the hardback. Both chapters kept
the same two numbers. The Japanese edition disappeared from the bibliography.
The writer opened the resulting memo in Notes and saved a new paragraph.

The Web example used synthetic records and an in-memory account. The external
comparison used public documentation and processor source. No personal library
or live manuscript was opened.
