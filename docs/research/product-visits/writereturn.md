# Can a novelist get back to the right crossing?

[Current contract](../../products/applications/local-editor.md#return-to-an-earlier-place)

Use Jump history for short trips inside one open manuscript. The useful
destination might be a selected phrase or a scene in Live Preview. The
writer should be able to recognize it before leaving the current page,
then return directly even when three other visits lie between the two.

## What counts as a visit?

**VS Code.** The public [navigation guide](https://code.visualstudio.com/docs/editing/editingevolved)
describes breadcrumbs and the symbol path at the cursor. That answers
where a writer is now. For the trip back, I read the MIT-licensed Code OSS
[history service](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/workbench/services/history/browser/historyService.ts#L2039-L2069).
It distinguishes edits from navigation and records a jump's origin. A new
entry [retires the forward branch and enforces a limit](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/workbench/services/history/browser/historyService.ts#L2399-L2425).
Alongside Back and Forward, the service can
[return to the previous index](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/workbench/services/history/browser/historyService.ts#L2542-L2595).
That last distinction matters when the writer skips several stops. Local
Editor can use the existing path for all three operations without keeping
another log of every keystroke.

**Obsidian.** Its [Quick switcher](https://obsidian.md/help/plugins/quick-switcher)
shows recent notes before a query. Opening the switcher, moving down and
confirming lets a writer alternate between two notes. Borrow the empty-query
return, but change its unit. Every place in this visit has the same filename.
Show the current words around a selection, or a heading and its opening
words. Leave Open in charge of picking another file.

**Typora.** The [shortcut table](https://support.typora.io/Shortcut-Keys/)
names Jump to Selection, Outline and Source Code Mode separately. A writer
can need a selection even after reading elsewhere. Preserve it independently
of preview scroll. Treat switching views as a change of presentation. Repeatedly
checking the layout of one paragraph should leave earlier scenes within reach.

These observations come from the linked manuals and pinned source. They
do not establish how the installed editors handle the same Markdown file.

## Two keys and a letter

In a synthetic draft the first *The crossing* contains an iron key, the
second a bronze one. Selecting the blue envelope in *The letter* and opening
Live Preview at 560 × 400 used to show the iron key at the beginning of the
book. After an Outline jump to the other crossing and two more searches,
Back alone could recover the iron key selection, one stop at a time.
The writer could not tell how many stops to try.

1. Find **iron key**, then **blue envelope**. Open Live Preview. The
   editor can align the letter with its heading without touching the source
   selection. In Outline, choose the second crossing and scroll a little.
2. Find **brass lantern**, then **harbour gates**. Open **Jump history**.
   A Preview row shows the bronze key. Filter for **iron** and choose its
   Source row. The original words are selected again. Reopen the list and
   press Enter to return four steps to the harbour gates. Back still reaches
   the lantern.
3. In another pass move the second crossing after *Homecoming*. Its Preview
   stop moves from line 69 to 135. Undo returns it to 69. Redo and choose
   it again. The reading position follows the heading, even though the old
   absolute scroll offset now belongs to another scene.
4. Save, keep editing and change the file externally. From **Compare** go to
   Source, then revisit the iron key. The conflict still needs a decision.
   A navigation action cannot authorize a write.

The local observation used the actual desktop renderer in Chromium, with
synthetic files and a temporary adapter at the Tauri command boundary.
It covered a 560 × 400 window, a wider writing view and a 390-pixel stress
case. The installed WebView, native picker and macOS shortcuts remain outside
that observation.

## Where the recommendation changes

A 4,600-line draft exposes a misleading label. From line 2,501, page back
one excerpt. The reader is looking at lines 2,001–2,500. Listing the old
cursor line as the preview destination would point outside the visible
excerpt. The [shared range calculation](../../../apps/local-editor/src/preview-excerpt.ts)
now supplies both the history label and the reader.

Now make 52 distinct jumps and try to return to the first one. Only 50
departures survive. Find or Outline can reach earlier text if it still exists.
A writer who needs permanent cross-file landmarks or yesterday's removed
passage needs a note collection or revision history. This list keeps neither
file paths nor old text. Reflow can change the words visible at a remembered
offset, and a selection split by a move cannot be safely restored as one range.
