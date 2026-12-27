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

## Take one note to Web Notes and back

In **Knowledge → Export**, expand similar titles to compare their text. Select
one saved note and choose **Review selection → Save .txt**. The file contains
only the body. Check for private details before sharing any download. Files
are unencrypted. Linked resources, permissions and browsing history stay here.

Sign in to [Web Notes](../personal/knowledge.md) and choose **Import & export →
Import files**. Pick the text file, review it and select it. Leave the filename
option off and choose **Save page (1)**. Web Notes keeps the first line in the
body and normalizes Windows line endings.

As a guest on the web, choose **Keep a copy → Download .txt** before leaving.
In Browser, open the destination workspace and choose **Knowledge → Import**.
Pick a UTF-8 `.txt` file up to 2 MiB. Check the preview and choose
**Review selection → Import 1 → Open copy**. You get one editable, untitled
note with all the blank lines and dividers. Edits leave the file and the
original note alone. Switching workspaces cancels a pending review.

## Take notes to another device

In **Knowledge → Export**, select the notes and choose **Review selection**.
For several notes, **Save text** combines titles and writing for reading.
Choose **Save backup** to keep titles and restore the notes separately.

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
