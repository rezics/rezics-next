# Which note did Browser just save?

[Current contract](../../../browser/docs/notes.md#open-a-saved-note-after-a-tab-failure)

A researcher is filtering a large list for harbour records and writes a
new **West tide report**. Another note in the same workspace has that
title and the same first paragraph. One count is 45 at the east pier.
The new count is 46 at the west pier. The profile accepts the new note,
but the browser cannot open its tab.

## What the caller knows

[Joplin's external links](https://joplinapp.org/help/apps/external_links/)
identify a note by ID. The manual describes a case on macOS where a
link can bring the application forward without displaying the target.
Saving a record, requesting navigation and reaching the editor are three
different outcomes.

In [Joplin Web Clipper, AGPL-3.0-or-later](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/app-clipper/package.json#L11),
the popup [keeps the returned ID](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/app-clipper/popup/src/App.js#L69-L75)
and [offers an action to open that note](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/app-clipper/popup/src/App.js#L423-L439).
It clears the ID on click when handing the link to another application.
The desktop [create command](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/app-desktop/gui/MainScreen/handleCallbackUrl.ts#L83-L96)
uses one saved ID for selection and the returned address.

Browser also has the ID returned by the save. It can wait for the result
of the tab request. When creation of the tab fails, keep the action available.
When a tab already exists but recording its workspace fails, direct the
reader to the tab strip. Repeating the command then could open two copies.

## The failed return

In a synthetic Browser workspace with 54 saved records, searching for
“harbour” left 52. The new report fell outside that search. A rejected
tab request left 55 saved notes, reset the query and focused **New note**.
With oldest edits first on the phone and alphabetical titles on desktop,
the two reports were at the bottom. The first 180 characters used for the
list excerpts matched. The two delete buttons had identical names and both
prompts clipped the writing before either count appeared.

Focusing the newly created row would work for a short, unfiltered list.
Here it would require clearing the search or placing an exception among
the results. The reader would then need to reconstruct the previous list.
Keep the recovery action in the [creation dialog](../../../apps/browser/src/workspace/NewNote.tsx)
until the tab opens, the reader dismisses it or the workspace changes.

A retry needs the saved ID and the active workspace. The title may change
before retry. A replacement with the original title still has a different
ID. Open the renamed record if it still exists and decline to substitute
a replacement. In the [list](../../../apps/browser/src/workspace/Notes.tsx),
mark matching titles with short codes across the whole workspace. The
reader can recognize a code after changing the search, then confirm the
count at the end of the text before deleting anything.

## Follow the saved ID

In the local visit, Enter on **Open saved note** retried the same ID.
After two refusals and a successful request, there was one new record.
The [note editor](../../../apps/browser/src/workspace/NoteTab.tsx)
loaded the west count from that address. The list kept its search and
sort. A new record with the same title and body in place of a deleted
one left **Done** as the only choice.

Searching for the last line of a longer note left just one matching row.
The code stayed visible. An edit elsewhere removed that match during
deletion review. Browser disabled deletion, and Escape returned to the
search field because the old button was gone.

The Joplin comparison uses its manual and source. Browser observations
come from desktop and phone widths in Chromium with synthetic profile
data and simulated extension APIs. A separate page loaded the requested
note address from the same data. Actual browser tab creation and operating
system focus were outside that exercise.
