# Research notes

Open **Knowledge** on the [new tab page](workspace.md) and choose **New note**. Enter your observations, a title or both, then choose **Create and open**. If you leave the title blank, the list and tab show the beginning of your note. You can add a title later in the same tab and choose **Save**.

Use **Knowledge** to return to the selected workspace’s list. Search there by title, text, linked name or destination.
The newest edits appear first. When several notes match, open **Edited** to reverse the order or switch to **Title**.
Title uses the name shown in the list, including the opening words of an untitled note. Sorting keeps the search
and applies to the current list only. **Recent notes** on Home always follows edit time.

## Take one note to Web Notes

1. Save your edits. In **Knowledge → Export**, find the note by title or text. If titles repeat, expand the numbered rows to compare the writing. Row numbers stay with the same entries as you filter.
2. Select just one note and choose **Review selection**. Check the full text for private details. Downloads are unencrypted and keep any passwords or paths you typed. Browser leaves out saved references, file access, connection settings and browsing history.
3. Choose **Save .txt** and check Downloads for `browser-note.txt`. The file contains the body alone. Web Notes treats every line as writing, including the first. To keep the Browser title, choose **Save backup**. This also works for a note with only a title.
4. Sign in to [Web Notes](https://rezics.com/en/knowledge). Choose **Import & export → Import files → Choose local files** and open the text file. Expand the preview. Leave **Append filename and original date if known** off to keep just the writing. Select the item and choose **Save page (1)** to add a private memo.

Browser works offline and sends nothing to Web Notes. You move the file yourself. Web Notes normalizes Windows line endings to LF. For files over 1 MiB or 10,000 lines, split the writing into smaller files before importing on the web.

## Bring a text file into Browser

In the Web Notes guest editor, choose **Keep a copy → Download .txt** before leaving the page. Check the download. You can also start with a plain text file from another editor.

1. Select the destination workspace in Browser. Choose **Knowledge → Import** and pick a UTF-8 `.txt` file up to 2 MiB. Opening the file only shows a preview.
2. Check the workspace name and choose **Review selection**. The whole file becomes one untitled note, including blank lines and dividers. The filename stays out of the note. **Back** lets you revise the selection. **Cancel**, Escape or switching workspaces closes the review without adding anything.
3. Choose **Import 1 → Open copy**. Edit the text, add an optional title and press **Ctrl+S**. Changes stay in this copy. The original file, notes and drafts stay intact. URLs, commands and markup remain plain text.

If Browser cannot read the file, check that it contains writing and save a new copy as UTF-8 without null characters. You can choose a different file in the same dialog.

## Take notes to another workspace

In **Knowledge → Export**, select up to 128 saved notes and choose **Review selection**. When you select several notes, **Save text** combines their titles and writing in one readable file. Importing that text creates one note, even if you see dividers.

Choose **Save backup** to keep the notes separate. Move the JSON file to the other device. In the destination workspace, choose **Knowledge → Import**, pick the backup, check the selection and choose **Review selection**. Confirm the count with **Import** and check how many were added and skipped. Each entry gets its own identity, even when titles and text repeat. Empty titles stay empty. Use **Add links** in each new note to attach local sources.

### Retry an import

Choose the same text file or backup again. Entries already imported into this workspace start unchecked, even if you edited them here. Workspace remembers their positions in that file until you delete the copies. Other notes with exactly the same title and body also start unchecked. Select a marked row to recover another copy. A matching title alone never removes a choice.

Import accepts a complete UTF-8 Browser notes backup (`rezics-browser-notes-v1`) up to 2 MiB with 1–128 notes. The backup contains a format label and an ordered list of titles and bodies. A damaged entry, unsupported version or extra field stops the whole import. Choose the original JSON file or export smaller groups. If the destination changed, reopen **Import** in the intended workspace and check the list again.

## Collect references

Choose **Add links** in a note. Search the saved sites, files, folders and servers in that workspace. Select the ones you need, choose **Add**, then save the note. The note stores a list of workspace link identifiers. It never reads a file, fetches a page or starts a connection when you add a reference.

Choose a reference to open its current destination in another tab. File access and [server connection](remote.md) prompts still apply. A renamed link shows its new name. A removed link or replaced file shows **Removed link**. Detach it with the × and add a replacement yourself. Detaching a reference or deleting a note leaves the original link and its destination intact.

## Recover an edit

Changes in another tab appear automatically while you are reading. If another tab edits or deletes the note while you have unsaved changes, choose **Save a copy** to keep your draft under a new identifier. **Discard** drops just the unsaved changes after confirmation. If the workspace itself was removed, copy the draft out of the tab before closing it. A failed save leaves your draft open.

## Where your notes live

Notes are plain text in this browser profile. Anyone with access to the profile can read them. Keep credentials in Vault. Removing a workspace deletes its notes. Switching workspaces leaves open notes attached to their original workspace.

The [REZICS Knowledge](https://rezics.com/en/knowledge) shortcut opens the website without sending note content or references. Notes are excluded from [Vault snapshots](workspace.md#what-travels). An eligible site or server can still be selected independently for a snapshot. Text and pasted commands in a note have no effect on the browser.
