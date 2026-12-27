# Can two friends rank a cast independently?

[Current contract](../../../apps/web/src/threads/subject-boards/README.md#independent-challenges)

**Use Rank for two people willing to exchange files.** Start from a reviewed,
shuffled pool. Each person keeps their own board until they want to compare.
This works for a disagreement about two characters even if one reader skipped
a chapter. Keep a hosted voting tool for a live audience, a changing public
template or a result that must count each person once.

## What travels to the second person?

[TierMaker’s guide](https://tiermaker.com/how-to/) separates a reusable image
bank, one person's arranged rows and a downloaded picture. Its template
instructions describe signing in and publishing, with a single-use browser
option for personal work. Its live voting instructions allow skipping an image
and returning. They also describe showing running totals and deriving a group
result. These are documented operations. I did not publish a template or join
a vote.

A common bank and an explicit skip fit the two-reader visit. Running totals would
give the second reader a hint. Even clearing placements is insufficient here.
The [ordinary reset](../../../apps/web/src/threads/subject-boards/layout-model.ts)
walks cells in display order. A blank pool can still begin with the sender's
favorite. A copied occurrence key might even say which place it occupied.
Rank constructs a separate file, with fresh keys and a shuffled pool. The sender
can inspect the names and tier labels before downloading. A label like “winner”
still gives the answer away. Change it before creating the file.

## Can each reader finish?

The public [Pub Meeple Ranking Engine](https://www.pubmeeple.com/ranking-engine)
offered Characters, a staged list, ranking and result flow, and a previous-session
prompt. Its contextual help describes returning to earlier steps, discarding
session data and restrictions on editing shared templates after answers arrive.
I left the prior session untouched. The [earlier paired-choice visit](../../../apps/web/src/threads/subject-boards/README.md#placing-one-entry)
covers a four-entry run. For Rank the useful recovery point is a reviewed board
with a known set of unplaced items. Saving it does not save a half-answered
question or an undo history.

Two source readings inform different choices.

- [Sort Anything at cb5cbfd](https://github.com/hamproductions/sort-anything/blob/cb5cbfd0e416c108722fa517fc10fe6451b46ba2/README.md)
  describes resuming locally, sharing by URL and starting from an existing
  ranking. Its [engine](https://github.com/hamproductions/sort-anything/blob/cb5cbfd0e416c108722fa517fc10fe6451b46ba2/src/lib/engine.ts)
  distinguishes a fresh merge from inserting pending entries among ranked groups.
  The latter lets a reader finish a partial order without repeating earlier
  decisions. I did not establish a repository-wide licence. No code was reused.
- [charasort at d75ca67](https://github.com/execfera/charasort/tree/d75ca6731ce78ceb8ee17b7d97f4ea4b83f417d2)
  ([MIT](https://github.com/execfera/charasort/blob/d75ca6731ce78ceb8ee17b7d97f4ea4b83f417d2/LICENSE.md))
  documents retaining dated datasets so old links remain readable.
  Its [sorter](https://github.com/execfera/charasort/blob/d75ca6731ce78ceb8ee17b7d97f4ea4b83f417d2/src/js/main.js)
  shuffles the input, records tied entries and retains prior state for undo.
  In Rank the file fixes membership. A linked Subject still depends on current
  disclosure. Use tiers when equal preferences matter. Numbered answers remain
  strict orders.

## Does a different number mean disagreement?

In the [local Harbour crew example](../../../apps/web/src/stories/community/authoring/rank.stories.tsx),
one reader ranks Cove, Rowan, Tarn and Lark in that order, leaving Kestrel out.
The friend ties Rowan with Tarn above Cove, then places Kestrel. Lark is absent
and a new candidate, Gale, is unplaced. Three shared placements give three
pairs. Cove trades places with both Rowan and Tarn. The remaining pair is tied
on just one side. Neither Lark nor Kestrel lost a contest.

Now remove Cove from the second file and break the tie in Rowan's favor.
Rowan and Tarn both move up a number, yet the only comparable pair agrees.
A count of changed numbers would reverse the conclusion. Inspect the
[matched pairs](../../../apps/web/src/threads/subject-boards/challenge-model.ts)
before treating movement as a difference. When two appearances have the same
name and Subject ID, give each a distinct label before the exchange. If identity
or an unchanged ballot must be certified, editable files cannot establish it.
