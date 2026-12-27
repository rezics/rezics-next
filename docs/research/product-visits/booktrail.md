# Can I read the printing I found?

[Book, series and edition pages](../../catalogue/books.md)

**Use REZICS to check a particular printing and open its published chapters. Keep
a bibliographic catalogue for finding every translation or locating a loan.** A
reader with a title can follow a Work to its Editions. A reader with an ISBN may
already have several Edition candidates. Neither result tells us whose text opens
or which chapter comes first.

## What the public pages showed

On 27 December 2026, [Open Library title search](https://openlibrary.org/search?q=the+little+prince)
showed 701 editions and 41 ebooks for one result. Both counts linked to the
[Work’s editions](https://openlibrary.org/works/OL10263W/Le_petit_prince?edition=key%3A/books/OL22007893M&mode=all#editions-list).
The title carried a specific Edition key. Human verification blocked that list
and the [direct Edition](https://openlibrary.org/books/OL22007893M). I did not
verify borrowing or the return from an ebook.

On Hardcover, [The Little Prince](https://hardcover.app/books/the-little-prince)
showed 136 pages. [Editions](https://hardcover.app/books/the-little-prince/editions)
offered print, audio and ebook choices, search and a popularity sort. At both
390 and 1280 pixels wide, adjacent English rows showed different translator
credits and ISBNs before expanding details.

| Same title | Translator | Pages | ISBN-13 |
| --- | --- | --- | --- |
| [Adaptation](https://hardcover.app/books/the-little-prince/editions/30382466) | Sarah Ardizzone | 110 | 9780547338026 |
| [Harcourt hardcover](https://hardcover.app/books/the-little-prince/editions/30432084) | Richard Howard | 96 | 9780152023980 |

Opening the second row kept the 136-page heading and listed 96 pages, Richard
Howard and both ISBN forms in the edition details. The first row also distinguished
adapter and colorist. A byline alone would lose those roles. I inspected the
list and second destination as a guest. Reading access and shelf changes were outside this visit.

## Why a prominent edition can be the wrong one

Open Library’s [Search API](https://openlibrary.org/dev/docs/api/search)
distinguishes a preferred display language from an explicit language constraint.
At [dc49fddb](https://github.com/internetarchive/openlibrary/tree/dc49fddb78a3cb25138922790ddd6a5dd2b5741c)
([AGPL version 3](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/LICENSE)),
the [query builder](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/plugins/worksearch/schemes/works.py#L416-L467)
passes applicable filters to Editions. It boosts language, access and cover
availability. The [Work view](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/templates/type/work/view.html)
shares the [Edition template](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/templates/type/edition/view.html#L29-L86).
It can carry an explicit key into the fetch, limit the initial selection to ten,
or choose a candidate when no specific edition was requested. These are source
observations. The deployment revision may differ.

For a reader who wants any available text, a ranked default saves a decision.
For a class assigned Howard’s translation, opening the first available English
copy could substitute the adaptation above. Keep the explicit choice through
the chapter link. A missing credit leaves the assignment unresolved.

## Follow the choice in REZICS

| Starting point | Decision and destination | Return and limit |
| --- | --- | --- |
| [Books lookup](../../../apps/web/src/books/catalogue/README.md#native-isbn-returns) | A fresh complete single match may open directly. With two matches, inspect current format, publisher and date, then open the exact Subject. | Back rechecks the normalized number. An ISBN collision gives no authority to merge records. |
| [Work overview](../../../apps/web/src/features/catalogue/literary-reader/README.md#finding-and-comparing-editions) | Choose an edition. Continue through native windows. Global Search can follow the Work relation across pages when admitted. | Page filters describe one window. A Realm retains its scope. No exhaustive translator filter is promised. |
| [Reading options](../../../apps/web/src/features/catalogue/literary-reader/edition-identity.tsx) | Check the chosen row’s translator and ISBN. Open Read or pick an entry in Online contents. | A failed membership check clears both facts. The publication independently decides what opens. An ISBN alone never unlocks text. |
| [Chapter](../../../apps/web/src/books/reader/reading-destination.ts) | Read the exact publication and occurrence. | Change editions recovers the Work window and focuses the original statement. A private checkpoint belongs to the specific edition. |

## Try the two entrances with local fixtures

**From an ISBN.** In [Choose a printing for my library](../../../apps/web/src/stories/library/reading/book-library-catalogue.stories.tsx),
`4-9910000-2-5` resolves to `9784991000027`. The fixture deliberately assigns it to
a 352-page hardcover and a 368-page paperback. Open the second result. It should
still show that number with the paperback’s 2019 date and Mara Chen’s credit.
The two records retain different Subject IDs. A shared number gives no reason to
carry an available chapter between them.

**From a title.** In the [fictional Atlas](../../../apps/web/src/stories/book/works/edition-identity.stories.tsx),
the first page has twelve choices. The English hardback credits Mara Chen.
Continue to three rows with the same title. ISBN 9784991000010 identifies the
bunko edition even with no visible translator. Its last chapter 出発 opens with
a letter. The Web serial starts with 出発 and a blank map. Change editions after
each opening. The outline around the returned title should move between the two
rows. The first printing has a catalogue record and no confirmed reading action.
These fixtures establish neither live holdings nor native host access.

**When to change the design.** Suppose a reader knows only the translator and
must find the sole matching edition among 701. Checking each printing could
take 701 overview reads and still leave undisclosed credits unresolved.
The [current list cards](../../../services/kernel/src/semantic/work-release-cards-cost.md)
cannot answer that question. If this becomes a primary lookup, require a
disclosure-aware translator predicate before pagination and a result with
its own source evidence. Under that contract, move the matching credit into
the collapsed row as Hardcover does. Until then, opening one candidate avoids
silently searching a partial list or loading every edition in the background.
