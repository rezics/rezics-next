# Library operation recovery

The standalone operation address reads the native captured action, counts, phase, original execution and results
deadlines, and at most twenty native outcomes at a time. Automatic observations use the same operation and current
native cursor. GET never previews, confirms, cancels or schedules personal effects. Missing, forbidden, invalid and
expired results remain distinct from a successful empty result page. A native expired phase remains visible with
its original deadlines while results are still readable.

Both views identify the native operation, action and selection. Only the captured query source or the
Collection whose occurrences were removed supplies a source list link. An add destination is never an
inferred source. The link opens the current Collection without replaying a historical filter or command.
Return links follow the existing pending command guard. A requested cancellation can still have pending
work. A failed page read labels the retained results and keeps page retry separate from command retry.

## Following an operation

A filtered Collection preview may continue only when the native response is exactly a preparing receipt at HTTP 202.
Use the captured key, viewer, predicate, destination, credential and headers. Permit six more calls, at least one
second apart, backing off to fifteen seconds and honoring a longer Retry-After. An unacknowledged preview,
confirmation, cancellation or restore never repeats on a timer. The add preview presents its first admitted page
of matching items and preserves the destination audience before confirmation.

After confirmation, read the current outcome page even for an immediately finished operation. While the operation
is queued, discovering, expanding, applying or reconciling, follow it for up to twelve reads including the first.
Wait at least a second between reads, increasing to fifteen seconds. A terminal reply stops observation.
The report and Undo readers follow the same active phases. Cancel acceptance also refreshes the report page.
A read of the original operation after a lost response cannot acknowledge or replace an uncertain write.
Keep the same command for deliberate retry.

Explicit Shelf selections read just the totals during active work. At completion, read the captured targets in
pages of twenty, bounded by the native explicit selection limit. A changed or removed entry is a reason to observe
the same Shelf page once. Keep command results visible even if their entries move beyond this page. A rejected
removal preview also reads the current Shelf before the reader chooses a new preview. Observe no more than
the admitted page and its ordinary cursor recovery. Neither a conflict nor a read grants another confirmation.

Pause while hidden or offline and while the Collection disclosure is closed. Pause updates stops further checks
without cancelling native work. Resume allows another bounded series. Never advance the results cursor to
follow progress. A failed read stops automatic work and preserves the requested cursor for recovery.
Receipt, source, destination, address and session guards apply on every request. A new action or lost
admission retires prior callbacks.

## Collection audience

Both Collection actions require the original Collection ID and `destinationVisibility` on the stored operation.
The report labels this as the audience at preview. The query's source exposure and the current Collection page
can differ. Recovery needs no additional Collection lookup. Personal status and entry operations remain independent
of Collection visibility.

