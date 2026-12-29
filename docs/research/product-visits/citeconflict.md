# Can two chapter bibliographies share one set of references?

[Current contract](../../capabilities/catalogue/overview.md#combine-an-open-bibliography-and-a-project)

**Use Cite to combine checked passages from two short projects.** Start with
the list whose order you need to keep. A writer can bring in a second chapter,
resolve a byline once and export the new references without rebuilding the first
chapter. Keep Zotero or JabRef as the authority for a research library.

## Two different meanings of the same marker

A student cites the hardback of *The Atlas of Borrowed Days* on page 10.
The opening chapter calls this `[1, p. 10]`. A second chapter starts with the
paperback on page 10. It uses exactly the same marker. It also cites the
hardback on page 10 and on pages 45–46, note 3. Both printings arrived with
the same title and external key. The student has corrected the hardback byline
in the open list since last saving it.

Matching marker text would drop the paperback. Matching a title or external
key would conflate two printings. Matching only the catalogue ID would lose
a passage. A [saved-file comparison](citehistory.md) can explain the numbering
but has no access to an unsaved correction. The missing action was to preview
a file against the **open** list and apply only the intended changes.

## What other tools protect

I read these public manuals and source files on 28 December 2026. I did not
operate a desktop library or a word processor.

- [Zotero duplicate detection](https://www.zotero.org/support/duplicate_detection)
  identifies candidates within a library. Its merge lets the researcher pick a
  base record and resolve differing fields. Collection membership, tags and
  citation links in supported word processors make deleting a duplicate a poor
  substitute. In [Zotero 7.0.15’s duplicate finder](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/duplicates.js#L205-L222)
  (AGPL-3.0-or-later), the book pass cleans ISBNs. The [title comparison](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/duplicates.js#L337-L379)
  checks conflicting identifiers, year distance and creators. These help find
  possible duplicate records. They cannot decide that two page references in a
  manuscript should become one.
- [JabRef v6’s merge window](https://docs.jabref.org/finding-sorting-and-cleaning-entries/mergeentries)
  shows both entries, can highlight changes within a field and allows a final
  edit. Choosing a whole side can also choose an empty value. Some fields such
  as groups can be combined. Cite borrows the side-by-side decision for a
  byline. Combining two name lists like sets could change author order or count
  one person twice. A blank file byline should never clear a correction.
- [Pandoc citation syntax](https://pandoc.org/MANUAL.html#citation-syntax)
  separates the key from each locator. Its interpretation of a locator depends
  on the wording and locale. [Multiple bibliography files](https://pandoc.org/MANUAL.html#specifying-bibliographic-data)
  supply metadata to a document. Adding another file alone cannot disambiguate
  which printing an already pasted key meant. Keep the original locator text
  and show the key for the exact source alongside the regenerated numbers.

## What the writer can check

In the [Writer example](../../../apps/web/src/stories/catalogue/cite.stories.tsx),
the synthetic ISBNs end in **0027** for the hardback and **0034** for the
paperback. The RIS records can both say `Atlas2026`. The writer chooses the
two printings by ISBN before saving a project. That external ID supplies no
identity in the [project](../../../apps/web/src/features/catalogue/cite/project.ts).

Use [Add from project](../../products/knowledge/cite.md#add-passages-from-another-project)
on the unsaved hardback list. Follow each passage through the preview.

| Passage in the second file | Combined reference | Decision |
| --- | --- | --- |
| Paperback `[1, p. 10]` | `[2, p. 10]` at position 2 | Append a separate source |
| Hardback `[2, p. 10]` | `[1, p. 10]` at position 1 | Keep the existing passage once |
| Hardback `[2, pp. 45–46, n. 3]` | `[1, pp. 45–46, n. 3]` at position 3 | Append a second location |

In the desktop and phone layouts I imported a local RIS file and saved the
second chapter as a project. Cancelling the preview preserved the unsaved
hardback credit and numbering. Choosing the file’s names put Jo Díaz and
Estuary Lab on both hardback passages. The paperback kept its own names.
The plain list retained three locations. CSL-JSON had two source IDs and
the [BibLaTeX keys](citekeys.md) stayed distinct. Reopening the combined
project produced the same BibLaTeX file.

The student must replace the second chapter’s pasted markers. Cite cannot
identify those occurrences in a document.

**Where the recommendation changes.** If page 45 corrects a typo on page 10,
both locations are valid strings and their difference cannot establish intent.
Leave the new passage out and edit the old one. If the two records might be a
catalogue duplicate, or the manuscript relies on externally assigned keys,
resolve that identity in the original library before combining. Cite only
reconciles exact public IDs and at most 12 passages. It neither merges catalogue
records nor transfers annotations, attachments or word processor fields.
