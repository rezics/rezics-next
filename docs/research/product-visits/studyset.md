# Can I study the same course tomorrow?

[Current contract](../../../apps/web/src/library/continue/study.md#saved-sets)

Keep a named selection when the reading list is fixed and the review dates
change. Use a course folder or a rebuilt search when new material should
automatically enter the course.

## What counts as the same course?

The public [MIT French I calendar](https://ocw.mit.edu/courses/21g-301-french-i-fall-2004/pages/calendar/)
puts the preliminary chapter and chapter one together for the first exam on
day ten. The second exam covers chapter two. A learner could spend days eight
and nine reviewing the same handpicked questions, including just one of two
translations. That example is my interpretation of the Fall 2004 schedule.
The course does not prescribe a flashcard application.

[RemNote's practice guide](https://help.remnote.com/en/articles/6904503-practicing-specific-flashcards)
shows a due count on a document, practicing from a folder, and grouping cards
from different documents by tagging a parent. Its card table can narrow a group
and offer spaced repetition or all cards. A parent tag is especially useful when
another lecture arrives under the same heading.

[Anki filtered decks](https://docs.ankiweb.net/manual/filtered-decks) retain
search options for **Rebuild**. Emptying one sends cards home. Deleting it also
removes the filter. [Rescheduling](https://docs.ankiweb.net/manual/filtered-decks#rescheduling)
can be switched off for preview. The [Anki 25.09 builder](https://github.com/ankitects/anki/blob/25.09/rslib/src/scheduler/filtered/mod.rs#L103-L140)
(AGPL-3.0-or-later per file header) excludes suspended, buried and already
filtered cards and applies search order and limits before moving matches.
These are public documentation and pinned source observations. I did not
study with a live account or compare retention outcomes.

## When a saved search would give the wrong answer

In the Web Library example two editions ask the same question about a key.
A learner can select the French one for translation practice, the English
one for a different course, or both for a comparison. Repeating a text search
could introduce a third answer after another edition arrives. A list of
publication IDs alone would also take every later question from those books.

In a twelve-card Web fixture, we picked four questions across two pages.
After practice and a reload the deck was intact. The picker opened with zero
selected. Repeating the work required finding the right edition all over again.

## Keep membership fixed and recalculate the work

From **Library → Continue → Account bookmarks → Study cards → Choose cards**,
save the four picks under an exam name. The name and membership stay with the
reader's local deck. Tomorrow, open the set, check the four references and
choose **Grade due**. If one card was recalled yesterday for four days, it
stays in the set and sits out today's graded round. A different card can come
due overnight. One question can count toward two exams, but grading it once
updates both views. **Practice all** is available even with nothing due.

A question about a withdrawn passage is still a member. Check the bookmark or
try revealing it again. A different source or replacement from a file is a
different decision. The saved set reports a lost member and lets the student
select its successor. Removing the set leaves the questions and grades alone.

This works for a reader returning to the same browser with a short list of
courses. It is a poor fit for a class that shares a changing syllabus across
devices. Adding a lecture to a folder in RemNote or rebuilding Anki's tag
search can include it automatically. Here the reader must add it explicitly,
and transferring the cards leaves the saved selection behind.
