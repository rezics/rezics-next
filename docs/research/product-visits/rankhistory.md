# Did the book move, or did I change my mind?

[Current contract](../../../apps/web/src/threads/subject-boards/README.md#comparing-versions)

A reader comes back to a ranking after finishing a series. They have two
editions of the same book, a new favorite and an unfinished volume. Their
September file shows where each book stood then. Moving one book back to
its old number can introduce a disagreement with a different book.

## What should survive a second pass?

[TierMaker Media's board tools](https://tiermaker.com/how-to/#media-board)
describe duplicating one tile or the whole set and changing individual
captions. The [guide](https://tiermaker.com/how-to/#media) also distinguishes
a downloaded picture that contains local photos from results that can be
published. I read the instructions without publishing a list. Two copies can
be intentional. A picture alone gives Rank no dependable way to identify
which copy changed places.

A [Flickchart staff account from 2011](https://www.flickchart.com/blog/lost-in-stagnation-or-how-i-realized-i-had-a-new-1-movie)
describes revisiting the top twenty and reconsidering the actual choices
behind an entrenched favorite. This is a first-person example of revising a
preference. I did not verify a current Flickchart feature. In Rank, inspect
the conflicting pairs before choosing a number.

[Ranked List Maker](https://github.com/Loic-lhf/RankedList/blob/bb736a965acc5160dc4ba84da7970ffd3543e4c0/README.md)
([MIT](https://github.com/Loic-lhf/RankedList/blob/bb736a965acc5160dc4ba84da7970ffd3543e4c0/LICENSE))
takes a different route. Its [export](https://github.com/Loic-lhf/RankedList/blob/bb736a965acc5160dc4ba84da7970ffd3543e4c0/js/app.js#L465-L476)
separates the resulting order from individual duels, including ties. On
[import](https://github.com/Loic-lhf/RankedList/blob/bb736a965acc5160dc4ba84da7970ffd3543e4c0/js/app.js#L68-L76),
it normalizes names to lowercase and [indexes items by name](https://github.com/Loic-lhf/RankedList/blob/bb736a965acc5160dc4ba84da7970ffd3543e4c0/js/app.js#L148-L152)
to restore history. These are source observations. I did not run that
application. Such an index has only one slot for two books named Hollow.
A complete order also cannot recover the sequence of duels a reader saw.

## Which file is this?

Open the current ranking in [Rank](../../products/community/boards.md#revisit-a-ranking-after-reading-more).
In Challenge choose an earlier editable download of the same board.
Match name, Subject ID and occurrence key. A rename or a replacement can
therefore appear as a missing entry on each side. A file with no matches
needs another selection. For a friend's independent answer, use the separate
comparison by name and Subject ID. Challenge deliberately changes keys.
Repeated names for the same Subject stay ambiguous in that comparison.

In the [local reading example](../../../apps/web/src/stories/community/authoring/rank.stories.tsx)
September puts the first edition of Hollow second and large print fifth.
December puts large print third and the first edition fourth. Both editions
count. The five shared placements produce ten pairs, six unchanged and
four reversed. Pebble and Glass have left the board. Anchor has joined.
Low sun and Sails each have an unplaced side.

Linen went from sixth to fifth. **Moved** finds it. **Disputed** leaves
it out because every shared book that was above it is still above it.
Now choose large print, use **Find rank** and put it fifth again.
It agrees with September's number and passes the first edition back.
But Linen now comes before large print. **Disputed** still finds that
edition. Keeping only absolute movements would have hidden this new conflict.

## Where to stop

On a tier list, entries in the same row tie. Changing a tier name can
invalidate a numeric comparison even though a pair still has an order.
Compare the pair and revise a local tier. A missing book or a skipped
choice supplies no preference. Undo or discard before returning to the
board, or apply the reviewed order and keep a separate editable copy.

Use two files for a private revision or an exchange with a friend. The reader
identifies the earlier file. There is no automatic timeline, verified voter,
proof of chronology or import of another person's notes. For a discussion
involving more ballots, use the [group comparison](rankcircle.md).
