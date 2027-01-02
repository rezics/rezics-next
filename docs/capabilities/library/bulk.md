# Library bulk selection and actions

An owner can choose loaded rows or ask the service to capture every match in a filtered
[Collection](collections.md). Confirming a review acts on that exact set. A later page or a change
to the filter cannot add more targets.

## Loaded shelf removal

The shelf always supplies `selection.expectedEntriesDigest` for explicit removal. Hash the UTF-8 JSON
array of ordered `[subjectId, revision, incarnationId]` tuples with SHA-256, using lowercase hex.
The manifest transaction compares the same projection of the resolved live rows before writing.
A missing row, replacement, edit, redirect or collapsed selection requires a fresh review (409).
The digest adds a fixed 64 hex digits and one field to the request and one linear pass over the
already selected targets, with no extra admission reads. After a conflict only, Web samples up to
the first eight original targets in two groups of four owner-authorized BASIC reads. It marks
replaced, revised or unavailable rows by original title and position. A failed read supplies no
diagnosis. This sample never updates or confirms a selection. Native execution still checks each
captured version.
An ID-only client requesting a new native selection can review current records at preview time.
Filtered removal captures the native query population independently.

## Owner journey

Choose one readable source Collection, any supported filter and the intended action. Preview freezes
the source, viewer authority, filter, order and full population in the durable bulk manifest. Review
the complete target count and effects before confirming. The existing action writers apply only
those identities. They never rerun the filter.

| Action | What the review binds |
| --- | --- |
| Change status | Existing personal entries only. Offer the current release’s Type-specific roles across all pages. Disambiguate similar labels and retain the exact state ID. |
| Add missing Subjects | Freeze the canonical Subjects in first-selection order before choosing a writable curated destination. Keep the chosen destination ID and its approved visibility across later refreshes. |
| Remove occurrences | Explicit selection keeps the loaded member IDs in first-selection order. A filtered review keeps every matching occurrence independently, including repeated Subjects in native order. |
| Remove personal entries | A whole-filtered removal needs separate acknowledgement and confirmation of the native target count. An ignored or unsupported filter blocks review until corrected. Keep Collection placements, Copies, progress and purchases intact. |

