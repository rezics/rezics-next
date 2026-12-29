# Did the storm change the answer about the pier?

[Current contract](../../capabilities/knowledge/conversations.md#compare-passages-from-saved-drafts)

**Compare the saved passages in Dialogue when both copies are in your private
drafts.** The second copy of *Restoring the harbour map* locates a survey pier.
The third says the arch fell during a storm. Both replies follow prompt 40 from
Sam. Does that make one a correction of the other?

## What makes a useful pair?

| Operation observed | Decision for Dialogue |
| --- | --- |
| [Open WebUI’s export format](https://docs.openwebui.com/features/chat/chat-export-format/) puts the current endpoint and messages under each chat’s history. In [Messages.svelte v0.6.34](https://github.com/open-webui/open-webui/blob/v0.6.34/src/lib/components/chat/Messages.svelte#L76-L85), the view follows parents from the endpoint. [Moving to another answer](https://github.com/open-webui/open-webui/blob/v0.6.34/src/lib/components/chat/Messages.svelte#L116-L142) can follow descendants to the last child. | Trace parents independently. Stop each path at the chosen message. Even identical prompt IDs in different drafts cannot establish a shared branch. |
| [VS Code’s file comparison](https://code.visualstudio.com/docs/editing/codebasics#_compare-files) lets a reader select a file in Explorer, then compare a second file with that selection. | Keep the first passage while the reader explores other messages or occurrences. Make replacing it explicit. Display the draft and message numbers together. |
| [MediaWiki’s revision history](https://www.mediawiki.org/wiki/Help:History) lets readers choose two revisions and start a comparison. Older and newer revisions have separate controls. Access to deleted revisions depends on rights. | Show both choices before requesting the two private reads. Keep selection order. Separate conversations have no established earlier or later version relationship. A previous read cannot authorize showing a missing copy. |

These observations use public instructions and source inspection under the
[Open WebUI licence](https://github.com/open-webui/open-webui/blob/v0.6.34/LICENSE).
The design decisions are local. No external signed-in history was examined.

## Two identical prompt numbers

In the [synthetic directory](../../../apps/web/src/stories/content/dialogue.stories.tsx),
search titles for “harbour map”. On page two the four copies each contain 44
messages. Use **Find in messages** for “moon arch” in the first three.

1. The first copy has a concealed match only. The third read fails. Retry it.
   The new title adds “storm notes”. Its revision now differs from the directory
   listing. The answer shown after retry is the one to choose.
2. In copy two, move to the next message, then the next match. The first mention
   in #44 refers to the ferry stop. Choose the second, which names the survey
   pier. Choose #41 in copy three. Check both choices and open **Compare passages**.
3. The word changes highlight the two claims. Expand the paths. Copy two runs
   through #39 and asks which pier is still in use. Copy three skips #39 and
   asks what the storm damaged. The replies can both be accurate. Neither
   establishes when the survey pier closed.
4. On a phone, step through the paired changes above the stacked readings.
   **Return to result** restores either chosen occurrence even after paging to
   another hit. **Read branch** can then open the saved context for that side.

The [finder](../../../apps/web/src/conversations/draft-finder.tsx) holds at most
three searched drafts in memory. The [review](../../../apps/web/src/conversations/draft-comparison.tsx)
rechecks two current drafts, up to 4 MiB of additional native input per attempt.
It projects just the visible readings and their context. Cancel a pending read
to keep choosing. Try the fourth copy in a new search to see the cost of an
intervening edit. Its revision changes on the second read, so the review stops.
Reading that copy again finds no match. The other choice survives.

**When to use another workflow.** Suppose the question is whether yesterday’s
answer was changed in place. Today’s draft and an unrelated copy with the same
name give no evidence of yesterday’s wording. Use a revision history where
available or [compare separately retained exports](coursearchive.md) from the
two dates. Dialogue’s private comparison reads current revisions independently.
It cannot recover an overwritten answer or guarantee a simultaneous snapshot.
