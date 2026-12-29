# Can Cite prepare a bibliography from an incomplete book record?

[Current contract](../../capabilities/catalogue/overview.md#assemble-a-bibliography-in-cite)

**Use Cite for a short list of public REZICS books when you have the copies in hand.**
You can supply a missing byline once, keep the translator, cite several passages and
hand the items to a citation manager. Keep a dedicated writing tool for manuscript
styles, automatic updates and works outside the catalogue.

## The missing decision

A reader cites pages 10 and 45 of a hardback and page 10 of its paperback translation.
Both entries credit the translator. Neither identifies the author. A count of incomplete
records tells the reader to check two title pages. Correcting the hardback in a downloaded
file means repeating the work after every revision. Copying its byline to both books
assumes the second copy says the same thing. The useful unit of repair is the exact
book the reader checked.

## What the other tools offer

On 27 December 2026 I opened these public forms without submitting a reference.

- In [ZoteroBib](https://zbib.org/) I chose **Manual Entry**. The book editor had a
  creator role independent of its name fields. Switching the creator input replaced
  separate last and first names with one name. The role list included both author
  and translator. Its [FAQ](https://zbib.org/faq) recommends checking retrieved
  metadata and describes manager export and versions shared by link. I did not try
  those exports or create a shared version.
- [Citation Machine’s APA book page](https://www.citationmachine.net/apa/cite-a-book)
  offered title or ISBN search. **Create manual citation** opened a second step with
  print, e-book and online database choices. Opening **Role** showed author, editor,
  compiler and translator. The form separated first, middle and last names and suffix,
  and offered another contributor. It also collected publication details. This is a
  useful route when starting from a physical book with no matching public record.
  I did not complete a citation or evaluate the resulting style.

At 1280 × 900 both editors put a person’s name parts on one row. At 390 × 844
ZoteroBib stacked the two fields with name controls immediately below. Citation
Machine stacked the role and four fields. The last name input started at the bottom
of my first viewport. **Add another contributor** repeated the role and all four
fields. For a book already identified, a separate publication form would move the
citation preview a long way from the byline. Keep the page location and title in
the same editor and ask only for missing authors.

I also read [Zotero 7.0.15’s creator setters](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/item.js#L1120-L1197)
([AGPL-3.0-or-later](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/item.js#L10-L13)).
An item accepts a single name or separate parts at an explicit position. Replacing
the list removes trailing creators. An unsupported role can raise an error or fall
back to a primary role. That fallback would turn uncertainty about a translator into
a false assertion here. The [CSL 1.0.2 name schema](https://github.com/citation-style-language/schema/blob/v1.0.2/schemas/input/csl-data.json#L463-L496)
gives us a way to preserve the distinction between a group and a personal name.
These are observations about the source and schema. Importers can treat fields differently.

## Applying that comparison

Start at [Cite](../../products/knowledge/cite.md) with the ISBN. Let the reader
confirm the edition and enter the page. Put missing authors in reach there and
again at the incomplete item in the export review. Both paths lead to one editor.
A whole name such as “Delta Field Unit” stays together. A person entered as family
“Díaz” and given “Jo” keeps those parts. Preserve the writer’s order, including
when the group comes first. Show who supplied those credits alongside the checked
record. Saving the project gives the writer a way back without a shared link.

A local example in the [Writer story](../../../apps/web/src/stories/catalogue/cite.stories.tsx)
uses synthetic ISBNs 9784991000027 and 9784991000034. Enter the three passages
in hardback, paperback, hardback order. The hardback repair belongs on lines 1 and
3 of the text, once in the matching references, and once in the two-item CSL array.
Moving the paperback first changes the hardback number to 2. Its author list still
belongs to ISBN 9784991000027. The other gap stays open. The project preserves
page numbers separately from names. This example describes local data, independent
of either public site's retrieval quality.

**A case that changes the recommendation.** Suppose the title page names nine
members of a research group individually. Using a group name would hide all nine
individual credits and change the first author. Cite accepts eight authors per book.
Import the checked book into a manager and maintain the full list there. Similarly,
if a later catalogue reading supplies a different byline, compare it with the copy.
Cite can discard the local names and use that record. A disputed existing credit
needs separate investigation. A private project cannot resolve a catalogue dispute.
