# Research notes

Open **Notes** on the [new tab page](workspace.md) and choose **New note**. Enter your observations, a title or both, then choose **Create and open**. If you leave the title blank, the list shows the beginning of your note. You can add a title later in the same tab and choose **Save**.

Use **Notes** to return to the selected library. Search there by title, text, linked name or destination.
The newest edits appear first. When several notes match, open **Edited** to reverse the order or switch to **Title**.
Title uses the name shown in the list, including the opening words of an untitled note. Sorting keeps the search
and applies to the current list only. Home shows recent notes from that library in edit order.

## Use your notes in another browser

On a new tab, choose **Sign in → Use REZICS account**. Finish signing in to REZICS if asked
and return to Workspace. Link the other browser to the same account. In **Notes** choose a library.

- **Account** is the default while sync is on. Saved notes follow this account across workspaces
  and linked browsers. Search by a title, text or source address. Open a result to edit it.
  A note tab uses a generic title so the tab strip does not retain your writing.
- **This workspace** keeps the original notes in this profile. File imports and saved answers
  from Ask REZICS go here. Linking a browser leaves that collection alone.

### Bring over one local note

1. Under **This workspace**, find the note and choose **Copy to account** (the cloud arrow).
2. Check the account, title and complete text. If two sources have the same name, compare the
   addresses and select just the public pages you need. All references start unchecked.
3. Choose **Save account copy**. You now have an independent note in **Account**. The local
   original stays in the workspace. Later edits and deletions affect only the chosen copy.

