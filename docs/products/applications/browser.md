---
title: "REZICS Browser"
description: "Keep websites, files, remote sessions and local research notes together in a browser workspace."
---

REZICS Browser is a Chromium browser in development. Its built-in Workspace works
offline without an account or an AI model. You can organize a project that has
no connection to the [REZICS website](web.md). For clipping a page or running a
user script in an existing browser, [Connect](connect.md) and [Scripts](scripts.md)
are independent extensions.

## Save a thought offline

On a new tab, choose **Knowledge → New note**. Write an observation and choose
**Create and open**. You can start with just a title, too.

When you leave the title empty, Workspace shows up to 32 characters from the
first nonblank line as a label. The title field stays empty and the note keeps
the full text. Find it in **Recent notes** or search **Knowledge** for words
in the text. To name it, fill in **Title** and choose **Save** or press
**Ctrl+S**. If another tab changed the note, **Save a copy** keeps your draft
separately.

## Take notes to another device

In **Knowledge → Export**, select the saved notes you want and choose
**Review selection**. Expand similar entries to check the full text. Choose
**Save text** for reading or **Save backup** to restore editable notes later.
Both files contain unencrypted titles and text. Check for private details
before sharing. References and file permissions stay on this device.

Move the JSON backup to the other device. In the destination workspace, choose
**Knowledge → Import**. Picking the file opens a preview. Review the selection
and confirm the count to add independent notes. Previously imported entries
start unchecked. Select one to recover another copy. Use **Add links** in each
note to choose local sources. This works offline. Vault snapshots exclude notes.

## Return to a comparison

1. In the same workspace, save a reference site, add a local file or save a
   server address. Group links in folders without moving files on disk.
2. Open your note, choose **Add links**, select the sources and save.
   **Split tabs** can put a source beside the note. If you remove a saved link,
   the note shows **Removed link** until you detach it.
3. Under **Layouts**, choose **New layout**. Select 2 to 16 saved links or notes
   in opening order and save. Renaming a note keeps it in the layout. Next time,
   review the destinations before opening. Files wait for read access and servers
   wait for a connection.

Workspaces in one browser profile share site sign-ins. Anyone using the profile
can read its notes. Removing a workspace deletes them. The shortcut to
[REZICS Knowledge](../personal/knowledge.md) opens the website without sending the
note or its references. See the [research guide](../guides/research.md) for ways
to use a source in your writing.

## Choose what a page can share

In **Ask REZICS**, select up to four loaded HTTPS pages and choose **Preview text**.
Review the excerpts for personal information before sending them to a configured
model. Check the answer against the original pages.

On a regular site, open **Extensions** and turn off **Allow extensions** to block
Workspace page reading and [Vault](vault.md) login filling. Their managers remain
available. Restoring access leaves each disclosure and login choice to you.
