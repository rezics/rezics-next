# Authoring an atlas

Open **My atlases** in [Worlds](gallery.md) to edit an exact saved version. A Realm manager
starts from the corresponding Realm gallery. Start with a published [interactive map](../threads/subject-boards/maps.md) or choose **New atlas**.
For a new drawing, keep the draft tab open. **Start a new thread** opens Main in another tab,
using the atlas's discussion context. No draft text or return address travels with it. Use Blocks,
add an interactive map and publish the Post. Copy its exact revision link or choose **Copy link**
in a marker's menu. Come back to **Add sheet** in the original tab and paste the link. Starting
from the map in the Post would open a second atlas.

You can paste several links, one per line. A revision link offers the maps in that revision.
A marker link selects only its occurrence. Review the map and marker before adding the sheet.
A marker on a spoiler layer stays hidden and the sheet opens without a marker selection.
If the occurrence or marker no longer resolves, **Edit source links** keeps the pasted text
available for correction. Only the Post and revision IDs are needed for the read. The selected
marker belongs to the current editor visit, separate from the sheet's saved source.

**Sheet settings** opens for an unnamed sheet. Give it a title, then close the settings to work
on the drawing. Reopen them to change its floor, parent, dates or spoiler preferences, replace
the map or remove the sheet.

## Organize the journey

1. Give the atlas a title. Add a description and related Subjects for discovery. Name the calendar
   and set its first, last and opening dates. The initial example uses days 1 through 30.
2. Use **Sheet settings** to move a sheet up or down. The first sheet must be at the top level. A parent
   gives a reader a way back, and a floor label distinguishes levels. Add a second sheet and
   select a marker on the map or in the list to create a link. A return link is a separate choice.
3. To share visits and private notes, choose a second sheet and visible marker and link them.
   If the second marker already shares progress, the selected marker joins its group. Otherwise the
   second marker joins the selected group or the pair starts a new one. Disconnecting a marker restores
   its independent progress. Other links, dates and spoiler rules stay intact. Reordering sheets or
   editing titles preserves these associations.
4. Choose a sheet or a marker and add an event. Use a whole date or clear the field for an unknown
   date. A display period can narrow an undated event to the known era. Link a Subject or write a note.
   Moving an event to another sheet clears the old marker. Date ranges include both
   endpoints. A blank range spans the calendar. A child sheet also inherits the dates and branch
   of its ancestors. Select a story branch for a specific route.
   Renaming a branch updates every reference. Clear its uses before deleting it.
