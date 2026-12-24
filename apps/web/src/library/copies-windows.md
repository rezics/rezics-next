# Copy inventory windows

The inventory keeps label lookup beside the results. Filters open for applied predicates or unavailable
choices. Closing them keeps the applied scope and reset link visible. The native GET keeps the edition
and resets the cursor. Location matching preserves exact text, including an empty string, separately from
an unassigned location. Private locations and their cursors stay out of Subject return links.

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

Decision: Keep admitted cursor history in the mounted routed CopiesCurrent visit; carry at most eight opaque predecessors, the current coordinate and one staged destination across a deliberate cursor move, and admit the destination only after its exact successful native read.

The visit retains cursor coordinates only. It does not retain Copy rows, labels, credentials, editor state, comparison selection, command keys or deletion receipts. Direct cursor entry has no inferred predecessor. Changing the subject, filters or locale, replacing the reader or leaving the route retires the path. A new runtime cannot restore it.

Previous rereads the exact admitted predecessor. First omits the cursor and keeps the current subject and filters. More stages only the native next cursor and drops the former forward branch. Failed movement keeps its exact target available for a deliberate Retry and does not consume accepted predecessors. Retry refetches that staged address; Previous, First and More stay unavailable until the destination is admitted. A cursorless refresh rereads the current address. Preparing, failed, forbidden, unavailable and cached former results do not admit a staged destination. A native invalid-cursor restart admits the actual cursorless page as a fresh root while preserving the requested cursor for address recovery.

Each deliberate movement performs one existing credential-prepared native list read of at most 100 rows, including kind and status predicates. Declared native filterOptions become the inventory controls; malformed options grant no capability. The native reader may make its existing single cursorless recovery read when the cursor is invalid. There is no refill, count read, prefetch or page-chain replay. Unsupported kind or status filters remain unavailable without widening to an unfiltered read.

Conflict adoption keeps the incoming native Copy as inventory readback and the clean editor baseline. Local changes,
including clears, merge only into the unsaved draft; untouched fields take the incoming values. The draft remains
dirty until it matches that baseline or a save succeeds. Save uses the incoming revision, and inventory changes to
those edits only after authoritative native readback.

Conflict inspection preserves a native closed outcome without offering adoption. Point presentation carries the
owner's separate media and packaging condition observations and current editing advice; malformed native advice
remains unavailable, without deriving historical meaning from today's choices.
