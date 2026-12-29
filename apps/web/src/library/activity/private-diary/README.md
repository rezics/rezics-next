# Private journal departure

The [Library private diary contract](../README.md#journal-and-history-reading) owns reads, explicit journal correction
and occurrence lifecycle commands. This directory owns the occurrence caller's local departure integration.

## Reading a period

History shows the selected period's totals once. About counts explains precision, unknown details and
coverage. Compare months opens the reported year’s twelve months and unallocated finishes when the
year matches. The whole-year link returns from a month to its totals. A failed summary offers a visible
retry. If the page also failed, the page retry refreshes both reads.

Direct visits return to the localized Library by default. A supplied safe caller survives period and page changes.
The Activity links keep the selected year when opening Statistics. Leaving History through a Library link in
the same tab cancels the current continuation first. Retry retains the chosen destination. Opening a
link in another tab leaves this visit and its continuation intact.
On wide screens the timeline leads beside the totals. On narrow screens the period precedes the timeline.
All-time totals open on demand there so the first reading and its details fit above phone navigation.
Keep selected month and year totals visible, along with any failed summary's recovery.
Each occurrence opens its recording details directly. Its title opens the session only with read permission.
Group the title, version, state and recorded UTC start time together so repeat readings can be distinguished.
The bounded diary label supplies the shared decorative cover placeholder when available. Never fetch
additional catalogue data for the timeline or derive a cover from a withheld identity. In the session,
use its admitted subject cover and repeat the reading identity beside editing, review and the outcome.
Show the same target before a lifecycle change. Keep native identifiers and revisions in technical details.

Web serializes string search values. History, Insights and Goals keep year and month as URL strings through
route validation, navigation and return. Convert to numbers for the selected period and native reads.
A saved target and a failed refresh appear together. Refresh reads the year without resending the change.

Every populated timeline states the newest-first order by recorded start time, including visits from one
entry and later pages. Name the recorded UTC start day on each group and distinguish the start time from
the session state. The selected month describes reported finishes. Label a month-only finish as such on
the row and in recording details, preserving the original precision even across calendar years.

Reported dates stay beside each entry. Recording details hold exact UTC times, languages, record
identifiers, revisions and the private assessment. A supported null score shows no assessment. The
projection cannot tell a first reading without a score from one whose score was removed. The member’s reported dates never reorder entries.
The page size and response budget remain transport limits.

## Reviewing missing finish dates

The [reported-year coverage](../../../../../../docs/capabilities/library/reported-year-summary.md#coverage-installation-and-lifecycle)
in Reading Insights and Yearly completion goal counts completed sessions without a finish across **all years**.
Open the counted link above the months, or start from History’s missing finish dates link. Choose Show all entries
to leave the review. A year without a month already belongs to the year. Keep it in the row below December.

History accepts `review=undated` outside a selected year. For each admitted unfiltered window show only completed
occurrences with available reported dates and an explicitly null finish. Keep the native ordering and continuation,
even with no matches. The match count is local to the page. An unavailable projection cannot confirm absence.
A nonempty unsupported date has its own coverage count. Neither the report nor the review derives a date from
the recording time, and the review never seeks ahead automatically.

Use the recorded UTC time, edition and recording details to distinguish repeats. Open that session’s private
journal and review only the changes intended. A year or year and month suffice. Keep the finish blank when unknown.
The [comparison of media logs and repeat readings](../../../../../../docs/research/product-visits/missingfinish.md)
explains why a title or last-played date cannot identify this occurrence.

Return to the review to continue on that page. An entry that no longer matches leaves focus at the heading.
A successful save also offers the saved period and, for a report visit, a direct return to the original year.
Reread that report on return. A finish reported in another year can reduce missing coverage without increasing
the original year’s total. No report value, draft or private journal text travels in the return address.

## Comparing viewings of a film

Two viewings can share a title and even the same recording day. In Activity history the first
completed viewing of a film on this page offers a comparison when there is another one here.
Match the retained work ID, even across different linked versions. Keep one row per completed
session, in recording order. An active session, a same-name remake and a hidden work supply
no evidence of a repeat. Do not claim which viewing was first or how many exist off page.

The [native diary](../../../../../../docs/capabilities/library/consumption-diary.md) identifies films from the
visible Movie summary. The version is the member's linked record. It need not be a verified
edition of the film. Separate a missing link from a link without a visible label. Neither a
runtime, the name of a provider nor a private note establishes a cut. Use the reported finish
as the viewing date. Preserve partial precision and leave absent dates unknown even for a
completed session. Show the UTC recording time separately so backdated entries remain identifiable.

The comparison opens the exact session with read permission, like the timeline title. Return
focus to its timeline row. From a film journal with list permission, **All completed viewings
of this film** opens the existing Progress search with the work ID and completed state.
This explicit search crosses diary pages and periods with its own continuation.
Editing a completed viewing starts with its finish date beside the linked version, with the same
private revision, review, recovery and saved-period navigation as other entries. For a repeat,
use **New viewing** in Progress. The version is fixed on creation. For a mistaken
attachment, record the right one separately and verify its journal before choosing whether to
retire the mistake. Nothing copies or retires automatically. Retirement removes the old private
record and leaves existing published snapshots alone.

### Finding a planned film

With shelf access, **Planned films** leaves History through its continuation cancellation
and opens the Movie shelf filtered to planned entries. The existing title search and paging
reach a film beyond the first 20 entries. Each disclosed film opens **Viewings** by work ID.
The title remains a link to the work. Use Back to recover the original search and page.
The shortcut in Progress starts a fresh planned shelf.

The work's Progress reader keeps the existing 100-session subject page or 20-session
state discovery page. A single pass collects distinct disclosed versions of completed
sessions here. A cut on the next page needs that page or the normal picker. Changing
work clears the choice. Choosing a prior cut changes only the unsent setup. The same
departure decision protects it. No background journal lookup, cross-page cache or
per-film request is added. Record completion separately, then decide whether to leave
the plan on the shelf. **Edit private reaction** focuses the existing reflection editor.
Publication has its own text and decision.

### What informed this choice

- [Letterboxd’s guide](https://letterboxd.zendesk.com/hc/en-us/articles/15178763117967-How-should-I-use-Letterboxd)
  distinguishes marking a title watched from logging a viewing with a date and optional review.
  We keep the individual viewing independent of the shelf. We leave publication to an explicit log.
- In a [Trakt help discussion](https://forums.trakt.tv/t/is-there-no-way-of-seeing-play-time-or-delete-a-specific-play-on-the-new-app/101969)
  a member looking for one play missed History below the cast. This is evidence of one discovery
  problem. We place comparison by the film in the diary. The help observations use indexed text,
  without a signed-in walkthrough of either product.
- Ryot’s [history item](https://github.com/IgnisDa/ryot/blob/b42a77098289515a0f05647fc4d9577d5f82efcd/apps/frontend/app/components/routes/media-item/displays/history-item.tsx)
  and [editor](https://github.com/IgnisDa/ryot/blob/b42a77098289515a0f05647fc4d9577d5f82efcd/apps/frontend/app/components/routes/media-item/modals/edit-history-modal.tsx)
  keep dates and actions with one seen ID. Its later [conversion](https://github.com/IgnisDa/ryot/blob/aa40f3cddf364e87dc555f0a2686b538ceed4809/apps/server/src/migrations/seen-mapping.ts)
  distinguishes ordering time from a supplied finish. We keep each session independently editable
  and never promote an ordering fallback to a reported date.
- [Criterion’s Brazil release](https://www.criterion.com/films/211) includes the director’s cut
  and the shorter *Love Conquers All*. One release can contain both. The story uses these two
  labels with simulated links, dates and notes. Production reads only the selected version label.

## Finding an entry on a recorded day

When several adjacent entries start on the same UTC day, the date opens a chooser for that group on this
page. It uses the admitted rows in their supplied order. Choosing one opens its recording details and focuses
the summary. Returning closes the details and focuses the same choice. Replacing the page closes both.
The chooser never fills gaps from other pages or assigns a day to a partial reported date.

Opening a session requires its own read admission. When the existing History return names that session and
History is admitted, the session header offers its recorded start day even if the journal is unavailable.
The existing return preserves the reported period, cursor or starting session, applicable snapshot and caller. History restores
focus only for an occurrence on the current admitted page. Browser traversal restores the last session opened from that exact History entry before considering
an older explicit return in its URL. Match the viewer, session lifetime, page snapshot and readable occurrence.
Keep the day shortcut with that session. A direct link still uses the supplied occurrence. No date selection
is persisted separately.

## Consumption history transport

Decision: bind the incoming request signal to the diary page and its selected summary, with private no-store and
manual redirects on every generated native GET. Keep cancellation commands independent of the abandoned read.

Each visit requests one page of up to 25 entries at the supplied cursor or starting session. Missing finish
review uses only the unfiltered page. Other visits also request the all-time or selected year's summary.
The two reads run independently. One native refusal or transport failure
does not discard the other's useful result. A redirect remains an unavailable read and is never followed with the
reader's authorization. The BFF response remains private/no-store; existing page and summary admission budgets stay
with their reading owners.

Session preparation receives the same incoming Request. Its current session RPC has no abort parameter, so abort
checks bracket preparation and prevent native reads from starting after departure. Each native GET receives that
request's signal and checks it before dispatch and after completion, including a client-normalized transport abort
or a late response. An abandoned or replaced request rejects instead of returning an empty page, a signed-out
reading or a recoverable sibling failure. A replacement has its own signal and exact address. No retry, refill,
polling, abort listener or private persistence is added; cancellation costs only the original two reads.

Continuation cancellation retains its original viewer/CSRF admission, continuation body and receipt meaning. It is
not bound to the departing read's signal. A read abort cannot prove that a dispatched mutation was unapplied or
replace its original receipt.

Design sources: this owner, `native.ts`, `server.ts`, the linked Library journal/history owner, the existing
`yearly-goal-native.ts` private fetch policy, `subject-slot.ts` session signature, installed client declarations and
the read-only main checkout `.reference/INDEX.md`.

Acceptance source: `private-diary-transport.test.ts` exercises the real generated HTTP seam for exact operands,
private fetch policy, request signal propagation, independent sibling failures and replacement/abort. Execution is
deferred to integration verification, followed by the existing mounted history/journal and native acceptance.

## Journal revision and draft recovery

Review shows only selected fields, with their original and proposed values. Correct returns to the first
selected field in editor order. A decimal keyboard may type a local comma in a half-point score. Normalize
that separator for the shared parser while preserving the typed draft. Zero remains a score and a blank edit
requires correction or explicit Clear.

A rejected revision belongs to the occurrence, independently of the draft. Hide that obsolete readout and
block another save until a newer read arrives. Cancel discards the draft and requests current values if
needed. A failed refresh retains retry and any selections the reader kept. A fresh read during review
also requires comparison before sending. Never replace the sealed comparison for an uncertain command.
Use the same private occurrence query for accepted readback and later reads so older responses cannot
replace a newer revision. An acknowledged command keeps its receipt revision through retry. Suppress
earlier values until the current read catches up. A fresh permission refusal leaves the draft available
for correction or Cancel. Refusal of a replay cannot prove what happened to the first dispatch.

After a settled correction, start the fresh timeline at the saved session in its reported finish month.
A year without a month belongs in unallocated finishes. Sessions without a completed finish return to all time.
If the entry has left that period, offer its all-time address and the period’s first page. Keep the original
History return and its snapshot separate. Restarting an expired selection drops the
old snapshot and cursor but can focus the same session if it still appears on the new first page.

## Journal departure

Decision: register the journal in the existing Progress departure decision; a pending save offers Stay, while an
unresolved or acknowledged save permits deliberate Leave without altering the sealed request. Keep useful editing
independent of that request. An isolated occurrence caller installs the same boundary.

Any chosen field is a draft, including Clear, empty reflection text and incomplete dates. Untouched fields and a
settled save without later edits need no prompt. Review and Correct retain the same selections. Stay and dialog
dismissal retain exact fields and return focus to the initiating control. Leave discards only registered callers'
local drafts, never a native save. Route links, Back/Forward and document departure consult the same state. Native
document departure uses the browser's confirmation; it cannot run a local discard callback.

A pending request stays available until its response. A lost response remains uncertain; an acknowledged write
without independent readback remains acknowledged. Fresh current observations cannot settle either. The original
body, viewer, credential, revision, key and comparison remain unchanged for exact Retry. Fields remain editable
after dispatch, but cannot create a second command before the first settles. Success clears only the submitted
selections. When later edits remain, name their fields in editor order on the receipt. Continue editing
returns to the first one, including Clear or an unfinished field. Review uses the current journal revision
for a separate save. Replace the receipt's ordinary Cancel with an explicit discard decision. Dismissing
that decision keeps the later edits. Confirming drops only those edits and leaves the saved entry intact.
Reading current values stays an explicit action.

Account, credential, occurrence, source lifetime or return-context replacement retires the caller. Retirement cancels
an open departure decision and suppresses focus return to old controls. Late command results cannot restore that
dialog or write into the replacement. Only the existing reader lifetime may retain a dispatched command through a
read replacement; no unsent draft is persisted. Occurrence reopen and retirement follow the lifecycle recovery
rules below.

The boundary derives constant local state from four selections and the existing command. It adds no request,
writer, cache or persistence. Navigation confirmation supplies no native authority.

Acceptance source: `private-journal-draft-navigation.test.tsx` and `private-occurrence-assessment.test.tsx` cover
mounted departure, Clear, settled saves, independent editing and original retry, retirement and replacements.
The named journal stories are in `stories/library/private-data/private-diary.stories.tsx`. Compiler, tests, native, keyboard, phone,
themes, all eight locales and browser acceptance are deferred to the verifier.

## Occurrence lifecycle recovery

Decision: Cancel is available only before dispatch; retain one frozen lifecycle request and its captured sender in
this occurrence's existing reader lifetime for exact Retry, while current reads and conflict review stay separate.

An unsent review captures action, occurrence, viewer, credential, revision and key. Cancel returns to its launcher
without changing journal selections. Dispatch removes Cancel and prevents another action or a journal write from
replacing the unresolved request. Pending and unknown results have distinct messages. Original Retry reuses every
captured operand and sender, even after current observations change. Reading the selected current occurrence never
proves that original write; its state and revision remain explicitly labeled observations. There is no new read
endpoint, polling, history scan, per-row request, persistence or departure mechanism.

Journal fields remain editable while lifecycle recovery is pending or unknown. Lifecycle responses do not alter the
journal's submitted comparison, original save, newer selections or shared Stay/Leave decision. Acknowledged retirement
uses the existing terminal history navigation. A lifecycle conflict releases the refused request, rereads the existing
selected occurrence and exposes recovery outside the journal editor. A fresh revision must be explicitly reviewed
before another lifecycle review captures a new command. Viewer, credential, source or mutation permission replacement
retires inappropriate controls and late effects without reporting a failed mutation. An unrelated permission change
does not replace either original request or its known acknowledgement. Reader retirement cannot restore
old controls. Focus follows deliberate review/cancel or response recovery only while the person stays in that control.

Design sources read before implementation: this owner, the linked Library journal/history owner,
`occurrence-detail.tsx`, the exported `occurrence-server.ts` contracts, the journal departure adapter and focused
occurrence/departure tests, `stories/library/private-data/private-diary.stories.tsx`, and the read-only main checkout `.reference/INDEX.md`.
Native authorization and reopen/retire transports retain their existing contracts.

Acceptance source adds unsent cancellation, pending and unknown preservation, exact replay after an independent read,
newer journal fields and departure, lifecycle conflict without opening the journal editor, and reader/authority
retirement with late results. Source review does not establish execution: occurrence/departure suites, compiler,
native lifecycle/journal acceptance and phone/desktop/theme/locale/keyboard/promotion remain with the verifier.

The mounted Progress reader reconciles an accepted reopen into its current session and refreshes the
selected history through its existing read guard. A conflict or separate current-occurrence read uses
the same refresh without applying a receipt. Route replacement would retire the private editor and
discard its unsent draft. A definitive refusal of the initial change releases its review. Refusal of
a retry leaves the original outcome unknown.
