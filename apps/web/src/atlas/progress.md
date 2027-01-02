# Private exploration

A reader can check the station on the city map, leave a private note about the last train and continue a
second trip with another save. Open the playthrough name below the drawing to choose a trip, start one or edit
its name, game version, mod set, save slot and player profile. These are private labels. Changing them
keeps the same playthrough. When playthrough names match, a short identifier distinguishes them
in the selector, Library and deletion prompt.

**Visited** can be undone. A note has its own Save and Cancel actions. Save an empty note to remove it
without changing the check. A notebook icon identifies saved notes on the map and in its list. Use
**Only places with private notes** or search the note text. Only appearances of a target available to
the current reader on the visible layers can match. Visiting a place never publishes a note.
The journal carries no map titles,
marker labels, images, credentials, local paths or game files. It neither edits an Atlas nor advances a
Book, Narrata story or Library reading session.

## Resume a map note

Start a **Private note** on a marker. **Expand map** opens the larger view. Escape returns to
the page. **Fit** resets the zoom. All three keep the unfinished note. Search, a group of
nearby pins, **Only places with private notes** and **Hide visited** can close the details.
A pen identifies an unfinished edit. **Resume note** near the search field returns to its
editor, clearing filters that would exclude it. Pick a place if more than one is available.
For a different sheet or playthrough, return there first. A hidden marker offers no shortcut.
Reopen its layer or meet its story conditions before returning.

- **Save** updates the private journal. **Cancel** discards this edit and shows the saved
  value. Unsaved words never supply search matches, map links, exports or sync data. If
  the same saved note changed in the meantime, copy any text to keep before canceling.
  The editor blocks saving over the newer version.
- On a shared objective, only saved notes travel between markers. An unfinished edit stays
  at its original entrance in the current reader, even if another entrance has the same name.
  Post drawings in separate blocks each have their own editor.
- One open reader keeps at most eight unfinished notes of 500 characters across its trips
  in memory. Finish one to make room. Leaving or reloading the reader, changing accounts,
  deleting the trip or clearing the journal can discard unfinished work. Save before leaving.

The [two Old Town stops](../../../../docs/research/product-visits/worldnote.md) illustrate
the difference between returning to an edit and finding a saved note.

## Storage and return

- A guest uses the current tab's session storage. Signing in opens a separate account copy. Guest
  progress is never imported or uploaded. If browser storage fails, the controls describe the shorter
  in-memory lifetime. A reload can discard those changes.
- A signed-in reader starts with a browser copy keyed by Account. The journal stores the working copy,
  selected playthrough per map, automatic sync choice and last accepted comparison copy. A local deletion
  can remain in the comparison copy until the next successful sync. **Clear this browser** removes both
  local copies and stops sync. The online copy stays available. Use this control before leaving a shared
  browser. Signing out withdraws the controls for that Account but leaves its browser data on the device.
- Open **Exploration** from the [Atlas gallery](gallery.md) or the playthrough menu.
  The private Library page lists the reader’s trips and offers **Resume exploring**. A return selects
  the playthrough on the device. No playthrough ID or note goes into the address. The Library reads the
  current Atlas, or the original Post revision and occurrence, before offering a destination. For an Atlas, Resume pins that revision and requests the first saved target
  with a disclosed binding on the opening date and branch. Shared targets use the first eligible sheet in
  author order. Without a match, the revision opens at its start. The reader still checks source access and
  layer visibility. For a Post
  it selects the first saved target still on that map when possible. An unavailable source leaves only
  the reader's own labels, counts and editable records. Target numbers give positions in the private
  record. They never infer public marker names. A failed lookup has its own retry.
- Open the count to edit checks and notes. **Locate** reads one drawing at a time for that record.
  **View on map** selects this playthrough and opens a verified marker. Shared objectives offer each
  disclosed appearance, including later branches. The journal stores no date, so the address uses
  the allowed date nearest the opening date. Story gates and spoiler layers stay closed.
- An Atlas uses its stable ID across revisions. The [shared target contract](../../../../packages/document/src/atlas.ts)
  gives a marker a sheet-local identity unless an author deliberately links several markers to the same
  target. A standalone Post uses the tuple of Post, revision and occurrence with raw marker keys. A
  playthrough uses a generated UUID or the shared first-run ID within that scope. Renaming a marker,
  moving a point, changing filters and switching between open and embedded readers do not move a check
  to another target. A removed key can still have a private record. Reusing the key means the same
  objective. Preview readers have no journal.

## Sync decisions

Use **Export JSON** in Library to download the current device copy. Guests can do this from the map.
Review sync also offers the cloud copy separately. The file contains private notes and playthrough
labels in plain text. Each download excludes credentials, the comparison copy, selection and automatic
sync preference. Keep it private. Downloading does not change either copy.

Open **Review sync** to compare this browser and the [account journal](../../../../services/kernel/src/application-data/README.md).
Choose **Sync once** or opt into **Sync and enable automatic sync** for this Account in this browser.
The choice covers every playthrough, check and private note across Atlas and Post maps. A read-only
account can take a cloud copy. Opening a map, signing in and reconnecting grant no permission to upload.

Automatic sync checks for changes when a reader or Library first opens, when the window regains focus,
on reconnect and after local edits settle. **Sync now** requests another check. **Stop automatic sync**
leaves both copies in place. The next review can enable it again.

The last accepted copy is the common starting point. A change on only one device wins for that label,
check or note. Different changes to one text field, or an edit competing with removal of the whole
playthrough, pause automatic sync. Choose each competing value in the review. Independent edits survive
those choices. A stale write, lost response or denial keeps local edits and stops automatic writes.
A conflict in an open manual review shows fresh copies for a new decision. It reuses a just-read cloud
copy when a pull became stale. Background conflicts still require opening the private review. A write
uses the reviewed generation and revision, then reads the
current result before accepting it. Edits during an upload stay local for another review.

To reset the cloud journal, stop automatic sync if enabled, review both copies, then confirm **Clear
device and cloud**. The service moves the cloud journal to Trash, then this device clears its local copy.
You can restore the journal into an empty account slot within 30 days unless you clear it from Trash
earlier. Other devices retain their local copies. A change of generation blocks any automatic merge, even after new trips have
been saved. The reader can take the current cloud copy or explicitly replace it with the older local
one after a warning. Deleting the last playthrough also needs a review before clearing the cloud.

## Limits and acceptance

The shared validator admits 128 playthroughs, up to 12,800 targets in each and 192 KiB of UTF-8 JSON in
the whole journal. Labels allow 100 characters and notes allow 500. Each edit validates the next bounded
copy before replacing the current one. A comparison indexes runs and targets by identity and visits each
copy once. One browser session shares the journal and sync request across embedded maps. Library pages
request current metadata for at most eight map scopes, with eight private targets per open detail page.

[Journal scenarios](progress.test.ts) cover account isolation, duplicate targets, distinct playthroughs,
offline changes, conflict choices, clear generations, failed readback, stale tabs and capacity.
[Library return](exploration-row.test.tsx) exercises selection, removal of the destination and note edits.
For release acceptance, use two browser profiles. Try a change on each device, remove a note, make
conflicting edits, revoke access to the underlying map and clear the journal while one device is offline.
Confirm that its old notes cannot return automatically. Switch Accounts and check both the reader and
Library after Back, including an unavailable source and blocked browser storage.
