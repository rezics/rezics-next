# Marking the episodes on one page

[Current contract](../../capabilities/library/episode-progress.md#select-unmarked-episodes-on-one-page)

A viewer has just rewatched a short season except for one of three
entries called “4”. One special already has a mark. Another has left
the catalogue. The viewer wants to keep that older mark until they
decide what it meant. A button that completes everything up to the
last number cannot express those choices.

## What does a single action cover?

Simkl's [last aired episode guide](https://support.simkl.org/knowledgebase/articles/425851-can-i-mark-as-watched-until-last-aired-episode)
describes catching up across seasons and adding a show to the watchlist.
Its [support response about marking episodes](https://support.simkl.org/forums/264009-top-ideas-from-the-community/suggestions/33362980-easy-marked-as-watch-all-episodes)
describes several starting points, including a prompt about previous
episodes after choosing one. An [episode editing request](https://support.simkl.org/forums/264009-top-ideas-from-the-community/suggestions/49402940-extend-the-mark-as-watched-functionality-of-summ?category_id=86443)
describes looking up the last episode in one tab, then having to find
it again in the summary to make the change. A commenter reports seeing
no prompt and finding bulk selection in the episode editor instead.
These are user reports. The practical lesson is to put selection beside
the list where people identify their episodes.

The [SeriesGuide 52 release announcement](https://discuss.seriesgui.de/t/seriesguide-52-improves-search-adds-only-premieres-calendar-option/567)
describes an inclusive cutoff for marking previous episodes and a way
to move between details and the episode list on a phone. An explicit
cutoff suits a viewer recreating an uninterrupted viewing history. A
person who saw all 60 episodes in release order could finish in one
action there. With 20 rows per page here, that person must review at
least three drafts. If the product had an authoritative release order
including specials and a command for that exact range, a cutoff would
be a better fit for that job. Today's checklist cannot infer either
from an ordinal or a scalar amount. These observations come from
published material, without using external accounts.

## A page can still hide selections

In TanStack Table v8.21.3
([MIT](https://github.com/TanStack/table/blob/v8.21.3/LICENSE)),
[the page handler](https://github.com/TanStack/table/blob/v8.21.3/packages/table-core/src/features/RowSelection.ts#L255-L270)
copies earlier state and walks the current row model. A caller can
supply the desired state explicitly. The
[selection guide](https://github.com/TanStack/table/blob/v8.21.3/docs/guide/row-selection.md#L37-L65)
warns that selected IDs can survive outside a manually paged model.
Consequently, counting visible checks alone cannot establish what will
be saved. We adopted the explicit page scope and stable identity. The
[checklist controller](../../../apps/web/src/library/episode-checklist/controller.ts)
also checks the existing draft against that inspection, includes only
eligible unmarked members and validates the whole proposal together.
No page is fetched to fill spare places.

## Returning to the draft

In a local Web session with synthetic data, I opened **Episode checklist**
on a page with 20 episodes and three marks. Previously the other 17
needed individual checks. I staged the removal of the first mark and
checked the first of two identical 4s. **Select unmarked on this page**
offered 16 more. I unticked the other 4 and opened review. The proposed
16 marks included only the intended 4, with its distinguishing reference.
The one removal appeared separately.

On both desktop and a narrow phone, cancelling returned focus to review.
Undoing the page selection left the two edits I had made by hand.
Discarding those unlocked the next page, where four of five episodes
were available to select. In a separate pass I confirmed 17 additions
and three removals together. The fresh inspection showed exactly 17
marks. Returning through the second page preserved that result and its
single existing mark. The third “4” on that second page stayed unmarked.

I also tried a single page containing three identical 4s, a marked
special, another unmarked special, an unavailable entry and two detached
specials. The four eligible additions appeared together. Skipping the
middle 4 left both other references in review. After saving, the first
unmarked link returned me to the exact 4 I skipped. A detached mark
could still be cleared individually. The page action left it alone.

Changing the progress amount during a draft advanced the shared session
revision. The old review disappeared. Restarting the checklist returned
focus to page one with the original three marks, and I could select the
17 unmarked episodes again. This is the cost of keeping a draft local
to one inspection. It cannot silently follow progress onto a new revision,
another page or a file comparison.
