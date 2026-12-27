# Can a club explain why two choices are close?

[Current contract](../../../apps/web/src/threads/subject-boards/README.md#group-comparison)

**Use Rank for a discussion among people willing to exchange independent files.**
Start with the organizer’s current challenge, even an unplaced one. Compare the
returned files and check the evidence for one pair before announcing a result.
If the club must certify a winner, control eligibility or count each person
once, use an election service that can enforce those rules. Someone can edit
or regenerate a file.

## What is one contribution?

On [TierMaker’s Fruit page](https://tiermaker.com/categories/food-and-drink/fruit-tier-list-7800)
the public result ran from S+ to D. At the visit the page described an average
over 887 submitted lists. It offered a remix, the template and pages of
individual lists. Its inclusion rule requires signing in and publishing. Saving
an image alone does not contribute. The page did not establish how every missing
fruit or renamed row affects the average. I did not publish a list.

Keep the separation between an individual arrangement and the decision to
include it. In [Rank](../../products/community/boards.md#compare-a-groups-answers)
the organizer can leave their own answer unchecked. A file name like
`Your answer.rezics-board.json` can denote several independent downloads. A
number beside each file lets the organizer remove the second one. Renaming
an exact copy cannot turn it into another contribution.

The public [Pub Meeple Ranking Engine](https://www.pubmeeple.com/ranking-engine)
offers a category, list, ranking and result sequence. The
[earlier placement visit](../../../apps/web/src/threads/subject-boards/README.md#placing-one-entry)
followed a single list through paired choices. [Sort Anything’s engine at cb5cbfd](https://github.com/hamproductions/sort-anything/blob/cb5cbfd0e416c108722fa517fc10fe6451b46ba2/src/lib/engine.ts)
can insert pending items against the middle ranked group and join that group
on a tie. I could not establish a project licence. A guided ranking can imply
orders the reader never saw as direct questions. Rank compares finished
placements, including shared tiers. It cannot report how people answered
individual prompts.

## Which result can a reader check?

[OpaVote’s explanation](https://opavote.com/methods/condorcet-voting) describes
a matrix of head-to-head counts and the possibility of cycles. Its linked
[demonstration results](https://opavote.com/results/5654402576678912/3) showed
a five-candidate contest, a Beatpath result and a pairwise matrix. One cell
read 11,072 to 10,726. Reversing the row and column reversed the counts. Their
sum was below the 22,212 valid ballots shown. The difference alone cannot
explain the missing comparisons. I viewed the public page without downloading
or recounting ballots.

[Condorcet PHP’s pairwise implementation](https://github.com/julien-boudry/Condorcet/blob/e86a1fd8e03215ab72541fdccac8966c3f74c162/src/Algo/Pairwise/Pairwise.php)
tracks victories, defeats and equal ranks, and can subtract a contribution.
Its [ranking context](https://github.com/julien-boudry/Condorcet/blob/e86a1fd8e03215ab72541fdccac8966c3f74c162/src/Vote.php)
can append omitted candidates together in last place under the implicit
ranking rule. This is a source reading at e86a1fd under the
[MIT licence](https://github.com/julien-boudry/Condorcet/blob/e86a1fd8e03215ab72541fdccac8966c3f74c162/LICENSE.txt).
For a reading club, someone may have skipped an unfamiliar character.
Last place would invent a preference. Recompute from the checked sources
and retain missing, unplaced and duplicate reasons for inspection. On a
phone, select a name and one opponent instead of scrolling across 200 columns.

## When does the recommendation change?

Give two readers short rosters. Both put Cove first and Rowan second.
A third reader puts Rowan first and Cove tenth. Mean position favors Rowan
(1.67 versus 4), while two of the three orders favor Cove. Remove that third
file and both methods favor Cove. If the task really is to average marks on
a fixed scale, require common labels and complete answers first.

In the [local Harbour crew example](../../../apps/web/src/stories/community/authoring/rank.stories.tsx)
one answer prefers Cove, one prefers Rowan and the third ties them. Each has
one strict preference in its favor. The tie supplies evidence. Removing the
second file leaves one preference for Cove and one tie. Compare Kestrel
and Lark instead. No file places both. Calling that another draw would give
the club the wrong next question. Ask for more comparisons. If three orders
cycle, even complete coverage need not settle a winner. The organizer still
owns that decision.
