# Personal Footprints

Footprint owns private, user-directed activity records for catalogue Subjects. Library owns progress and
completion. Semantic owns Subject identities. One progress occurrence can be associated with several
footprints. People can record time spent with software, media or any other readable Subject directly.

A record has one target and may have a device, software and platform Subject. These roles are independently
filterable in one query and a Subject may appear in more than one role. Store the exact original IDs. Display
resolves current Subject disclosure. Catalogue and public Search contain no personal footprint relationships.
Creating a footprint has no Library membership or progress effect.

Time can be an explicit UTC interval, a reported calendar day, or a duration without a known date. Unknown
duration differs from zero. Occurrence order is interval start, reported day at UTC midnight, then undated
records. Filtering by time selects starting instants and reported days. Whole-record duration is credited once
to the record. Separate measurement groups preserve reported and process elapsed duration. A process run is
recorded once per stable Launcher run ID. A person can correct a record or delete a duplicate explicitly.

A platform total is an independent observation identified by platform, source account, external title and
window. A later observation replaces the current one for that key, including a corrected lower total. A
provider total supplies no historical interval and is displayed beside the measured totals. The provider stream
may be supplied by the user, with the source account and external title they observed. Steam lookup uses
[Steamworks GetOwnedGames](https://partner.steamgames.com/doc/webapi/IPlayerService#GetOwnedGames) when
the Kernel has a `FOOTPRINT_STEAM_API_KEY`. The user specifies the account and app, reviews the result and
saves the observation. A private or omitted source result returns unavailable. Xbox, PlayStation and Epic use
user-supplied observations.

Footprint commands are account-scoped and use revision checks on record changes and idempotency on retries.
Pages seek within the exact owner and Subject-role scope with an opaque, bound continuation. Each record
contributes to at most 32 indexed role and progress scopes and two sets of projections on correction. Aggregate reads
address at most two measurement rows by exact scope. The application may show either total or provider
observation without substituting one for the other.

## Reading and correcting a timeline

The [October 28 comparison](../../research/membership-and-ownership/personal-libraries.md) distinguishes Trakt history from saved lists and
aggregate observations from individual sessions. In Web, group the returned occurrences by UTC start or
reported day, with undated records under Date unknown. Show the disclosed Subject and exact progress session
where available. A withheld target has no link or edit action. Keep the owner's delete confirmation beside
the record, including when the target is unavailable. Cancel keeps the record and returns focus to Delete.

Use the recording timestamp in UTC to distinguish day-only and undated entries. It does not determine
occurrence order. Put recorded totals beside filters in a disclosure. When some durations are unknown,
show how many entries contributed a duration. A failed totals read leaves the timeline usable.

Show applied roles and time bounds even when the filter form is closed. Clearing filters also leaves the
selected progress session. Keep all-time totals labelled as such when only one date bound is supplied.
A write restarts only the changed list. Check that a platform update preserves the timeline cursor and a
record correction preserves the platform cursor, including after an exact retry. Wait for the refreshed
timeline before locating a correction. Return focus to the corrected row or, if it left the page, to
the timeline heading. After removal, focus the changed list's heading even across a cursor restart.

### Review a single activity subject

A [game shelf visit](../catalogue/games.md#review-time-played) supplies only the exact
target. With a target selected, open the duration disclosure by default. Report how many
records contributed to each total, even if all had durations. Label a timeline page with a
continuation or incoming cursor separately. Its count applies only to those visible records.
Keep platform observations independent of the period and any other roles.

Suggest the month of the applied start or the first visible occurrence. Only **Review month**
applies both UTC bounds, including the first day and excluding the start of the next month.
**All time** removes both bounds while keeping the selected roles and progress filter.
Keep the timeline available for ranges longer than the 366-day aggregate limit.
For a selected target the editor splits seconds into whole minutes and remaining seconds.
Preserve an explicit zero. Blank day-only durations remain unknown. Leaving an interval's
duration blank uses its elapsed time. A duration without a date requires a value.

### Finding a record from Usage footprints

[Usage footprints](../../../apps/web/src/routes/subjects/-overview.tsx) opens an application as Software or
a product model as Device. The first missed record can be that exact application stored as the activity
subject. The [timeline](../../../apps/web/src/footprint/page.tsx) lets the reader move the disclosed Subject
to a free role without another catalogue lookup. Never overwrite an occupied role. Use the full filter
form to require one Subject in two roles. Removing one role or date bound leaves the others and the
progress session intact. Restart the timeline with an exact scope and keep the independent platform
cursor while the target stays the same. The same indexed read reaches matches beyond the first twenty.
Do not scan pages or infer an absent match from a displayed page.

Compare a user report and a Launcher interval crossing midnight. Keep the UTC occurrence and measurement
visible when the editor changes to local time. Show seconds when an endpoint falls between minutes.
When the displayed information on the page ties, carry the private record reference through editing.
Preserve unchanged instants even if a daylight saving transition repeats the local hour. Cancelling a
mistaken selection returns to the same Edit button without changing the record. Check the [software and overnight examples](../../../apps/web/src/stories/account/footprints/footprints.stories.tsx)
with the wrong role, an empty combination and a correction of just one interval.

### Reference decisions

The [ActivityWatch guide](https://docs.activitywatch.net/en/latest/features/user-interface.html#web-interface)
separates chronological review from editing individual events in Data. Its
[desktop and Android timelines](https://activitywatch.net/screenshots/) align several sources against
one clock. On the Android example, source labels take most of the chart width. The
[Timeline controls](https://github.com/ActivityWatch/aw-webui/blob/dd48b4b0d853394191e6d8426a849146f160b88b/src/views/Timeline.vue)
combine a date range with host, client and duration filters. The
[Bucket view](https://github.com/ActivityWatch/aw-webui/blob/dd48b4b0d853394191e6d8426a849146f160b88b/src/views/Bucket.vue)
pairs an editable event list with the chart and can show recent events when the requested period is empty.
[Search](https://github.com/ActivityWatch/aw-webui/blob/dd48b4b0d853394191e6d8426a849146f160b88b/src/views/Search.vue)
instead offers an explicit extension by a week.

For Footprints, keep the source and time together in text. Day-only and undated entries have no truthful
position on an hourly axis. Keep records outside the chosen period out of the results until the reader
changes a bound. A match on duration or clock time alone cannot establish a duplicate. No watcher,
window title, local device inventory or automatic reconciliation is needed.

## Local game capture

Launcher can record completed, Subject-linked process runs with explicit opt-in. It persists one record per
completed run and offers a versioned JSON Lines export. The authenticated website imports those records through
the ordinary Footprint create operation. The run identity is stable across repeated imports. A person can apply
the matching device and Launcher Subjects during import. Game capture uses monotonic elapsed time and the
recorded wall-clock start. It requires an observed process exit.

[Launcher Activity](../launcher/activity.md) also lets a signed-in player review and queue individual runs,
send them privately, inspect online history and remove a record at its reviewed revision. Signing in,
local recording and upload are independent decisions. The desktop uses the same origin ID as Web import
and a separate command key for the Launcher client. An existing run is read back after acknowledgement.
A correction or removal appears as a conflict and the desktop leaves the online decision intact.

### Review a Launcher file in Web

Launcher emits one or more standalone version 1 JSONL files, each bounded by 50,000 records and
16 MiB including the header. The chosen path holds the first file. The adjoining manifest lists every
part's filename, byte length, record count and SHA-256 checksum. Keep it and the other files together.

In **Import Launcher footprints**, choose a JSONL file from the manifest and **Review items**.
The importer remembers each fully verified file by content for this page and session. You can skip
an already verified file or reopen it. A partial, failed or changed file never earns a receipt.
After leaving the page, replay a file using the same optional roles. Stable session IDs prevent a
second record for the same run.
Review looks up titles by exact Subject ID. Session details stay local until confirmation.
Inspect skipped lines, then **Choose sessions** beside one title. Check UTC endpoints and
elapsed time. Select individual rows or the current page, review the selection and choose
**Save privately**. Software and device are optional across the file. Set them before the
first submission. Back keeps checked rows with their title. Clear the selection before
changing the session page. For titles spanning multiple pages, you can instead review all remaining
sessions for that title in the current file. Check the title, count, UTC range, total time and
optional roles before confirming. Pause after the current request and review the rest again to
resume. A changed or missing record stops this longer submission on the affected page.

Keep the exact header. Ignore empty lines. Reject an unreadable file or one exceeding
16 MiB or 50,000 lines after the header before any write. Read in 64 KiB slices and keep
only bounded parsed runs, identities and omission details. Enforce the producer's 1,024
character record limit, valid UTF-8, five fields, routable target, version 4 or 7 origin,
positive interval through 31 days and elapsed seconds rounded down. Skip malformed lines.
Keep the first of identical runs and withhold conflicting uses of an origin. See
[why a time match is insufficient](../../research/product-visits/runreview.md).

Resolve at most six exact titles per page. For a longer list, choose a catalogue title to
check its exact ID across the file. Leave missing titles unavailable. Each confirmed
page or title sends one request at a time using the original origin as the
Web command key. Read back each acknowledgement by record ID. Count a match only for the same
target, process interval, duration and roles. A different or removed record stays untouched.
A refusal or uncertain response stops the batch. Retry an uncertain row with the original
body. Confirm remaining rows separately.

Choose **Compare session** on an acknowledged line to [follow a moved record](../../research/product-visits/runcompare.md)
by its private record ID. Each opening reads that record again for the same signed-in
session. Compare the submitted target, roles, UTC interval and duration with the facts
visible now. A missing record, an unavailable subject and a failed read mean different
things. Closing returns to your choices. Comparison leaves the import result and any
retry unchanged. A line without an acknowledged ID has no comparison.

Use **Timeline** during review to inspect the exact title, up to 20 records at a time.
An overlapping interval points to the first matching file line. Time alone never merges two runs.
The preview also shows the first page of platform totals separately. A lifetime Steam total can
cover the same sessions. Never add it to the recorded run durations.
Close the preview to return to the checked rows or confirmation. For editing, open the
full title timeline in a separate tab. Reopen the preview for current details. **Reload timeline**
only repeats a read, including when the surrounding timeline is marked stale after a save.
[Inspecting a correction](../../research/product-visits/runinspect.md) cannot confirm an
uncertain save or change the file. Wait for an active save before leaving. Keep working
to retain local choices and the original retry, or deliberately discard them. Saved
records remain private. The review lives only in the current page and session.
Reopening the file starts a fresh review. No selection is saved in browser storage.

## Measurements and lifecycle

A bounded UTC calendar range reads at most 366 daily buckets per measurement. Days group by reported
date or UTC interval start. A record also contributes to an independent all-time bucket. Each write changes
at most 32 timeline keys and 64 aggregate keys for one revision. A correction removes the previous contributions
and adds the new ones in the same transaction. Erasure pages keyset-seek original records and provider
observations by owner. Record deletion removes timeline rows and decrements associated aggregate buckets.

Owner withdrawal retains the original entry or provider total and registers
one private [Trash ticket](lifecycle.md). Clearing it or reaching its 30-day
deadline ends owner access and leaves the source intact. Restoring a record
rechecks current Subject and linked progress access and updates derived timeline
and aggregate rows exactly once. Launcher run identities stay reserved across
withdrawal. A matching live provider total prevents restoring the older total.
Terminal cleanup visits all states by owner.

## API

Every operation requires the acting account and its `footprint:read` or `footprint:write` scope. Footprint
writes use a structured `Idempotency-Key` header. Reads and failures are private and uncacheable.

| Operation | Method and path |
| --- | --- |
| Read timeline or create a record | `GET` or `POST /v1/footprints` |
| Read or correct a record | `GET` or `PUT /v1/footprints/{id}` |
| Remove a record at its current revision | `POST /v1/footprints/{id}:retire` |
| Read recorded duration | `GET /v1/footprintTotals` |
| Read or save provider totals | `GET` or `PUT /v1/footprintProviderTotals` |
| Remove the reviewed provider total | `DELETE /v1/footprintProviderTotals/{id}?observedAt={instant}` |
| Preview one Steam app's lifetime duration | `POST /v1/footprintSteamPreview` |

The timeline and recorded totals accept `targetId`, `deviceId`, `softwareId`, `platformId` and
`progressSessionId` as exact filters on one entry. The timeline also accepts the inclusive `from` and exclusive
`before` UTC instants. Totals accept an inclusive `fromDay` and exclusive `beforeDay` UTC calendar range.
The timeline and provider totals each return up to twenty records per page.

Provider imports only replace a live observation with a strictly later one. Delete and import undo
must pass the exact returned observation time for each row, including it in the command identity.
A missing or superseded observation returns 409. Refresh and compare before confirming a new removal.
Restoring a retired observation remains conditional on its source slot being unoccupied.
