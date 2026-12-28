# Two copies share one ISBN. Which one supplied page 366?

[Current contract](../../products/knowledge/cite.md#cite-two-or-three-editions-together)

**Use Cite when the copies have separate public edition records.** Keep the printed
page with its own citation. A matching title, publisher and ISBN can still put a
quotation in the wrong book.

## Compare the decisions

I visited three public guides as a guest and read the open implementation.

- [WorldCat list citations](https://help.oclc.org/Discovery_and_Reference/WorldCat-org/WorldCat_lists/Generate_citations_for_a_list) start at List Details. One action
  opens the style selector. OCLC documents a first window of 25 where supported
  and asks the reader to proofread generated data. Give the person comparing books
  one way into the bibliography. The open comparison already has at most three
  choices, so bring every position into review, including a failed one.
- [Zotero's selected items](https://www.zotero.org/support/creating_bibliographies#right-click_to_create_citationbibliography)
  let the researcher start with the selection already on screen. In
  [Zotero 7.0.15](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/fileInterface.js#L761-L766),
  the action reads the selected items. The [options step](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/fileInterface.js#L840-L852)
  filters for regular items ([AGPL-3.0-or-later](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/fileInterface.js#L10-L14)).
  Keep that short path. Make an unavailable printing visible in its original place.
- [Zotero's word processor guide](https://www.zotero.org/support/word_processor_plugin_usage#page_and_other_locators)
  puts the locator on a particular citation. REZICS can show the book's length
  on both sides of the transfer and leave each new passage blank. The page count
  is only an identification clue. Roman numerals, inserts and unnumbered chapters
  make it a poor upper limit for what a reader may cite.

## Try to mix up the copies

Open the [guest Work](../../../apps/web/src/stories/book/works/edition-isbn.stories.tsx).
Search for `4-9910000-2-5`. Keep both English printings and compare. Before this
change I could inspect them together, then open Cite from each separate record.
The second tab had no first citation. Looking up the same number again meant
choosing between the same two results twice.

On a wide screen and a phone I chose **Cite these editions**. The 2018 hardback
showed 352 pages and the 2019 paperback 368. I cancelled a draft on the second
row, reopened it and added page 366, then page 350 for the first. Both project
downloads recorded the paperback first and the hardback second, each with its
own edition ID, revision and location. No typed locator survived cancellation.
I repeated this in Traditional Chinese at 320 and 390 pixels in dark mode.

I withheld the paperback twice in the local fixture. The hardback remained
selectable. The second retry restored the paperback in place. Back before adding
anything reopened the comparison. Forward opened a fresh Cite. These were
interactive visits to a mounted route with synthetic records and memory history.

## Bound the transfer

[The caller](../../../apps/web/src/features/catalogue/literary-reader/edition-choice.tsx)
requires fresh anonymous Global overviews and the exact current Work links.
[The handoff](../../../apps/web/src/features/catalogue/cite/edition-visit.ts)
keeps the two or three public IDs in order for this router, locale and session
revision. History gets an opaque one-use handle. The address stays clean.

[The review](../../../apps/web/src/features/catalogue/cite/edition-intake.tsx)
uses the same bounded public reads as Cite projects, with at most two in flight.
A retry requests just that edition. The list never imports a Work membership,
personal rating, selected chapter, prior credit or ISBN claim. The writer
decides which citations to add. The ordinary export check still applies.
For a bibliography tied to a live manuscript, keep the word processor plugin.
