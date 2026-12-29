# Which of my memos refer to this book?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

Two books are called *The Tidal Atlas*. A field researcher linked both to
a comparison memo. Three other observations mention only birds, water
levels and a bridge. Two refer to the first book, one to its namesake.
Searching for “atlas” misses all three. Later the catalogue corrects the
first title to *The Tidal Atlas of Cornwall*.

**Start with the saved link in Notes.** Check the title and short identifier
in the comparison memo. Open the book itself if you need to verify the
edition. Choose **Find memos** beside the intended link. The private list
keeps its date, label, checklist, pin and phrase controls. Check the same
identifier above the results before opening another memo. **Back to list**
returns to the original search. You can narrow the list with writing still
in progress. Opening another memo still uses the usual draft guard.

## What counts as a connection?

- [Memos Relations](https://usememos.com/docs/usage/memos#linking-memos-with-relations)
  distinguishes a deliberately linked memo from a pasted address. The
  target shows incoming references and both ends keep their own permissions.
  In the [26.11.3 server](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/server/api/memo_service.go#L222-L247)
  the list loads relations in a batch. The
  [update path](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/server/api/memo_service.go#L459-L502)
  prepares relations when that field changes ([MIT](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE)).
  Keep the explicit choice. Here the other end is a catalogue record.
  Its public page must reveal nothing about private reading.
- [Obsidian Backlinks](https://help.obsidian.md/plugins/backlinks) separates
  explicit links from occurrences of the name. The latter are useful for
  discovering links a writer forgot to make. They would combine the two
  atlases, and a correction could make the old name disappear from a
  title-based search. In Notes only a saved link to the same original
  record qualifies. Even two records that now lead to one destination
  retain separate histories of use.

## Follow the older observation

In the [Same Title story](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx),
open Survey 1152. The reference ending in 1111 also finds Survey 1151.
Open it to see the corrected title. The next group reaches Survey 126,
over a thousand captures back. The reference ending in 2222 instead finds
Survey 1150. When that reference becomes unavailable on the next page,
the search loses its results and progress. Reopen the saved comparison
to check the remaining links. This example uses synthetic records.

The [private operation](../../../services/kernel/src/content/knowledge-contract.md#organize-and-find-a-private-memo)
rechecks one selected source slot, its released destination and access on
each page. A group reads at most eight windows of up to 128 candidate
heads. Only current links count. No public backlink index, account total
or body download is needed. A sparse search can still take many groups.
Use a capture range or a known tag to reduce that work.

**When to use another route.** A field note that quotes the old title but
never linked the book is missing from this search by design. Try the
[exact phrase](memofind.md) instead. To trace a later correction to one
particular observation, follow its [private memo reference](memolinks.md).
