# Copy inventory windows

The inventory keeps Copy ID lookup beside the results. **Filters** opens on a failed read or unavailable
choices. The current scope and reset link stay visible with the controls closed. **Work or edition** uses
the [catalogue picker](copy-edition-picker.tsx). Only a chosen Subject ID enters the inventory GET. Use the
current inventory’s matching summary or keep the applied ID alone when the title is unavailable. Never
restore an old suggestion or ask for a second preview to label the applied filter.

Reject malformed references locally. Reserve the 64-character warning for long titles.
**Search all matches** can split namesakes across pages. Skip empty windows up to four reads
per request. Return to the previous visible choices and retry at the interrupted address.
Show the full ID even on a
single-row page and keep it on the selected row until the filters are applied.
Use the [picker’s selection context](../../../../packages/ui/docs/identity.md#entity-picker)
for display only. Compact suggestions still compare their visible peers.

Applying filters starts on page one. **All copies** clears the Subject, keeping the other filters.
**Reset copy filters** does the reverse. Location matching preserves exact text, including an empty
string, separately from an unassigned location. Private locations and their cursors stay out of Subject
return links. In [Two releases on the same shelf](../stories/library/copies/library-copies.stories.tsx)
choose the European release. The first [platform window](../../../../services/kernel/src/library/cost-copies.md#copy-inventory-by-native-kind-and-status)
contains 100 other records. The next window opens automatically and shows the owner's copy.

Compare location and notes beside [current loan status](loans-reading.md) to distinguish holdings of
the same edition. Short ID endings distinguish rows unless they collide on the current page. In that case
show the full IDs. The editor and exact holding always show the full ID. A two-line preview offers expansion
when text overflows or cannot yet be measured. Resizing keeps a focused toggle available. Comparison uses
the same readers and stays compact until the owner selects holdings or opens it.

Manage copy opens the exact holding. A same-tab push binds its history key to the admitted viewer in memory.
Copies on that visit returns through history. A direct visit uses the plain inventory link. No private filter
or cursor travels on the exact address. Returning to the inventory rereads the current private page and its
loans. Focus restoration waits for the matching viewer and holding, and yields to user movement. Discard the
unmounted inventory query immediately so a former revision cannot claim focus before readback.

Decision: Keep admitted cursor history in the mounted routed CopiesCurrent visit; carry at most eight opaque predecessors, the current coordinate and one staged destination across a cursor move, and admit the destination only after its exact successful native read.

The visit retains cursor coordinates only. It does not retain Copy rows, labels, credentials, editor state, comparison selection, command keys or deletion receipts. Direct cursor entry has no inferred predecessor. Changing the subject, filters or locale, replacing the reader or leaving the route retires the path. A new runtime cannot restore it.

Previous rereads the exact admitted predecessor. Page one retains the first matching address while
it remains available. First omits the cursor and keeps the current subject and filters. More stages only the native next cursor and drops the former forward branch. Failed movement keeps its exact target available for a deliberate Retry and does not consume accepted predecessors. Retry refetches that staged address; Previous, First and More stay unavailable until the destination is admitted. A cursorless refresh rereads the current address. Preparing, failed, forbidden, unavailable and cached former results do not admit a staged destination. A native invalid-cursor restart admits the actual cursorless page as a fresh root while preserving the requested cursor for address recovery.

Each action may follow up to three additional empty pages through their original route admissions.
Replace the empty address, keep the same page number and record only prior visible groups for Back.
Stop on a matching row, an interrupted or repeated address, a changed scope or interaction with a draft.
Each page performs one credential-prepared native list read of at most 100 rows. Declared native
filterOptions become the inventory controls. Malformed options grant no capability. The native reader
may make its existing single cursorless recovery read for an invalid cursor. Stop at that restart.
Keep unsupported kind or status filters unavailable without widening to an unfiltered read.

Conflict adoption keeps the incoming native Copy as inventory readback and the clean editor baseline. Local changes,
including clears, merge only into the unsaved draft; untouched fields take the incoming values. The draft remains
dirty until it matches that baseline or a save succeeds. Save uses the incoming revision, and inventory changes to
those edits only after authoritative native readback.

Conflict inspection preserves a native closed outcome without offering adoption. Point presentation carries the
owner's separate media and packaging condition observations and current editing advice; malformed native advice
remains unavailable, without deriving historical meaning from today's choices.
