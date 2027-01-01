---
title: "Conversations"
description: "Preserve a branching exchange and cite a specific answer."
---

Two answers to one prompt may come from different model releases. A Conversation keeps
both answers, their shared prompt and each speaker. This publication workflow is in development.

## Import a private copy

Open Dialogue to review an export without an account. If you’re signed in, choose **Review import**
from **Private drafts**. The review runs on this device. Leaving the page clears it.

1. Select a local export or paste JSON or a transcript with `## User` and `## Assistant` headings.
   For a Perplexity answer, choose that option under
   **Supported exports and limits** first.
   If you edited a [ChatGPT writing block](https://help.openai.com/en/articles/20001246-working-with-writing-blocks-and-code-blocks-in-chatgpt),
   compare the reply with your saved draft before quoting it. Dialogue flags
   [writing block text it skips](../../../packages/conversation-export/README.md#what-the-reader-recognizes)
   across all branches. The warning stays with the import. Keep the draft separately since
   the original export itself may omit edits.
2. For a batch, combine any of **Search titles or sources**, **Search visible message text**
   and **Message date (local)**. Search includes other branches. Use the day the message
   appeared in your device’s time zone. Clear the date and search again to include undated
   turns. Check **Import details** for skipped records. Try smaller files if a limit was reached.
3. Open a matching message. **Back** returns to that result. If words repeat, use **Next match**
   and **Previous match** to check the surrounding words, then **Go to message** to read in
   context. Nothing starts selected for a message match. **Select only** keeps the whole
   message. **Select branch through** also keeps earlier messages on that path. When opening
   a conversation by title alone, check which branch the export selected.
   Open **Edit title, hide names or replace text** to change the title or remove a phrase.
   **Anonymous** starts on for visitors. Aliases hide speaker names, but the title, message text,
   topics and model details can still identify someone.
4. Choose **Preview on this device**. Check the remaining text, model names, references and
   link destinations. **Back** lets you adjust the selection. **Export JSON** downloads just the
   reviewed copy. Keep that file private.

To continue as a member, download the JSON before choosing **Sign in to import a reviewed copy**.
If you still need the file, choose **Stay** in the warning. **Leave** clears the review and
continues to sign-in. Choose the downloaded file again when you return.

When you open several conversations, **All conversations** returns to the list. If asked,
choose **Discard changes** to lose just this selection and its edits. The imported conversations
are still available. **Clear import** removes the whole import from this page.
Your original files stay unchanged.

After signing in, **Open in draft editor** starts an unsaved copy at the matched message if
you kept it. Its number may have changed. If you replaced text or the phrase spans paragraphs,
check the whole message for context. **Save privately** and publishing
are separate actions. If the result is uncertain, choose **Retry the same operation**.
The saved copy opens with its private draft ID. Use that ID in **Private drafts** when
titles and message counts repeat. A new import leaves saved drafts untouched.

If a draft or publication changes elsewhere, Studio reads the current draft. An unchanged
editor can reopen it directly. If you have local edits, save them separately or download
a copy before reloading. An interrupted update may show a later revision. Only the original
operation can confirm what was saved.

## Find a saved reply

Use the header in **Private drafts** to narrow the list by title. The search checks titles
in this tab, one page at a time. It stops on the first page with matches, at the end
or after 32 pages. Stop or resume the search beside the list. If several copies
look alike, choose **Find in messages**. Select up to three drafts on this page,
enter a phrase and choose **Search**. Only those drafts are checked. Move to another
page to choose a different group. Use **Read again** if a draft could not be opened.

Each result shows the matching message number and its previous message on that branch.
Move between matching messages, then use **Next match** if the words occur again in
one message. **Read branch** opens that answer with its earlier history. Check the
message when a passage spans paragraphs or can't be highlighted. **Continue this branch**
starts a reply to the chosen message.

Return via **Private drafts**. During the same visit the page reopens your submitted search
and reads the chosen drafts still on that page. Unsubmitted searches stay in the form.
If the draft changed, check the new text before continuing. **Close** clears the
message search. Search skips spoilers and drafts you haven’t selected.

## Compare two saved passages

Choose **Compare** beside the exact match in one draft. You can start with a
single draft. To find the other passage, choose **Back**. Change the phrase, page
or title filter and search another draft. The first choice stays above the search
fields. Use its × to remove it. **Close** clears the comparison.

Choose **Compare** beside the second match. For separate searches, A is your
first choice and B is your second. **Compare passages** reads both drafts again.
If a passage changed or access failed, use **Read again** for a current result
or search for the earlier draft again. Choose a fresh match.

Check the prompt on each branch before drawing conclusions from the highlighted
words. If the visible prompts differ, choose **Show prompt changes**. Clear it
to go back to the same difference in the answers.
**Return to result** takes you to the occurrence or shows the verified
excerpt from your earlier search. **Read branch** opens the saved context.
Leaving Private drafts clears both choices.

## Compare two exports

Choose both files together. Use **Compare** beside a result to keep its displayed
message. You can also open a conversation and choose **Compare** on a particular
message. Search again and choose a message from another conversation. Even when
titles match, each side has its own conversation number, message number and path.

Read the questions first. The nearest earlier human message may be missing.
When both are available and the visible text differs, choose **Show prompt changes**.
The message numbers above the readings switch to those prompts. Use the arrows to
check the changes. Clear the checkbox to return to the answers. Each comparison
keeps its own place while open. Your choices for review stay the same.

For example, [two translations](../../../examples/opportunities/README.md#check-the-source-of-a-translation)
can give different departure times because the source time changed.
When too much text differs for highlighting, read both passages in full.
Check each side’s sources and warnings even when all the visible words match.
**Return to result** restores that search. Remove either choice to change it.

Choose **Review only** on one side. Check the numbers before including a question
that might identify someone. The JSON preview from this comparison leaves out
spoilers and converts affected messages to plain text. Add replacements and check
the exact copy. Use **Review TXT** for a handout without model details. To compare
again later, export each reviewed JSON separately. Reopen `conversation-A.json` and
`conversation-B.json` together and search for the words you kept.
Keep the originals for omitted history and attachments.

## Compare branches

In a long exchange, use **Shared prompts** to find questions with several answers.
Choose **Compare answers** under a prompt, or start on a reply with **Compare replies to**
and the prompt number. If there are more than two answers, change either side. Use the
message numbers to distinguish answers from the same model. **Go to message** opens the
prompt or reply in context.

In a draft, **Review only** starts with the prompt and the numbered answers you choose.
For example, **Review only #4 + #7** leaves out messages 1–3 and every other answer.
During import or publication review, **Select only** replaces the current selection and
keeps your text replacements. Check the preview before saving or sharing.

On a published comparison, select words in one paragraph and choose **Copy citation**
under that answer. **Continue privately** copies the answer and the earlier messages on
its branch into a new draft. Other answers stay in the original.

## Take a text excerpt

During import, use **Select only** under the answer you want. In a saved draft, use
**Review only** in the comparison or **Review selection** in the editor. To include
the earlier history, choose **Select this branch only** on the last message you need.
Check the selected count. Leave out earlier messages by clearing their checkboxes.

1. Add a text replacement for any private words. Choose **Review TXT**. This stays on
   your device, even when a draft has changed elsewhere.
2. Check the original message numbers above the file. Inside the file, messages start
   at #1. An omitted previous message or reply target is marked. Speaker names become
   aliases. Check the text for names and typed URLs, including in quotes and code.
3. In **Find in TXT**, try a private name. Searching for `Mira` also finds `MIRA`
   unless you turn on **Match case**. Use the arrows or Enter and Shift+Enter to
   move between occurrences. **TXT #2 · Original #4** means the second message in
   the file came from message four. The search includes pasted code and typed URLs.
4. For a shorter handout, choose **Choose exchanges**. Check the original numbers
   beside each question and answer. You can search again or change pages without
   losing checked exchanges. **Selected only** shows what you picked. Shared
   questions appear once. Only messages already in this review are available.
5. Choose **Review TXT** to check the shorter file in conversation order. **Back**
   lets you change your choices. **Full TXT** discards them and restores the original
   preview. **Download TXT** saves the displayed text as `transcript.txt`. Your
   draft, import selection and any publication stay unchanged.

Search never changes the file. Replacements still match case. If a name survives in a
different spelling, review it before adding a separate replacement. Other identifying
details can remain even when a search finds nothing. With a trusted checkout you
can [check the downloaded TXT for several spellings and likely links](../../../examples/opportunities/writing.md#find-markers-and-interview-details)
in one pass. Inspect the actual messages before sharing.

The excerpt leaves out spoilers, link destinations, model details and attachments.
The separate **TXT → Download** format choice takes the entire open conversation
as `conversation.txt`. In a draft it can include other branches, names and spoilers.
Check the [saved file](../applications/desktop.md#save-a-text-file) before sharing.
Use the reviewed JSON to reopen an editable copy. JSON can include concealed text and
identifying details. Check that copy separately.

For a permitted assignment, [make an appendix from native JSON](../../../examples/conversations/README.md#prepare-an-ai-use-appendix).
The local command writes a separate TXT and an editable table with each selected answer's
position. Check the excerpts and enter your own use and verification.

## Write from selected messages

While signed in, choose **Review memo** after selecting messages during import
or in **Review selection**. For a shorter set, choose exchanges in **Review TXT**
and use **Review memo** on the shorter preview.

Give the memo a title and add your own opening thought. Uncheck any message
you want to leave out, including a question whose answers you want to keep.
Original numbers and speaker aliases help you follow the branches. Check the
remaining words for private names and URLs. **Back** leaves the memo review
without saving its edits.

Choose **Save as private memo**. If confirmation is missing, use **Retry same save**
here. **Open in Notes** opens the saved copy for editing. Leaving Dialogue can
discard local work. Stay and keep a file first if you still need it. You can
also find the saved memo in Notes later. Changes there leave the conversation alone.

### Check a saved reply from Notes

In an unchanged private draft, compare the answers to a question and choose
**Review only** for the reply you want. You can also start from **Review selection**.
Open **Review memo** and choose **Keep shortcut** beside one checked message.
You can leave its question out of the memo and still check the original branch.
Unchecking the chosen message clears its shortcut.

Choose **Save as private memo**, then **Open in Notes**. In the saved memo,
choose **View draft message**. **Previous in branch** follows the original
path even when another branch asks the same question. **Back to memo** returns
to your writing. **Remove shortcut** leaves both saved copies intact.

Only the latest shortcut works in this tab, for up to 15 minutes. Reloading,
changing sessions or saving edits ends it. The shortcut appears only while the
memo has no unsaved changes. If either copy changed, review the current version
again. The shortcut stays out of the memo and exports. The original branch can
show words you omitted or replaced in the memo. Spoilers stay hidden.

See [how the shortcut identifies the answer](../../research/product-visits/draftanswers.md).

## Cite and share

Reference the exact turn in a [Knowledge document](knowledge.md). Before publishing, inspect
the selected branches for private details and confirm permission to share them. A private
chat invitation grants no publication rights. A reader can continue a selected branch
privately without changing the published exchange.
