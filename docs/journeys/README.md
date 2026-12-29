# Reader journeys

Choose a task and open the example closest to your question. Each Storybook link starts with fresh
sample data. Follow a change and its result inside one example. Back retraces your changes
before returning to the guide.

For instance, [try a long book search](discovery.md#try-find-books-by-tags). Open the filtered
results, remove just Warfare and check which books now match.

## Choose a topic

- [Ratings and reviews](ratings.md) Rate a book, write a review or compare scores across editions.
- [Writing and publishing](writing.md) Place a chapter in Studio, publish an edition or correct a citation.
- [Tags and catalogue](catalogue.md) Check a tag’s meaning, propose a correction or trace a source.
- [Personal library](library.md) Organize a shelf, import books, revise a journal or track a loan.
- [Discovery and reading](discovery.md) Refine a search, choose an edition or return to a saved chapter.
- [Lists and sharing](lists.md) Save a collection, share an entry or build a reading plan.
- [Large collections](#large-collections) Find a later match, check a selection or resume an interrupted export.

## Find a task from a link

Paste a story link into [Filter journeys](https://storybook.rezics.com/?path=/docs/journeys--docs)
or use the same words in the repository. A single example can belong to several tasks.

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
Try the [large collection examples](https://storybook.rezics.com/?path=/docs/journeys-capacity--docs)
or run `bun run guide capacity` to find a case beyond the first page. Compare the
[complete operation](../architecture/scale.md#from-a-step-to-a-complete-result) with its preview.
