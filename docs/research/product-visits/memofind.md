# Which field note mentions the footbridge?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

A surveyor remembers “kingfisher” and a tag. Two entries begin with the same tide
report, down to the minute. One bird crossed the path. The other nested beside a
footbridge. A correction belongs in the second account even if it appears first
in the results.

**Use Notes when the clue is a phrase in current private writing.** Keep the
filters visible while reading, compare the passages, then open the chosen
passage against the latest save. The [archive example](../reading-and-writing/windows-memos.md)
shows why comparing a single opening can miss the right copy. Even a second
matching opening says little about where the bird went.

## What does a search carry forward?

I read the public guides and release sources below. These are documented
actions and code paths. I did not sign in, run vendor clients or compare
response times.

- **Memos.** [Search and Archive](https://usememos.com/docs/usage/search-archive)
  separates the active timeline from older material kept for later use.
  [Views](https://usememos.com/docs/usage/views) lets a reader validate and
  name a condition, then select it from the sidebar to see current matches.
  In [26.11.3, MIT](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE),
  the [filter builder](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/hooks/useMemoFilters.ts#L34-L96)
  combines the selected view with conditions for content, tags, pins and time.
  The [chips](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/components/MemoFilters.tsx#L177-L196)
  let the reader remove one or edit the query. The [list service](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/server/api/memo_service.go#L150-L190)
  asks for one extra result and advances the offset in a page token.
  Its [Web filter state](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/contexts/MemoFilterContext.tsx#L85-L122)
  synchronizes filters to the address. Reuse the visible criteria. A private
  Notes search must stay out of copied links and history.
- **[flomo](https://help.flomoapp.com/advance/search.html).** On a phone the
  magnifier leads to quick choices and a custom range. On desktop the search
  field and custom controls expose dates, tags and media. The guide describes
  inclusion and exclusion of tags, shortcuts for untagged writing and
  space-separated keywords. It leaves the scan budget and retry behavior open.
  An Estuary label plus a date range is useful here. Searching for recordings
  without labels would need different content and filters.
- **Simplenote.** In [Electron 2.27.3, GPL-2.0](https://github.com/Automattic/simplenote-electron/blob/c82488b50206c8dc7fa2061dea81276990f9011b/package.json#L9-L11)
  the [search loop](https://github.com/Automattic/simplenote-electron/blob/c82488b50206c8dc7fa2061dea81276990f9011b/lib/search/index.ts#L177-L269)
  walks a sorted local index, applies tag and term tests and returns pinned matches
  first. The [result bar](https://github.com/Automattic/simplenote-electron/blob/c82488b50206c8dc7fa2061dea81276990f9011b/lib/search-results-bar/index.tsx#L26-L62)
  steps through occurrences inside one note. The [editor resets selection](https://github.com/Automattic/simplenote-electron/blob/c82488b50206c8dc7fa2061dea81276990f9011b/lib/note-content-editor.tsx#L220-L231)
  on a different note or query. Carry the chosen words into editing. Avoid a
  browser copy of the account and keep the caller's capture order.
- **[Joplin](https://joplinapp.org/help/apps/search/)** distinguishes words
  anywhere from a quoted phrase. Its guide describes SQLite full-text search
  and a separate path for some languages. The [3.7.27 query builder](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/packages/lib/services/search/queryBuilder.ts#L193-L215)
  applies required and excluded tags separately
  ([license](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/LICENSE),
  AGPL-3.0-or-later by default).

**Change the clue and the recommendation changes.** Suppose the surveyor only
knows two words and wants to exclude training notes. The sentence “A kingfisher
nested beside the footbridge” contains both words but never the phrase
“kingfisher footbridge”. In Joplin try `body:kingfisher body:footbridge -tag:training`.
Notes treats the two words as one literal phrase. A broader one-word search
followed by inspection works, but cannot apply the exclusion. Prefer Joplin for
that recurring task, or a Memos View for a reusable expression across devices.

## What does the next page prove?

In the [local Web story](../../../apps/web/src/stories/content/knowledge/knowledge-memo-find.stories.tsx),
choose **Filters**, enter Estuary and search for kingfisher. The synthetic list
places 1,152 short nonmatches ahead of the two records. At 128 checks the
surveyor can pause. The request after 256 fails once. Retry the same cursor.
The first eight completed windows cover 1,024 candidates and return no rows.
**Continue search** crosses another empty window before the two results.
An absent phrase reaches the same first stop. Only the final reply separates
these cases.

This saves eight manual advances in the uninterrupted ten-window example.
The [Kernel](../../../services/kernel/src/content/memos/search.ts) still performs
ten bounded searches. The text limit can produce smaller windows. Millions of
short candidates with no date or label would still require thousands of reads.
Narrow the population first. This fixture establishes neither production latency
nor the cost of a full account scan.

On either screen expand **Show match** beneath both openings. Each action reads
one saved head. The ordinary list never fetches twenty bodies to explain twenty
results. Choose the passage about the footbridge to open that memo. An exact
editable run can take a selection. A phrase across paragraphs can still explain a
match. Opening a changed head must leave its new words unselected. The fixture
changes the first result on its second read. Use the other one for editing.

The [Web visit](../../../apps/web/src/knowledge/README.md#find-and-resume-a-memo)
keeps the query and cursor in reader memory. A phone can return to the same
results after saving. A reload loses this position. Each read has its own
snapshot, so restart to include a change behind the cursor. Trash, past saves
and linked books require a different visit.
