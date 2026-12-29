# Finish a chapter and choose where to resume

[Current contract](../../capabilities/library/collections.md#save-and-reopen-a-chapter-plan)

## A second visit to the same chapter

A reader finishes a short interlude. Two entries in the plan lead to exactly the
same Japanese edition of chapter 1. One was an introduction, the other is a
reread after chapter 2. They want to return for that second visit tomorrow.
A higher chapter number, the first unread result and even an exact match on the
edition statement can each point to the wrong place.

In Lists, keep **Done** useful for someone who is stopping. Offer **Finish and
continue** at the private marker. Show the original position on the current page
beside the existing edition, language when present and printed chapter. Leave the
choice empty, including when only one destination is available. This also lets
the reader intentionally go backwards without marking any intervening steps.

## What other readers keep

I reviewed public help and source, without using a personal library.

- [Kobo’s Finished action](https://help.kobo.com/hc/en-us/articles/360017481154-Mark-a-book-as-Finished-on-your-Kobo-eReader)
  is in the book cover menu. Reopening begins at the start while annotations,
  highlights and bookmarks survive. A useful precedent for keeping completion
  local to its purpose. Restarting the book would be surprising in a route
  between editions.
- [Libby’s Reading Journey](https://help.libbyapp.com/en-us/6228.htm) brings
  together progress, circulation and notes from a title, shelf or timeline.
  That is a stronger return path for recalling a loan. A visit to a list entry
  alone cannot establish a loan or a change to reading history.
- Mihon v0.18.0 exposes a [next unread lookup](https://github.com/mihonapp/mihon/blob/v0.18.0/app/src/main/java/eu/kanade/tachiyomi/ui/manga/MangaScreenModel.kt#L629-L632)
  and a separate [mark previous chapters operation](https://github.com/mihonapp/mihon/blob/v0.18.0/app/src/main/java/eu/kanade/tachiyomi/ui/manga/MangaScreenModel.kt#L721-L727)
  over the filtered order, accounting for descending sort
  ([Apache 2.0](https://github.com/mihonapp/mihon/blob/v0.18.0/LICENSE)).
  On a strictly sequential release list where someone has already read the
  entire earlier run, a prefix operation could save many decisions. The
  interlude example defeats that assumption. Reconsider a shortcut only for a
  reader asking to certify a known range in an authoritative sequence.

## The handoff

Use the current occurrence and one explicitly chosen unmarked occurrence.
The private marker can come from its existing exact off-page lookup. Choices
come from the current page. Paging to the intended entry keeps the operation
bounded even on a long guide. A withheld chapter cannot stand in for another
copy. Refresh after a conflict and choose again. If the reader only wants to
move the marker, **Start here** already does that. None of these decisions
belongs in a club schedule or in a file of chapter locations.