The private controls require signed-in authority. Visitors retain access to permitted
[exports](portability.md#collection-exports). A different destination, action, status or predicate
needs a new review. Preserve the exact preview and confirmation keys when retrying.

Changing the organizer selection closes its unconfirmed occurrence review. A delayed preview for
the old selection cannot authorize removal. If a preview or confirmation reply is missing, show
the original selection and keep its exact retry. Confirmed operations keep their own results.

### Destination visibility

A Collection add or removal records `destinationVisibility` from the destination at preview.
A public query source and a private destination can coexist. Review each independently.
The operation keeps the observed destination audience across confirmation, status reads and replay.
The worker compares it with the locked list before each membership change. A different visibility
records `conflict` with reason `revision_mismatch` for that target and leaves membership unchanged.
An unrelated title edit or an earlier effect in this operation can advance the parent revision safely.

Changes committed before an audience change stay committed. Publishing the Collection later can
expose its existing placements. Changing the audience back cannot reopen a terminal outcome.

### Capture a whole filter

The native selection is `{kind:"query", sourceId, filter?, sort?}`. Filtered selections always use
canonical Members `id` order. The native reader normalizes an omitted sort before the first page.
Web sends and verifies `id` on every page. Read the source descriptor before and after capture.
Bind Collection ID, revision, membership kind and visibility. Bind the digest to the canonical
filter and order, viewer account, client, authentication epoch, scopes, exposure, action target
and selected population. Include each occurrence before deduplicating canonical Subjects.

Exhaust the source before sealing. A changed source during capture refuses the review. Only a
stable exhausted source can yield a zero-target preview. The response supplies the captured
operands and counts. Paging the review changes only the displayed rows.

Members preparation belongs to the installed Library source. A pending preparation returns `202 {preparing:true}`.
Continue the same preview body and idempotency key so the durable source checkpoint can advance.
The [Web reader](../../../apps/web/src/library/bulk-operation-recovery.md#following-an-operation) and owner walkthrough
bound preparation and follow accepted work automatically. Confirmation stays separate. No partial
bulk manifest is sealed, and missing source authority returns `503 dependency_unavailable`. Once sealed, compare each captured
revision or occurrence identity at execution. Record a changed target as a conflict and continue
with the others.

## Bounded work

Requests are at most 64 KiB. Query capture makes at most 100 Members reads of at most 100 raw rows each.
The ceiling is 10,000 raw candidates, 1,000 distinct Subjects and 1,000 persisted effects. Occurrence removal also
expands the selected Subjects to the complete matching occurrence set before sealing and refuses above the effect
limit. A larger selection requires narrower criteria.

For status and personal removal, resolve at most 1,000 Subjects and capture at most 1,000 owner
entry rows. Add also checks the destination and captures the owner entry counter and rows.
Occurrence removal uses one indexed destination query with `LIMIT 1001` and up to ten 100-Subject
readability batches. Retain each member ID, revision, transaction and added time.

The inclusive cost is the sum of both descriptor reads, every existing Members page's reservation, preparation,
filter compilation, query/native read, currentness and disclosure work, duplicate/rejected/empty/lookahead rows,
occurrence expansion, manifest persistence, and failure/rollback paths. Each Members page keeps its installed native
allowance. Multiplying it by the maximum number of pages gives only a static ceiling. The prepared Library
command retains its existing attempt deadline and transaction rollback.

Confirmation changes the operation root and emits the existing Core outbox event. The default Library WorkModule
receives that event. Each workflow step reads at most 100 pending target rows, and a segment registers at most ten
steps. Count each target's existing native authorization, CAS, command receipt, exact replay, remote reconciliation,
acknowledgement, retry and rollback work. Current authorization and native target comparison govern every effect.

On the same home, include operation and target locks, a terminal transition, a receipt and a bounded
remaining-target check. For a remote Collection add, the destination writes the command and original
receipt. A source checkpoint rereads that exact receipt, locks the operation and target, records the
result and checks completion. Replay the same target key and operands after response loss. An unknown
receipt remains unresolved. After cancellation, check each reached remote receipt before closing
pending rows. Keep committed effects, and charge unchanged, refused and failed outcomes too.

The [native bulk contract](../../../services/kernel/src/library/bulk-contract.md) sets execution expiry
at 24 hours and result retention at 48 hours. Physical cleanup removes up to 100 manifest rows and
one root per command. Accounts owns terminal erasure.

## Installed receivers

The [personal agent tools](../../../packages/client/src/agent/library-operations.ts) use the same
preview, confirmation, status, outcomes and cancellation routes through MCP and CLI. Follow the
[owner walkthrough](../../../apps/web/public/agents/skills/rezics-collections/SKILL.md#review-and-execute-a-bulk-change)
for confirmation and recovery. A normal review reads the operation and one outcome page per call.

A [named connection](../../../examples/agents/personal.md) can inspect an existing operation.
The reader needs Library and Collection reads and current access to its source and destination.
A private Everything selection, a presence filter or a session filter also needs progress reads.
If the original private conditions cannot be established, return to the owner session.
Open a [status proposal](../../products/platform/agent-handoff.md#suggest-a-shelf-status)
in My Library to edit the selection and confirm it there. Running bulk writes through a host
requires a separately authorized account client.

For exact reselection, exclusions or an explicit retry of terminal failures, the
[replacement preview](../../../packages/client/src/agent/library-operation-manifest.ts) reads the
original operation, up to 50 unfiltered 20-row outcome pages and the operation again. It requires all
ordinals, distinct target identities and unchanged phase and counts. An interrupted read discards the
partial walk. A complete read allows one destination lookup where applicable and one new native preview
with the retained exact IDs, subject to the same admission bounds. Each preview needs its own approval.
The agent checks the approved visibility against both the operation and the live destination before
dispatch. A missing guard or an older parent revision blocks dispatch. When an operation's audience
differs from the current list, recovery returns `review:null` and `destinationChanged:true`.
Use `library_operation_repreview` with `selection:{"keepTargets":true}` to review the original
Subject or occurrence IDs under the new audience without rerunning the source filter.

[Entry audiences](visibility.md#defaults-and-later-edits) survive status changes and restoration.
Bulk results identify entries without disclosing each audience. The personal agent flags nonempty
status and entry removal reviews with `mayAffectPublicEntries` and requires publish access to
confirm them or restore an entry. Both kinds of removal additionally require discard access.

The native ABI is `POST /v1/libraryOperations` for preview, `POST /v1/libraryOperations/:operationId:confirm` for
explicit confirmation, and the existing status/outcomes/cancel routes for recovery. The confirmation command carries
the operation identity and its own idempotency key. The default caller is `libraryWorkModule`, which registers
`library.collectionBulk` and consumes the Core confirmation outbox event. The native operation scenarios in
`services/kernel/test/library/collection-bulk-operation.test.ts` cover filtered capture, replay, source drift,
outcomes, cancellation and receipt recovery. `services/kernel/test/library/collection-bulk-capture.test.ts` pins
full continuation capture and the 100-page/10,000-row bounds.

Web recovery at `/library/operations/$id` owns the result window and cancellation. Phone and desktop
share the same header, operation ID and counts. A phone can request
`GET /v1/libraryOperations/{id}/outcomes?limit=10` and keep `next`. Other layouts can group by
`state=applied` or `state=conflict`. Keep each decimal ordinal, Subject or member ID, state and
reason. Use the shared empty state for admitted empty receipt and Undo pages.

An admitted whole-filter review opens its first outcome page once when the preview is ready,
including after preparation or explicit recovery. A later page is a separate navigation choice.
A failed read keeps the original preview and retries only the missing page.
Inline add recovery reads one outcome page at a time. A confirmation uses the preview’s captured
sender, credentials and headers with its own key. Uncertain retries keep the entire command.
For tracked state changes, retain unattempted targets with their selected state, revision, incarnation
and key for explicit per-entry recovery. An unknown replay refusal keeps the original intent.
Retire late display results after a change of address, viewer, admission or locale.

A reopened removal offers one explicit restore at a time. A separate POST rechecks the exact target
and seals the original credential before the ordinary restore. Only terminal evidence on an applied
removal can supply the native deletion ID, revision and deadline. Reopening results cannot renew
that deadline. The [native outcome contract](../../../services/kernel/src/library/bulk-contract.md#reopened-removal-results)
defines the private result fields and required checks.

The existing route cases cover exact retries and response retirement. Native growth at 64, 512
and 4,096, authority, PoolAccess ABA, browser review and release evidence remain part of
[Library acceptance](lifecycle.md#acceptance-and-cost-evidence).
