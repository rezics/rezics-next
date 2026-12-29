---
title: "REZICS Desktop"
description: "Open a product beside your draft, create a Windows shortcut, choose where to start or keep a chapter offline."
---

Desktop is a development app for Linux, macOS and Windows. It opens the
[REZICS website](web.md) with its own sign-in session. Its windows share that session
and your local pins. Each window has its own Back and Forward history.

## Open a workspace

Choose **Workspace → All Products** to see [what each product does](web.md#choose-a-starting-point).
**Open in This Window** replaces the page in the focused window. If Desktop asks whether
to leave, choose **Stay** to continue your draft or finish saving. **Leave** can discard
unsaved work. **View → Back** returns to an earlier page and cannot restore a discarded draft.

Quitting starts with the focused window. **Stay** stops the quit and keeps the remaining
windows open. Windows you already closed stay closed.

To check two editions while writing, choose **Workspace → Open in New Window → Compare**.
Your draft stays open in its original window. Switch back to it or close Compare when
you finish. You can also close a new window at the sign-in prompt. If a product fails
to load, choose **Try Again** or **Close Window**. When the window has a previous
page, **Go Back** returns to it.

On Windows, press **Alt+W**, then **P** for All Products. For Compare, press **Alt+W**,
then **N**, then **M** to open a new window, or **Alt+W**, then **M** to replace the
current page. Use **K** for Notes, **S** for Studio or **C** for Dialogue in place of
**M**. **Escape** backs out of a menu. These keys work across languages.

Desktop opens each product on the configured website in the current page’s language
when available. Otherwise the website chooses.

The Desktop menu follows the language of the active page or downloaded chapter.
Switch windows to see each window’s menu. If the website address has no supported
language, Desktop uses your system language when available, then English.
Standard system commands and file pickers can use your operating system’s language.

## Return from Windows

1. Choose **Workspace → Create Windows Shortcut → Compare…**. You can also
   choose another product or **All Products**. For Compare, press **Alt+W**,
   then **U**, then **M**.
2. Select a folder and choose **Create Shortcut**. Cancel leaves your page alone.
   If the name is taken, rename the existing file or choose another folder.
3. Open the shortcut in Windows. It takes you straight to Compare, even if
   **At Startup** normally opens Notes. Your next ordinary launch still opens Notes.

If Compare is already open at that exact start and language, Desktop brings the
window forward with its fields intact. Otherwise it opens a separate window when
you're working. Use the Notes shortcut to switch back to an open Notes start,
or return to your original window with **Alt+Tab**.

The shortcut remembers the product and, when available, the website language.
It cannot reopen a specific private note or recover unsaved text after you close
the window. Keep a copy before closing. Anyone who sees the shortcut can see
the product and language. Delete the shortcut in Windows when you no longer need it.

If the site is unreachable, reconnect and choose **Try Again**. In the main
window you can also choose **Downloaded Chapters** to check for offline reading.
From the download list, choose **View → Reload** to try the workspace again.
In a separate window, **Close Window** returns you to your other work.

## Choose where to start

Choose **Workspace → At Startup** and select a product. For Compare on Windows,
press **Alt+W**, then **A**, then **M**. The menu marks your choice. Open windows stay
where they are. For this site, Desktop remembers only the product and, when available,
the page’s language. Compare starts with empty fields. Workspace addresses cannot be
pasted as shared links or pinned.

When you launch Desktop with a shared Subject or chapter link, that link opens first.
Otherwise a selected workspace opens even if you were reading a chapter. If you
cancel sign-in, Desktop waits until your next launch to try that workspace again.
An unrecognized choice opens Home and resets to ordinary startup.

To return to ordinary startup, choose **Workspace → At Startup → Resume Reading or
Open Home** (**Alt+W**, then **A**, then **R** on Windows). Desktop can reopen
the last Subject or exact public chapter from the main window, including one saved
before you chose a workspace. It checks chapter access again. If the chapter was
withdrawn, Desktop returns to the saved Subject or Home. A temporary check failure
opens Home and leaves the chapter for a later attempt.

## Open a book from a message

1. Choose **File → Open REZICS Link** or press Ctrl+L or Command+L. Paste a Subject
   address or a complete chapter link copied from [Reader](reader.md).
2. Desktop checks the text locally. Choose **Open Subject** or **Open chapter** to visit the
   page in the main window. If you started in a separate Compare window, press Escape or
   choose **Cancel** to keep typing there. Switching away from the form or changing the
   original page or account ends that return.
3. On a public Subject overview, choose **File → Pin Current Subject**. Open or remove
   pins through **File → Pinned Subjects**. You can keep five on this device. A pin
   remembers the entry and language. Saving to [Library](../personal/library.md) is separate.

## Move study cards to another device

1. In **Library → Continue → Account bookmarks**, open **Study cards → Transfer cards**.
   With at least one card, choose **Download cards**.
2. Save `rezics-study-cards.json` in a private folder. Check for an older file before replacing it.
   If you cancel the system dialog, your deck stays in place. Choose **Download cards** to try again.
3. Take the file to your other device. Sign in to the same account, open **Transfer cards** and
   choose the file. Compare the questions and review dates. Select the cards you want to add
   or replace, then choose **Import selected cards**.

The file is unencrypted. It contains account and bookmark IDs, questions and review schedules.
To see a passage, you still need its [bookmark and access to the book](reader.md).

## Save a project or resume an import

Choose a private destination in the system Save dialog. Check that the file arrived before
leaving the page. If you cancel, request the file again.

- In **Activity history**, choose **Download progress** before leaving a Letterboxd review.
  Keep `rezics-film-progress.json` and the original CSV. Reopen both under the same
  account and check suggested matches before saving any viewing. For episodes,
  open the tracking session and save `rezics-episodes.json` from its checklist.
  For [Bangumi](../../capabilities/library/episode-progress.md#resume-bangumi-pairing), **Save pairing progress**
  keeps confirmed pairs separately. Reopen the original Bangumi file first in the same session.
- In **Copies → Check shelf**, choose **Save observations to a file → Download observations**.
  Open `rezics-shelf.json` under the same account to [recheck the shelf](../../capabilities/library/copies.md#resume-from-a-shelf-file).
  Earlier marks are suggestions. Move selections stay out of the file.
- In [Fic](../personal/fic.md#take-your-records-with-you), choose **My shelf → Import and export**.
  Prepare each part and check that `rezics-fic.json`, then `rezics-fic-2.json` and any further
  parts arrived. The files contain private writing and ratings. Group references stay behind.
- In **Reports → Decision sheet**, use **Sheet file → Review current sheet → Download .json**
  to reopen a comparison against current evidence. **Export decision** gives you a text
  record of the findings at review time. Check whether you want to include your private note.
- A Lists reading preparation can travel with or without your question. At **Account
  bookmarks**, the reading pairs file keeps selected observations separately from a report.
  Keep notes on individual passages in `rezics-passage-notes.json`. To move a named study set,
  save its file as well as your cards. Restore the cards first, then choose
  **Transfer cards → Transfer a saved set** to check which questions still match.
- In **Notes**, use [Import folder](../personal/knowledge.md#bring-a-markdown-folder-into-a-notebook)
  to download a transfer record before saving and after each batch. Keep the folder separately.
  **Download notebook backup** saves the active outline and its saved pages when available.
  Share a manual and its acknowledgement privately with the other person.
  Keep each numbered memo part. An import progress file records choices and needs
  the original input. Save unfinished notebook writing and a Research comparison
  from their own editors. These files may include private words and references.
  Before choosing a notebook, use **Keep draft file** on a new private note.
  Review the text and links, then download the file to a private folder.
  In **Products → Imports**, search for `rezics-unfinished-page.json`.
  Open a blank page under the same account and choose **Open draft file**.
  For [selected notebook pages](../personal/knowledge.md#take-selected-notebook-pages-with-you),
  choose **View Markdown**. Desktop blocks **Download ZIP**. On each page, choose
  **Select all text**. Copy it into a private UTF-8 file at the path shown so links
  between pages still work.
- In **Studio**, choose **Save selection** to reuse the chapter order with the same book.
  The file contains private titles and version IDs. Keep a separate JSON backup
  in the chapter editor. The text file for a reviewer omits formatting.
- In a recipe, use JSON to reopen versions or shopping items. Use the text sheets to
  read them elsewhere. In an atlas or Library’s exploration view, check whether you
  selected this device’s progress or your account copy. Save unsent profile links
  from your own profile editor.
- In **Dialogue**, review each side of a comparison separately. Save both JSON files and
  reopen them together to compare the excerpts again.
- In **Library**, open **Save progress** in a Goodreads review and choose **Download progress**.
  To resume, bring the CSV and the progress file to the same account and check the proposed choices.
- To list up to 100 tracked entries, choose **Select entries → Export CSV** on your shelf.
  Check the columns, then **Download CSV**. Keep `rezics-shelf.csv` private. Import it
  as UTF-8 text with formulas disabled. If **Save** never opens, try a smaller selection.
  The [shelf check file](../../capabilities/library/copies.md#resume-from-a-shelf-file) keeps separate observations.
- In **Rank**, choose **Review board** → **Download editable board**. Save
  `editable.rezics-board.json` privately. Use a different name in the Save dialog to keep
  an earlier copy. In another visit choose **Open board file** in Rank. The
  [editable copy](../community/boards.md#keep-an-editable-copy) keeps notes and placements.
  Challenges, answers and blank templates serve different purposes. For a PNG, open
  the editable copy in Rank in a browser.
- On a book overview, **Download citation (CSL-JSON)** saves just that work or edition.
  For [several sources](../knowledge/cite.md#take-sources-to-a-citation-manager), use **Cite**.
  Save the project to keep your locations. For BibLaTeX, copy the preview or open it in a browser.

For a research CSV, use **Keep a copy** first. The JSON includes the whole table, even rows
outside the filter. Open it in a browser and choose **Export CSV**.

## Take dates and a reading list with you

In [Loans → Calendar](../../capabilities/library/loans.md#taking-due-dates-to-a-personal-calendar),
check each loan reference even when the dates match. In [Reading dates](../../capabilities/library/collections.md#a-calendar-for-selected-readings),
use **Review plan** for several readings. The first date names the file.
For a Realm, include the meetings you want in the agenda on **About**.
Save the `.ics` file and choose a private calendar when importing it. If a due date
or meeting changes, check the earlier entry yourself. The file cannot update it.

Choose **Download Markdown** for a [complete public list](../../capabilities/library/portability.md#collection-exports)
when you want title links without notes. In Research use the public citation list
to keep the precise revisions and locations. Check the saved file before leaving.

## Save a text file

Keep the window active until **Save** opens. Choose a private folder and check the file
before leaving the preview. If you cancel, you can request the file again.

- In your Studio Book, choose **Export & print → Choose chapters**.
  Check the opening, chapters and versions in [**Preview .txt**](../../../apps/web/src/studio/manuscript-workspace.md#prepare-a-reading-copy).
  **Download .txt** suggests a name starting with `Studio-manuscript`. Rename copies
  of different selections or translations before saving them together.
- In Dialogue, [**Review TXT → Download TXT**](../personal/conversations.md#take-a-text-excerpt)
  saves the reviewed excerpt as `transcript.txt`. Choosing **TXT → Download** in the
  format menu takes the whole record as `conversation.txt`. In an editor this can
  include other branches, names and spoilers. A published copy contains only the
  material in that publication.
- In **Notes → Templates**, check the fields and choose **Download labels**.
  `memo-template.txt` keeps [blank fields](../personal/knowledge.md#repeat-a-field-report).
  You can reuse it with **Open .txt template**.
- In **Compare**, open two entries and choose **Export → Download .txt**.
  `rezics-comparison.txt` keeps the facts shown. Links lead to current records.
- In **Cite**, choose **Check & export → Plain text → Download .txt** for your
  [passage locations](../knowledge/cite.md#copy-a-list-with-locations). To check a changed
  printing, [compare two projects](../knowledge/cite.md#check-pasted-citations-after-revising-a-list)
  and choose **Download review (.txt)**. The report leaves your document untouched.
- For a label, start in **Copies**. If you are editing a holding on a catalogue page,
  enter its **Copy ID** in Copies and choose **Manage copy** first.
  In **Copy details**, choose **Review loan → Download copy label**.
  Paste the label text into **Copy ID** in Copies, then choose **Manage copy**.
  Check the binding before recording a loan.
- On a scene or recording, review the cue order. Choose **Preview text → Check and download .txt**.
  `rezics-cue-sheet.txt` keeps unavailable credits as gaps in the sequence.
- In **Library → Continue → Account bookmarks**, choose **Preview report**, check the
  comments and choose **Download .txt** for `rezics-reading-report.txt`.
- In **Library → My ratings**, choose [**Export ratings and reviews**](../community/reviews.md#take-a-copy).
  Select entries, then choose **Preview file → Download .txt** for `ratings-and-reviews.txt`.

Library checks your records again. If **Save** does not open after a slow check, stay
in the preview. Choose **Select full report** for a reading report or **Select all text**
for ratings and reviews. Copy the selection to a private note and check that the references
arrived before closing the preview.

## Read offline

When a publisher allows a CC0 chapter to be kept, choose **Download chapter**.
**File → Downloaded Chapters** reopens or removes individual copies. Each verified
account can keep up to eight chapters per site. Signed-out downloads have a separate list.

In the list or the open chapter, choose **More actions → Remove download**.
Check the language and version. Press **Escape** to cancel or choose
**Remove download** again to remove that copy from the current library.
Other libraries and online progress stay unchanged.

Keep each translation you need before disconnecting. An offline copy covers the selected
chapter and language. It cannot supply the rest of the book or override an online refusal.

To compare translations, open **Downloaded chapters** inside the chapter.
Check the language and version before you choose. **View → Back** (Alt+Left)
returns to the earlier passage. **Forward** (Alt+Right) takes you back to
the second one. Keeping the same window width and type size helps the same
lines land in view. Closing the reader ends this local history.

To return to a note you left open, use **Back** through the downloaded chapters
and once more at the first local page. If Desktop asks whether to leave the
Web page behind the reader, **Stay** keeps both open. You can return to the
note and finish saving.

Reconnecting leaves the Desktop reader open. To try the Website, choose
**Retry this reading**. On a downloaded chapter,
look under **More actions**. If that exact chapter was missing, retry returns
to the original link. A different download opens its own chapter.