Before confirming, compare the preview with the [chosen destination](collections/editor/collection-placement-journey.md#bulk-selection).
After dispatch, a different or missing destination on an acknowledgement leaves the original command uncertain.
A retry uses that command's original operation ID, key and authority. A mismatched refresh leaves the previous
report visible and offers the same page retry. Never apply its rows to the editor or offer a restore from that
response. The [native audience check](../../../../services/kernel/src/library/bulk-contract.md#destination-audience)
owns changes after preview and reports conflicts per occurrence or Subject.

## Results and cancellation

The status filter counts only the currently admitted rows, keeping native states such as denied and failed
distinct. It survives a failed read and same-page observations while the selected state still applies. Moving to another page or owner resets it. An empty page can
still have a next cursor. Operation totals remain independent of the visible rows. A missing component of
a grouped total leaves that total unknown. The first issue shortcut focuses the first conflict, denial or
failure in native order. Filtering, clearing and moving focus never load a page or issue a command.

The operation and Undo addresses both require `library_operation.get` and `library_operation.outcomes`
alongside `personal_library`. Only `library_operation.cancel` admits cancellation or its retry. Losing that
permission preserves readable results. An already sent cancellation stays uncertain until it can be recovered.

Cancellation captures a separate request key, exact operation, original viewer, CSRF token and sender. An uncertain
result permits only explicit retry of that captured command. The server prepares a fresh request, matches the
original viewer and CSRF, and sends complete native authorization and idempotency headers. Native admission owns
all effects. Cancellation preserves already committed target counts and outcomes. Navigation, viewer replacement,
locale retirement and observed exposure retirement reject late disclosure. Observation stays in the mounted reader.

The authorized outcomes carry no title. Show the one-based native position across filters and pages,
with the localized outcome and known reason. Expanding a row reveals its exact zero-based ordinal,
resource family and ID, member ID when present and verbatim outcome and reason codes. Keep these details available
before Undo. Known shelf states use the shelf labels. Preserve an unknown requested status as supplied.

An occurrence removal keeps the work and original position beside its outcome. The restore deadline stays
visible when an applied result has a receipt. Expanding a result distinguishes the exact Collection member,
Subject and removal receipt with separate copy actions. Two occurrences of the same work can have different
receipts. A retained attempt on another page keeps its original ordinal and Subject together in details.

The separate `/:locale/library/operations/:id/undo`
address consumes the authorized native deletion evidence through `bulkOperationUndoHref`; this reader never
restores entries or infers receipts from applied outcomes.

Decision: the mounted recovery route replaces one native page (at most 20 rows). It retains eight admitted
predecessor coordinates, the current coordinate and one staged/failed target, each opaque cursor at most 4,096
characters. History contains no outcomes, operation snapshots or commands. Numbered destinations reread a
retained coordinate or follow the one native continuation. Page one omits the cursor. The
[shared navigation](../../../../docs/design/lists.md) offers a manual jump only within the reachable range.
Success, including empty success, commits movement and drops the former forward branch. Retry repeats the
failed target. Refresh uses the accepted coordinate.
Changed counts never identify a new snapshot. Native invalid-cursor retirement starts a fresh cursorless path.

Initial and First reads cost one operation GET plus one bounded outcomes GET. Later movement and page Retry cost
one outcomes GET. A progress check costs one operation GET plus one outcomes GET at the current coordinate, so
native progress and changed statuses become visible. Invalid later cursors add one fresh first-read pair. No total
count causes further reads. Transient read failure preserves the separate uncertain cancellation capture.
Navigation retires with the actual private origin, including address, reader, exposure, CSRF and locale replacement.
Keyboard navigation reuses the existing focus owner for one admitted heading handoff.

The [native bulk contract](../../../../services/kernel/src/library/bulk-contract.md) owns effects, operation-bound
cursor invalidation, outcome facts and deletion evidence; applied outcomes alone never authorize Undo.

## Undo evidence windows

The mounted Undo reader keeps eight predecessor opaque coordinates, the accepted current coordinate and one
staged target, each cursor at most 4096 characters. History stores coordinates only. Native evidence is one replacing
page of at most twenty outcomes. Numbered destinations use the same bounded coordinates as the report.
Refresh rereads the accepted coordinate. Successful empty pages commit movement, including terminal pages.
Failed movement retains its exact target for deliberate Retry. Selecting page one recovers from a retired cursor
with a fresh admitted path. Movement commits only while its
original private admission remains current. Address, locale, mounted reader and private authority replacement retire
coordinates and failed targets through the existing origin; display rerenders retain them.

Render captured restore attempts separately from current
native evidence, preserving uncertain Retry and completed results when a row leaves the page. Native target results,
deletion-receipt observation and restore-command outcomes remain distinct headings. No navigation creates,
replaces or settles a restore command. Preparation and sending block movement. Refresh never follows an acknowledged
restore automatically. Revisited targets use current authorized deletion evidence and the existing exact preparation;
expired evidence retains its expired meaning. Applied outcomes and counts alone never authorize Undo.

An authorized removal report links to its Undo reader. That link sends no restore. The last admitted window
stays visible during movement and transient read failure, with new restore preparation disabled until a successful
read. A denied or expired read clears native evidence. Independently captured attempts retain their own
authority and retry lifetime.

Lead each row with its authorized title when available, its native position and the latest restore result.
Count only confirmed restores on this page during the mounted visit. Show how many new requests the reader can
make only after a successful read with restore access and a credential. Starting an Undo here requires both
readable results (`resultsExpireAt`) and a live item receipt (`restoreUntil`). Show the earlier cutoff beside
the action. At that instant remove the action and update the count on the retained page, even when idle.
Check both dates before preparation and again before the first send. The operation's execution deadline
does not affect Undo. Keep the exact item deadline on the command and in the original removal history.
A missing receipt cannot authorize a restore. A failed preparation asks for a fresh read when still in time.
An uncertain command remains retryable after results expire. Retrying never extends its deadline.

The single-entry document can lack a title and deadline. After an expired or stale reply, offer the current
Library and preserve a distinct validated return address. A removal conflict can supply the current entry
without confirming a restore.

The unconfirmed restore shortcut focuses the first uncertain attempt by its native ordinal, including
attempts outside the current results page. It performs no navigation, read, preparation or submission.
Only the original attempt form can retry that restore. The report counts describe the original operation
and stay separate from the result of each restore.

Each read activation performs one operation GET and one native outcomes GET with limit twenty, without prefetch,
refill or hydration. Deliberate preparation uses the existing session authorization, one exposure GET and the same
bounded operation/outcomes read; it seals credentials and creates one request key. Restore retains existing session/credential authorization and one native restore POST (an occupied result may
reread that Entry once; successful/occupied results retain the action’s existing presentation naming reads). Exact uncertain Retry repeats that original command, sender,
headers and credential, without another preparation. There is no browser persistence or additional receipt ledger.
The [native reader](bulk-operation-recovery-native.ts), [deletion evidence decoder](bulk-operation-undo-evidence.ts)
and [Undo preparation](bulk-operation-undo-native.ts) retain their independent authorization and deadline contracts.
