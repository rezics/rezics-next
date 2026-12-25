# Private loan review

The native [loan contract](../../../../docs/library-loans.md) owns permissions, dates, receipts, cursor order and
copy/person disclosure. Web projects the supplied page once, in its native order, with one selected operation and
one retained command intent. It neither resolves identities nor invents a return permission for an unavailable copy.

## Finding a holding and reviewing a loan

A nonempty Copies inventory makes one owner-scoped Open read of up to 100 loans per requested window.
Return only the viewer, cursor coordinates, holding IDs, directions, due days and overdue flags to this
surface. Keep matches by exact ID on the current inventory page. A matching loan can be shown immediately.
Only exhaustion establishes that another holding has no open loan. Offer More for an unfinished lookup and
Refresh for a failed one. Keep known matches through a pending or interrupted continuation. Retry the same
cursor or restart from the first window. A rejected viewer or mismatched response drops the matches.
An admitted exact check takes precedence over inventory hints in an open editor. Ignore retired visits, responses
for another viewer and replaced inventory pages. A fresh review supplies the actual commands.

From Loans, Record a loan leads to Copies. Open the holding by its label or inventory row. Review loan on
the exact holding starts the same bounded lookup as the editor. A continuation offers More. Only exhaustion
on an eligible holding can offer creation. A result for a different viewer or holding supplies neither facts
nor actions. Both places share `CopyLoanPanel`, `LoanControls` and `LoanCommandIntent`.

The exact holding and editor supply the title and saved status. Loan review keeps the label download next
to the loan controls. Missing holdings and identical titles keep their exact references in the Loans list.
Opening review moves focus to its heading. Close returns to the launch button and retains the mounted review.
While that review exists the editor starts no second lookup. A pending or uncertain command prevents editing
the holding until it settles. Replacing the holding revision or losing the visit retires that review.

Open and History keep the direction filter. Discard inactive loan windows so a return recorded in one visit
cannot reappear as an open loan after visiting History. Only Open admits a due-through day. Review links to a fresh exact
Loan read. Back to loans carries the validated list predicates and cursor. A direct visit or invalid return
address links to the first open page. Return parameters supply no point-read authority. Calendar downloads
continue to omit the loan link unless selected and never include list predicates or a cursor. Show the
saved all-day date next to the export and distinguish it from a proposed extension. Calendar alerts and
changes to a downloaded event are managed by the calendar owner. Remind them after a dated loan changes.

The [2026-12-12 reference review](../../../../ref/web/reference-structure.md) found that GitHub Discussions
keeps the selected category beside the results and Goodreads separates a book preview from deeper reading.
Here the active window stays visible above the rows, with the holding, counterparty and due state aligned
across a wide view and stacked in the same order on a phone. Review reveals the commands for one row.

A row shows supplied work/copy identity, direction, private counterparty text, start/due/return days and native state.
Keep every disclosed work label and the bounded list facts with the paired copy and loan IDs. Facts can
be available even when the relationship to the work is unsupported. They cannot establish which of two
physical copies of that edition was lent.

For the private Loans list with available work context, read at most one ordinary inventory window with
the same owner credential. Match the copy ID and revision before carrying its subject, location and note.
Keep the native loan order. A miss or inventory outage leaves the loan usable. Never advance the inventory
cursor or infer absence from that window. The shorter ID in the disclosure is a cue only. Opening it reveals
both full references. A missing work keeps the full references visible.

Opening review in Open or History, or visiting an exact loan, can inspect one holding with the existing
`copy.get` permission. The inventory itself never starts per-row lookups. Accept only a matching viewer,
visit, copy ID and revision. A Copy panel reuses its already admitted holding. Withheld, missing, deleted
and out-of-scope rows do not trigger inspection. Show the saved location and note, or source when both are
absent. Keep them with the selected operation and only a matching acknowledged pair. These are current
holding details, not a snapshot of the binding or location on the loan date. A failed read leaves the paired
references and independent loan permissions intact. An admitted revision mismatch needs fresh review before a
new command. Refreshing from the list returns focus to the same loan if present. Keep holding details out of
URLs and calendar files.

Review opens a contextual region. Choosing extend or return opens only those fields. Void opens an explicit
confirmation for the selected open revision. The receipt and History show the void date and retain the original
loan details. Back returns focus to the operation button. Close returns focus to Review. Initial and background Copy reads do not move focus. A deliberate
refresh preserves the mounted controls and focuses the current Inspect or Retry destination only if focus stayed
with that refresh. After a valid refreshed read, only a settled saved/refused presentation resets in place to current
operations; a read never resets an unknown command. A saved receipt gets focus only while its controls remain visible
and focus has not moved elsewhere. Closing preserves the mounted selection, including an unresolved command, for
reopening. While pending or uncertain, another row cannot replace that selection. Hidden, missing, deleted and
unsupported context stays explicit; concealed people have no guessed identity or destination.

An Edition-filtered Copies inventory opens each holding by its own Copy ID. When the panel finds an open
loan, Loan details opens the exact Loan route for a fresh authorized read. Each holding keeps its own revision and loan history.

An attempted command snapshots its operation, exact copy or loan revision, dates, untrimmed counterparty text, key
and credential. Unavailable responses and thrown transport errors retain that snapshot. Retry dispatches exactly
that command with its captured credential while the original visit remains current. A later refusal still leaves
the earlier effect unknown. A definitive first refusal permits correction and a new key. No refresh, replacement
request or observed row is treated as acknowledgement. A native receipt is displayed beside the selected loan;
reading current state is a separate explicit action. Account, credential, route or source retirement clears controls
and fences late responses. No polling, per-row reads, page refill or client date authority is added.

## Acceptance

`apps/web/tests/loan-intent.test.ts` pins lost acknowledgements, exact create/extend/return replay, later refusal,
first refusal correction, concurrent submission and credential/source retirement. The mounted controls cases in
`apps/web/tests/loan-controls.test.tsx` pin deliberate operation selection, retained close/reopen, contextual result,
conflict refresh, passive initial reads, deliberate refresh destinations, receipt focus and delayed-result focus
ownership. The exact Copy and Loan route tests cover mismatched owners and holdings, retained retry and validated list return.

`Library/Copies/Loans` stories use actual routed consumers and explicitly illustrative contract-shaped fixtures. Named
states are open/due/undated, returned history, concealed context, unknown exact retry and conflict recovery; the
selected-copy story opens the exact holding and records a loan before returning to review. Manual verification uses Storybook's existing viewport and
navigation controls, including phone wrapping and keyboard Back/Close focus return. These fixtures are not native
recordings and establish no native, keyboard, visual or browser acceptance by themselves.
