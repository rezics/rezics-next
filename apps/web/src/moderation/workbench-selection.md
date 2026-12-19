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

After a confirmed dismissal, the completed batch requests a fresh queue once all attempted commands have a
definite outcome. If the first command fails definitively, the reviewer can request that read from the results.
Both paths release the completed selection before the queue checks for unfinished work. If the read fails while
the visit is still current, each row's outcome stays visible, including refusals and unattempted rows. Refreshing
again repeats only the read.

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
