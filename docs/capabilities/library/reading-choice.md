# Pick a book

In **Books → Discover** choose **Pick a book**. The current search draft is a starting
point. From **Library → Books by work**, the initial source is your bookshelf. Change the
source at any time before searching. The request, proposed filters and results stay in
the current visit. They do not become a saved search, a feed subscription or a review.

From the results, [refine a search with your assistant](../../products/platform/agent-handoff.md#refine-a-book-search).
Keep individual filter changes and edit them before running the next search.

## A light book for tonight

> 今晚想读一本轻松的，中文，20 万字以内，不要悲剧，最好是我已经买了但没读的。

Choose **Turn this into filters with AI** and select [how to run the model](../knowledge/ai.md).
An agent can perform the same task with the [Reading tools](../../../apps/web/public/agents/skills/rezics-reading/SKILL.md).
You can also set filters directly. Check the proposed filters before choosing **Find books**.
Try the [private shelf](https://storybook.rezics.com/?path=/story/books-choice--my-shelf)
and [compare the evidence](../../journeys/discovery.md#try-pick-a-book-with-your-own-model) for the exact edition.

| Requested | Evidence and decision |
| --- | --- |
| Chinese | An explicit `zh` language or a more specific tag such as `zh-Hans` on that work or edition. A translated title alone cannot establish language. |
| At most 200,000 characters | Apply the inclusive maximum to one character count without a range. A contributor can supply an estimate. Pages, words and audio length use different units. |
| Light | The reader asked for a mood. Pace and difficulty stay open. Show the number of supporting readers and the contributing sample. |
| Avoid tragedy | Any matching warning from a reader or a verified creator rules the book out, even in the presence of a contrary declaration. Missing information stays unconfirmed. No vote guarantees the ending. |
| Ideally bought and unread | Rank recorded purchases and unstarted books first. An owned copy may be a gift. Mark purchases privately in [Copies](copies.md#how-you-got-a-copy). |
| Tonight | No page rate, duration limit or time zone follows from that word alone. |

Multiple requested moods and areas of focus each need reader support. Pace and difficulty
use the leading reported value. Ties are unknown. To clear a warning filter the author must
explicitly declare no warnings or the readers must explicitly report none with no contrary
reports or other declaration. A list of unrelated warnings cannot establish that an omitted
warning is absent. [How it reads](reading-signals.md) explains the independent audiences.

The model can leave conditions unresolved. They keep results in **Needs checking** until
the reader decides to remove or replace them. The editor shows the actual search predicate.
Changing free text retires the previous reply. Editing filters, applying reading patterns
or starting a search cancels an unfinished reply on this device. Editing filters never
calls a model. Approving a Wallet request also cancels an unfinished device reply.
Finish reviewing the payment before editing the proposed filters.

## Choose the evidence

- Search the public book catalogue with optional literal keywords, look at a book’s
  editions, inspect a collection or choose a numbered series. A series reference can
  be an exact volume or a series with a known last number.
- With private access choose your whole shelf, planned books, owned copies, or
  [Read next](reading-shelf.md#read-next). Opt into a personal check to add exact copy
  and progress evidence to a catalogue, collection, edition or series search.
- Resume a session with no recorded activity on the subject for 30 days. Or trace the
  next numbered volume from completed entries and reading sessions. Gaps, multiple
  links, unresolved identities and restricted facts never justify guessing a sequel.
- On request, read a selected year's [feedback](reading-report.md) to suggest moods
  and pace. Each completion with an answer counts once, including rereads. Only choices
  above half of their respective answers qualify. Check sample sizes first. Apply
  suggestions explicitly. A popular mood in a reader’s history is descriptive evidence.

Unstarted means no recorded start for the exact subject after a complete admitted check,
including [linked edition evidence](reading-shelf.md#caller-and-continuation). The reader
may have read elsewhere. Unknown personal evidence earns no preference. For a required
filter it moves the candidate to **Needs checking**.

## Check a whole series

A personal agent can [walk one chosen series](../../../apps/web/public/agents/skills/rezics-reading/SKILL.md#check-the-gaps-in-one-book-series)
with the reader’s permission. The next-volume picker answers a different question. In a
catalogue with books numbered 2 and 4 it must stop when looking for 3. A series check must
reach 4, show both sources and flag a possible gap without offering a guessed volume.
Keep ties and unnumbered placements. A verified edition has its own citation to its work.

**Recorded** means this exact Subject has a status, a recorded start or an owned copy.
**Unrecorded** requires a complete negative check on that Subject. A planned, unread copy
can already be recorded. A work can be finished while one edition has no recorded start.
Unknown facts, withheld rows and unfinished windows cannot establish absence. No catalogue
statement or Library answer in this review establishes permission to read the text.

The [review file](../../../packages/client/src/agent/series-contract.ts) holds a series
revision and release and up to five selected catalogue references. Each identifies a
Global statement by holder, property, statement ID, assertion revision and release. A native
position also travels with the membership. No label, cursor, reader ID, session, private
answer or model recommendation becomes trusted evidence. A file is a selection and may
skip arbitrary volumes. Only a fresh catalogue neighbor can support a new gap notice.

A [position seek](../../../services/kernel/src/semantic/docs/relations.md) for volume 2
can yield only 2 and a continuation. The next page can be empty too. Continue the
[order check](../../../packages/client/src/agent/series-order.ts) to its first disclosed
neighbor or exhaustion. While the check is incomplete, withhold the gap. If the next
numbered neighbor is 4, cite both placements. If 3 intervenes, retire the old pair.
An unverified neighbor ends the check with uncertainty. Never skip it to find another
number. Each continuation reopens the series and exact anchor. A new disclosure near the
anchor takes priority over a remembered position. These are live pages and can change.
[Open and edit a proposal in Lists](../../products/personal/collections.md#review-a-series).

## Read, compare and act

The two lists each show up to five results. Fewer missing requirements come first. At
each level of evidence, show the best match for each work before filling spare places
with additional editions. More confirmed preferences win, keeping the current order
on ties. A verified work link can change placement only. It never transfers votes,
purchase status or progress. Without a link, even identical titles remain separate.
When comparing editions of one work, all five places are available to those editions.

Open **Why these books?** for exclusion counts. Several filters can exclude the same book. A later exact
match can replace an earlier suggestion. Use **Compare more books** or, for a personal or
selected list, **Compare the rest**. Pause and resume in this visit. A busy source retains
the current step. Restart after access or source changes. A sparse page with a continuation
leaves the search open. The count describes checked records, including repeated placements.
When the same visible volume appears again, a fresh start or a changed edition link can remove
the old suggestion without adding a new match. An unavailable row discloses no identity. An
earlier result is a snapshot, so recheck the edition before acting on it.

For readers with [Platform Agent access](../../../services/kernel/src/access/gates/README.md#platform-agent),
**Compare with Platform Agent** opens an optional Wallet request. Select two to five confirmed matches
and edit the question. Review the numbered facts and price. A comparison omits account IDs,
progress, ownership and warning records. Review each reason beside its cited fact, move
individual books and choose **Use this order**. Unselected books keep their positions.
**Restore original order** or continue the search to return to native ranking. Checking
more books retires the previous comparison. Its last payment stays available under
**Book comparison · Quote details** in the same search. The proposal never edits the queue.

A book's **Personalized introduction** uses a separately reviewed request and a short list
of public facts. If another scan revises those facts for the same book, the old introduction
and its outstanding replies expire. You can still inspect the last payment in that row.
Skip this control for a fully manual choice.

Review a specific edition and the current private queue before adding it. A lost queue
response can be retried with the same key. The queue keeps its own order and changes no
status, feedback, goal or ownership.

[Source windows and costs](../../../services/kernel/src/library/cost-entries.md#picking-a-book)
cover the SDK and Web calls. For a trusted personal host see the
[CLI and MCP example](../../../examples/agents/README.md#pick-a-book-with-a-personal-agent).
