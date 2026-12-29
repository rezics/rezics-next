# Which book is reference 1 after a chapter moves?

[Current contract](../../capabilities/catalogue/overview.md#citations-in-chapter-order)

**Keep one saved passage and place it wherever it occurs.** A writer has already
pasted `[1, p. 10]` for the paperback. They move a case study quoting page 10 of
the hardback ahead of the introduction. The first marker still looks right.
Its target has changed. A list of unique passages or a comparison of the pasted
strings alone misses the mistake.

## What controls the order

[Zotero’s Word guide](https://www.zotero.org/support/word_processor_plugin_usage)
describes adding and editing citations, ordering items in a citation and
refreshing the document. Its bibliography normally follows the cited items.
The Zotero desktop implementation (AGPL-3.0-or-later, revision
`d2eb57063907a3dcbaba0f507463989e38339617`) keeps [document positions and
item-to-citation lists](https://github.com/zotero/zotero/blob/d2eb57063907a3dcbaba0f507463989e38339617/chrome/content/zotero/xpcom/integration.js#L2218-L2240).
The [processor receives surrounding citations](https://github.com/zotero/zotero/blob/d2eb57063907a3dcbaba0f507463989e38339617/chrome/content/zotero/xpcom/integration.js#L2310-L2316)
and can signal a bibliography change. This was a guide and source reading.
No Word installation or external library was used.

The [ICMJE manuscript recommendations](https://www.icmje.org/recommendations/browse/manuscript-preparation/preparing-for-submission.html)
number references by first mention and use Arabic numerals in parentheses.
Borrow the first-mention rule. Cite retains its own bracketed markers and
writer-supplied locations. For a journal submission with specific punctuation,
table citations or a coauthor moving live fields, use a document integration
such as Zotero’s and check the journal’s instructions.

## Why retain each location

- [ZoteroBib’s FAQ](https://zbib.org/faq) describes copying a citation from a bibliography
  entry with a page range or section. Its [copy dialog](https://github.com/zotero/zoterobib/blob/69bbc9e12d36e8725ae81dd43e73ba3fa6fb3147/src/js/components/copy-citation-dialog.jsx#L176-L205)
  has separate controls for the locator label (initially page) and value.
  [Zotero’s Word plugin](https://www.zotero.org/support/word_processor_plugin_usage#citations_with_multiple_cited_items)
  can also cite multiple items together and refresh fields in the document.
- Zotero 7.0.15 [indexes citations by item ID](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/integration.js#L2057-L2079).
  Its [processor call](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/integration.js#L2153-L2161)
  includes surrounding citations and reports bibliography changes.
- The [CSL citation schema](https://github.com/citation-style-language/schema/blob/v1.0.2/schemas/input/csl-citation.json#L19-L75)
  places the locator and its label on each cited item. The [CSL specification](https://docs.citationstyles.org/en/stable/specification.html#number-variables)
  distinguishes a bibliography number from a location within a source.

## One revision in Cite

On the regular Web writer surface, a synthetic project held pages 10 and 45
of the paperback and page 10 of the hardback. Both editions shared a title.
In [Chapter order](../../products/knowledge/cite.md#arrange-citations-by-chapter)
I moved the hardback to the case study, repeated the paperback there, corrected
one use to page 12, omitted page 45 and moved the case study first.

The preview showed both number changes. Selecting the first two citations in
reverse still copied `[1, p. 10] [2, p. 10]`. Both uses of paperback page 10
survived. The matching bibliography held two entries without passage locations.
Undo brought back the original list. The saved draft reopened with the same
bibliography and the unused page 45. Comparing the files flagged the exchanged
IDs and showed both chapter sequences. The writer still has to replace pastes
and save each revision. Reconsider manual ordering when writers need Cite to
find the actual document positions for them.
