# Can a reader rehearse missed answers without moving the next review?

[Current contract](../../../apps/web/src/library/continue/study.md#practice-missed-cards)

**Yes, for questions saved in this browser.** Give the reader one ungraded round across
publications. Let them carry just the questions they choose into the next round. Keep a
scheduled review due even if the reader finds the answer during practice.

## How other products separate the decisions

**Which cards?** The public [Anki Custom Study manual](https://docs.ankiweb.net/manual/filtered-decks#custom-study)
offers a lookback for forgotten cards. The [filtered deck builder](https://docs.ankiweb.net/manual/filtered-decks#creating-manually)
also lets a learner order results by lapse count before applying a size limit. The first
choice needs dated events. The second needs counts. A repeated miss on a card due tomorrow
would disappear from a due-only search.

**Which history changes?** Anki's [rescheduling setting](https://docs.ankiweb.net/manual/filtered-decks#rescheduling)
normally lets a filtered review change the home schedule. Disabling it gives a preview.
In [Anki 25.09, filtered.rs](https://github.com/ankitects/anki/blob/25.09/rslib/src/scheduler/states/filtered.rs)
(AGPL-3.0-or-later, per file header), the two states delegate to different transitions.
A request for the review state returns none for preview and consults the original state for
rescheduling. We take the separation of actions from this example. REZICS has no need to
move cards between decks or configure a second set of delays.

**Where does the group come from?** In RemNote's public
[Practicing Specific Flashcards](https://help.remnote.com/en/articles/6904503-practicing-specific-flashcards),
the illustrated card table offers due or all cards after filtering. A document or folder
can also supply the set. Practicing all can count early answers toward future scheduling,
with an option to leave them out. The [reset guide](https://help.remnote.com/en/articles/7230389-resetting-flashcard-scheduling)
describes leaving and resuming a pass. These are documentation and source observations,
without a signed-in session or a measurement of learning outcomes.

## Follow one question

Consider two bookmarks named *The key* and two cards asking where the key ended up.
One chapter describes a sleeve. In the other, Mara finds a brass key under a step.
A title match cannot settle the question.

1. From **Library → Continue → Account bookmarks → Study cards**, start with the
   [reader's deck](../../../apps/web/src/library/continue/study-deck.ts), even if the
   second publication is on another page. Use every positive miss count, highest first.
   A due question with no misses remains in scheduled review.
2. Check the publication before recall. Reveal the original paragraph and chapter,
   or open the saved position in Reader. A withdrawn chapter cannot be replaced by a
   similarly named one. Return to the hidden question and add “Mara” to the prompt.
   That edit keeps the interval. Choosing a different passage changes what is being
   learned and requires an explicit save with the reset visible.
3. Mark the question for another pass, finish the others and return to just that
   question. [Practice](../../../apps/web/src/library/continue/study-practice.tsx)
   owns this temporary selection. The schedule owns grades. No answer history needs
   to cross that boundary. A reader who needs to switch devices mid-round still
   needs a different tool.

## When the recommendation reverses

A reader has five minutes to revisit only yesterday's errors. A card missed six times
last year but mastered since comes before one missed once yesterday. With fifty old
cards like the first, the reader might never reach the fresh error. Anki's dated
filter fits that task better. Even a short interval cannot identify the date of the
last miss here. A date filter needs an explicit history decision first.
