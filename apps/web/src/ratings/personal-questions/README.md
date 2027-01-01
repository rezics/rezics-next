# My questions

A reader comparing Characterization across books can begin from [My ratings](../own-votes/README.md)
or the owner’s Ratings tab in [Library records](../records.tsx). The **My questions · Only you** link
uses its own admission even when there are no shared scores. Private under Shared questions selects
an audience. It cannot find personal criteria. The public account view has no entry.

The [private route](../../routes/library/ratings_.questions.tsx) at `/library/ratings/questions`
starts a new signed-in visit. Its route stands alone so it never asks the shared ratings loader
for a page. The head contains only a localized title and excludes indexing. Navigation carries no
search terms, question IDs, answer keys, continuations or commands. The mounted visit owns the
current directory selection and at most one comparison. Both retain at most eight predecessor
cursors in memory. Going back reads the directory again and focuses the selected question if
present. Account, credential, exposure, address or locale replacement retires the visit, including
pending reads, confirmations and retry keys.

## Compare

The [reader](page.tsx) starts on Active questions. Search by the start of a name in the selected
state. Switching to Retired questions keeps the applied prefix and restarts paging. Identical
names retain their own meaning and a short copyable reference. The [native client](native.ts)
checks the response owner, selected state or question, original keys, score order and current
target type. [Private reads](inventory.ts) use authenticated POST bodies, current session and
CSRF observations, no-store responses and the two [Rating operations](../../../../../services/kernel/src/rating/docs/personal-questions.md#find-an-original-answer).
No shared vote, shelf or public-profile fallback participates.

Compare scores from highest to lowest, including zero. Only the page count is known.
A directory or answer request follows empty windows until the first useful page
or four reads. Keep only the last address for this page. Retry a failed read there.
A cursor loop or expired cursor can restart the selection. A refused clear, a later
revision or clearing the last visible row with more answers available reads the same
position again. Preserve the outcome separately from the fresh ranking.
[Disclosed Subject links](../../subject/subject-href.ts) use a neutral slug. A merged original displays
the current destination, its own score, change time and original reference. Rating has no historical
title to offer. A series can retain a previously valid answer after a type correction.

## Find a question on a book

The [book dialog](../../features/pages/personal-questions.tsx) starts with questions and their
answers on this book. Both lists follow empty windows under the same four-read limit. Retry uses
the exact position, and Back returns to the previous visible group. With directory access, search by the beginning of a question name.
The private directory returns only definitions for the selected state. Choose one by its meaning and
reference to read that exact answer on this book. Going back reads the same filtered page again.
Changing between active and retired questions keeps the prefix and starts from the beginning.
Clearing the search restores the book's answer list. A reader without directory access can still
browse the book's own questions when admitted. [The book example](../../stories/book/works/personal-rating-search.stories.tsx)
uses two identical names on separate pages and a saved zero on the second page.

## A saved change after a book merges

A reader can open a book, start adding a criterion and finish after the book has merged.
The account may accept the new question even though the original book can no longer show
an unanswered question. Keep the acknowledgement separate from access to the result. If
the exact read returns 401, 403 or 404, drop the private text, answers and retry controls.
Show only that the change was saved. The book dialog offers **My questions** when the
directory and comparison are admitted. That link opens a fresh visit with no private parameters.
The [book story](../../stories/book/works/ratings-and-reviews.stories.tsx) shows this handoff.

A receipt already includes one exact reading attempt. Retry an unavailable read as a read. If that read later loses access,
keep the acknowledgement. A denied command without a receipt supplies no such confirmation.
Replacing the reader or credential ends the visit in all cases.

## Clear

The [comparison](answers.tsx) offers confirmed Clear only. The [book dialog](../../features/pages/personal-questions.tsx)
owns creation, scoring and lifecycle changes. Both use the same [private commands](actions.ts).
Send the original question and target, observed answer and lifecycle revisions, null units and
a fresh key. The [client](../own-votes/transport.ts) carries the returned session progress into
the exact readback. On conflict, load the same question and compare your attempted score with
the current answer before saving or confirming a clear against the new revision. An uncertain
answer or lifecycle change gets one separate current observation unless the service signalled a
wait. Keep the original action even if the current score matches. Never search by label to infer
the outcome of creating a question. Retry an uncertain request with the same frozen operands and key. Once
acknowledged, retry only the exact read. Remove that row after the matching cleared revision.
A missing or denied read never proves a clear. A later answer or lifecycle change requires a new
comparison before another decision.

[My Ratings stories](../../stories/library/reading-activity/own-votes.stories.tsx) cover the owner
entry, embedded empty state, two same-name meanings, a retired question and a merged zero beside
the destination’s eight. Pacing spans a real page boundary in the fixture. Setting starts with an
empty page and a continuation. Recover original after merge exercises cancel, a lost response,
same-key retry and read-only recovery. [Transport coverage](../../../tests/personal-question-inventory.test.ts)
uses the generated client to inspect the request location and reject a substituted original.
