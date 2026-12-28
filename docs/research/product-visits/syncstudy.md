# A practice round on the next device

[Current contract](../../../apps/web/src/library/continue/study.md#sync-the-study-deck)

A reader rates one question before losing the connection and pauses practice
with a second question to revisit. A cards file carries schedules and totals.
A set file carries membership. Neither file restores the log or the order of
the remaining questions.

[Anki’s sync manual](https://docs.ankiweb.net/manual/syncing) explains why the
first transfer can need a choice when both sides already contain work. Its later
automatic sync gives a useful standard for daily study. [Joplin’s conflict
guide](https://joplinapp.org/help/apps/conflict/) describes what can happen
when a second device edits before downloading the latest note. A timestamp
alone does not say which version the reader intended.

## The unit of choice

Signed-in readers can pause the deck separately on each device. Keep the question, schedule,
optional log, sets and saved pause in [one deck](../../../apps/web/src/library/continue/study-sync.ts).
A deletion can then retire a membership and skip a paused question in the same
transaction. Merge independent card edits against the last common version.
If a single question has competing changes, show the differences and make the
whole-deck choice explicit. Never send the passage used as an answer.

[Personal notes](../../../apps/web/src/library/continue/stored-notes.ts)
need a smaller choice. A reader can keep the account wording on one bookmark
without replacing an unrelated observation on an ordered pair. Give each
its own record and keep the two sync controls separate.

## Observed in Web Library

In the signed-in synthetic bookmark directory I turned on sync after saving a
question. I graded it with the browser offline, came back online and saved
a two-card set and a practice pause. With empty browser storage the same
account fixture restored the grade, due date, set and both queues. Resume
opened the next question with its answer hidden.

I also returned an earlier device copy to the same fixture. Deleting one
card and rewording the other offline kept the surviving question and grade,
with one retired membership. Competing wording at one bookmark instead
offered a choice. Deleting a passage note kept its bookmark and saved pair.
These observations used a local account service fixture and isolated browser
data. They establish neither deployed access nor offline chapter rights.