5. Set spoiler preferences separately for a sheet, marker or event. Under **Story choice**,
   choose a Book, a numbered chapter and a [reader option](../studio/book-structure.md#remember-a-decision).
   For example, link the quay marker to “Lend him the lamp”. Only that placement counts by
   default. Select **Any placement of this option** to count the same decision wherever the
   chapter appears. **Remove link** clears the condition. The picker reads the wording while you
   have access to the draft. The atlas stores the reference, so translating the option keeps the link.

**Sheets and events** switches between the ordered sheets and all events in calendar order.
Search either list across the current draft, including branch names and event notes. Each page shows
up to eight choices. Selecting an event switches to its sheet, selects its marker if present and
focuses its title. Choosing a marker directly returns to editing that place. Authored event notes
are part of the release. They are separate from a reader's private playthrough notes.

A chapter number can also guide reveals. Readers can reveal items themselves. The spoiler checkbox
always requires an explicit reveal. A source map’s own spoiler layers stay separate. Keep sensitive
details out of independently authored text.

## Follow one Subject

Link the same Subject to events across sheets. Select one in **Sheets and events**, then
choose **Subject timeline** beside its Subject. The editor checks the working draft just as
it does for Preview. Only exact event Subject IDs in that draft match. An inaccessible
Subject label does not erase the association. The event number counts all events on
its sheet in date order, including those outside the search results or linked to other
Subjects. Ties keep draft order. The outline, timeline, Author review and editor agree.
Changing the date can move the event to a different position.

Use **Map marker** to inspect pins on other sheets. Open several in the list and close
each separately. The number follows the source drawing's order and stays the same when
you reveal spoiler layers. This distinguishes pins even with identical names and layers.
If the pin is hidden or missing, the editor keeps its saved marker key visible. Choose
another marker or **Entire sheet** in the event to change that reference.

**Only possible conflicts** starts checked when events share a date at different marked
places on a common branch. The count is of events. Choose **Compare places** to keep one
account in view while stepping through all its counterparts, even across pages.
**Back** returns to the same filter and page.
Locations linked for shared progress count once as a place. A branch inherited from a
parent or marker applies even when the event has no branch of its own. Reveal rules can
hide a scene from readers but cannot establish that the accounts exclude one another.
An event can refer to someone who was elsewhere. Keep competing accounts if intentional.

Clear the filter to follow the entire chronology, including sheet-wide events and undated
records with their inclusive display windows. Neither supplies a missing place or time.
**Edit** follows the event key, even for identical titles. Correct the date, link or note and
use **Back** above the title to return to the event where you opened the list. Reopen the list
to check the result. This return survives **Save & continue** in the current visit.
Choosing a different event in the outline starts a new route.

The first missed case was a second place on a different sheet outside the eight visible
events. The [comparison](../../../../docs/research/product-visits/timeline.md) uses one
validated definition. For n events, sorting costs O(n log n). Each linked event checks at most
eight sheet levels and two passes over 200 bindings. Counting counterparts within dates
costs at most 256 × 256 comparisons. Memory is linear. The list renders eight events
per page. Each open marker reuses the active drawing or reads one other drawing on
demand. Closing the row or leaving that page releases its read. Comparison reads
only its two places and also reuses the active drawing. Only the active sheet
can show explicitly revealed layers. Neither route reads reader journals or other
atlas versions.

## Sources, saving and return

A sheet references one exact Post revision and map occurrence. The picker loads one selected
Post at a time. The editor loads the active sheet and edits one event at a time. Sharing progress also reads the chosen destination drawing while the selector is open. Only admitted
drawings and visible markers supply source labels, images and Subject lookups. Losing access
hides the map. Retry, replace the map or remove the sheet without changing the source Post.

Starting from a drawing carries the selected sheet and visible marker into Studio. The link
above the title returns to that view on the original revision. Preview and save follow the
sheet and marker being edited. If a window changed, they use the nearest valid date and the
branch required by the marker or its ancestors. The reader still checks access and spoilers.

Choosing an event sets the scene to its sheet, date, branch and marker, dropping unrelated layer
choices. An undated event uses the incoming or opening date within the event and marker windows.
The saved link identifies a place and a date. Events that coincide never acquire a shared event ID.

**Preview** uses the same validated draft as both save commands. The [reader](reader.md) starts
at that scene with later and undated events behind **Show full timeline**. Preview leaves the
reader’s exploration records alone. **Save & continue** replaces the editor address with the exact
saved version and reads it again. The active selection survives in memory for this router and viewer
only. No draft content or event key is persisted in that handoff. **Save & review** opens the exact
saved revision on the [atlas page](gallery.md) for comparison and publication.
Editing a historical revision appends a draft using the head version observed on entry.
Copying pins the chosen
atlas revision and preserves the original Post references in the same kind of home. A Realm
copy stays in that Realm under current management.

An unsuccessful save leaves the working draft in the open editor. Retry an unchanged submission
to reuse its command key. After a version conflict or interrupted edit, compare the submitted
draft with the current working version in place. This reads only the same editable atlas and
keeps the submitted snapshot even if you continue editing. A matching version cannot confirm
a save. You can still open the latest version or save your edits as a new atlas. Unsaved changes
live only in this visit. Switching accounts
clears the editor. [Publication contract](../../../../services/kernel/src/atlas/README.md)

## Change a drawing

In **Sheet settings**, choose **Replace map**, paste the exact Post revision or marker link,
then **Find maps** and **Review changes**. The same occurrence cannot replace itself.
Check the numbered sheet, floor and proposed drawing. Search **Events** for a title or note.
The current event and marker conditions appear beside the proposed result, stacked on a phone.
Check **Markers** for outgoing links and shared progress, then **Sheets** for incoming links
and children. Each list searches beyond the eight rows on the current page. Cancel or press
Escape to return to the picker.

- **Replace map** assigns a fresh sheet key. Children and incoming links follow the new sheet.
  The drawing starts without marker settings, even if labels or keys match. Events at markers
  become sheet-wide. They keep their text and take on the stricter chapter, any spoiler warning,
  compatible choice and branch. An undated event also inherits the marker's date limits. A dated
  event visits the marker at its own date, so its display period stays independent.
- **Remove sheet** deletes that sheet's events and incoming links. Other rules on incoming
  markers stay intact. Direct children move up a level and inherit the removed sheet's conditions.
  Neither operation edits the Post or a reader's progress.
- If the two sets of rules require different choices, incompatible branches or impossible dates,
  the review puts affected rows first and blocks confirmation. Cancel and edit the conditions,
  or keep the original sheet. Multiple manual reveals can become one prompt. Readers can still
  inspect released text. Check the result in **Preview** before saving.

**Undo** restores the previous drawing, marker settings, event links and selection in this
draft. It keeps later title and note edits. A change to the sheet or event list, calendar range,
branches or affected rules or links can disable Undo. Canceling another review preserves it.
Only the last confirmed replacement or removal can be undone, until successful save or exit.

See the [station example](../../../../docs/research/product-visits/sheetchange.md) for a
chapter rule that would otherwise disappear.

## Check a scene before publication

**Preview** opens the working definition in the reader. The drawings use the editor’s own
access. **Simulate no access to this Post** omits this Post’s drawings across sheets for the
rest of this preview, including on Back. Clear the checkbox to resume ordinary reads. Other
Posts keep their own checks. A real failed read retains its retry action. This rehearsal
cannot predict account, attachment or Subject permissions.

Open **Author review** to see which titles the current timeline lists and the first rule
keeping each other event out. It follows the reader’s date, branch, limit and manual reveals.
At a selected marker, the initial filter joins only the [same place](reader.md#follow-one-place).
Clear the filter to search all draft events, including notes, and page through the results.
An entry can be on the timeline even when its map, layer or marker is unavailable.
The release includes authored text and keys regardless of these display choices.

**Preview from here** starts another dated scene with reveals cleared. The original edit
stays selected behind the dialog. **Back to editing** resumes it. **Edit** on a review row
instead selects that exact event and focuses its title. No review action publishes, shares,
records a visit or changes the draft. [Comparison and limits](../../../../docs/research/product-visits/worlddesk.md)

The first failure was an event reachable through a second Post after the author assumed that
withholding the plan hid its timeline entry. The ordinary reader still reads only the active
drawing. Simulation skips that read. Review reuses the timeline decision and location identity
across the [bounded definition](../../../../docs/capabilities/places/atlas.md#location-and-time). Filtering visits at
most 256 events and checks at most 200 bindings per event. Sorting costs O(n log n) for n
matching events. Only eight rows render together. No background map or audience lookup is needed.

## Compare reader views

In **Preview**, open **Compare reader views** to inspect one working draft. **After** starts
at the current date, branch and timeline limit, including manual reveals and layer changes.
**Before** starts with the ordinary layers of a dated [reader link](reader.md#sharing-and-progress)
to that scene. If the timeline already ends at the displayed date and there are no manual
changes, Before steps back one calendar unit when possible.

Expand either side. Set the same date and branch on both to isolate a chapter reveal.
A blank chapter assumes no progress. No Book choices are assumed. When available, **Use
preview reveals and layers** replays the actions in Preview, including manual overrides
of chapter and choice conditions. Only the active drawing inherits its layer selection.
Changing a date also moves that side's timeline limit unless **Full timeline** is on.

- **Events** compares timeline entries across all sheets. A dated entry tests its own
  display period at the viewing date and its destination at the event date. A blocked
  drawing or a layer switched off can still leave an event and its note on the timeline.
- **Sheets** compares which sheets the story rules admit, including parents. Both sheets
  and **Markers** use the viewing date. Select a numbered sheet for markers. Simulated
  Post access applies to both sides. If neither side opens the sheet or the drawing is
  unavailable, the comparison cannot report its markers.
- Clear **Only visibility changes** to catch a clue already present in both views.
  Search within the current list. Check the number within the sheet and the first
  blocking rule on each side. **Edit** takes you to the entry. Change the event to
  delay its text alone, or adjust the marker or sheet to affect dependent entries.
  Preview again to check the correction before saving.

Closing the dialog drops any settings you have not explicitly kept. Comparisons neither
read a playthrough nor enter a shared address. A reader may still reveal an item manually or inspect the
released text. Keep confidential material outside the release.
[Worked example and alternatives](../../../../docs/research/product-visits/worldcompare.md)

[compareAtlasViews](studio-compare-model.ts) evaluates two reader indexes over the same
validated draft, with the same event and binding bounds as Author review. A per-sheet
marker comparison reuses the active drawing or requests one other source on demand.
It checks each marker against at most 200 bindings per side and renders eight results
per page. It does not enumerate other source drawings or require an audience lookup.

## Recheck a repair

Set both views, choose the list, search and set **Only visibility changes**. Choose
**Keep for recheck** before opening **Edit**. After editing, choose **Preview** and
**Recheck views**. Check the new results against the same two dates, timeline limits,
branches and chapters. **Compare reader views** still starts from the current scene.

The editor keeps one set of inputs in memory. Changing a filter or a chapter while
rechecking leaves the original inputs intact until you choose **Replace kept views**.
**Forget views** clears the inputs without touching the draft. Leaving this editor,
including **Save & continue** into another version, also clears them.

- When you edit from the kept comparison, the recheck starts on the page containing
  that item. Look for **Opened for editing**. This marks where you went, even if you
  left it unchanged. If a renamed item falls outside the search, **Clear filters**
  reveals it. If the item is gone, check the notice before acting on a namesake.
- A date or cutoff outside the new calendar, a missing branch or a replaced marker
  drawing prevents a recheck. Compare new views and replace the old ones. Moving a
  sheet in the list preserves its identity.
- Use ordinary layers and turn off replay of manual reveals and simulated Post
  restrictions before keeping views. Rechecking uses the reader rules with no manual
  overrides. The selected drawing still needs a successful read. No result rows,
  source content or reader history are stored with the settings.

[Why the comparison follows an entry across edits](../../../../docs/research/product-visits/rehearse.md)

## Acceptance

Author two linked floors from separate Post revisions on a phone and with a keyboard. Preview
both paths, a shared location, a hidden marker and an event at an inclusive boundary. Save a
draft, open it from the gallery, publish, copy and confirm independent progress. Repeat with a
missing source, a stale save, a different account and lost Realm permissions. Check that a
reader without Post access never sees the underlying drawing or its labels.
[Draft and identity cases](studio-model.test.ts)

The [Atlas editor stories](../stories/community/authoring/atlas-editor.stories.tsx) use local
drawings and simulated saves. Copy the source link above a drawing to try **Add sheet**.
In **Edit**, find the last ferry under **Sheets and events**, change its title, preview,
save and continue, then change the title again and save for review. Compare with version 3,
publish the selection, share the scene, then withdraw.
In **Missing map and conflict**, try replacing the drawing or saving the edits as a new atlas.

In **Transfer preview**, hide access to the station Post. Find the transfer in Timeline.
In Author review, preview the earlier signal on the city map. Check the tram namesake stays
out of this place’s history. Edit the hidden call, rename it and preview again. Check the
unchanged transfer at the same time. Dismiss and confirm the call is still selected.

In **Reveal comparison**, compare the two **Old Town** markers on the city and station
drawings at −5 with a blank chapter and chapter five. Clear the changes filter and search
Events for **The spare key**. Keep the comparison. Edit the city event and add chapter five.
In Preview choose **Recheck views**. Check that both announcements now change, one through
the event and one through its marker. Rename or remove the city event and repeat. The station
event must never take its place.

In **Subject timeline**, open **A five-minute transfer**, then **Subject timeline**.
Open both off-sheet markers. Close the ledger's marker and check that the other stays
visible. Compare the ledger with both reports, clear the filter and find the undated ticket.
Change the ledger date to −2 and return to the transfer. The two linked entrances
remain simultaneous. The conflict clears. Check the driver’s separate call as well.

Search for **The bell rings**. The four events share a date and sheet. Compare the
two Old Town stations, then inspect the missing marker and the one on a spoiler layer.
Reveal that layer on the sheet and check the two station numbers again.
