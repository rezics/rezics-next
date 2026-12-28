# Which translation questions still need help?

[Current contract](../../products/community/realms.md#work-through-questions)

A reader working through open reports on Drift 2 sees two questions. Nobody has
replied about missing footnotes. Another reader has suggested a workaround for
a missing paragraph. The author can confirm that the workaround works today
while the release manager still needs to fix the bug.

The Realm already offered a question filter, separate reply and acceptance
filters, saved views, and a return to the filtered page. Switching between people
waiting for a first reply and people considering suggestions took another trip
through the filter editor. After accepting a suggestion, the current row could
vanish from that page. Its former position was a poor guide to what to read next.

## What qualifies as answered?

[Discourse Solved](https://meta.discourse.org/t/discourse-solved/30155) lets a
community enable solutions in particular categories and optionally display
a blank checkbox alongside unsolved topics. That makes the distinction visible
while scanning. The checkbox alone leaves a helper guessing whether anyone has
already tried to help. In a Realm, keep both groups together for a first look
and offer direct links to each group. Use the visible reply and answer state
supplied for this reader.

The [Discourse tagging guide](https://meta.discourse.org/t/set-up-structured-tagging-with-tag-groups-and-category-tag-restrictions/48260)
uses a car make to constrain the available model tags. Categories can require
a choice from a tag group. That dependency matters here too. A helper who has
already selected a release and an Open classification should keep both when
switching to Answered.

In [Discourse 0251c030a](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/README.md#copyright--license)
(GPL 2.0 or later), the [Solved publication hook](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/plugin.rb#L405-L431)
compares eligibility under the old and new categories and tags. A change refreshes
the stream and losing eligibility can revoke an acceptance. The
[acceptance service](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/app/services/discourse_solved/accept_answer.rb#L11-L34)
checks the actor and post before changing the selection under a topic lock.
In REZICS the Realm read determines which filters apply. The thread still owns
reply and acceptance controls. Choosing a filter never changes a classification
or a selection.

## Finding another question

The [question links](../../../apps/web/src/community/realm-community/question-queue.tsx)
reuse the directory query. A different status starts on the first page.
From a published question with a matching Realm question-list return, expanding
the list requests the original page again under the current viewer's admission.
It omits the question being read. A sparse page can still offer a server cursor.
Incomplete coverage offers a retry. An expired cursor can restart the selection.
There is no total calculated from the page.

In the local **Find questions about an open release and accept a workaround** story, the author opened both groups, paged
through open Drift 2 questions and accepted a workaround for the missing
paragraph. The refreshed list offered the paragraph-break question. Its author
was someone else, so the reader had no acceptance action. Returning to questions
with suggestions left that second question in place. Answered showed the first
one with its Open classification intact. The walkthrough used synthetic records
and a simulated acceptance write in the installed Web reader.
