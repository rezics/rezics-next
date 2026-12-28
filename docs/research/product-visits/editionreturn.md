# Can I keep three printings while I check which one I can read?

[Current contract](../../../apps/web/src/features/catalogue/literary-reader/README.md#finding-and-comparing-editions)

**Use the Work’s edition comparison to choose between a few known printings
and open the one published here.** Use a library catalogue to find a circulating
copy and a bookseller to check a pickup location. An exact bibliographic match
can fail both of those tests and still have a readable chapter here.

## The cost of losing a choice

The [previous visit](editionfind.md) let a reader narrow one page and try the
same language on the next. On a Work with fifteen identical titles I selected
the 2023 Japanese hardback, ninth of twelve. Applying Japanese moved it to
first of two and erased my selection. Selecting it again and paging to the
three remaining printings erased it again. A page-relative number described
where a row happened to be, even though the printing had stayed the same.

## What the other products retain

| Evidence | What it tells a reader | Decision here |
| --- | --- | --- |
| [Hardcover’s edition list](https://hardcover.app/books/the-little-prince/editions), public guest view | Among 657 entries I could distinguish a 96-page English hardback credited to Richard Howard, dated 15 May 2000, ISBN 9780152023980. The Work heading showed 136 pages. | Keep the translator, date and identifier with the specific edition. An attractive Work summary cannot settle this choice. |
| [Koha 24.11 cart](https://koha-community.org/manual/24.11/en/html/opac.html#cart) and [search results](https://koha-community.org/manual/24.11/en/html/opac.html#search-results), official manual | The cart holds records temporarily and can close without emptying. Availability belongs to items attached to a record. | Keep the choices when the picker closes. A small comparison needs neither a persistent list nor a Library entry. |
| [Barnes & Noble pickup eligibility](https://help.barnesandnoble.com/hc/en-us/articles/5323843995291-Item-Availability), official help | A store preference or location informs the pickup notices. Preorders must wait for release. | A publication date cannot confirm a specific store’s stock. Leave pickup with the merchant. |

I read those public pages on 28 December 2026. I did not set a store,
request location access, place a hold or test an authenticated cart.
[WorldCat](https://search.worldcat.org/title/41503160) and the
[Open Library Work](https://openlibrary.org/works/OL10263W/Le_petit_prince?mode=all#editions-list)
presented verification screens. I used Koha for the library comparison and
examined Open Library’s source separately.

At [Open Library dc49fddb](https://github.com/internetarchive/openlibrary/tree/dc49fddb78a3cb25138922790ddd6a5dd2b5741c)
([AGPL version 3](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/LICENSE)),
the [Work table](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/templates/type/work/editions_datatable.html#L21-L34)
marks a selected edition by key. Its [row template](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/templates/books/edition-sort.html#L79-L99)
distinguishes open access, loan availability, unavailable loans and missing
or failed availability reads. It can also point to a library lookup.
Selection can override sorting without proving availability. That distinction
is useful here even though REZICS has no equivalent inventory feed.

## What crosses a page boundary

[Search from a Work](../../../apps/web/src/features/catalogue/literary-reader/linked-edition-search.tsx)
starts a new Edition search with the exact Work facet where admitted. The
comparison stays inside one Work’s Editions browser. It starts with disclosed
membership rows, including rows reached through **More** or **Apply filters
to next page**. Filtering a page never scans other pages.

The [tab handoff](../../../apps/web/src/features/catalogue/literary-reader/edition-filter-visit.ts)
keeps a maximum of three choices. The Work, stream, viewer, Context, Realm,
locale, release, reading preferences and browser session must still agree.
The selected Edition ID, Type, Work statement and return address survive the
page turn. Reopening the picker can cost up to three fresh reads for choices
outside the current results. [Compare](../../../apps/web/src/features/catalogue/literary-reader/edition-choice.tsx)
rechecks up to three overviews. An obsolete membership withholds its facts
and destination independently. Only opening one column’s reading options
asks for that edition’s text or checkpoint.

## A choice that changes the answer

Try [the Atlas](../../../apps/web/src/stories/book/works/edition-return.stories.tsx)
with invented data. Keep the 2023 hardback, narrow to Japanese and apply the
filters to the next page. Add these two printings and compare.

| Selected printing | Credit and ISBN | Reading decision |
| --- | --- | --- |
| 2014 hardcover | Mara Chen, 9784991000003 | The record is present. The fixture has no published chapters for it. Reading remains unconfirmed. |
| 2024 Web serial | Sofia Lin, 9784991000126 | Read opens 出発. Change editions returns to the Web serial’s statement and cursor. |

Narrow the same list to Bunko. All three choices now fall outside those
results. Reopen the picker, remove the hardback, compare the remaining pair
and clear the selection. A separate [changed membership](../../../apps/web/src/stories/book/works/edition-identity.stories.tsx)
shows the limit of keeping a choice. Select the revised English digital
edition on page two and go back one page. Its current overview cannot
confirm the same Work. Retry or remove it. Another column can still open.

I also tried the reverse journey on the mounted Web pages at 1280 pixels
and with 390-pixel touch emulation. I kept the Web serial on page two,
returned to page one, added the 2023 hardback and opened the serial from
their comparison. **Change editions** took me to page two with the serial
focused and both choices retained. These visits used fictional publications.
They cannot establish live holdings or access.

For a reader who wants the online serial, the second printing fits. For a
class assigned Chen’s translation, opening Lin’s would be a mistake. Use
the first ISBN to ask a library or bookseller about a specific copy. Even a
confirmed online text would leave that physical question unanswered.
