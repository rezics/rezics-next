# What survives a change of tools or devices?

[Current contract](../../products/opportunities.md#discovery)

A person may pay for help with a difficult move once. Before proposing recurring
support, try a second export, a corrected record or a different device. Keep the
originals private. A person who can read a progress file may learn what you read.
These comparisons and public examples were checked on 28 December 2026.
[Personal list imports](../../capabilities/library/README.md) belong to later release scope.
Use the exact input named in each case. A shared file extension guarantees very little.

## Keep a personal record of a work

### Rescue the right reading date from a Goodreads export

**Gated.** [A reader sees a dated book among undated reads after moving](https://www.reddit.com/r/TheStoryGraph/comments/1hveid7).
With personal import access, open `/library/import-goodreads` and choose
[Preview Goodreads by page](../../capabilities/library/import-goodreads.md#review-across-pages).
This sends the full UTF-8 CSV to private preview, up to 2 MiB and 5,000 rows.
**Match all books** accepts 16 MiB and can also import ratings, reflections and dated readings.

After **Keep existing status** or **Apply to private Library**, choose
[Review Date Read](../../capabilities/library/import-goodreads.md#reading-date). Try one exact day and one
completed reading of that edition missing a finish date. Any supplied Read Count must be 1.
A repeated ISBN or matching title and author blocks correction on both rows.

Choose **Save progress** and reorder the CSV. Select it again, open
[Resume from saved progress](../../capabilities/library/import-goodreads.md#save-and-resume) and load the saved JSON.
Can the reader recheck the suggestions without applying one finish to two readings?
Compare with [StoryGraph's template](https://thestorygraph.freshdesk.com/support/solutions/articles/79000146300-bulk-import-template).
Stop if the reader needs an unattended history transfer.

### Preserve two screenings of the same film

**Direct.** [One viewer tried to transfer multiple watches](https://www.reddit.com/r/Letterboxd/comments/1wicfwj).
[Letterboxd explains the distinction between marking a film and logging it](https://letterboxd.zendesk.com/hc/en-us/articles/15178773269263-I-ve-been-marking-films-watched-instead-of-logging-them-to-my-Diary-How-can-I-fix-this).
With History and journal access, [open the extracted diary.csv](../../capabilities/library/consumption-diary.md#transfer-a-letterboxd-diary-row).
Use two genuine screening rows with different diary links. Choose the film, cut if known
and date for each separately. A rewatch flag cannot supply another viewing.
Keep the original diary for ratings, reviews and tags.

Test a film club member returning with one unknown date and one code repeated by mistake.
Verify the saved sessions before continuing. Keep the original service if the member
needs the review and its audience to travel too.

### Resume a season when two episode lists disagree

**Combine.** [Bangumi members maintain export tools](https://bgm.tv/group/topic/442781)
and [players can sync progress automatically](https://github.com/x-Armin/mpv_bangumi_sync).
For a disputed special, use [Compare episode marks](../../capabilities/library/episode-progress.md#compare-episode-marks)
on an editable session. Use the saved Bangumi v0 episode response for this season.
A general collection export will not work. **Select possible matches** stages ordinary
episodes with matching titles and unique numbers for review. Check both sides and pair
specials, conflicting numbers and ambiguous entries individually.

Save pairing progress after confirming one batch. [Return with both files](../../capabilities/library/episode-progress.md#resume-bangumi-pairing)
and the same account and session. Reject a pairing based on the number alone.
A fan editor may need this again at a season boundary. A viewer seeking automatic
two-way sync should keep the player integration.

### Keep console hours separate from a platform total

**Direct.** [A Playnite user](https://www.reddit.com/r/playnite/comments/mo63pb) wants to
remember which console hours they already added to computer time.
In [Footprints](../../products/personal/footprints.md#compare-sources), preserve a reported
total separately from a manual play on another device. Record a duration without inventing
a date. Inspect the [month and platform](../../products/personal/footprints.md#review-a-month-of-play)
on the correct release. Unknown dates stay in All time. A port can have a separate history.

Try the same Launcher run twice and a platform correction downward next month.
Can the player explain the difference without guessing at overlap?
Skip a subscription for an automatic grand total. The player still needs to reconcile sources.

## Keep a notebook or study deck

### Bring dated flomo entries into a travel diary

**Direct.** [flomo describes its exports](https://help.flomoapp.com/basic/storage.html).
[A Chinese tool author](https://sspai.com/post/87495) built a converter to preserve links
and pictures. For a writer interested in dates and words, try the
[flomo HTML review](../../../apps/web/src/knowledge/memo-import.md#bring-flomo-entries-across)
in Notes. Set a known UTC offset for one leg of a trip. Check the local Journal dates
on both sides of midnight. A printed clock alone has no time zone. Choose another offset
for the next leg, or keep the import date when the original offset is unknown.

Try an overlapping second export with repeated observations. Check the
[reimport choices](../../../apps/web/src/knowledge/memo-import.md#review-a-second-import).
Reject this route for media, embedded destinations or complete archive fidelity.
Keep the original outside Notes.

### Preserve links in a Notion writing folder

**Direct.** [A writer wanted to remove the numbers from exported filenames](https://www.reddit.com/r/ObsidianMD/comments/11v27ud).
Keep [Notion's Markdown folders](https://www.notion.com/en-gb/help/export-your-content)
and names intact. In an unshared notebook, [review the folder or ZIP](../../products/personal/knowledge.md#bring-a-markdown-folder-into-a-notebook)
before selecting up to 32 pages at a time, including folders and links. Check a child
page and another with the same label. A link without a unique match stays text.

Have the writer resume the next batch from the transfer record. Inspect skipped attachments
and a return link in a cycle. Keep databases and media with the original.
A consultant might help with repeated migrations. Stop if the client needs a live replica.

### Change browsers without merging two study histories

**Direct.** [An Anki user describes importing someone else's statistics](https://forums.ankiweb.net/t/stats-ruined-when-importing-decks-from-others/15901).
In REZICS use [Transfer cards](../../../apps/web/src/library/continue/study.md#transfer-cards)
for one reader's own Study deck, signed in to the same account. Bring one new card
and one corrected question. Compare replacements, including the schedule and misses,
before selecting them. Replacing a card clears its local log. The file contains no
published passage or review log. Check current access before practising.

[Account sync](../../../apps/web/src/library/continue/study.md#sync-the-study-deck) starts
by default when available. Use a file for a selective transfer with sync paused, or
as a backup before resolving a whole-deck conflict. On [Desktop](../../products/applications/desktop.md#move-study-cards-to-another-device),
check the destination before replacing an earlier file. Try again after another grade.
Keep Anki for a class pack or an Anki file. There is no obvious separate buyer if
ordinary sync solves the return.

## Share a device

### Keep two reading positions in one downloaded chapter

**Direct.** [Two readers sharing a Kobo](https://www.reddit.com/r/kobo/comments/1tysn1y)
want separate places in a book. Try one permitted CC0 chapter in the
[Android development reader](../../../apps/mobile/README.md#downloaded-chapters).
With distinct confirmed viewers at the same origin, have A stop at one paragraph
and B at another. Reopen both in turn. Clear A's place and confirm B can resume.

The download is shared. Removing it removes every viewer's position on that copy.
An offline start without confirmed identity should be treated as access to the text alone.
Compare with two named bookmarks. Skip this approach for private reading on a shared device
or if changing viewers takes longer than finding the right bookmark.

## Make a smaller backup

### Take a private shelf inventory before moving

**Direct.** [Readers worried about losing their Goodreads shelves](https://www.reddit.com/r/goodreads/comments/1jzx27e)
recommend an export. [Others](https://www.reddit.com/r/goodreads/comments/1x9sdk2/a_timely_reminder_to_backup_your_ratings/)
care about ratings in particular. Decide what needs preserving. In the REZICS tracked shelf,
select entries across two pages. [Export CSV](../../../apps/web/src/library/shelf/README.md#download-a-shelf-inventory)
can include up to 100 distinct Subjects. Choose edition details and finish dates. The finish
column gives the latest recorded completion time. Marking a book completed can fill it even
without a reported reading date. Omit one item in the preview. On the next export, compare
two same-titled editions and a December finish recorded in January.

This file is a private inventory. It leaves out ratings, notes and reading history.
[Account data](../../products/platform/accounts.md#get-your-data-before-leaving) and the
[personal Library archive](../../capabilities/library/portability.md#personal-portability) have different
scopes and access requirements. Keep the original records. Reject the CSV as a recovery
plan when even one needed fact is missing.

### Keep exact bookmarks when a library outgrows one file

**Direct.** [A Kindle reader went back to a book and found only a few annotations](https://www.reddit.com/r/kindle/comments/1kj9onf).
[Kobo offers annotation exports](https://help.kobo.com/hc/en-us/articles/29991333812631-Export-annotations-from-your-books).
In REZICS, try **Export your Library → Passage Notebook** with 129 bookmarks
across five editions. [Keep downloading](../../capabilities/library/passage-notebook.md) until **Final file**.
Each file holds up to 128 bookmarks within 512 KiB. In an eligible account open
**Restore entries and labels**. Start with the last file and preview up to 20 rows at a time.
Check an accessible paragraph and try a different file for an unavailable one.
A file grants no rights.

Restore one available bookmark, rename it and try its file again. Reject a duplicate or an
overwritten name. Restored bookmarks get fresh IDs. [Transfer passage notes](../../capabilities/library/passage-notebook.md#transfer-passage-notes)
requires the same account and original bookmark. Routine device changes may only need sync.
These files cannot recover Kindle or Kobo annotations.

### Move selected fic readings into a private account

**Direct.** One [fan reader moving a long list](https://www.reddit.com/r/FanFiction/comments/1tdxr25/ultimate_fic_tracker/)
found missing stories after a Notion to Excel transfer. For a reader already recording
versions in Fic in one browser, [prepare a file](../../products/personal/fic.md#take-your-records-with-you)
before signing in. On [Desktop](../../../apps/desktop/README.md#save-a-web-export),
confirm each file arrived. Check for more parts after 200 versions. Sign in and
[review a selection](../../../apps/web/src/library/fic/README.md#move-a-selection).
Pick just one of two same-title translations. Check the note and reread dates in the
account before clearing anything locally.

Readers have [found repeats in their bookmarks](https://www.reddit.com/r/FanFiction/comments/krdbg9)
and [confused rereads with duplicates](https://www.reddit.com/r/TheStoryGraph/comments/1jhwybk).
Use [invented records](../../../examples/opportunities/README.md#rehearse-a-year-in-fic)
in a fresh browser profile. Saving all four twice took the 2026 count from three finishes
to six. Instead, [compare with the shelf](../../../apps/web/src/library/fic/README.md#compare-a-file-with-the-current-shelf)
and clear three matching selections. The covered fourth entry needs separate attention.
The file is readable by whoever has it. Group references stay behind. Keep the original
system if the need is a Notion import or automatic merging of changed records.

## Recover work on another device

### Leave a train with an unfinished private note

**Direct.** A [Notepad++ user](https://community.notepad-plus-plus.org/topic/24778/moving-notepad-to-new-computer-including-all-the-opened-tabs)
copied a profile to a new computer and found none of the expected tabs.
On [Desktop](../../products/applications/desktop.md#open-a-workspace), choose **Stay**
if interrupted while quitting. For a [new private note](../../products/personal/knowledge.md#finish-a-new-page-later),
choose **Keep draft file → Download**. Transfer the file privately. Anyone holding it
can read the account ID and the writing.

Try finding `rezics-unfinished-page (2).json` in
[Products → Imports](../../../apps/web/src/products/README.md#open-an-export).
In a blank new page in the same account choose **Open draft file**. Check the quotation
and the individual checklist states before continuing. The limit is 2 MiB.
Use ordinary notebook saving for media. Restoring a whole session needs another tool.

### Keep a phone insertion and a laptop correction

**Direct.** An [Obsidian user](https://forum.obsidian.md/t/obsidian-sync-on-iphone-overwrites-newer-data-causing-data-loss/85214/49)
reported losing Mac edits after writing on iOS. A
[Chinese diarist](https://forum-zh.obsidian.md/t/topic/35675) described days between
synchronizations. Open one saved private notebook page twice. Save a morning correction
on the laptop. On the phone insert two plain paragraphs between unchanged afternoon
headings. After the conflict, [choose edits to keep](../../../apps/web/src/knowledge/history-recovery.md#keep-paragraphs-between-two-saved-blocks).
Preview and choose **Use in draft**. Check both changes and save.

Try inserting at the same point from both devices. Switch to manual comparison.
Keep [Joplin's conflict copy](https://joplinapp.org/help/apps/conflict/) if that already
solves the problem. This step requires identifiable neighbors in a REZICS page.

### Take a book's field notes out by tag

**Direct.** A [Japanese writer](https://note.com/affiwriting/n/na06f256f1a09)
used Takeout and Colab to extract one Google Keep label.
[Another writer](https://www.reddit.com/r/GoogleKeep/comments/1ftpc88/pull_all_notes_with_a_specific_label_to_a_csv_or/)
wanted material for a book. In signed-in Notes filter by tag and capture date.
[Choose eleven short memos](../../../apps/web/src/knowledge/memo-portability.md#choose-the-files)
across result pages. Download both Notes JSON files.

Next week, [review each part](../../products/personal/knowledge.md#move-selected-writing)
with **Use original dates** and **Keep tags and pins**. Can the author find the eleventh
observation on its original day? Copies get new IDs. Check references separately.
Prefer copying to one document when the goal is a continuous manuscript.

### Finish an interrupted move without duplicating edited notes

**Direct.** A [Joplin user](https://discourse.joplinapp.org/t/import-of-a-jex-file-results-in-duplicating-notes/43138)
wiped the laptop copy before each transfer to avoid duplication.
[Another](https://discourse.joplinapp.org/t/dupes-procedure/48404) reported thousands of
duplicates. In the development Browser client, [save three workspace notes](../../products/applications/browser.md#take-notes-to-another-device).
Import two on the laptop and correct one.

[Reopen the same backup](../../../browser/docs/notes.md#retry-an-import) in the same workspace.
Check both imported rows start unchecked despite the edit. Add only the third.
Use Browser's own JSON up to 128 notes and 2 MiB. This does not reconcile two different
backups or read JEX files.

### Find an answer left behind on a different branch

**Direct.** A [ChatGPT user](https://community.openai.com/t/conversation-rewound-after-editing-a-prompt-300-messages-disappeared-but-still-appear-in-search/1378627)
found missing replies in search but opened an earlier conversation. Another participant
found the final result only in an export. In Dialogue at `/studio/conversations`, open an
export with two identically titled chats and a repeated answer. Check **Import details**
for skipped records. A single readable chat opens directly. Batch search needs both chats
to load. Allow up to 8 MiB per source conversation and 2 MiB per converted record.

[Search across branches](../../capabilities/knowledge/conversations.md#find-an-exchange-across-branches).
Clear the date filter to include undated turns. Check the question just before the result.

Choose **Select branch through → Preview on this device → Export JSON**.
[Reopen the selection](../../products/personal/conversations.md#import-a-private-copy)
on another device. Did it keep the intended answer without the other branch?
A [writer reported](https://community.openai.com/t/data-export-regression-edited-writing-block-content-and-branch-ordering-metadata-missing-from-new-exports/1440692)
that edits in a writing block could be missing from the conversation text.
Compare the saved draft before quoting. Dialogue warns during selection and
preview when a supported ChatGPT import skips supplied writing block text,
even on another branch. The reviewed download omits both that text and the
import warning. A reply absent from the source file cannot be recovered here.

## Keep the missing context

### Check which saved place lost its note

**Direct.** A [traveller revisiting Taipei](https://karinka.hatenadiary.jp/entry/2023/09/23/152911)
wanted the list of places in another app. A [Maps user](https://support.google.com/maps/thread/141023885?hl=en&msgid=150060773)
got lists back but could no longer find their notes in Takeout. Keep an earlier private copy.
From one [Saved CSV](https://www.routeconverter.com/formats/google-maps-saved-list/),
take up to 200 rows starting under the header. Remove any description above it on a copy.

Before the next trip, [compare by unique URL](../../capabilities/knowledge/research-table.md#compare-a-revised-spreadsheet).
Try [two cafés with the same name](../../../examples/opportunities/README.md#find-the-note-missing-from-a-new-file).
A blank Note keeps the old Finding even on an unchanged row. An absent café is a separate check.
Keep [csv-diff](https://github.com/simonw/csv-diff) if it is quicker. Stop on unstable keys.
Neither tool can recover a note missing from both copies.

### Keep a Telegram reply with the question it answered

**Direct.** A [Telegram user](https://github.com/telegramdesktop/tdesktop/issues/28487)
wanted messages in context during a huge export. For one permitted private conversation,
use a small [single-chat JSON](https://core.telegram.org/import-export) with a top-level
`messages` array. The account archive and the original download problem are outside this task.
Open Dialogue as a visitor, check **Import details** and
[review a text excerpt](../../products/personal/conversations.md#take-a-text-excerpt).

Keep a ferry question and its reply. Omit a hotel message between them. In **Review TXT**,
look for names and addresses before saving. Which sailing did they confirm?
Next time, make the reply point to the omitted turn. Check the omission marker.
Stop if anyone infers an answer from message order or learns the hotel.
Keep [Telegram HTML](https://telegram.org/blog/export-and-more) for the full context.

## Check the copy after a correction

### Find a corrected highlight after a third export

**Combine.** [A reader leaving Readwise and Reader](https://m.okjike.com/originalPosts/65b0f745a922aa28d0eed270)
reports saving CNY 350 per year after archiving both. [Another edits notes
during review](https://www.reddit.com/r/readwise/comments/1n3svs6/).
[Readwise's Obsidian integration](https://docs.readwise.io/highlights/docs/exporting-highlights/obsidian)
appends highlights and leaves previous exports alone. Try two
[per-book Markdown files](https://docs.readwise.io/highlights/docs/exporting-highlights/markdown-csv)
with similar quotations. In an unshared notebook you own,
[import the folder](../../products/personal/knowledge.md#bring-a-markdown-folder-into-a-notebook)
and save the transfer record.

Correct one note at the source. Export separately with the same paths.
In **Import folder → Check a transfer record**, compare with the saved page.
Copy just the correction. Open the saved page, revise and save. Change the
source again. [Compare all three source ZIPs](../../../examples/opportunities/exports/README.md#inspect-markdown-before-leaving)
to locate changed paths and line ranges for each update. **Check edited page** can lead back to the current private
page after checking the earlier save and location. Check its title before
opening the page and its history. Edited pages have no automatic comparison.
If a managed link or a move prevents verification, use the outline.
Keep [Meld](https://meldmerge.org/) for faster file comparisons or a one-time archive.

### Reconstruct the first travel book after ordering the second

**Combine.** A [Polarsteps traveller](https://www.reddit.com/r/Polarsteps/comments/1vg3bqj/photo_books/)
considered splitting a long trip. [Reordering](https://support.polarsteps.com/hc/en-us/articles/32748981251090-Can-I-reorder-a-Travel-Book)
uses the latest book. [Book edits](https://support.polarsteps.com/hc/en-us/articles/36644355370386-My-Travel-Book-doesn-t-reflect-the-changes-I-made-in-my-Trip)
can differ from the trip. Before preparing volume two, record the approved
selection from the preview. Use your own step codes in Source. For Harbour H1
write “red then blue” in Finding. Give a later Harbour visit code H2.
[Save the table](../../capabilities/knowledge/research-table.md#keep-the-whole-table).

Next year recreate the first volume by hand. Transcribe the proposed selection
and [compare by step code](../../capabilities/knowledge/research-table.md#compare-a-revised-spreadsheet).
Substitute H2 for H1 on purpose. Check the missing and new records. Restore H1
with the pictures reversed and record “blue then red”. Only the text can
reveal the swap. Inspect the preview before ordering. Keep screenshots if
they work as quickly. Neither method restores a layout automatically.

With the [`album`](../../../examples/opportunities/worksheets.md#choose-a-check) worksheet, compare selected photo sequences by stop code. Review the recreated layout before ordering.

## Check what an old shelf meant

### Recover a favourite after clearing out the print copy

**Combine.** [A reader leaving Readee](https://note.com/pesca_shiz/n/n43604e9b05c0) paid for help with Notion
and spent two days reconnecting a collection of over 2,000 items.
[Another reader](https://hyprsnd191.hatenablog.com/entry/2026/03/16/172619) recovered one shelf but lost a second membership.
Start with a [backup already saved](https://booklog.jp/hon/info/readee-import-guide). No Readee import is offered.

In Library use [private labels](../../../apps/web/src/library/records.md#private-label-choices-on-a-subject)
for two already tracked editions. Give both Keep and give only the print
edition Best of 2024. Find it again after removing Keep from the print
edition alone. Its favourite label must survive and the ebook must stay
off the recommendation list. Check individual [copies](../../products/personal/library.md#record-something-you-have)
separately. A label applies to the whole entry.

[Compare two private Library exports](../../../examples/opportunities/exports/README.md#check-saved-labels)
by both edition IDs to see removed and retained memberships. Verify against the backup. Never guess the parent of a repeated
shelf name. Keep the [native backup](https://hyprsnd191.hatenablog.com/entry/2026/03/19/171756) or existing tags if they restore
this second membership faster.
