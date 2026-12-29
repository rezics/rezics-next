# What goes at the end of a paper with three book notes?

[Current contract](../../capabilities/catalogue/overview.md#chicago-print-book-bibliography)

**Use Cite for a short Chicago 18 bibliography of checked print books.**
Keep the manuscript and any mixed bibliography in a document-aware citation
manager if the paper also cites a recording, a chapter or an electronic book.

## Two books, three passages

A student quotes pages 10 and 45 of a 2019 paperback, then page 10 of the
2018 hardback. Both books have the same title, author and translator. The
student has already pasted the notes. The [same-page choice](samelocator.md)
can produce another short note, but copying each full note again would put
the paperback in the bibliography twice, with page numbers. The numbered
reference list starts with the paperback and includes catalogue links.

The bibliography belongs beside the notes in the [checked export](../../products/knowledge/cite.md#copy-a-chicago-book-bibliography).
Keep both printings, put the earlier one first when the names and title agree
and give the reader two unnumbered paragraphs. The first can look like this.

> van der Meer, Evelyn. *The Atlas of Borrowed Days*. Translated by Mara Chen. Lantern Quay Press, 2018.

## Which conventions determine the result?

I read the following public guides and source on 28 December 2026.
[Chicago’s overview](https://www.chicagomanualofstyle.org/tools_citationguide.html)
places a separate bibliography alongside numbered notes. Its detailed samples
requested a login. I used the public changes and book models below.

- [Chicago 18 changes](https://www.chicagomanualofstyle.org/help-tools/what-s-new.html)
  §§13.72 and 13.113 favor printing repeated names in full. Section 13.100
  omits initial *A*, *An* and *The* when sorting titles by the same author.
  Keep the article on the page. For the same group author, *The Atlas*
  precedes *Rain*. Using the entire visible title as a sort key reverses them.
- [Purdue OWL’s book models](https://owl.purdue.edu/owl/research_and_citation/chicago_manual_18th_edition/cmos_formatting_and_style_guide/books.html)
  contrast a page-specific note with a whole-book entry. The two-author model
  inverts the first author and keeps the second in reading order. The
  translator and editor models spell out the roles. Follow the general
  publisher and year model. Some examples retain a city. Cite cannot supply
  a place of publication from these records.
- [Zotero’s bibliography commands](https://www.zotero.org/support/creating_bibliographies)
  give a selection two uses, citations or a bibliography. In its
  [creator fields](https://www.zotero.org/support/adding_items_to_zotero)
  writers can distinguish personal names from institutions. A single text
  credit in Cite can mean either. Ask the writer to preserve a whole credit
  or identify its parts. Dropping “van der” from the example above changes
  both the displayed name and its place in the list.
- In the open Chicago 18 CSL style at
  [615700ea](https://github.com/citation-style-language/styles/blob/615700ea98098e6ede760436615198bb8fea1875/chicago-notes-bibliography.csl#L1-L34)
  (CC BY-SA 3.0), the [author macro](https://github.com/citation-style-language/styles/blob/615700ea98098e6ede760436615198bb8fea1875/chicago-notes-bibliography.csl#L439-L445)
  puts the first creator’s family name first and retains given names. The [bibliography layout](https://github.com/citation-style-language/styles/blob/615700ea98098e6ede760436615198bb8fea1875/chicago-notes-bibliography.csl#L5946-L5974)
  uses hanging indents and several sort keys starting with author and title.
  Cite handles the small print-book case with a year and imprint tie-break.
  It does not implement the style’s legal, archival or volume rules.

## From review to paste

In the local [Web writer](../../../apps/web/src/stories/catalogue/cite.stories.tsx)
I opened a project with those three passages. Adding the missing hardback
credit returned to a fresh bibliography check. Entering only *Meer* as the
family name left the byline unresolved. Entering *van der Meer* with *Evelyn*
produced both entries. The desktop clipboard contained two plain entries
and two rich paragraphs with italic titles and hanging indents. With clipboard
permission denied on the narrow layout, manual selection kept the same text.
The saved project retained all three locations and the original name fields.
These were synthetic editions in Cite. I did not run Zotero or paste into a
word processor.

**When to stop.** In the Same Imprint example, two ISBNs identify different
printings but the displayed entries agree down to the year. Neither copying
one entry nor pasting two identical paragraphs tells the reader which one
was used. Check the title pages for a real distinction. If both copies need
formal edition statements, take the records to a citation manager. Likewise,
a recording among the books blocks the whole copy. Removing it restores a
book-only bibliography and undoing the removal restores the warning.
