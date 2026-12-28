# Where was I in my practice round?

[Current contract](../../../apps/web/src/library/continue/study.md#pause-practice)

I have 40 questions for French I. Two translations ask the same question about
a key. I mark both to revisit, finish a question about the train and reveal
the answer to the next one. My train arrives. Tomorrow I want the same
question with its answer hidden, then my two translations in order.

In the Web Library fixture, reopening the saved set after reloading gave me
40 questions and no revisit marks. The set had correctly preserved membership.
The missing information was my position and the order of the second pass.

## What other tools preserve

[Anki's filtered deck guide](https://docs.ankiweb.net/manual/filtered-decks)
describes preview with rescheduling turned off. The learner can practise and
return cards to their original decks with their scheduling intact. That
separation matters here because a question can become due during a break.
A new selection based on today's due dates would change the order.

Moodle's [quiz overview](https://github.com/moodle/moodle/blob/v4.5.0/mod/quiz/view.php)
checks the current user's unfinished attempt and evaluates expiry. Its
[start handler](https://github.com/moodle/moodle/blob/v4.5.0/mod/quiz/startattempt.php)
checks access before directing the learner to an existing attempt and page.
This is a reading of Moodle v4.5.0 source under GPL-3.0-or-later and public
Anki documentation. I did not take a Moodle quiz or run an Anki session.

## Keeping a place without keeping an answer

Give **Pause practice** a place beside **Back to schedule** in ungraded Study.
On a phone a short explanation and both actions fit above the question.
Put **Resume practice** above the regular review question where the learner
returns, with the saved counts, expiry and a publication reference. A
confirmation names the existing position before another round replaces it.

An explicit pause keeps two lists of exact keys. A reworded question or
changed answer range leaves the saved round, even when the bookmark is
unchanged. A missed or newly due card stays in its original place. A missing
bookmark is only discovered when checked. No chapter has to be fetched to
resume. A second pause records the new position. Reloading between pauses
returns to the last one.

## Returning halfway through

In the local fixture I gave two passages extra bookmark IDs to make all 40
questions answerable. On desktop with a keyboard and at phone width with
touch, I marked two, finished 18 and revealed question 21. A failed save
left the queue in place. After retrying, I reloaded and resumed with 20
remaining, two marked and no answer showing. Finishing those 20 brought
back the two translations in order. The pause cleared after the last
answer without changing the cards or the 40-member set.

Two books called *A Key to the Station* made a useful second check. The
first question was identical in both. A short publication reference on the
pause and on each question let me distinguish the locksmith's version
from the last boat. Putting the pause after deck management would have
made me pass the scheduled question for the other book before finding it.

## When a local pause falls short

The same mechanism would be a poor fit for a timed course assessment. If
a student submits question 18 on a school computer and opens question 19
on a phone, the school needs a durable record of submitted answers, a
trusted clock and a cross-device attempt owner. A private browser queue
cannot provide that evidence. Keep graded work on the existing schedule.
