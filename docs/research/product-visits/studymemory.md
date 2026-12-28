# Which questions did I miss this week?

[Current contract](../../../apps/web/src/library/continue/study.md#review-log)

**Use the saved log to choose what to rehearse.** A question missed twice this
morning deserves attention even if another has ten misses from years ago.
Keep **Practice missed cards** on the schedule for readers who want to work
from all their counters, including people who never enable the log.

## What the evidence supports

The [Anki statistics manual](https://docs.ankiweb.net/manual/stats#today)
counts answers, so returning to a card later today adds another review.
Its [scope rules](https://docs.ankiweb.net/manual/stats#more) matter when cards
disappear. A deleted card can contribute to collection history even though it
has left the deck. In [Anki 25.09 card statistics](https://github.com/ankitects/anki/blob/25.09/rslib/src/stats/card.rs#L79-L110)
(AGPL-3.0-or-later), the card's repetition and lapse counts are separate from
the review records. These observations support counting decisions and showing
how many distinct questions produced them. Keeping deleted questions in our
practice results would leave the reader nowhere to go.

[RemNote's statistics guide](https://help.remnote.com/en/articles/7970392-flashcard-statistics#h_2299d5590f)
starts with daily activity. In the [individual review history](https://help.remnote.com/en/articles/7970392-flashcard-statistics#h_a5168b90a0)
a pending review appears before its answer is committed. The table orders
decisions oldest first. Here the urgent task is finding a recent mistake.
Put the latest grade first and let the reader narrow the list to one question.
Only a completed grade transaction qualifies. A reader may have to stop at a
missing bookmark before they even see the answer.

The [KOReader v2025.10 Vocabulary Builder database](https://github.com/koreader/koreader/blob/v2025.10/plugins/vocabbuilder.koplugin/db.lua#L12-L31)
stores a word with a book reference, review time, due date, count and streak.
Its [review and undo logic](https://github.com/koreader/koreader/blob/v2025.10/plugins/vocabbuilder.koplugin/db.lua#L220-L275)
can decrease the count on failure and restart a short interval.
That counter can guide scheduling without telling us how many times someone
answered today. Treating it as an event count would lose information.
See the [release license](https://github.com/koreader/koreader/blob/v2025.10/COPYING)
(GNU AGPL v3). These comparisons come from public documentation and source
inspection. They do not measure learning outcomes or reproduce native sessions.

## From the list to a second attempt

In the mounted Web Library, **Continue → Account bookmarks → Study cards** opened
a synthetic five-card deck. Each card already counted six reviews. After another
miss, only the last change was available for Undo. Moving to the next question
gave no way to see the sequence.

With **Review log** enabled, I graded three due questions just before local
midnight, two **Again** and one **Easy**. The open **Today** list emptied at
midnight. **Last 7 days** still had three decisions. On the first two questions
I then chose **Again** and **Recalled**. Five choices on three cards produced
three misses. **Most missed** placed the twice-missed question first and still
showed that the other had been recalled. This is why the latest grade belongs
next to the miss count.

I undid the retry and rehearsed the two missed questions. Showing an answer,
finishing one and setting the second aside left the stored deck version unchanged.
Opening the first question from its row and editing it preserved both dated misses.
Two other rows had identical questions from different publications. With one
translation withdrawn and the other bookmark removed, each led to its own
unavailable source and neither supplied an answer or a way to grade it.

These were synthetic English desktop and phone-width visits with a controlled
device clock, local browser storage and simulated catalogue access. The reader's
private deck owns the log. The publication still controls what can be shown.

## When a retry hides the week's only miss

An [Anki learner](https://forums.ankiweb.net/t/filtered-deck-for-recent-frequently-failed-cards/6091)
wanted to rework the ten questions missed most often each weekend. Their hundreds
of daily reviews could fill the REZICS log in a day. [Anki's search](https://docs.ankiweb.net/manual/searching#answered)
finds cards marked **Again** in seven days with `rated:7:1`. Finding a single
miss and ranking by the number of misses answer different questions.

For the mounted [Study cards story](../../../apps/web/src/stories/library/shelf/library-page-states.stories.tsx),
I seeded a local deck with one **Again** and 255 other cards recalled that day.
On desktop and phone, revealing the first answer and choosing **Recalled** saved
grade 257. **Last 7 days** then showed 256 grades and zero misses. **This question
only** showed one grade and zero misses. The card still counted two reviews and
one miss. **Practice all missed cards** reopened that question without grading it.
Undo restored the dated miss. Both logs held 256 entries.

The length and oldest date cannot tell us what was lost. Compare each current
card with the whole log before applying a date filter. A grade retained outside
the week already has a date. A miss counted only on a card could belong to any
week. Never assign it to the date of a later success.

## A decision that changes with the goal

A learner imports a card showing six reviews and two misses. Those misses
could both be from yesterday or from last spring. Even a precise next due time
cannot settle that. A [file transfer](../../../apps/web/src/library/continue/study.md#transfer-cards)
carries the schedule and counters. Replacing the card removes its old log entries.
A question edited in place shows the current wording, so a saved grade cannot
establish the wording at the time of an answer either.

For a tutor who needs every first attempt over a term, **do not use this log**.
One high-volume weekend can displace the start of the term. Removing a card
can remove every miss for it. That task would require an agreed retention
period, historical question identity and a way to reconcile devices and
withdrawals. The private practice queue makes none of those promises.
