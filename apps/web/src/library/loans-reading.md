# Private loan review

The native [loan contract](../../../../docs/capabilities/library/loans.md) owns permissions, dates, receipts, cursor order and
copy/person disclosure. Web projects the supplied page once, in its native order, with one selected operation and
one retained command intent. It neither resolves identities nor invents a return permission for an unavailable copy.

## Private name search

[Find by name](../../../../docs/capabilities/library/loans.md#finding-returns-by-name) is an in-memory visit under
the admitted open Loans page. Use one `readLoansCurrent` window at a time, starting with no cursor,
direction or cutoff. Match a normalized, case-insensitive substring of each disclosed name, folding
whitespace. A concealed label is never searchable. Typing sends no requests. Store no name in the
address, router state, query keys or browser storage. Scope the visit to the current owner and
discard outstanding reads on departure.

Carry at most 20 selected rows keyed by loan ID across windows. The selection holds observations.
On review, use `readExactLoanCurrent` for one original ID and check the viewer, locale and loan/copy
pair. An earlier selection grants no action. Use current native permissions, boundary and revisions
through the existing return controls. A missing acknowledgement keeps those controls mounted and
prevents switching selections. A confirmed return starts a new point read without moving focus. Return to the selection with
the updated row, dropping a closed or acknowledged return. Reopen search from the first page so an earlier cursor cannot hide a return.
The regular list refreshes on close, restarting a later window with its original predicates.

## Finding a holding and reviewing a loan

Look up open loans for the visible inventory in one owner-scoped `copyIds` read per group of at most 100
visible holdings, including local additions on a full page. Each selected copy
has at most one match, even when thousands of unrelated loans have earlier due dates. Project only the
viewer, holding IDs, directions, due days and overdue flags to the shelf and comparison. A partial page,
duplicate or unrelated match, changed viewer or failure cannot establish that any copy is free. Retry
the same set and retire the result when the page or viewer changes.

From Loans, Record a loan leads to Copies. Open the holding by its label or inventory row. The editor
and exact holding review use the same scoped lookup for one ID. Only a complete, authorized read with
no open match can offer creation. Keep the selected cover, title, shelf and note or source beside the
form and matching receipt. Send only the exact copy ID and revision as copy operands. An admitted
review takes precedence over shelf hints. No loan command changes a personal record or its progress.

Review opens in its own row and focuses the saved holding’s heading. The holding summary or
unsaved copy draft stays visible. Keep the copy label download beside the loan controls.
**Close** and **Back to copy** return focus to Review and retain the mounted review.
Explain before confirmation and at draft discard that loan
changes save separately. For example, recording a return uses the saved holding. **Cancel copy edit**
can then discard a new shelf location while the recorded return stands.

Missing holdings and identical titles keep their exact references in Loans.
While that review exists the editor starts no second lookup. A pending or uncertain command prevents editing
the holding until it settles. Replacing the holding revision or losing the visit retires that review.

Open and History keep the direction filter. Discard inactive loan windows so a return recorded in one visit
cannot reappear as an open loan after visiting History. Only Open admits a due-through day. Review links to a fresh exact
Loan read. Back to loans carries the validated list predicates and any still usable cursor. A direct visit or invalid return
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

List and exact reads use the native loan's owner-scoped holding. Show its current note, location and
subject even when the work association is unsupported. Link to the disclosed subject itself. No inventory
window or per-row request supplies identity. Reject a mismatched copy or non-owner response. The shorter ID
is a cue only. Open the disclosure for both full references. Keep them visible when no title is available.

Opening review in Open or History, or visiting an exact loan, can inspect one holding with the existing
`copy.get` permission. The inventory itself never starts per-row lookups. Accept only a matching viewer,
visit, copy ID and revision. A Copy panel reuses its already admitted holding. Withheld, missing, deleted
and out-of-scope rows do not trigger inspection. Show the saved location and note, or source when both are
absent. Keep them with the selected operation and only a matching acknowledged pair. Show current holding details.
When inspection contradicts the revision or fails for a supplied holding, retire that copy's details
and offer a fresh read before another command. Keep the paired references visible. An optional lookup
without a supplied holding cannot withdraw independent loan permissions. Refreshing from the list returns
focus to the same loan if present. Keep holding details out of URLs and calendar files.

Review opens a contextual region. Choosing extend or return opens only those fields. Void opens an explicit
confirmation for the selected open revision. The receipt and History show the void date and retain the original
loan details. Back returns focus to the operation button. Close returns focus to Review. Initial and background Copy reads do not move focus. A deliberate
refresh preserves the mounted controls and focuses the current Inspect or Retry destination only if focus stayed
with that refresh. After a valid refreshed read, only a settled saved/refused presentation resets in place to current
operations; a read never resets an unknown command. A saved receipt gets focus only while its controls remain visible
and focus has not moved elsewhere. Closing preserves the mounted selection, including an unresolved command, for
reopening. While pending or uncertain, another row cannot replace that selection. Hidden, missing and deleted
context stays explicit; concealed people have no guessed identity or destination.

### Choosing a deadline across pages

Follow [the reading group](../../../../docs/capabilities/library/loans.md#planning-a-reading-group). Project
shortcuts and relative day counts from the accepted Gregorian UTC boundary. Focus that day in an
empty Calendar without selecting it. Omit shortcuts outside 0001–9999. Choosing a predicate starts
one native first page. Preserve it through More and exact review. A cutoff on an exact return link can
suggest a draft date within the admitted extension range. It supplies no command authority.

The first failure is a change to loan 21. The old continuation now refers to an obsolete generation.
After a receipt, omit that cursor from return links. Replace the address with the first page
of the same filter. Hand the receipt across this one navigation in memory under the admitted
reader and an opaque visit ID. A rejected continuation also offers First page. Read one bounded
window, with no scan to recreate the old position or estimate totals. Keep
a transport retry distinct from that restart and from retrying an uncertain command.

### Reviewing calendar events

[Calendar handoff](../../../../docs/capabilities/library/loans.md#taking-due-dates-to-a-personal-calendar) uses
the current Open filters. Read one 20-row window on opening and per page change. The first selected
loan stays in memory when the reader finds loan 21. Keep one window and up to 100 explicit choices,
each with a title of at most 120 UTF-16 code units. A rejected cursor offers the first page.
No global selection or inferred total. Dismissal or losing the accepted visit clears the draft.

For one or many events, recheck all chosen copies together using the existing owner-scoped
`copyIds` lookup under `copy.list`. Project loan and copy IDs, revisions, direction, due day and state.
Match by exact identity, independent of result order. Refuse the entire file on missing, substituted,
duplicate or changed rows, retired authority or read failure. A new UTC day may change overdue status
without changing the event. An absent match alone cannot establish a return. Remove changed choices
or refresh from the first page to keep unaffected choices and select current dates again.
A successful review costs one bounded lookup plus linear comparison and serialization. It cannot
freeze later changes. Never store the selection in a URL or send event title drafts to the server.

### Comparing a saved return with an open loan

[Returning one of two copies](../../../../docs/capabilities/library/loans.md#returning-one-of-two-copies) starts failing
when the reader closes the first receipt. Previously the old due day reappeared and changing rows
discarded the result. Retain the last receipt per changed loan in this accepted visit. A mismatch in
owner state, Copy, Loan, next revision or requested result keeps the attempt uncertain. An extension
shows its acknowledged due date, a return its return date and a void its void date. Reopening the row
shows the receipt with the full dates and paired references. Only a fresh admitted read can supply
new actions. A new page, address or authority retires all retained results.

The [list observer](loans-after-save.tsx) requests the first 20 open loans once after each
acknowledgement. Keep at most 20 confirmations without credentials or command keys. Preserve the
relative order of current loans and keep a receipt at its earlier position when a return or filter
change removes that loan. A loan that remains in the window takes action advice only from its
current row. A stale revision cannot authorize another action. Closing or switching Review triggers
no list refill or history search. Only the selected review may inspect a holding.

### Exact holding and command lifetime

An Edition-filtered Copies inventory opens each holding by its own Copy ID. When the panel finds an open
loan, Loan details opens the exact Loan route for a fresh authorized read. Each holding keeps its own revision and loan history.

An attempted command snapshots its operation, exact copy or loan revision, dates, untrimmed counterparty text, key
and credential. Unavailable responses and thrown transport errors retain that snapshot. Retry dispatches exactly
that command with its captured credential while the original visit remains current. A later refusal still leaves
the earlier effect unknown. A definitive first refusal permits correction and a new key.
A revision conflict on an existing loan checks that exact loan once while the review is visible.
Show current dates beside the refused form only for the original reader, locale, loan and copy.
Keep the attempted dates until the reader goes back or discards them to load fresh operations.
Creation has no existing loan identity to check. No refresh, replacement
request or observed row is treated as acknowledgement. Keep the [receipt](loan-receipt.tsx) beside its saved result while checking the
current state. After a matching acknowledgement, an exact Loan or name review reads that loan once.
The Copies editor and exact Copy read open loans for that one copy, preserving the draft and treating
a newly created loan as open until the owner replies. Background reads wait for a visible online
visit and never take focus. Unavailable results offer read recovery without repeating a write.
Account, credential, route or source retirement clears controls and fences late responses.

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
