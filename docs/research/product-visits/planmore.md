# Keep a chapter comparison in a list already in use

[Current contract](../../capabilities/library/collections.md#save-and-reopen-a-chapter-plan)

A reader has a note on the opening chapter, a marker at the ferry crossing
and a skipped detour. In Compare they find a different printing of the
crossing and an interlude, both numbered 3. They want to read the two
printings together, then the interlude, then the first printing again.
Creating a separate list for each comparison would scatter the reading order
and leave the earlier marker in another list.

## What carries over from other products

I read public documentation and source. I did not add anything to a live account.

- [Komga](https://komga.org/docs/guides/readlists/) lets readers
  select several books, then choose a list or create one. The default is manual
  order. Release order is useful for a retrospective and would undo a deliberate
  interleaving of editions.
- In Komga 1.23.4 the [read list model](https://github.com/gotson/komga/blob/1.23.4/komga/src/main/kotlin/org/gotson/komga/domain/model/ReadList.kt#L7-L21)
  keeps a sorted position map. Its [add-by-name path](https://github.com/gotson/komga/blob/1.23.4/komga/src/main/kotlin/org/gotson/komga/domain/service/ReadListLifecycle.kt#L70-L97)
  ignores an existing book ID and appends when the requested position is
  occupied ([MIT](https://github.com/gotson/komga/blob/1.23.4/LICENSE)).
  That is useful for merging a release catalogue where each book belongs once.
  The same rule would discard the planned reread here. This observation is
  limited to that function.
- [Spotify’s playlist addition contract](https://developer.spotify.com/documentation/web-api/reference/add-items-to-playlist)
  accepts an ordered sequence and defaults to the end. It returns a snapshot
  identifier. The caller can describe a single ordered addition to the reader.
  In Lists each addition has its own confirmation. An interruption can leave
  some of the requested entries in place.

## The choice in Lists

Start from a reviewed pair or the full selection. Keep the original edition,
chapter and placement together. Pick a private curated list by title and
identifier, including from a later page. Review the order, add explicit repeats
at the end, and count each occurrence separately. A proposed addition has
no inherited note, completion or skip. The destination’s previous marker
remains the return point.

If the second of four additions times out, the first is already confirmed.
A repeat of the original second request must recover that same occurrence.
A second click on **Repeat at end** during review deliberately
requests another visit with its own identity. When the destination changes,
show the refreshed destination and require confirmation for the remaining
steps. A new list is preferable when the reader needs the entire plan created
together or wants an independent starting point.
