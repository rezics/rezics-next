---
title: "Collections"
description: "Arrange works, posts and replies and choose which lists to share."
---

A course reading list might open with a book, follow it with two replies, then return to
the same book for a different chapter. A Collection records each placement and its note.

For a fanfiction recommendation, open [REZICS Fic](fic.md). Keep a covered link to a friend's
suggestion, wait until the right point in the original and return to that exact discussion.

## Read a shared guide

Open **Lists** at `/collections`. Browse public Collections, sort by **Most followed**, or paste a list
or entry link. The curator may have included the same book twice. **Find this entry in the Collection**
shows the entries near the one you opened. Choose a nearby entry to read its full note.

In the sample guide, [open the second appearance of The Little Prince](https://storybook.rezics.dev/?path=/story/pages-collection-exact-member-share--read-exact-occurrence).
Use the note to [identify it after a move](../../journeys/lists.md#try-share-one-entry-in-a-list).

Open a work and use **Back to collection** or browser Back. If you started from an entry link
and changed language on the work, **Back to collection** opens that entry in the new interface
language. The curator’s note keeps its original wording. If the curator moved the entry, use
**Find this entry in the Collection** again. If a link no longer opens, check with the curator or
return to public Collections.

## Put a reading list on another site

Open the complete public list as a guest in the language you want. On the unfiltered
first page, choose **Download ItemList**. In the JSON-LD file, follow `itemListElement`
in order. Use each `name` as plain text and `url` for the link. Two meetings can use the
same book. Keep both positions and use `identifier` to recognize each entry after a reorder.
Review any curator notes in `description` before publishing.

For a static site, [render a title and link for each occurrence](../../../examples/opportunities/exports/README.md#render-a-public-list).
The local command leaves descriptions out of the HTML fragment.

For a checklist of titles and links without notes, choose **Download Markdown** instead.
A [complete export](../../capabilities/library/portability.md#collection-exports) must fit one page.
Both files are snapshots. Download again after a correction. Remove a withdrawn selection
from your site separately.

## Pick up a story in your edition

Start in **Products → Reading plan**. Search by title or paste the work’s REZICS link.
For a manga series, **After the anime** can lead from an episode to its cited chapters.
If you need a particular language, choose **Language for this entry**. Check the language
tag beside its name. A Chinese title alone cannot confirm a Chinese edition. If the edition
lacks that language record, choose another edition or select **Any**. A saved language
choice also applies when you replace that entry’s edition later.

Open **Contents** to choose chapters yourself. When the work offers several ways to read,
open **Chapter records**. **Public collections** finds guides that include the selected work.

1. Use **Choose chapters** and check the entries in reading order. Move an entry up or remove it
   before saving. You can also start from a character trail or save the active pair when comparing
   editions. The same chapter can appear more than once.
2. **Download plan** keeps a file of chapter locations. Anyone with the file can see which records
   you chose. Return to **Reading plan** and open the JSON file. Sign in and choose **Review plan**
   to verify the editions. Remove unavailable entries or reopen the file when the source returns.
3. **Save as private list** starts at the first entry. **Open saved list** shows your copy.
   Use **My lists** to find it later. Chapter numbers appear first. **Show chapter titles**
   reveals names on this page. A curator’s own notes may still give away the plot.
4. Open the edition link at the marked entry. Its contents open in another tab. Return to the
   list to choose **Done**, **Skip** or **Start here** on a particular occurrence. **Done**
   on the current step clears the marker.
   To finish that step and set your next starting point together, choose **Finish and continue**
   beside **Current step**. Pick an unmarked chapter on this page and confirm. For repeated
   chapters, compare the original entry numbers and edition. You can go backwards or pass
   over chapters without marking them. If the list changed, load the current version and
   choose again. The other entries and your reading history keep their own positions.
5. Under **Details**, use **Compare editions** to check a different placement of that same
   chapter. Each result opens the exact placement in another tab without changing your list.
   To move your saved location, choose the placement and confirm the change. **View fact** opens the exact
   catalogue statement. For a Global entry you can check the work’s changes, find related
   atlases or open **Sources**. A citable fact there can start a [private note](knowledge.md).
   Publishing a list or note is a separate decision.

Try [choosing chapters from two translations](https://storybook.rezics.dev/?path=/story/catalogue-subject-comparison--chapter-selection).
Keep both chapters numbered 3, then [reopen the plan](../../journeys/lists.md#try-make-a-reading-plan-across-translations).

For example, an episode might use parts of chapters 10 and 13. If the bilingual volume prints
chapter 13 as chapter 7, keep that volume’s entry. Check chapter 10 before continuing if you want
the earlier material. **Start with next entry** can take you from chapter 7 to the next
listed entry in that volume. A source credit alone cannot tell you how far the episode got.

### Add chapters from Compare to a list you already use

In **Compare**, open **Chapters** and choose **Select chapters**. Choose entries from
both editions, then **Review → Reading plan**. Keep all selected chapters or switch to the active
pair. Use the arrows to put the chapters in reading order.

1. Choose **Add to existing list**. Search by the start of the title or go to the next
   page. Pick one of your private lists. Check the short ID if two titles match.
2. Check the order and editions. **Repeat at end** adds another visit to the same
   placement. You can remove a repeat before saving. Include up to 13 entries at a time.
3. Choose **Add in this order**. Each confirmed entry stays in the list. **Open saved list**
   returns to your list with its existing marker, marks and notes. **Start here** moves
   the marker only when you choose a different entry.

Keep the comparison open until the additions are confirmed. If the result is uncertain,
choose **Retry original add**. If the list changed or there are still steps after a retry,
the destination refreshes. Check it before **Add remaining steps**. If the destination
couldn’t load, choose **Review remaining steps** to try the read again.
If you leave the comparison, check the end of the list before starting a new selection.

### Follow one or two characters

Open **Character trail** in **Contents** and choose a character. Add a second one and
choose **Find shared chapters** to see where both appear. They might be in separate scenes.
Open **Evidence** to check the recorded appearances. Select the chapters you want, check
the order and download or save your plan.

To recall an earlier part of a book, choose **Catch me up** and enter the last printed
chapter you finished. If the number occurs twice, select the right entry. The list starts
there and works backwards. It leaves out chapter titles and plot summaries. Opening a source
or a chapter can reveal more. Changing your stopping point here leaves your progress alone.

## Review a series

Ask your [personal agent](../platform/agents.md) to compare one book series with your Library.
Give it permission to check your records. Ask for a proposal file with up to five books or
editions to consider. Anyone with the file can identify those choices.

1. In **Lists → Reading plan**, choose **Review a series**. Open the proposal and choose
   **Check my Library**. The file stays separate from chapter plans.
2. Open **Sources** to check the series and edition. **My records** opens the exact book.
   The reviewer checks through empty pages without losing your selections. Pause updates
   to stop checking. If a long check pauses, choose **Continue checking order**.
   A new book in the catalogue can clear a possible gap. Checking never adds it to your list.
   A gap between numbers can mean missing information. An owned copy can be unread and
   a finished work can have an edition you haven’t started. Check access separately.
3. Select only the entries you want. Compare the short IDs for matching titles. Move choices
   up or remove them before **Add in this order**. Each adds one entry to your private
   **Read next** list, even if the same book already appears there. Your progress stays unchanged.
4. Choose **Open Read next** to revisit the list. If confirmation fails, keep the page open
   and choose **Retry original add**. Confirmed additions stay visible while the remaining
   entries are checked again. Select the ones you still want to add.
   If you left the page, check the end of the list before starting over.

## Make a reading list

1. Sign in and open **My lists**. Choose **New list**, enter a title and select who can see it.
   To work on the guide before sharing it, choose **Private**. You can start here even if public
   discovery is unavailable.
2. Open **Add items**. Choose a work and confirm the destination. You can also use **Add to collection**
   on a work or post. Add the same work a second time to revisit it later.
3. Choose **Edit**. Use the numbered positions to rearrange items. Add a note to each appearance.
   Choose **Preview this page** to read the notes in draft order. Close the preview to keep editing.
   If you start to leave by mistake, choose **Stay**. Save before closing the tab.
4. Save the item changes first. Under **Edit** and **Visibility and history**, choose the audience
   and save. Check **Visitor view** before using **Copy list link**. To direct someone to a particular
   public entry, open its **Details** and choose **Copy collection link from this item**.

Readers need access to each original resource. A public list cannot expose a restricted reply or your
private copy details. Removing a repeated entry keeps the other one and leaves [Library](library.md)
history in place. **My lists** shows your manual lists. Open **All Collections** for Library views
and saved rules.

### Ask your assistant to arrange entries

In **My lists**, open a manual list and choose **Edit**. Check 2 to 20 entries on one page.
Use the selection count to reach **Suggest order**. Two visits to the same book have different
numbers. For example, in a list of 300 readings you could ask for a gentler introduction to
17 readings on the second page. The first entry of a later page stays in place.

If you started with a filter, choose **Edit → Suggest order**. The results show each matching
work once. Step through the pages of the original list to choose the exact appearances of
works on this results page. An empty page can still have a **Next page**. Changing list pages
clears your checks in this panel. Try the [seminar list](https://storybook.rezics.dev/?path=/story/patterns-collection-editor--order-seminar)
where the first match is on the second list page.

1. Check the titles and page numbers. [Ask your assistant](../platform/agent-handoff.md)
   and review the prompt. It includes the selected titles, which can be shortened, their draft
   positions and the saved list revision. Curator notes and the filter stay here.
   If you have individual access, you can instead choose **Review with Platform Agent · Wallet**.
   Check your request and the numbered titles, including any private titles. The free quote
   shares that text with REZICS. Only **Send to OpenAI and pay** sends it to OpenAI.
   The list ID, revision, notes, filters and other entries stay out of this request.
   Check the maximum hold first. You pay for usage even if the reply is unusable.
2. Preview the reply. Read the reason for each placement and check anything marked **Uncertain**.
   Uncheck an entry to leave it in place. The checked entries share the remaining selected positions.
   Adjust the order with the arrows. Cancel to leave the draft untouched.
3. Choose **Apply to draft**. From filtered results, the editor now shows the corresponding page
   in list order. Use **Undo suggested order** before another item edit, or continue editing.
   Check the audience and choose **Save collection**. The original results open again.
   A filter can display a different order from the saved list.

Closing the panel or starting another request retires that reply. If a check fails, retry it.
If the list or your access changed, reload and choose the entries again. After an interrupted
save, follow the editor’s recovery steps before making another request.

If a paid reply is missing, check **Wallet** with the quote ID. **Retry the same request**
can start the original call if it never arrived. A receipt for a completed call cannot
recover the proposal. **Stop waiting and check Wallet** ends the wait and keeps the quote
ID available to record. Hiding Platform Agent in Settings leaves a submitted payment
available for review. Try the [simulated payment](https://storybook.rezics.dev/?path=/story/patterns-collection-editor--hosted-seminar)
on the second list page.

### Consider the whole filtered result

To ask for a count, open **Edit** and leave all entries unchecked. Choose **Count with agent**
for the saved list, even when it’s empty. From filtered results, choose **Suggest order → Consider
all matches**. The agent can report progress and counts without seeing titles.

To ask for an order, select entries and choose **Suggest order**. Choose **Consider all matches**
or **Consider the whole list** for an agent you have approved to read that source. For a filtered
unlisted list, use the selected titles here for a suggestion. A request covering all matches on
that list supports counts only.

**Copy list request** includes the list ID, revision, visibility, exact filter when present,
and the IDs and numbers of any selected entries. Review these details before sharing.
The request alone grants no access.

Use the [personal list review host](../../../examples/agents/list-review.md#approve-a-visit).
Keep this panel open. Copy the request to the private file in your trusted host and choose
`approve` in the owner terminal. The host checks the same account, list and filter definition.
Your assistant can follow the results one page at a time, even after a page with no matches.
The assistant sees the scope, progress, counts and a short-lived receipt. For an order it
also sees the chosen entries’ numbers, ranks and available titles. Counts and ranks cover
only the results the connection can see. If it skips unavailable entries, positions can
differ from your saved list. Use the original editor numbers when reviewing the order.

After a count, close the panel. To request an order, start again with at least two entries.
For a host proposal, run `return` in the owner terminal and review the suggested order.
Paste the final JSON reply into this same panel. Check the subset and
edit its order as above. An entry omitted from the reply keeps its place. Web verifies the
selection and current list. Only the host can report how much it read.

## Plan a reading club

Use a public guide for an order anyone can follow. For meetings in a particular
group, use its [Realm schedule](../community/realms.md#plan-a-reading-in-a-realm).
If two editions agree on section names, use the name. If they split a chapter differently,
[check the contents](../guides/books.md#compare-the-chapters-in-two-editions) and confirm
the stopping point in both books. For a stop inside a chapter, keep your page references
in a private [club table](../../../examples/opportunities/README.md#open-a-starter).

When both editions list the chapters, open **Compare → Chapters → Select chapters**.
Pick the stops, then **Review → Reading plan**. The plan includes every selected part
unless you switch to **Active pair**. Choose **Club assignment** and review the chapter names.

If you manage the club, use **Choose a Realm → Edit reading club schedule** in this tab.
The chapters are checked again. [Add a meeting for either edition](../community/realms.md#plan-a-reading-in-a-realm)
and enter the date. Reloading loses the transfer. **Copy text** remains available for a
separate list or worksheet. Both routes leave out your private title and progress.

1. In **My lists**, start a private list. Add the same book once for each meeting. Put the entries
   in reading order, even if your group plans to revisit an earlier chapter.
   For one meeting in two editions, use one entry and give both stops together,
   for example “Blue edition through chapter 4 · Gold edition through chapter 6”.
2. Choose **Edit** and then **Schedule** beside an entry. Paste the line or enter a stop such as “Chapter 3”
   and a target date. An existing note becomes the optional discussion prompt. Everyone who can read
   the entry can reveal it. Paste a REZICS thread or post link to direct readers to that discussion.
   They still need access there. Keep private meeting details out of the list.
3. **Apply** changes the draft. Check **Preview this page**, then save. To change the date, reopen
   **Schedule**. Removing the schedule makes the prompt an ordinary visible note when you save.
4. Share the public guide or use **Details** to copy the link for just this week's entry. Readers
   can reveal that prompt after reading. **Next reading on this page** jumps to the nearest date
   today or later among visible entries.
5. Choose **Reading dates** for the whole public guide. Choose a starting day and **Apply** to
   revisit earlier chapters. Open the chapter you want, then **Open discussion** when ready.
   **Download reading date** saves an all-day calendar copy with a link back to that chapter.
   Check the link for changes. The file does not update itself or confirm attendance.

To move several dates, choose **Edit → Shift dates**. [Review the selected entries](../../capabilities/library/collections.md#shift-several-deadlines)
on this page and leave any earlier meeting in place. Apply to the draft, then save.
Existing links follow the updated entries. Calendar downloads need replacing.
To start an independent guide, copy selected public entries to a private list. The copy keeps the
order and repeated books. You supply new dates and prompts. Following a guide leaves personal
reading progress unchanged.

## Prepare for a meeting

Open a chapter in **Reading dates**. **Open book contents** opens a new
tab. Pick the right text when available. Switch back to the first tab to
return to the same assignment and your question.

In **My progress and question**, jot down where you stopped or what you want
to ask. Check **Finished this reading** when ready. Save before you leave.
Your question stays out of the club schedule and calendar files.

- Signed in, choose **Save to my readings**. Return through **Lists → My saved readings**.
  [Club readings](../../capabilities/library/collections.md#sync-selected-club-readings) syncs by default
  when available. You can pause sync and keep working on this device.
- As a guest, choose **Save in this browser**. Anyone using this browser can see
  **Saved readings**, even after you sign out. To bring one into your account later,
  choose **Review for my account**. Check the current assignment and choose
  **Include my question** only for your own words. The shared copy stays here.

Each shelf holds up to 12 readings across guides. Check the assignment before the
meeting. If the date moved, open it and save again to keep the new date. If the host
removed it, you can still read your question or forget the saved reading.

### Take a question to another browser

Choose **Review a private copy** under **My progress and question**. This works
even if all 12 slots are full. If you edited an answer or the host changed the
assignment, choose **Use the earlier saved version** to keep the original.
You can also open an old entry in **Saved readings** and make a copy there.

Check the day, chapter and completion. **Include my question** starts off.
Choose **Download preparation (.json)** and keep the file somewhere safe.
Anyone with it can read its contents. Check the downloaded copy before
forgetting a saved reading to make room. Downloading leaves your saves intact.

In the other browser, choose **Open a preparation file** in Lists or the
guide’s **Reading dates**. Choose the file and **Check current reading**.
Compare the old and current dates. Select **Include my question** again to
save the text to the selected shelf. If an answer already exists for that assignment,
you can append a new question that fits. An earlier completion does not count
for a different chapter. If the entry is unavailable, you can still read the
file. To send dates to the group, use the calendar download.

## Choose a list that updates itself

Built-in Library views follow your records. A manual syllabus keeps the order you gave it.
Use a rule when you want membership to change with your activity, such as books you are
currently reading. A title can leave a rule's results without disappearing from other lists.
