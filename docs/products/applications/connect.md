---
title: "REZICS Connect"
description: "Save passages, compare exported conversations and choose what to send to REZICS."
---

Connect is a browser extension in development for Chrome 138 or later. Install it
independently of [REZICS Browser](browser.md) and [Scripts](scripts.md). The
toolbar action or **Alt+Shift+R** opens the side panel. You can keep clips and
review exports locally without a REZICS account. Anyone using this browser profile
can read its local material.

## Read a clip on another device

1. In the header choose **Sign in → Use REZICS account**. Allow access to
   your REZICS site and finish signing in there if asked. Return to Connect.
2. Select words on a page. In **Web clipper → New clip**, choose
   **Selected passage**, **Article** or **Site template**. With sync on,
   new captures start on **My account**. Review the title, text, annotation
   and tags. Check **Add to Read later** if you want to keep a place.
   Choose **Save to account**. For the complete source and **Find passage**,
   choose **On this device → Save on device** instead.
3. Check the account status in the header. After it says **Synced**, link
   the same account in Connect on the second device. Open **Web clipper →
   Saved → My account**. Search **All clips** by words, tag or annotation.
   Choose **Read later** to resume, or **Highlights** to search a saved
   highlight note and open that exact occurrence.

**Save place** and saved highlights follow the account. Finish a highlight
before leaving. Its unfinished note stays in the open view. In **Clip details**,
edit the title, annotation or tags and choose **Save changes**. **Delete
account clip** removes this copy and its notes when changes sync. Independent
device originals and backups stay intact.

**Bring over earlier work.** Choose **Saved → On this device**, open a saved
article or passage and choose **Review account copy**. Include annotation,
tags and highlight notes only if you want them. Check the text and choose
**Save account copy**. To bring over just a few highlights, select them in
**Highlights → Reading note**, arrange them and check each note to keep.
Choose **Review account copy** and give the reading a title. The copy keeps
the chosen order, source numbers and original positions. Its highlights
are editable. If a passage would span two reading parts, change the order
or copy the original article.

