# Research notes

Open **Knowledge** on the [new tab page](workspace.md) and choose **New note**. Enter your observations, a title or both, then choose **Create and open**. If you leave the title blank, the list and tab show the beginning of your note. You can add a title later in the same tab and choose **Save**.

Use **Knowledge** to return to the selected workspace’s list. Search there by title, text, linked name or destination.
The newest edits appear first. When several notes match, open **Edited** to reverse the order or switch to **Title**.
Title uses the name shown in the list, including the opening words of an untitled note. Sorting keeps the search
and applies to the current list only. **Recent notes** on Home always follows edit time.

## Take notes to another workspace

1. Save any edits you want to keep. In **Knowledge → Export**, select up to 128 saved notes. Search by title or text and expand a row to read the whole note. The numbers stay with the same entries as you filter.
2. Choose **Review selection**. Check the titles and text for private details. Both downloads are unencrypted and include exactly what you wrote, even a password or path you typed. Saved references, file access, connection settings and browsing history stay behind.
3. Choose **Save text** for a readable `.txt` file or **Save backup** for an editable copy you can restore. You can download both from the same selection. Check Downloads before closing the browser. Move the `.json` backup to the other device yourself.
4. Select or create the destination workspace. Choose **Knowledge → Import** and pick the backup. Opening a file only shows a preview. Check the workspace name, change the selection and choose **Review selection**. **Back** lets you revise the list. **Cancel** or Escape leaves it unsaved.
5. Choose **Import** with the selected count. Check how many were added and skipped. Choose **Done**, then open any new note to edit it. Use **Add links** to attach sources from this workspace and save.

Each restored entry gets its own identity, even when two entries have identical titles and text. An empty title stays empty. Nothing updates an existing note or draft. The browser treats URLs, commands and markup as text.

### Retry an import

Choose the same backup again. Entries already imported into this workspace start unchecked, even if you edited them here. Workspace remembers their positions in that backup until you delete the copies. Other notes with exactly the same title and body also start unchecked. Select a marked row to recover another copy. A matching title alone never removes a choice.

Import accepts a complete UTF-8 Browser notes backup (`rezics-browser-notes-v1`) up to 2 MiB with 1–128 notes. The backup contains a format label and an ordered list of titles and bodies. A damaged entry, unsupported version or extra field stops the whole import. Choose the original JSON file or export smaller groups. If the destination changed, reopen **Import** in the intended workspace and check the list again.

## Collect references

Choose **Add links** in a note. Search the saved sites, files, folders and servers in that workspace. Select the ones you need, choose **Add**, then save the note. The note stores a list of workspace link identifiers. It never reads a file, fetches a page or starts a connection when you add a reference.

Choose a reference to open its current destination in another tab. File access and [server connection](remote.md) prompts still apply. A renamed link shows its new name. A removed link or replaced file shows **Removed link**. Detach it with the × and add a replacement yourself. Detaching a reference or deleting a note leaves the original link and its destination intact.

## Recover an edit

Changes in another tab appear automatically while you are reading. If another tab edits or deletes the note while you have unsaved changes, choose **Save a copy** to keep your draft under a new identifier. **Discard** drops just the unsaved changes after confirmation. If the workspace itself was removed, copy the draft out of the tab before closing it. A failed save leaves your draft open.

## Where your notes live

Notes are plain text in this browser profile. Anyone with access to the profile can read them. Keep credentials in Vault. Removing a workspace deletes its notes. Switching workspaces leaves open notes attached to their original workspace.

The [REZICS Knowledge](https://rezics.com/en/knowledge) shortcut opens the website without sending note content or references. Notes are excluded from [Vault snapshots](workspace.md#what-travels). An eligible site or server can still be selected independently for a snapshot. Text and pasted commands in a note have no effect on the browser.
