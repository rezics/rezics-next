# Did the two answers address the same question?

[Current contract](../../capabilities/knowledge/conversations.md#compare-separate-exports)

**Use Dialogue for a local comparison of two recorded answers when you can
check the prompts.** A student has two exports titled *Restoring the harbour
map*. Both contain an answer numbered 3. The first places the buoy four
metres east of the pier, the second six metres west. One question concerns
1910, the other 1911. A list of changed words finds the disagreement. Seeing
each question beside its answer changes what the disagreement means.

## What the other tools actually show

These observations come from public instructions and versioned source. The
examples below use invented data. No private account or provider export was
accessed.

| Operation | Observed evidence | Decision for Dialogue |
| --- | --- | --- |
| Choose the input | [OpenAI’s export guide](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data) describes a ZIP with account data, JSON conversations and a browser viewer for searching conversations and previewing files locally. Its [transfer procedure](https://help.openai.com/en/articles/9106926-transfer-exported-conversations-between-chatgpt-accounts) uses exported data as reference in another chat. | Keep the original archive private. Read supported records on the device, without sending either history to a model. Use the provider viewer for original files. |
| Check the supporting material | [Claude’s export instructions](https://support.claude.com/en/articles/9450526-export-your-claude-data) describe account and conversation data and exclusions including original uploaded files. Some exported links require continuing access. | A sentence referring to a survey can survive without the scan. Keep attachment names, excluded media counts and incomplete reads distinct. Never try to recover the missing evidence by opening a link automatically. |
| Inspect alternatives | In LibreChat v0.8.0, [Message](https://github.com/danny-avila/LibreChat/blob/v0.8.0/client/src/components/Chat/Messages/Message.tsx#L50-L89) can render a second answer beside the first and pass the children on for display. [MultiMessage](https://github.com/danny-avila/LibreChat/blob/v0.8.0/client/src/components/Chat/Messages/MultiMessage.tsx#L11-L44) keeps a sibling position per message and resets it on a change in child count. [MIT licence](https://github.com/danny-avila/LibreChat/blob/v0.8.0/LICENSE) | Paired reading works for the student. The sibling index would be meaningless across files. Even equal IDs belong to separate records. Keep the original record number and turn for each answer. |
| Trace the branch | [Open WebUI’s format](https://docs.openwebui.com/features/chat/chat-export-format/) distinguishes the current endpoint from the tree. [Messages in v0.6.34](https://github.com/open-webui/open-webui/blob/v0.6.34/src/lib/components/chat/Messages.svelte#L116-L142) can move to a sibling and follow last children to the end. [Open WebUI licence](https://github.com/open-webui/open-webui/blob/v0.6.34/LICENSE) | Stop at the student’s exact turn. A later request to rewrite the answer can lead elsewhere. The imported path reflects the reader’s retained parents. A linear transcript cannot establish omitted branches. |
| Move between differences | Meld’s [file comparison](https://help.gnome.org/meld/file-mode.html) highlights corresponding changes. Its [navigation and editing guide](https://help.gnome.org/meld/file-changes.html) separates previous and next from replacing, inserting or deleting text. | Let the student step from distance to direction even when the phone stacks the sources. Keep both texts read-only here. A replacement belongs to a separately reviewed excerpt. |

These sources establish specific operations. They do not establish complete
provider schemas or interoperability with LibreChat or Open WebUI archives.
Use the [reader’s input list](../../../packages/conversation-export/README.md).

## Follow one answer home

In the [Dialogue examples](../../../apps/web/src/stories/content/dialogue.stories.tsx),
search the message bodies for “metres”. Compare the two results. Step from the
distance to the direction. Choose **Show prompt changes** to see 1910 and
1911 in the first messages. Clear it to return to east and west in the third.
Return to either hit or review just the
west answer. Replace the student’s name, then inspect the text file for a
seminar handout. A private JSON copy also preserves structure and can retain a
model label. Review both sides separately to reopen them together. Keep the
originals to recover the missing context.

A harder case crosses the twelfth search hit and the fortieth transcript turn.
The student chooses turn 42 of record 14, changes the search and chooses turn 5
of record 15. A result offset alone would now refer to the wrong answer. The
[archive worker](../../../apps/web/src/conversations/archive.worker.ts) keeps
one searchable batch. Returning may cost another scan of that batch. Comparing
touches just two records, with a [bounded word alignment](../../../apps/web/src/studio/manuscript-text-diff.tsx)
and full visible text when alignment exceeds its limits.

**When the recommendation changes.** Suppose both answers say “six metres
west”, but one survey uses the old pier as its origin and the other uses the
replacement pier. The attachments are missing. Matching visible words cannot
identify the location. Recover both survey sheets and their dates before citing
either conclusion. For an audit of file-level edits, compare the original files
in a diff tool. A redacted excerpt deliberately loses evidence.
