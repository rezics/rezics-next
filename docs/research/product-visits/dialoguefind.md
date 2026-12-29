# Which saved answer mentions the survey pier?

[Current contract](../../capabilities/knowledge/conversations.md#work-in-dialogue)

**Use Dialogue when a researcher can narrow the question to a few private drafts.**
A title can identify the project. It seldom distinguishes two answers to the same
prompt. Keep the provider’s history search for broad discovery across an account
when the researcher has no idea which draft to inspect.

## What does a search result establish?

| Evidence | Consequence for the reader |
| --- | --- |
| [ChatGPT search help](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) describes reopening chats by title or message content, including archived chats. Deleted and locked chats stay outside ordinary search. | Starting with remembered words is useful even when an old title has disappeared from the sidebar. The guide gives no guarantee about which alternate response or occurrence opens. |
| LibreChat’s [search field](https://github.com/LibreChat-AI/LibreChat/blob/v0.8.1/client/src/components/Nav/SearchBar.tsx#L76-L99) moves to a search view and delays the query while someone types. Its [conversation lookup](https://github.com/LibreChat-AI/LibreChat/blob/v0.8.1/api/models/Conversation.js#L160-L210) combines user-scoped index hits with archive state, tags and database paging. | A service with an index can narrow a large account before returning conversation rows. Typing in a Dialogue field cannot authorize opening every matching draft. |
| The [LibreChat message route](https://github.com/LibreChat-AI/LibreChat/blob/v0.8.1/api/server/routes/messages.js#L60-L108) obtains user-filtered message hits, checks their conversations, reads message records and adds context such as title and model. | Keep the message identity alongside the owning conversation. In Dialogue the draft revision matters too. A later edit may reuse the same title, count and turn ID. |
| During [local intake](archivepick.md) the user has already supplied the bytes. A search can examine all retained records. A [comparison between files](coursearchive.md) can locate different answers to the same question. | A saved draft directory contains summaries. Opening a full record costs another private read. Reuse the visible-text matcher after the reader chooses the records. |

This comparison uses public help and source inspection of LibreChat
[v0.8.1 under MIT](https://github.com/LibreChat-AI/LibreChat/blob/v0.8.1/LICENSE).
The conclusions about Dialogue are design choices. No signed-in competitor session
or real archive was used.

## A misleading match on the second page

In the [synthetic directory](../../../apps/web/src/stories/content/dialogue.stories.tsx),
four drafts called *Restoring the harbour map* have 44
messages each. The first has “moon arch” only behind a spoiler. Another draft
mentions it in reply 41 and twice in reply 44. Both answers follow question 40.
The first occurrence in 44 names a ferry stop. The second names the survey pier.

1. Search titles in **Private drafts**, then move to the second page. Choose three
   candidates under **Find in messages**. Search for “moon arch”. The first copy
   has no visible hits. The third fails to open. **Read again** finds a new title
   and a different account of the arch falling in a storm. The fourth remains unread.
2. In the second draft, check the second matching message and then its second
   occurrence. Follow **Read branch #44**. The previous turn is 40. Reading
   sequentially from 41 through 44 would mix alternate histories.
3. **Continue this branch** makes 44 the parent of a proposed reply. Return to
   **Private drafts** to inspect another candidate. A fresh search can recover
   the same position in an unchanged revision without retaining the answer.
   If the fourth draft changes between search and opening, Dialogue stops before
   displaying it. A new search uses its current contents.

The [finder](../../../apps/web/src/conversations/draft-finder.tsx) trades broad
coverage for explicit reads. Three full drafts cost up to 6 MiB of native records
before transport overhead. Reopening the chosen one costs up to another 2 MiB.
A persistent message index would need separate decisions on retention, deletions,
authorization and hidden content.

**When the recommendation reverses.** Suppose the same phrase could be anywhere
in 900 drafts with generic titles. Even with perfect grouping that would require
at least 300 searches. Prefer account search where available or search an already
obtained export for leads. An export predating the researcher’s edits cannot
confirm the current private answer.
