# Which copy of a conversation should move?

[Current contract](../../capabilities/knowledge/conversations.md#local-import-in-dialogue)

**Use Dialogue to recover a particular exchange when you remember words from it.**
Keep the original archive. Someone moving an entire account, relying on attachments
or trying to preserve a provider's workspace should keep using the provider's tools.

## A reply that disappeared from the last path

Fifteen conversations have the same title, *Restoring the harbour map*. Each ends on
the same instruction to check the chart. A reader remembers “copper buoy” from an
earlier answer. The conversation on 14 April has two such answers. One says east,
the other west. Even title, provider, date and message count together cannot tell
the reader which answer to take.

| Operation | Evidence | Decision for Dialogue |
| --- | --- | --- |
| Start from a download | OpenAI's [export guide](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data) describes an account archive with sensitive data. Its [transfer instructions](https://help.openai.com/en/articles/9106926-transfer-exported-conversations-between-chatgpt-accounts) describe a conversation JSON file or numbered files, uploaded into a new chat for reference. This does not restore the original list. | **Review import** opens local files. Keep account material outside the draft. Keep individual conversations separate, including repeated titles and repeated files. |
| Recover an older chat | [ChatGPT search](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) can match a title or message and reopen an archived conversation. Access and lock state govern its live results. | A person with the exported bytes can search readable text on this device. The export cannot enforce a live account's locks. Treat possession and permission to disclose as separate questions. |
| Decide which text to search | ChatGPT Export Viewer [walks a path](https://github.com/Gusarovv/chatgpt-export-viewer/blob/9e531871f1253b6eb2345587aac149608fac6c1f/build_site.py#L543-L569) from the current node or a fallback leaf. It [collects text on that path](https://github.com/Gusarovv/chatgpt-export-viewer/blob/9e531871f1253b6eb2345587aac149608fac6c1f/build_site.py#L925-L952) and [shows context beside results](https://github.com/Gusarovv/chatgpt-export-viewer/blob/9e531871f1253b6eb2345587aac149608fac6c1f/build_site.py#L1671-L1699). | Keep the context excerpt. Search every retained branch, including answers outside the current path. Avoid generating another searchable copy on disk. |
| Interpret time and ancestry | The viewer [dates a chat by its update or creation time](https://github.com/Gusarovv/chatgpt-export-viewer/blob/9e531871f1253b6eb2345587aac149608fac6c1f/build_site.py#L890-L896). The [Open WebUI format](https://docs.openwebui.com/features/chat/chat-export-format/) separates chat metadata, a current message, parent edges, message timestamps and answer models. | Show the matched message's own local date and time when known. Keep the source branch distinct from chronological order. Open WebUI's wrapped chat format is a comparison here, outside the [accepted inputs](../../../packages/conversation-export/README.md). |

These are public instructions and source inspection of ChatGPT Export Viewer
[9e53187 under MIT](https://github.com/Gusarovv/chatgpt-export-viewer/blob/9e531871f1253b6eb2345587aac149608fac6c1f/LICENSE).
The path is evidence of one client's interpretation of ChatGPT files. It does not
establish what ChatGPT indexes online or guarantee a provider schema. No account
session, private export or model request was used.

## Follow the west answer

In the local synthetic example, filter by ChatGPT and search message text for
“copper buoy”. Sixteen matching messages span two pages. Open conversation 14,
message 42. Back returns to that result. Message 43 has the same timestamp.
Its excerpt says west. Open it and jump into the second transcript window.
The source branch ends at message 2. Choosing the path to 43 keeps only the
question and west answer. Inspect the preview before opening a draft. The draft's
second displayed turn is now the west answer.

The [archive worker](../../../apps/web/src/conversations/archive.worker.ts) scans
visible text for each submitted phrase. It retains positions for paging. This costs
a pass over qualifying conversations and avoids maintaining a persistent index.
A warning about an unreadable later file limits what a miss can establish. Recover
the missing data and retry in smaller batches.

An uncertain private save can already have created the draft. Retry that operation
and reopen its returned ID, even if two older drafts have the same title and size.
Starting a new import is a separate choice to create another copy. There is no
content-based merge.

**When the decision reverses.** Suppose the question itself names a confidential
source. Following the branch would copy the name. For a recipient who only needs
the west answer, select that turn alone and [review a text excerpt](excerpts.md).
If the direction appears only in an attached scan or omitted tool payload, a text
miss cannot settle it. Return to the original material before choosing any answer.
