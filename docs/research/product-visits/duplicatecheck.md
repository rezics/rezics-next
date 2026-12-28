# Did the last paragraph disappear before export?

[Current contract](../../../apps/web/src/threads/navigation.md#two-reports-on-a-release)

A reader sent six paragraphs for translation and got five back. A manager searches
for `paragraph` and sees **Last paragraph missing from long translations** twice,
on different pages. One report says the preview still shows six. The other says
the preview already shows five. Sending readers to a PDF workaround for a failure
that happens before export would make the duplicate link misleading.

## What a destination means

The [Discourse move guide](https://meta.discourse.org/t/moving-posts-to-a-new-or-existing-topic/136733)
lets a moderator find an existing destination by title, ID or pasted address.
The moderator selects a result and decides how posts should fit into the destination's
chronology. In [Discourse 0251c030a](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/README.md#copyright--license)
(GPL 2.0 or later), the [merge controller](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/controllers/topics_controller.rb#L984-L1016)
checks permission to move posts and passes all source post IDs to the move operation.
That is a useful destination search pattern for triage. A merge would defeat
the [separate histories](../communities/forum-replacement.md) needed here.

[GitHub's duplicate guide](https://docs.github.com/en/issues/tracking-your-work-with-issues/administering-issues/marking-issues-or-pull-requests-as-a-duplicate)
documents a directed reference in a comment. A writer with repository write
access can create a duplicate timeline event. Undo adds another event.
GitHub also offers a close reason with an issue selection. The direction matters
even if both titles match. In REZICS, show which discussion readers will reach
as the original and let a manager remove the link later. A status change or reply
lock needs a separate decision.

## What to inspect

In the [local release examples](../../../apps/web/src/stories/realms/readers-across-languages/discussion-relations.stories.tsx),
open **Link discussion** from the new report. The earlier editor kept the search
open in the first tab while **View discussion** opened the second. The decision
screen showed two titles and preselected **Link as related**. Returning to
results put focus back in the search field and discarded the relation.

Compare each selected opening with the source in the dialog. Go back and follow
the next page with the search intact. Choose the preview report as the original
only if both describe the same failure. If the reader later confirms they saw
six paragraphs until downloading the file, revisit the PDF report instead.
Choose **Link as related** for distinct but connected problems, or cancel when
the evidence is insufficient. Inspect the full discussion for omitted images,
spoilers, replies or a workaround.

The [comparison](../../../apps/web/src/threads/thread-link-opening.ts) needs the
normal signed-in reader and the manager's exact Realm selection to agree on the
published opening. Losing the selection or observing an edit stops confirmation.
The [link transaction](../../../services/kernel/src/content/discussion-links.md)
still checks both revisions at write time. The comparison does not measure
similarity or establish a cause. This study used public documentation and source
for the outside products and synthetic reports in the local Web interface.
