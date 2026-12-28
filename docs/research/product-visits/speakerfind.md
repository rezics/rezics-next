# Which Sam confirmed the reading?

[Current contract](../../products/community/messaging.md#find-a-message-by-sender)

**Use Find in conversation when you know the group and can recognize the sender.**
Two people called Sam Rivera quote “Friday at 4”. One confirms a reading. The other
quotes a delivery time. Either message could look like the answer in isolation.
The decision depends on who wrote it and what the surrounding messages say.

## Start from a known conversation

[Slack’s search guide](https://slack.com/help/articles/202528808-Search-in-Slack)
combines a conversation modifier with a sender modifier. In the example above a
member could specify both the channel and the sender, then inspect results.
[Zulip’s guide](https://zulip.com/help/search-for-messages#search-by-sender)
distinguishes searching direct conversations that include a person from searching
messages they wrote. It offers a shortcut for the reader’s own messages and a path
from a result to its topic.

The distinction matters even in a room with two people. Searching conversations
that include Sam would still find my question. In Zulip’s
[Web filter](https://github.com/zulip/zulip/blob/c34b9078a0acf58b65bf3f3dd500ac9004468251/web/src/filter.ts#L193-L218)
the sender predicate compares a message’s author ID with the selected operand.
[Name resolution](https://github.com/zulip/zulip/blob/c34b9078a0acf58b65bf3f3dd500ac9004468251/web/src/filter.ts#L253-L266)
is a separate step. This is source evidence at
[c34b9078, Apache 2.0](https://github.com/zulip/zulip/blob/c34b9078a0acf58b65bf3f3dd500ac9004468251/LICENSE).
The comparison uses public documentation and source read on 28 December 2026.
It does not establish how a private Slack or Zulip workspace resolves duplicate names.

In REZICS the open reader already fixes the conversation. A separate **From** choice
lets the sentence remain literal, even if someone quoted a search command.
Use the name and handle already on the message to review the choice. Apply it by
identity. Keep the full timeline around the highlighted words so the correction
immediately below a quotation stays visible.

## Follow the second match

In the [illustrative reading group](../../../apps/web/src/stories/account/messaging/messaging.stories.tsx),
five loaded messages contain the same phrase. **You** finds the question.
**Sam Rivera @sam-rivera** finds the delivery. **Sam Rivera @sam-reads** finds a
room reservation and then the reading confirmation. A former member wrote the
remaining message. It is still readable under **Anyone**. A visible body alone
does not disclose a selectable name. Two authors displayed simply as Alex also
remain indistinguishable.

Load the older page. An earlier proposal now precedes both matches from
@sam-reads. The confirmation moves from second to third. Keeping only an ordinal
would land on the reservation. Keep the message and occurrence selected, then
let Next wrap to the proposal. Return to the latest message to check for changes
without losing the phrase or the reviewed sender.

If the current group details stop identifying the chosen Sam, the finder must
retire that choice. Silently widening to everyone could turn the delivery into
the apparent confirmation. Require a fresh choice even if a familiar name returns.

## When to keep another search tool

Suppose the group is unknown and the reader remembers only that Sam proposed
Saturday last winter. A sender search spanning conversations, as documented in
Zulip, is the better starting point. Even within one group a miss in 50 loaded
messages says nothing about the next page. Each deliberate load adds up to
50 messages. Each jump scans the loaded history for occurrences, keeping only
nearby positions and a list bounded by current membership. There is no background
search of earlier pages or account lookup. An archive-wide answer would require
a separate authorized search with the same membership dates and redactions.
