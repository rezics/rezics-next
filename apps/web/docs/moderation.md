# Reporting, notifications and decisions

The [moderation interface](../src/moderation/README.md) owns workbench scope and case recovery.
The [Inbox](../src/inbox/README.md) owns delivery and navigation. Use the receipt, selected target
and current viewer to decide what a page may disclose.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Report verification

Set the `TURNSTILE_SITE_KEY` text binding to the public Turnstile site key for the site's hostname.
Thread and post reports work for signed-in and anonymous readers. The explicit Turnstile script loads once per
page, only after a report dialog opens; every report includes a one-use proof and a UUIDv4 idempotency key.
In development only, `TURNSTILE_SCRIPT_URL` can point to a locally served test script; production always uses
Cloudflare's Turnstile script.

## Report

Opening a Thread or Post report starts one [private rule lookup](../src/report/rule-options.ts) for that
dialog and viewer. A known Realm needs one presentation GET. A card with only a Thread ID needs one extra
Thread GET. A Post without either also needs one Post GET to identify its Thread. Each lookup, including an
explicit retry, costs at most 3 K and 1 D with a fresh credential. Known Global items and fixed-reason entries
skip the lookup. No card loads choices while rendering a list.

The dialog offers **Breaks a community rule** when the adopted Text has
[selectable sections](../../../packages/document/src/realm-rules.ts). The choice carries the adopted Post,
revision and heading ID. General reasons remain usable when the presentation cannot be read. A refusal of
the selected rule reloads the choices and requires another selection and proof, preserving the note. After an
uncertain result the retry keeps the original reference and command key and changes only the proof.

The report action reads the session credential and sends one `POST /v1/reports` with the target, reported
revision if available, reason, optional rule reference and evidence, proof and stable `Idempotency-Key`.
[Kernel validates the reference](../../../services/kernel/src/content/reports-contract.md) against the target.
Submission costs at most 1 K and 1 D with a fresh credential and no R/A. Token refresh has its own bound.
Evidence is capped at 4096 characters. [Report cost tests](../tests/report-cost.test.ts) cover both lookups
and submission as the number of stored reports and sessions grows.

## Report receipt (`/moderation/reports/<id>`)

