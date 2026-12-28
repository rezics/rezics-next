# How do I get past a question I cannot answer today?

[Current contract](../../../apps/web/src/library/continue/study.md#set-aside-for-this-visit)

Use a visit hold in Library when one question blocks the next few minutes of
reading. Keep Anki for a week-long suspension or a course where answering one
card should automatically keep related questions out of today's review.

## Two keys and a train

The French edition is withdrawn. Its question about a key is due first. The
English translation asks the same question, followed by a question about a train.
In the Web Library fixture, **Next card** reached the English question. Grading it
**Recalled** brought back the French question. Another reveal failed again.
Giving it **Again** would count a memory failure and set a ten-minute retry.
We had learned nothing about the reader's memory.

From **Continue → Account bookmarks → Study cards**, set the French question
aside for this visit. Three are still due, two remain in the queue and one is
held. Open the English passage in Reader and return. Reveal it again and grade
it. The train comes next. The log, when enabled, records one grade.

**Held cards** puts the question, publication reference and due time beside
the way back. Check the bookmark for current metadata or return the question
directly. Returning hides the answer. Even a restored French chapter title
cannot establish passage access. Reveal checks the original block again.
If the edition stays unavailable, change the source deliberately or leave it
held. A replacement starts its own history.

## What Anki does with the next day

The public [study controls](https://docs.ankiweb.net/manual/studying#editing-and-more)
distinguish burying a card or note until the next day from suspending it until
the learner unsuspends it in the browser. The deck overview lets learners bring
buried cards back early. [Sibling rules](https://docs.ankiweb.net/manual/studying#siblings-and-burying)
use a shared note and scheduling state. Two identical questions alone give no
such relationship.

In Anki 25.09, the [reviewer](https://github.com/ankitects/anki/blob/25.09/qt/aqt/reviewer.py#L1128-L1159)
passes a card or note identity according to the chosen operation. The
[overview](https://github.com/ankitects/anki/blob/25.09/qt/aqt/overview.py#L152-L175)
can distinguish manual and automatic burials on return. The
[scheduler](https://github.com/ankitects/anki/blob/25.09/rslib/src/scheduler/bury_and_suspend.rs#L32-L50)
checks elapsed days and keeps [separate queue states](https://github.com/ankitects/anki/blob/25.09/rslib/src/scheduler/bury_and_suspend.rs#L96-L108)
for suspension and burial. These observations come from the manual and pinned
source files (AGPL-3.0-or-later per headers). No installed Anki review or
interoperability was tested.

## Where the boundary matters

A learner working across midnight still needs the train question next.
REZICS keeps held bookmark keys in memory for the current Account bookmarks
visit. A newly due card joins normally. An open tab can keep a hold past
tomorrow, while a reload can end it today. There is no new due timestamp to
export, infer on import or reconcile with another tab.

One bookmark identifies one question. Even two bookmarks on the same paragraph
can have independent holds. Selected graded review omits held cards. Ungraded
practice can deliberately include them. **Revisit later** applies within that
round. The held list stays available back on the schedule, even if everything
is held.

That independence can spoil a test. If two prompts ask for the French and
English sides of the same vocabulary note, one answer can give away the other.
Use Anki's sibling options for that course. If a chapter is withdrawn for a
term, suspension is also a better fit than setting it aside again each visit.
