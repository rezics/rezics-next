# Reader journeys

Each step opens a fresh Storybook example. Make a change and check its result in the same
example. Use Back to return here.

Try [finding a long book](discovery.md#try-find-books-by-tags). Remove just Warfare from the
filtered results and see which books now match.

## Choose a topic

- [Ratings and reviews](ratings.md) Rate a book, write a review or compare scores across editions.
- [Writing and publishing](writing.md) Place a chapter in Studio, publish an edition or correct a citation.
- [Tags and catalogue](catalogue.md) Check a tag’s meaning, propose a correction or trace a source.
- [Personal library](library.md) Organize a shelf, import books, revise a journal or track a loan.
- [Discovery and reading](discovery.md) Refine a search, choose an edition or return to a saved chapter.
- [Lists and sharing](lists.md) Save a collection, share an entry or build a reading plan.
- [Large collections](#large-collections) Find a later match, check a selection or resume an interrupted export.

## Find a task from a link

In **Filter journeys**, enter a task, a guide heading or a Storybook link. Choose a topic to
narrow the matches. **Walkthrough** opens the permanent link to a task. Back returns to the
selected step and filter.

One example can belong to several tasks. For instance, the
[book catalogue](https://storybook.rezics.dev/?path=/story/discover-search-book-results--complete-book-list)
lets you [choose two lengths](discovery.md#try-choose-book-lengths) or
[share a search](discovery.md#try-share-a-filtered-book-search). Open **Guides** in the
Storybook toolbar to see both. On a phone, tap the open book icon. The repository command
accepts the same search terms.

```sh
bun run guide journeys "Find a long book"
bun run guide journeys 標籤投票
bun run guide journeys pages-library-saved-links--shared-links
```

Check the returned owner, sample audience and expected result. A visible example alone cannot
confirm [release access](../products/scope.md) or [native behavior](../areas/README.md).
For identity and access across products, see [how product boundaries work](../products/journeys.md).

## Large collections

Start with [a rating question in the last community](ratings.md#try-find-a-rating-question-across-communities).
Use [Filter large collections](README.md?topic=capacity)
or run `bun run guide capacity` to find a case beyond the first page. Compare the
[complete operation](../architecture/scale.md#from-a-step-to-a-complete-result) with its preview.
