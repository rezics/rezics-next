# Workbench loaded-report dismissal

A moderator on one selected board's submitted-reports page can dismiss at most twenty pending reports that are
actually loaded for the current reader and queue read generation. Selection is page-local: it never includes later
cursors, appeals, resolved cases, decision history or Global catalogue reports.

## Bound and exclusions

The controller keeps the first twenty reports in native order. Only pending reports with unambiguous IDs are
selectable. An ineligible row retains its position so the result numbers match the list. The confirmation shows
the publication place and the selected IDs in execution order, even when the reviewer selected them out of order.

Individually labelled row checkboxes, select-loaded, clear, a selected count, review, cancel and confirm compose the
existing `createReportsBulkAction` and `ReportsBulkControls`. Show clear and review only with a selection.
Keyboard clear returns focus to select-loaded. Each command requires current authorization.

## Native dismissal and recovery

Confirm starts only the reviewed selection and runs the existing sequential per-report `POST /v1/reports/{id}:dismiss`
wrapper with current session and CSRF admission. Acknowledged successes remain acknowledged if a later report
conflicts, is denied, or has unknown delivery. The UI distinguishes unattempted, pending, dismissed, uncertain and
the actual native failure states. There is no batch endpoint, grant, queue engine or atomic rollback.

Retry sends only the original uncertain command with its immutable sender, credentials, key and operands. It never
starts remaining unattempted reports. Pending and uncertain commands block a queue refresh.

After a confirmed dismissal, conflict or missing report, check the same queue once all attempted commands
have a definite outcome. This includes a conflict on the first report. Keep other first refusals explicit.
When the server requests a wait, keep the result and leave the read to the moderator, even after a prior dismissal.
Release the completed selection before the read. Verify the original reader and queue address before dispatch
and on return. Keep only previous row positions and public outcomes above the new queue. Its own rows,
continuation and selection start from the fresh response. A failed read keeps the outcomes and repeats only
the read on request. A different reader hides the results. No check submits an unattempted command.

## Retirement and departure

A session, board, queue, page or reader replacement retires rows, selection, pending delivery and command authority.
A late response from a previous generation cannot publish results or continue the batch. Private report evidence and
selection never enter URLs, public metadata, diagnostics or persistent browser storage.

Case links, queue changes and page departure use `reportReviewNavigationContext` and the existing authoring-departure
boundary so retry authority is not silently discarded. Keyboard focus follows the delivered bulk controls through
selection, review, cancellation, uncertain retry and a fresh reading.

## Remaining binding

Dismissal reuses the installed report action wrapper. Content owns authorization, conflict and delivery. There is no
native bulk-dismiss method; Web does not invent one.