The existing report notice destination, `/moderation/reports/<id>`, is a private receipt. Its shared
`ReporterStatusPage`/`ReporterStatusView` presents the owner's reason and evidence separately, explains the native
pending, actioned, dismissed or withdrawn disposition, and shows Submitted/Reviewed times without inventing a review date.
Actioned is the report disposition and survives an appeal. The [receipt and withdrawal confirmation](../src/moderation/README.md#reporter-reading-hierarchy)
identify the reported item and report separately. Availability never authorizes a target read or a guessed
link. Unavailable targets retain the reporter's own submission. Expand the references to copy them together
with any submitted revision. The receipt links back to My reports.
The private, uncached report GET conceals unrelated and missing reports alike and allows retry after a dependency
failure. A [cited community rule](../src/moderation/README.md#cited-community-rules) has its own disclosure.
`Patterns/Reporter status` documents its states and interactions; `Pages/Reporter status` uses the real route and
shared shell. The same IDs use phone390/desktop1280 and locale/theme globals for visual review.

## Notifications inbox (`/inbox`)

- **Touches:** One private notification page read, one optional batched public identity read for its distinct actors, then at most one existing post, decision or report read per distinct target; the navigation badge reads the capped count after hydration.
- **Bound:** A page contains at most 20 notices (`INBOX_PAGE_SIZE`) and at most 22 page kernel reads (`INBOX_PAGE_KERNEL_READ_CEILING = 2 + INBOX_PAGE_SIZE`): one private list read, one batched actor identity read and at most one target read per notice. The navigation badge adds one capped count read inside its 60-second stale time. Opening marks the newest notice once; a failed mark offers explicit retry. Dependency or malformed count/list unread data stays unavailable and never becomes zero, read, or a successful empty Inbox.
- **Refresh:** From a successfully loaded continuation page, refresh retires older pages and reads the native first page. It does not mark anything seen or change an uncertain mark-seen target or idempotency key.
- **Continuation:** An explicit successful continuation focuses the existing Inbox heading and announces its result; sparse pages offer Next, pending activation is guarded, and failure retains the same focused control as the exact retry. Background updates and retired viewers never trigger the handoff.
- **Growth check:** `tests/notifications-inbox.test.ts` checks pages of 5 and 20 notices naming three repeated posts and limits reads to the list, distinct targets and count. The native notification acceptance measures the served inbox at 1, 8 and 64 unrelated boards with its selected page fixed.
- **Visual check:** Inbox stories cover empty, mixed, hidden targets, preparing, closed, unavailable and more-than-99 unread states. Review the reference state in all eight launch locales at 390 and 1280 in light theme and in English and Japanese at both widths in dark theme; review each other state in English and Simplified Chinese at both widths and themes.

## Moderation decision (`/moderation/decisions/<id>`)

The route uses the existing `DecisionPageView` inside AppShell's single main. The same view supplies the reusable
Pattern and Pages stories. The latest recorded outcome leads the page; the original takedown reason/date and the
independently read current content availability have separate sections. A reversed appeal never implies a readable
target. Unknown, withheld, erased, removed or mismatched targets expose no preview, target identifier or link. Only
the authorized native decision's own reference is displayed. Available post text uses the shared document reader.

The deadline is the native DTO's inclusive 183-day deadline. The local clock and any readable author identity only
control the form hint; an unavailable target cannot establish authorship. Native commands recheck current author,
deadline and single-appeal admission. Pending and resolved states come only from a native decision read, including
independent reviewer statements and resolution times. A successful write without a visible appeal remains uncertain.

Current denial, known conflict and uncertain confirmation have distinct messages. Drafts survive each failure.
Only uncertainty offers an explicit retry with the identical statement and command UUID. Denials and conflicts
require a fresh read before another attempt. Every write attempt hides the previous target link until an explicit
current-state refresh; a failed refresh keeps content hidden. Late responses from an old page are ignored.

- **Touches:** The page reads its private decision, one post/thread and the private decision again for final disclosure.
  An appeal sends one command and, after success or conflict, at most one decision read. Refresh repeats the page read.
- **Bound:** At most three native reads per page/refresh, no history or target fallback. Each submit/retry sends one
  command and at most one exact decision read, using the existing native command authorization and quoted key.
- **Acceptance:** `tests/moderation-decision.test.ts` retains the original cases and adds the named receipt/appeal
  outcome, unavailable-byte/final-denial race and denial/conflict/uncertain-confirmation cases.

Review the same IDs with the existing phone390/desktop1280 and light/dark globals:

- `pages-community-moderation-decision--open`, `--pending`, `--reversed-unavailable`, `--upheld`, `--available`,
  `--expired`, `--native-denied`, `--conflict`, `--uncertain-retry`
- `patterns-moderation-decision--open`, `--pending`, `--reversed-unavailable`, `--upheld`, `--available`,
  `--expired`, `--native-denied`, `--conflict`, `--uncertain-retry`

Pages compose the served `DecisionPageView` in the actual AppShell; Patterns use that same component without the
shell. Focused plays cover the single main, current outcome, hidden target, confirmed pending receipt, retained draft,
terminal refusal and exact lost-response retry. Constructed native DTO fixtures establish presentation only. Review at
390 and 1280 pixels in light and dark. English messages use the configured base-locale fallback pending localization review.

## Appeal retry and reviewer confirmation

The decision form, report actions and independent appeal resolution keep one browser command UUID for an unchanged
intent across uncertain responses. Server functions validate and forward that UUID as the existing quoted
`Idempotency-Key`; each attempt still uses the current session and native command authorization. Editing a statement
or changing the action or target starts a new intent. Draft text survives failures and the author retains the existing
success/conflict decision reread, inclusive 183-day deadline and single-appeal rules.

An independent reviewer sees the confirmed upheld/reversed result and statement in the queue row until navigation;
the page does not immediately reload the pending-only queue. Denied, unknown and conflicting commands never display
confirmation. This uses existing command responses and queue DTOs, without additional queue or per-card reads.
`Patterns/Appeal Resolution` documents pending, uncertain-response retry, confirmed outcomes, current-authority refusal,
conflict and read-only states, with shared locale/theme/viewport globals and the same component used by the page.

## Publication moderation

The moderation Workbench opens current report, appeal and history windows for an admitted publication place.
A selected case opens its exact evidence in the Workbench case reader. The moderation owner documents
[queue scope and case admission](../src/moderation/README.md).

## Catalogue moderation reports (`/moderation/catalogue`)

The shell shows signed-in readers a link to this route; native Global authority admits every queue read and command, and denied reads reveal no report evidence.

Use one private catalogue queue at `/moderation/catalogue`; `/moderation/reports/<id>` remains the
reporter's own receipt. This is the consumer of Content's Subject-report contract, not another native producer.
The existing native Subject-report owner supplies `subject_report.list` and `catalogue_report.list`; the
interface follows that delivery. Catalogue inspection requires `moderation:read_reports` on the Global Context.
Use newest-first native keyset pages of at most 50 reports, without board traversal or browser refill.
Opening a Workbench catalogue case passes its exact report ID to this route. The route admits a single Subject
report through the current native moderator inspection and keeps the captured Workbench visit in browser history.
Keep submitted evidence separate from currently readable Subject content. Reuse native dismissal and Semantic's
existing Subject visibility/takedown operations; never offer a Content appeal for a catalogue sanction.
An admitted pending report can be dismissed even when its Subject is unavailable to the ordinary reader.
Dismissal uses the exact selected report ID and repeats Global `moderation:takedown` checks at the native command.
An actioned report stays actioned after restoration. Private-reader retirement clears evidence and action drafts
on viewer or credential replacement; uncertain writes retain their original intent and idempotency key for
explicit recovery. A denied queue stays concealed and a dependency failure offers explicit retry.
