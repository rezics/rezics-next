---
title: "REZICS Browser"
description: "Keep websites, files, remote sessions and research notes together in a browser workspace."
---

REZICS Browser is a Chromium browser in development. Its built-in Workspace works
offline without an account or an AI model. You can organize a project that has
no connection to the [REZICS website](web.md). For clipping a page or running a
user script in an existing browser, [Connect](connect.md) and [Scripts](scripts.md)
are independent extensions.

## Continue research on a second device

Choose **Sign in → Use REZICS account** on a new tab. In a linked browser with sync on,
**Notes → Account** is the default. Save a note and attach a public site. Sign in to the
same account on the second browser and look up the note by text or site address.
The saved name and full public address travel with the note. Browser notes stay separate
from [Web Notes](../personal/knowledge.md).

For a local note, choose **This workspace → Copy to account**. Review the text
and select the public sources to include. The local original stays here. File imports,
local references and saved answers from Ask REZICS start in this workspace.
Use the [account menu](../../../browser/docs/notes.md#check-changes-on-another-device)
to pause sync or review competing versions before replacing one.

To reuse a comparison, choose **Home → Account site sets → New set** and select 2–16
pinned public sites in order. In the other browser, choose that set and **Save local layout**.
Review the resulting layout to open tabs. The local copy remains after disconnecting.

## Save a thought offline

On a new tab, choose **Notes → New note**. Write an observation and choose
**Create and open**. You can start with just a title, too. To open **Notes**
from the keyboard, press `/`, type `>notes` and press **Enter**.

When you leave the title empty, Workspace shows up to 32 characters from the
first nonblank line as a label. The title field stays empty and the note keeps
the full text. Find it on Home or search **Notes** for words
in the text. To name it, fill in **Title** and choose **Save** or press
**Ctrl+S**. If another tab changed the note, **Save a copy** keeps your draft
separately.

## Take one note to Web Notes and back

In **Notes → Export**, expand similar titles to compare their text. Select
one saved note and choose **Review selection → Save .txt**. The file contains
only the body. Check for private details before sharing any download. Files
are unencrypted. Linked resources, permissions and browsing history stay here.

Sign in to [Web Notes](../personal/knowledge.md) and choose **Import & export →
Import files**. Pick the text file, review it and select it. Leave the filename
option off and choose **Save page (1)**. Web Notes keeps the first line in the
body and normalizes Windows line endings.

As a guest on the web, choose **Keep a copy → Download .txt** before leaving.
In Browser, open the destination workspace and choose **Notes → Import**.
Pick a UTF-8 `.txt` file up to 2 MiB. Check the preview and choose
**Review selection → Import 1 → Open copy**. You get one editable, untitled
note with all the blank lines and dividers. Edits leave the file and the
original note alone.

Switching workspaces, even in another window, closes a pending review.
Return to the original workspace and choose **Notes → Import** or
**Notes → Export** to start again.

## Take notes to another device

To move a copy without account sync, use a file. Choose **This workspace** for imports when signed in.

In **Notes → Export**, select the notes and choose **Review selection**.
For several notes, **Save text** combines titles and writing for reading.
Choose **Save backup** to keep titles and restore the notes separately.

Move the JSON backup to the other device. In the destination workspace, choose
**Notes → Import**. Picking the file opens a preview. Review the selection
and confirm the count to add independent notes. Previously imported entries
start unchecked. Select one to recover another copy. Use **Add links** in each
note to choose local sources. This works offline. Vault snapshots exclude notes.

## Save open tabs for later

To find one tab first, [try a window with a hundred tabs](https://storybook.rezics.com/browser/?path=/story/workspace-new-tab--hundred-tabs).
Choose **All 100** and search for *Bridge count*. The numbers tell you where the two
matching tabs are in that window. Return to the list to pick up the same search.

On **Home → Layouts**, choose **New layout → From open tabs** in a regular
window. Check 2–16 sources from this workspace. **Save tabs** beside the tab
list only pins links.

1. Compare the full addresses, including the last part of each path. For two
   notes called *Field notes*, check the saved text under each name. Search
   or go to the next page to find another source. The tab strip sets the order
   even if you choose the last tab first.
2. Choose **Review layout** and give it a name. Check **New pin** labels.
   Saving adds those sites to **Saved resources**. Leave out private paths.
   Anyone using this profile can read the addresses and layout name.
3. On supported desktops, check which two tabs will open side by side.
   If the first two already form a split, the option starts checked.
   **Change tabs** keeps the name. **Cancel** saves nothing.
4. Choose **Save layout**. Your tabs stay open. After a restart, select the
   layout or find it by name in workspace search. [Review what to open](../../../browser/docs/layouts.md#review-what-to-open).
   Switch to a matching tab to continue a draft. **Missing** selects one
   new tab per destination absent from this workspace and window. Change the
   selection before opening. The first new tab becomes active. Sites use your
   current sign-ins and new note tabs show their latest saved text.

When saving from open tabs, only the first copy of each eligible address
appears. Private windows, sleeping or loading tabs, internal pages other
than this workspace’s saved notes, and links with credentials, queries or
fragments stay out. Use HTTPS
addresses up to 2,048 characters on the standard port. REZICS sign-in,
Account and Vault hosts are excluded. Saving
`/survey?edition=east` as `/survey` could point to a different edition,
so the whole tab is skipped. A public-looking path can still contain a secret.

If a selected tab moves to another workspace, changes address or closes,
cancel and start again. Switching workspaces closes the review. If a saved
item is unavailable later, open the others or repair it in **Edit layout**.
Check the tab strip after a partial open before trying again. An opened tab
can still show a network error or a missing page. Removing a layout leaves
its pins and notes in place.

## Build a comparison from saved items

Use **This workspace** for local notes in layouts.

1. In the same workspace, save a reference site, add a local file or save a
   server address. Group links in folders without moving files on disk.
2. Open your note, choose **Add links**, select the sources and save.
   **Split tabs** can put a source beside the note. If you remove a saved link,
   the note shows **Removed link** until you detach it.
3. Under **Layouts**, choose **New layout → From saved items**. Select 2 to 16
   saved links or notes in opening order and save. Renaming a note keeps it in
   the layout. Next time, review the destinations before opening. Files wait for
   read access and servers wait for a connection.

Workspaces in one browser profile share site sign-ins. Anyone using the profile
can read its local notes. Removing a workspace deletes only its local collection. The shortcut to
[Web Notes](../personal/knowledge.md) opens the website without sending the
note or its references. See the [research guide](../guides/research.md) for ways
to use a source in your writing.

## Choose what a page can share

In **Ask REZICS**, select up to four loaded HTTPS pages and choose **Preview text**.
Review the excerpts for personal information before sending them to a configured
model. Check the answer against the original pages.

On a regular site, open **Extensions** and turn off **Allow extensions** to block
Workspace page reading and [Vault](vault.md) login filling. Their managers remain
available. Restoring access leaves each disclosure and login choice to you.
