# Reporter status

## From a Post

Open **Report this version** in the `pages-community-report-entry` stories. **Community Rules** has two
identical headings. Select the second by its description and check that the receipt refers to the reported
revision. **Rules Changed Before Submit** replaces the adopted version on the first submission. The stale
selection clears, the note remains and the reader can confirm another rule. **Rules Unavailable** keeps the
five general reasons and an independent retry available. These stories use a local challenge and transport.

## Private receipt

The private report route reuses `ReporterStatusPage` and `ReporterStatusView`. The receipt leads with an explained
pending, actioned, withdrawn or dismissed disposition and a Submitted/Reviewed timeline using the native timestamps. Submitted
reason and evidence have separate readable sections. Pending means a null native outcome. Actioned stays actioned
after an appeal. Available and unavailable are current annotations; neither creates a target link or another read.
The unavailable item retains the reporter's evidence. Missing evidence is stated explicitly. The target ID and
report ID are separately copyable above the submission. Expand the references to copy the group including
any submitted revision or see the fallback if clipboard access fails.
A direct receipt links to My reports with the admitted selection. History entry preserves its return coordinates.
The receipt supplies no authorized target destination. History links available targets independently and keeps
references for selected rows, revisions and items without a reader link. Submission evidence stays on the receipt.
The page performs one exact report GET with the current viewer credential, with private no-store responses.
Compare Cited Rule and Unavailable Rule. The [cited rule](../../../moderation/README.md#cited-community-rules)
can remain readable after the Post disappears, or become unavailable while the reported Post remains visible.
The second of two identical headings should show the store policy in both the receipt and Case Inspection.
A missing or unrelated report uses the same concealed unknown/not-visible state. Service failures use retry without submitting another report.

Follow Report from a Post through Lost Response. Close and reopen recovery, verify again and retry.
Match the receipt in Reporter History → Similar Reports. Both posts are unavailable with the same timestamps
and reason. Open the matching receipt and return to the focused report.
The report remains actioned independently of later appeals or availability.

In [Reporter History](./reporter-history.stories.tsx) open **Two spam reports in the same minute**
(`pages-moderation-reporter-history--same-minute-reports`). Both submissions lack evidence. Compare Mira and
Ren in turn. The full account and report IDs differ only in the middle of each pair. Open Withdraw report and
compare the current handle and both IDs with the receipt. Press Escape or choose Keep report. Refresh Ren's
receipt to lose the public handle and keep both IDs. Return to history to see the unavailable row without
its account identity or link. Confirming a withdrawal in this fixture changes only the selected report.

Start in My reports. Compare a pending discussion and a dismissed post in that discussion. Opening the post receipt
changes its target availability. The submitted rule is still readable. Returning to the same row removes the
original post link.

The receipt separates the ordered UTC timeline from the submitted evidence, current availability and reference
disclosure. The `FullEvidence` pattern keeps a long submission visible and checks both timestamps and the reachable
report, target and revision references. The routed history and receipt stories prepare synthetic signed-in report
reads for the same viewer. `KeyboardHistory` opens an older receipt directly and returns to its page and row.

Patterns/Reporter status uses the same presenter as Pages/Reporter status. Review the same IDs with phone390 and
desktop1280 viewport globals, locale and theme globals; no viewport or locale exports. Pattern IDs:
`patterns-reporter-status--pending`, `--actioned`, `--dismissed`, `--target-unavailable`, `--full-evidence`, `--submitted-details`, `--native-error`, `--retry`.
Page ID: `pages-reporter-status--submitted-report`. It uses the actual route, shared site shell and a synthetic
dismissed report with an unavailable target. Plays cover status/reference visibility, native
details opening, clipboard outcome, absence of target links and keyboard retry that remains failed on refusal.
Fixtures follow the adopted wire shape; native acceptance and Root screenshots remain
pending under the minimal verification instruction. A story is not native authority evidence or visual approval.

The default route returns a private prepared-read envelope, binding the report identity and read generation to the
actual prepared viewer and the session's existing CSRF identity. The browser compares that identity only in memory
against the real session query cache; it neither persists nor logs it. It is an identity comparison, never command
permission. A valid prepared SSR response remains renderable. An unknown browser session conceals the submission.
Pure presenter fixtures may still inject `report` and `onRetry` directly; these are not production admission paths.

Session logout, account replacement, replacement sessions for the same account, report navigation and unmount retire
the old journey. Returning to an old session cannot revive retired results. The route observes session changes during
a pending read and through handover to the mounted page using an in-memory session generation; mounted reads and retries drop private bytes before any
asynchronous settlement. Navigation aborts the old admission; navigation and reload events also retire mounted generations immediately. Clipboard success/failure from an obsolete journey is
ignored. Route entries are immediately stale and have no retained cache lifetime.

Loading, native transient failure with explicit recovery, concealed unknown/not-visible and native `platform_closed`
are separate states. Only the transient failure offers retry. There is no automatic retry, anonymous fallback,
raw problem disclosure, fabricated empty report, target read or target link. Each explicit attempt makes one exact
report GET; the public `loadReporterStatus` retains its original 404/null versus transient rejection contract.

Additional pattern IDs in the same family: `--loading`, `--concealed`, `--platform-closed`, `--recovery`,
`--session-retirement`. Additional page fixtures: `pages-reporter-status--read-unavailable` and `--session-retired`;
these exercise the same page states inside AppShell. Recovery is an explicit presenter fixture, not native evidence.
Session retirement uses the production composition and real session query-cache replacement with a withheld target. The default-composition
regression in `reporter-status.test.ts` covers prepared session reads, transient recovery, concealed native denial,
pending route/read and retry retirement, logout, account and same-account session replacement, and obsolete clipboard
settlement. Verify the native request and mounted behavior separately.