In an account note, **Add links** offers eligible pinned sites from the current workspace.
Select up to 16, check the destinations and choose **Add → Save**. Each reference keeps the
name and exact address you saved. Renaming or removing the local pin leaves that copy intact.
To update it, detach the old reference, add the new one and save. Files, servers and folder
paths stay local. To bring several sites to another browser in order, [save a site set](layouts.md#keep-a-site-set-in-your-account).

Use public HTTPS pages with simple paths. Leave out passwords, private paths, internal sites and
links with access tokens. Browser refuses recognizable private details and addresses with queries,
fragments or credentials. Only you can tell whether a particular name or page is private.

### Check changes on another device

Use the account button to check progress. **Pause on this device** keeps a local copy.
Choose **Account** to continue editing it. **Resume sync** sends saved changes and receives
updates. If two saved copies diverge, open **Review changes** in the account menu. Compare the
text and sites, then choose **Keep device version** or **Keep account version**. A deletion
can also be one of the choices. Export any writing you need from this device before replacing it.

**Disconnect** hides the library in this profile. Keep a tab with unfinished writing open and
link the original account to resume. **Clear account copy** removes the synced Browser library,
including site sets, and pauses sync here. Check the copy left on this device before resuming.

## Resume a new note

Start typing in either field. **Keep draft**, **Close** or Escape returns you to the list.
In that same tab, choose **Notes → Resume draft** to keep writing. If another tab switches
workspaces, switch back for a local draft. This tab keeps one new draft per workspace and one per linked account.

- **Create and open** or **Ctrl+S** (**Command+S** on Mac) saves the note in the selected library.
  If saving fails, retry with the same text. If only the tab failed to open,
  [open the saved note](#open-a-saved-note-after-a-tab-failure).
- To start over, choose **Discard draft** and confirm. **Keep editing** or Escape cancels that decision.
- Save before reloading, leaving or closing the tab. These drafts live only in memory. Removing a
  workspace clears its unfinished new notes. Search and export include saved notes only.

## Open a saved note after a tab failure

When **Note saved** says the tab could not open, choose **Open saved note** or press Enter.
This opens the same note, even when your search excludes it. **Done** or Escape leaves it
saved and returns to the list with your search and order intact.

If the tab opened but Browser could not assign it to the workspace, look in the tab strip.
If the note disappeared, Browser stops offering the action. Switching workspaces closes
the message. You can still find a saved note in its original library.

When titles repeat, match the short code beside the title in the message, the list and the
delete prompt. Before deleting, check the writing in the prompt. Scroll to see the end.
Escape cancels deletion. If the note changed during review, close the prompt and check the
updated note before deciding again.

## Take one note to Web Notes

1. Save your edits. In **Notes → Export**, find the note by title or text. If titles repeat, expand the numbered rows to compare the writing. Row numbers stay with the same entries as you filter.
2. Select just one note and choose **Review selection**. Check the full text for private details. Downloads are unencrypted and keep any passwords or paths you typed. Browser leaves out saved references, file access, connection settings and browsing history.
3. Choose **Save .txt** and check Downloads for `browser-note.txt`. The file contains the body alone. Web Notes treats every line as writing, including the first. To keep the Browser title, choose **Save backup**. This also works for a note with only a title.
4. Sign in to [Web Notes](https://rezics.com/en/knowledge). Choose **Import & export → Import files → Choose local files** and open the text file. Expand the preview. Leave **Append filename and original date if known** off to keep just the writing. Select the item and choose **Save page (1)** to add a private memo.

Browser works offline and sends nothing to Web Notes. You move the file yourself. Web Notes normalizes Windows line endings to LF. For files over 1 MiB or 10,000 lines, split the writing into smaller files before importing on the web.

## Bring a text file into Browser

If linked, select **This workspace** for imports.

In the Web Notes guest editor, choose **Keep a copy → Download .txt** before leaving the page. Check the download. You can also start with a plain text file from another editor.

1. Select the destination workspace in Browser. Choose **Notes → Import** and pick a UTF-8 `.txt` file up to 2 MiB. Opening the file only shows a preview.
2. Check the workspace name and choose **Review selection**. The whole file becomes one untitled note, including blank lines and dividers. The filename stays out of the note. **Back** lets you revise the selection. **Cancel**, Escape or switching workspaces closes the review without adding anything.
3. Choose **Import 1 → Open copy**. Edit the text, add an optional title and press **Ctrl+S**. Changes stay in this copy. The original file, notes and drafts stay intact. URLs, commands and markup remain plain text.

If Browser cannot read the file, check that it contains writing and save a new copy as UTF-8 without null characters. You can choose a different file in the same dialog.

## Take notes to another workspace

In **Notes → Export**, select up to 128 saved notes and choose **Review selection**. When you select several notes, **Save text** combines their titles and writing in one readable file. Importing that text creates one note, even if you see dividers.

Choose **Save backup** to keep the notes separate. Move the JSON file to the other device. In the destination workspace, choose **Notes → Import**, pick the backup, check the selection and choose **Review selection**. Confirm the count with **Import** and check how many were added and skipped. Each entry gets its own identity, even when titles and text repeat. Empty titles stay empty. Use **Add links** in each new note to attach local sources.

### Retry an import

Choose the same text file or backup again. Entries already imported into this workspace start unchecked, even if you edited them here. Workspace remembers their positions in that file until you delete the copies. Other notes with exactly the same title and body also start unchecked. Select a marked row to recover another copy. A matching title alone never removes a choice.

Import accepts a complete UTF-8 Browser notes backup (`rezics-browser-notes-v1`) up to 2 MiB with 1–128 notes. The backup contains a format label and an ordered list of titles and bodies. A damaged entry, unsupported version or extra field stops the whole import. Choose the original JSON file or export smaller groups. If the destination changed, reopen **Import** in the intended workspace and check the list again.

## Collect references

Choose **Add links** in a local note. Search by name, folder or displayed destination in the note’s workspace.
For example, enter `West / Index.md` to tell the west index from the one in East. The folders belong
to the workspace. When the name, location and description all match, compare the short codes.

1. Select a link or press Down to reach the first result. Move with the arrow keys and use Space to
   check a link. Changing the search keeps your choices. **Show selected** lets you review them together.
2. Choose **Add**, then **Save** in the note. Links already attached stay out of the picker. If a
   selection changed or disappeared, uncheck it to keep the other choices. Search again to pick a replacement.
3. Choose an attached reference to open its current destination in another tab. A renamed or moved link
   shows its current name and folder. A removed link or replaced file shows **Removed link**.
4. To remove one reference, choose its ×, check the label and choose **Detach**. Escape cancels.
   Save the draft to keep the change. Detaching a reference or deleting a note leaves the original
   workspace link and its destination intact.

A local note stores ordered workspace link identifiers. Adding a reference never reads a file, fetches a page
or starts a connection. Opening a reference still follows the usual file access and [server connection](remote.md) prompts.

## Recover an edit

While you read, the note follows changes saved in other tabs. If you have an unsaved draft
when another tab saves, choose **Review changes** or press **Ctrl+S** (**Command+S** on Mac).
This reads the saved note again and leaves both versions intact.

1. Compare **Your draft** with **Saved note**. A check marks the suggested choice where only
   one version changed. For example, keep the corrected reading on line 4 and your field notes
   on line 7. If edits overlap, choose one version or use **Combine text** to edit a copy of
   your wording. **Write a title** works the same way.
2. Check the references to keep. New links start checked. Links detached in either version start
   unchecked. Compare the folders when filenames match. Use Tab to move and Space to toggle a link.
3. Choose **Review result**. Read the complete note and check the list of references.
   **Back** or Escape returns to your choices. **Save to this note** updates the original
   note in its original library. Existing local layouts still open the same local note.

**Cancel** leaves the review and returns to the draft you started with. Any wording entered
only in the review goes away. If another tab changes the note or a reference during review,
cancel and review again. A storage failure keeps the result open for another save attempt.

Choose **Save a copy** to keep your draft separately, including when the original note was
deleted. If a missing link blocks the copy, [detach it](#collect-references) and try again.
**Discard** drops the draft after confirmation. If the workspace itself was removed,
copy your draft out before closing the tab.

## Where your notes live

Anyone using the profile can read local notes and see linked notes while the account is available.
Keep credentials in Vault. Removing a workspace deletes its local notes. Account notes survive.
A Browser account library holds up to 256 notes and site sets combined, 4 MiB total. Each record,
including its sources, must fit in 1 MiB.

The [Web Notes](https://rezics.com/en/knowledge) shortcut opens the website without sending note content or references. Notes are excluded from [Vault snapshots](workspace.md#what-travels). An eligible site or server can still be selected independently for a snapshot. Text and pasted commands in a note have no effect on the browser.