**What travels.** [Open an account copy](https://storybook.rezics.dev/browser/?path=/story/connect-account-clips--reading-across-devices)
in **Saved**. Account copies include the capture time and omit source
addresses, link destinations, surrounding text, citation fields beyond the
title and Subject links. If removing links would disturb saved positions,
transfer selected highlights instead. Check for private details yourself.
Connect can refuse recognizable links, handles, sign-in details and chat
text. Keep sensitive material on this device. Citation-only clips, files,
templates, sets, conversations and browsing history stay out of clip sync.
Linking a profile never transfers earlier work by itself.

**If copies differ.** While a loaded account is offline, saved changes can
wait on this device. Reconnect to open the account again or finish syncing.
If an open copy changed or disappeared, use **Save separately** to keep your
version. For two saved versions, choose **Review changes** in the header and
compare the first changed part of the annotation, tags or highlight note before choosing which to keep. **Pause on this device** keeps a local account copy
until you resume. **Disconnect** hides it here and leaves the website signed
in. The library holds up to 256 clips, 1 MiB per clip and 4 MiB in total.

The device workflows below start in **Saved → On this device** when linked.

## Keep a passage in context

1. Highlight text on a page and choose **Web clipper → New clip → Selected passage**.
   Check the words and source address, add a note and choose **Save on device**.
   If Connect finds the same content at that address, open the saved clip or
   choose **Save another copy** to keep both.
2. From **Saved**, open the clip and follow the source link. On that page,
   open Connect in the side panel and choose **Find passage**. The only
   remaining match may belong to another section. If Connect says the
   surrounding text differs, expand **Surrounding text** and compare the
   saved words with the page. If the words are missing or matches tie,
   choose **Open offline copy**. Capture a changed version separately to keep both.
3. To connect the clip to a work, choose **Link a Subject**. Local matches appear
   as you type. **Look up** sends the reviewed query to REZICS. Compare
   titles and editions in the [Catalogue](../knowledge/catalogue.md) before linking.

Opening [Library](../personal/library.md) or a discussion leaves the clip on your device.

## Take a story link to Fic

1. Open the story in the intended tab. Use the Connect toolbar button and choose
   **Web clipper → New clip → Link for Fic**. Connect checks the tab address.
   The title, selected words and rest of the page stay out of this step.
2. Review the whole address, including the edition and chapter. Use a public
   HTTPS link with a path, up to 2,048 characters. If Connect declines an
   address, open the work’s direct link and choose **Check active tab**.
   Queries and fragments are rejected in full. Check the path for private
   information yourself. **Back** or Escape closes the review.
3. Check the REZICS destination. **Send link to Fic** requests site access and
   rechecks your active tab before filling in the address in a new Fic tab.
   If the tab, window or address changed, review the current link again.
4. Without site access choose **Download link file → Open Fic import** and
   select `rezics-fic-link.json`. Anyone with this file can read the address.
   Delete downloaded copies separately.
5. Name the story and check the address and storage location before saving
   in the current browser or account.

Neither route posts a recommendation, changes your clips or records reading progress.
See [Fic](../personal/fic.md) to set a spoiler boundary or return to a group.

## Resume an article offline

Check **Add to Read later** when saving an article or use the bookmark
with a plus in **Saved → All clips**. Open **Read later** in the panel or
library tab. **To read** lists unfinished copies, newest additions first.
Choose **Unread** for a fresh article or **In progress** to pick up where
you stopped. For a quick read, check **Single part**. Use **Filters** to
limit the list to a tag, clip type or copies with an annotation.

Try the [device library](https://storybook.rezics.dev/browser/?path=/story/connect-web-clipper--library-tab).
Search for *limpets* and open the article showing the matching passage. A match in a
private annotation shows where to look without quoting your note. Return to the list
and search for *Ferry times*. Add **Tides** to Read later and check **Coast survey**
beside **Undo**. **All clips** shows when you saved the article. **Read later** shows
when you added it to the queue. Open the article to compare both times.

Select the words where you stopped and choose **Save place**. With a
keyboard, choose **Save place** first and pick a line by character number.
Reopen the copy to resume at the underlined word. **Text size** applies
to other copies in this profile too. Turning a page moves your place to
the new part. Visiting a highlight keeps it. Choose **Saved place** to
return. If you opened the line picker for **Save place** or **Highlight**,
**Cancel** or Escape returns to the same view of the article.

Choose **Mark read & return** to finish and continue down the filtered list.
You can also **Mark read** from the list. Use **Undo** right away, or go to
**Read → Reopen** later to keep reading from the same word. Only **Mark
unread & restart** resets the place while keeping the copy in the queue.

If interrupted while writing a highlight note, choose **Keep draft** or
wait for the save message before closing. Open the reader and choose
**Resume highlight draft** to finish or discard it. Each copy holds one
draft. Save the highlight before moving your library to another browser.

## Find a sentence

In **Web clipper → Saved**, choose **Find text**. Enter a phrase as it
appears in the saved copy. Capitalization can differ. **My notes** searches
saved annotations and highlight notes, including notes on citations.
**Saved text** searches the words you kept. **Choose set** limits either
search to one research set without changing the clips you checked.

Compare dates, excerpts and match counts when several copies share a link.
Open a result, then use the arrows to move between occurrences. For more
than five matches, enter a match number. On a highlight note, **Read in
context** opens the marked words. Choose **Results** to return to the
same occurrence or **Clip library** from results to resume your selection.
Exploring nearby parts here leaves your saved reading place unchanged.

To keep a match in saved text, choose **Highlight match**. Check the
marked words in context, optionally add a private note and choose **Save
highlight**. The reader returns to the same occurrence. If the phrase crosses
a part boundary, search for a shorter phrase. To use the saved words in a
[reading note](#make-a-reading-note-from-several-articles), return through
**Results → Clip library → Highlights** and check the passage.

## Build a research set

Open **Web clipper → Saved**. Choose **Open in tab** for a wider view of
the same device library. Capture new material in the side panel. Saved clips appear in
the open library when they match your current search and page. If another window
changes the clip you are editing, copy your changes before discarding them to
open the current version.

1. Search by original or edited title, site, source address, author, passage,
   identifier, annotation, tag or linked Subject. Use **Filters** to narrow by
   clip type, a whole tag or the presence of an annotation.
2. Check clips in the order you want. **Select page** affects only the visible
   page. Changing pages, searching or opening a clip keeps your selection.
   With a keyboard, use Tab to reach a checkbox and Space to change it.
3. Choose **Review** to see all selected clips, including those hidden by a
   filter. Move clips up or down, or remove them from the selection.
   **Save set** keeps the name and order of up to 32 clips on this device.
   Save before closing the view or switching to another window.
4. Return through **Sets** in the panel or **Research sets** in the tab.
   A set opens the latest saved copies. Choose **Back to clips** to add more,
   then **Review → Update set**. To keep the old order too, use **Save as new**.
   Deleting a set leaves its clips intact.

If a clip is missing, retry the read or remove that entry before exporting.
Update the set to keep your change. If another window changed the set first,
save your selection under a new name or reopen the latest set.

## Read a set in order

Open a saved set under **Sets** or **Research sets**. Save any changes to
the order first. Choose **Read set** to start at the beginning or **Read
from here** on a particular clip. Check the saved date if two clips have
the same title and address.

- **Next part** stays in the current copy. **Next clip** follows the set
  order. **Previous clip** returns to the part you last visited in this
  session. **Set** or Escape takes you back to the current row.
- **Save place** keeps one clip and part for this set on this device.
  Reopen the set and choose **Resume**. The place follows the clip if
  you reorder it. Choose **Clear place** there to forget it. **Save as
  new** starts a separate set without a place.
- If a saved copy disappears, its number stays visible. Retry, choose
  a neighboring clip or return to remove the entry and update the set.
  If another window changed the set, reopen it from the list.

Reading a set leaves **Read later** positions unchanged. For edits, use
**Open clip** in the set. Choose **Markdown** separately to prepare an
export. Check your export choices again after returning from the reader.

## Move saved clips

Start in **Web clipper → Saved** and choose what to take.

- **One research set.** Open **Sets** in the panel or **Research sets** in
  the tab. Choose a saved set and **Back up set**. Save any changes to
  its order first. Open each numbered clip to check its address, text,
  annotations and marked words. Markdown choices have no effect here.
  Other clips and sets stay behind, even those sharing the same address.
- **Whole library.** Choose **Backups → Review library** to include every
  saved clip and set, even outside your search.

Resolve missing entries in the sets you are taking. Confirm inclusion of
private notes and choose **Download backup**.

**Keep this file private.** Anyone with the JSON can read full addresses,
surrounding words, saved text, annotations, highlights, tags and linked
Subjects. A private backup includes exact **Read later** places. Set
places, saved highlight selections, highlight drafts, conversations and
site templates stay in the original profile.
To pass along just a selection and its part number, use **Read on
another device** in its reader instead. Open that file in **Read later**.

In the new browser, choose **Backups → Choose backup**. Use only your own
file. Check **Conflicts** for different copies from the same address and
new names for incoming sets. Confirm **Restore on device**. For a single
set, choose **Open set** to inspect the restored order. If you have an
unsaved selection, return to **Clip library** and finish it first.
Use **Read later** to resume or **Highlights** to find a particular note.
No site visit or upload is needed.

The file and resulting library must each fit within 5,000 clips, 1,000
sets and 16 MiB. If access or space runs out, restore browser storage
access or free space and review again. After an interruption, choose the
file again. Matching copies are reused. Changes on either device can leave
two versions. Delete downloaded copies separately.

## Use clips in Notes

For a single clip, choose **Copy for Notes, share or download**. For a set,
use the Markdown preview in **Review**. On narrow screens **Markdown** jumps
to the copy.

- Check each citation and passage. A URL containing a query or fragment starts
  excluded in full. Annotations and full article or template text with embedded
  links are also opt-in for each clip. Set names, tags and surrounding text stay
  on this device. Opening a set again resets export choices.
- Choose **Copy Markdown** or **Save .md**. If clipboard access fails, copy
  the selected text manually. If your browser also blocks manual copying,
  **Save .md** saves the entire preview.
- If another window changed a clip, choose **Review current clips**. Check
  the numbered row and opt in again to include a rewritten annotation.
  A missing clip keeps its position until you remove it or retry. If the
  saved set changed, reopen it from the list. Check the new preview and
  choose Copy or Save again.
- **New private memo** opens [Notes](../personal/knowledge.md) at
  `/knowledge/new`. Paste the reviewed text there and save.

### Copy highlights from one article

Open the saved article and choose **Copy highlights**. Check the part
and character when the same words appear twice. Select the passages you
want. The citation travels with them. Choose the full URL and each
private note separately. Use **Copy Markdown** for the passages or
**Copy citation** for the citation alone. **Back to reading** or Escape
clears the choices.

If another window changed the saved copy, choose **Review current
highlights**. Check the current words and citation. A changed range or
note needs a fresh selection. Choose any private notes and the URL again,
then copy, save or share. If the original was deleted, return to the
list and check the date and notes before choosing another copy.

### Make a reading note from several articles

1. In **Saved → Highlights**, check up to 32 passages across searches and
   pages. Open a result to compare repeated words in context. Return to
   **Highlights** and check the part and character. The list starts with
   the newest saved copies, even if you just marked an older article.
2. Choose **Reading note** to see every selection. Each saved copy gets
   its own number. Use the arrows beside a source to move it as a group.
   Inside each source, highlights start in the order you checked them.
   Use the arrows beside a passage to move just that passage. Check the
   part and character when the same words appear twice. With the keyboard,
   focus an arrow and press Enter once for each move.
   **Reading order** sorts that source by position. Choose **Undo** before
   moving or removing another passage in that source. Removing an excerpt
   here keeps the original highlight.
3. The Markdown starts with source numbers, access dates, positions and
   the selected words. For each source, **Include citation** adds the title
   and available publication details. **Include full URL** adds the whole
   displayed address, including any query or fragment. Choose **Include
   private note** separately for each excerpt. Check the words themselves
   for sensitive details. On a narrow screen use **Preview** to jump to
   the output.
4. To return another day, choose **Save selection**, give the order a
   new name and choose **Save on device**. Wait for confirmation.
   Anyone using this browser profile can see the name and reopen it.
   To take a copy of the words, use **Copy Markdown** or **Save .md**.
5. In **Highlights → Saved selections**, choose **Reopen** beside the
   name. Confirm replacement if you have other passages checked. Check
   the order and choose what to share again. **Forget selection** removes
   just the saved name and order. The original highlights stay in place.

Returning to **Highlights** resets sharing choices. **Clear** or closing
the panel drops the current picks. Saved selections remain in this browser
and stay out of backups.

**Recover highlights after an edit.** When you reopen the name, unchanged
highlights start checked. **Changes** shows the original numbers of
affected passages. An edit to one annotation means you need to check each
highlight you want from that copy. Compare the part and character and
expand **Current private note** if needed. A removed highlight or missing
copy leaves a gap, even if you saved the same page again.

Choose **All** to check the full order or leave out another passage.
**Recover** opens the checked highlights with sharing choices off.
If you already have picks, choose **Replace with** to replace them or
**Cancel** to keep them. If another edit interrupts recovery, review
the indicated positions again. Choose **Save selection** under a new
name to keep your work. The original selection stays as you saved it.

If a copy changes while Reading note is open, choose **Show affected highlight**.
Remove it from the note and return to **Highlights** to choose a
replacement. Review again before copying. You can paste a second batch
in Notes with **Paste more**.

### Start a notebook note

1. Choose **Copy Markdown** from **Copy highlights**, a reading note or
   the review of a clip or set.
2. Choose **New notebook note**. Reading notes open the Subject picker.
   For clips or sets linked to one Subject, the link carries only that
   Subject ID. **Choose another Subject** opens the same picker you get
   for unlinked clips. Neither link sends the text.
   Sign in if asked. Select a notebook and location or create a notebook.
3. In the blank note choose **Paste from Connect**. Paste the full Markdown,
   then **Choose passages**. Check the words you want. The citation travels
   with them. Include an annotation or the source address only if you
   want it saved. Check the text itself for private links.
4. **Paste more** adds to this review. A matching citation or address can
   refer to a different capture. Compare the numbered copies before choosing
   both. **Preview draft** shows the text and destination. Use **Edit selection**
   to correct it. Closing the review clears the choices. Return to Connect
   to copy again if interrupted.
5. **Insert into draft** leaves the text editable. Choose **Save** separately.
   The first save requires an unshared notebook. If access changed, choose
   another location. If the response was lost, retry the same save.
   Anyone given notebook access later can read the note. Future edits to the
   original clip stay in Connect.

## Compare model answers

Drop an export into Connect and check for missing messages or attachments. Use
**Compare** to inspect two answers and their prompts. If the answers came from
different conversations, keep their histories separate. Imports are temporary
until you save them. **Keep copy locally** keeps the reviewed selection.

To prepare a [Conversation](../personal/conversations.md), check selected branches,
including messages hidden by a filter. Remove private details and inspect the
preview. **Open in Studio** shows the destination. **Send reviewed JSON** sends
the reviewed text and metadata to the import form. The original archive and media
stay on this device. If sign-in interrupts delivery, sign in and retry. Saving a
private draft and publishing it are separate actions in [Studio](../creation/studio.md).
