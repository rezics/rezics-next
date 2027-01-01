# Private copy loans

Loans record an owner's private lending or borrowing of one exact native copy. They grant no digital entitlement,
send no message and assert no other person's consent. Copy eligibility and authority remain native copy policy;
an Open Library entitlement, installation or DRM licence is not a local lending grant.

## Calendar and lifecycle

Decision: loan dates are complete Gregorian `YYYY-MM-DD` values; the server supplies one UTC calendar day per
response, and a due date is inclusive through that day.

Copy acquisition/disposal days and Loan dates use the public `isCalendarDate` rule from `@rezics/filter` for
Gregorian validity. Each caller keeps the exact ten-character `YYYY-MM-DD` shape and years 0001–9999 boundary;
the package's partial dates and astronomical years do not widen these inputs. Valid text is preserved without
trimming or reserialization, and trailing newlines are invalid. Copy dates remain nullable, Web empty fields become
null, and omitted native updates leave the stored day unchanged.

Decision: Web chooses those days through the locale Calendar grid, never a native date input, so stored Gregorian
days are not passed through browser timezone controls.

Years range from 0001 through 9999. Impossible calendar days, partial dates, instants and normalized overflow dates
are invalid. Stored dates are compared as dates and are never passed through browser timezone formatting. An absent
due date is undated. A date equal to the response boundary is due; an earlier date is overdue. Closed loans display
their terminal state. Each list response discloses one boundary and reuses it for every row.

The immutable loan identity carries account, exact copy, direction (`lent` or `borrowed`), counterparty, start day,
nullable due and return days, and revision. Create operands also capture the selected copy revision. A due date cannot
precede the start. Extension assigns an undated loan's first due date or strictly advances its existing due date; it
never clears or shortens one. Return records a day between the start and the server's current day, including early
return. Return and void are terminal. Void records the server command's UTC day and preserves the original copy,
direction, counterparty, start day, due day and empty return day. It releases the same copy for lending and retains
the record in private History. Extension, return and void all require the expected revision. Revisions cannot advance
past the native signed integer maximum.

Counterparty is explicitly `{kind: "name", name}` or `{kind: "person", personId}`. Private names retain their exact
text, including surrounding spaces and Unicode composition. Names contain 1–300 Unicode scalar values, must contain
non-whitespace text and cannot contain control characters or unpaired surrogates. They are never matched to an
account. A person identity must be explicitly selected; parsing a routable ID does not admit or disclose that person.

Decision: Closed loan history stays private and is retained for the owner's lifetime, survives copy deletion or
disposal, and is removed by terminal owner erasure.

## Installed native journey

The [Library baseline](../../../services/kernel/db/library/migrations/) installs owner-scoped immutable loan rows, the
owner membership generation, a unique partial index enforcing one open loan per exact copy, and seek indexes for
open due-date order, closed history and owner erasure. The generated `services/kernel/db/library/schema.sql` is
derived from the installed migrations. The copy ID is intentionally not a foreign key so closed history survives copy
deletion.

The mounted API in `services/kernel/src/library/personal-routes.ts` exposes:

- `GET /v1/copy-loans?filter=open|history&direction=borrowed|lent&dueThrough=YYYY-MM-DD&limit=...&cursor=...`
  (`copy:list`). Direction is optional on both views. The optional inclusive due-through date applies to open
  loans, excludes undated loans, and is refused on history. Open loans default to 20 and are
  capped at 100 rows; closed history is capped at 50. Each query fetches at most one extra row to create its next
  cursor. Open rows order by due day ascending with undated last, then loan ID ascending. History orders by closing
  day descending, then loan ID descending. Closing day is the return or void date.
- `GET /v1/copy-loans?copyIds=...` uses the same `copy:list` admission and returns all open matches for
  1–100 distinct, comma-separated copy IDs. This lookup allows no cursor, direction, cutoff or History
  filter. The default limit is the number of supplied IDs. Reject a smaller limit to prevent a partial
  answer from identifying a lent copy as available. One bounded statement uses the owner and route
  with the unique open loan index for each requested ID, retaining due order and normal revalidation.
  Absence means no open match for this owner. It conveys no information about another owner's copies.
- `GET /v1/copy-loans/:loanId` (`copy_loan.get`, `copy:list`) returns `{item, boundary}` for the owner's
  exact open or retained terminal loan. It accepts no query parameters. The item reuses the list's native
  loan and Copy presentation. A foreign or missing loan returns the same private `404 not_found`.
  The response uses `private, no-store`. Return and extension advice requires `copy:update`.
  Void advice also keeps its separate eligibility rule and is omitted without `copy:update`.
- `POST /v1/copy-loans` (`copy:create`) accepts `copyId`, `copyRevision`, `direction`, an explicit `counterparty`,
  `startedOn`, and optional `dueOn`. It returns `{loan, boundary}`.
- `PATCH /v1/copy-loans/:loanId` (`copy:update`) accepts `{revision, dueOn}` and extends a due date.
- `POST /v1/copy-loans/:loanId/return` (`copy:update`) accepts `{revision, returnedOn}` and returns the loan.
- `POST /v1/copy-loans/:loanId/void` (`copy:update`) accepts `{revision}` for one open loan. It returns the exact
  retained loan and `voidedOn` in the ordinary `{loan, boundary}` receipt envelope.

All writes require the standard `Idempotency-Key` header and shared native command runner. Current-viewer admission,
active owner, profile, exact copy identity, eligibility and rights are rechecked at native dispatch. Creation locks
that copy and relies on the unique open-loan index. Extension, return and void lock the copy before the loan and
compare the loan revision. Replaying the original command key and input returns its original receipt result. A
new mutation against a closed loan conflicts.
Unsupported profiles return a typed unavailable problem. Copy disposal and deletion are refused while any loan
remains open; neither path invents a return. Contextual actions in reads are hints only; commands reauthorize
independently.

List cursors are sealed to owner, filter, any exact direction and due-through predicates, ordering, a 15-minute
lifetime and loan membership generation. Unfiltered cursors retain their original binding. Create, extend, return
and void advance that generation, making obsolete cursors return `stale_cursor`. The response includes one
Gregorian UTC day boundary and per-loan state (`overdue`, `due`, `undated`, `returned` or `voided`), owner viewer,
and current action advice. Exact private name text is returned as entered. An explicitly
selected person is admitted through existing identity mapping and Semantic person disclosure; if identity or
presentation becomes unavailable, the response uses `state: concealed` and contains no destination ID.

Safe copy presentation uses the existing batch copy-context helper, bounded to 100 raw rows and 65,536 serialized
context bytes. It reports `available`, `scope`, `withheld`, `missing`, `unsupported` or `unavailable` states without
withholding the private loan. List and exact reads use the same owner-scoped copy join for the current note
and location. Return these as `copy.holding` with the admitted subject only for an available copy and
`available` or `unsupported` context. An unsupported work association still allows the disclosed subject
itself. Recheck the loan and copy revisions, state and subject before release. Person presentation is capped at 100 IDs. Empty language preferences are omitted from
the Semantic facts request, which otherwise rejects an empty language array.

Decision: each copy context's `facts` is the closed union the generated client declares (`item`, `time`, `quantity`,
`code`), so a loan page serializes through the Web server function without casts. Loans read and refresh under the
`copy.list` gate, the personal-library operation Copies already uses; the exposure table has no loan-specific operation.

Decision: native loan reads compare the request actor's `authnEpoch` with the current Access account floor. The
mounted list repeats that admission after person and copy enrichment, under the original request deadline, before
returning any page.

The exact Loan read uses the existing routed `(route, loan_id)` primary-key seek with the account predicate and
joins only that Loan's Copy by its routed identity and owner. It performs one initial read and one matching
recheck after optional Person and Copy context enrichment under the original deadline. Both observations include
the current owner credential floor. A changed Loan or Copy revision or a changed Copy state/source returns
`409 conflict`. A retained terminal Loan still opens after its Copy is deleted or removed. The point read performs
no list, generation or cursor work and creates no receipt.

The request access seam binds prepared History accounts to the live loan command transaction. The
[mounted work contract](../../../services/kernel/src/library/cost-personal.md#private-physical-copy-loans)
covers the manifest owner's original funding, current authorization before receipt replay, and one request deadline
through retries and response handling.

Closed history is private to the owner for the owner's lifetime and survives copy deletion or disposal. Terminal
owner erasure removes loan rows and the generation row through the existing owned-graph receiver, in batches of at
most 100 keys per work step. No separate cleanup scheduler or retention timer was added.

## Returning one of two copies

A reader lends a paperback and a cloth copy of the same edition to the same person on the same day.
After returning the cloth copy in **Loans**, close its receipt and review the paperback. Only the
paperback is still overdue. **View receipt** on the cloth copy reopens its saved return. The open list
updates automatically. **History** shows the returned copy on later visits.

### Evidence and choice

- [LibraryThing’s lending announcement and replies](https://blog.librarything.com/2015/02/new-feature-lending-a-k-a-circulation/)
  describe lending in the catalogue. Its reply to a multiple-copy question recommends separate records
  because a quantity cannot carry independent checkouts. REZICS already has exact Copies of one Subject.
- [Koha’s check-in page](https://koha-community.org/manual/latest/en/html/circulation.html#checking-in-from-the-check-in-page)
  takes an item barcode and keeps a summary of checked-in items below the scanner. The useful part here
  is being able to check the last return while handling the next book. A personal shelf needs no staff
  desk, fine policy or scanner to support that.
- Vaultisse’s [loan row](https://github.com/AlbertAmat/vaultisse/blob/1bb7568/client/src/views/loans/LoansView.vue#L167-L180)
  uses a stock code for each return. Its [controller](https://github.com/AlbertAmat/vaultisse/blob/1bb7568/client/src/controller/loans/LoansController.ts#L163-L171)
  tracks that code while saving and then refreshes. Returning a copy removes its row from the current
  list and invalidates continuation cursors. Keep the acknowledged result beside the updated list
  so the reader can compare the two bindings.
- [Personal Library Tracker](https://github.com/netcodermike/personal-library-tracker#readme)
  documents an overdue filter and duplicate checkout refusal. It treats duplicate titles as separate
  books and excludes loan history. A blank borrower field cannot establish which loan came back.

These are observations from public documentation and source. The decision to keep the result beside
the binding while other rows remain actionable belongs to REZICS. No private catalogue was inspected.

## Finding returns by name

From **Loans → Open**, choose **Find by name**. It starts with both directions and all dates,
including undated loans even when the starting list has a cutoff. Type part of the recorded
name. **Next page** checks another window with the same text. Zero matches on this page says
nothing about later pages. **Keep** up to 20 specific loans, then **Review selected**.

Compare each binding and direction. [The counter example](../../research/product-visits/counterreturn.md)
follows two namesakes and an undated book. Each **Review loan** checks one current record. A
renewal shows the earlier and current deadline. A closed loan has no return action. For the copy
in hand, **Mark returned** opens the usual date confirmation. Recover any unknown result with
**Retry original command** before proceeding. After confirmation, the current loan is checked automatically.
Return to the selection to handle the next item. **Close** clears the private search and selections
and returns to the ordinary list with its original filters.

## Planning a reading group

Open **Loans** and choose **Lent**. **Overdue only** uses the day before the response’s UTC day.
**By today** includes today. Choose the date one week ahead or pick a meeting day in **Due on or before**.
These shortcuts set an exact inclusive cutoff in the address. Opening a saved address later keeps that
day. **All dates** removes the cutoff and includes undated loans again. Direction survives each change.

Review the binding and borrower together. **Extend due date** offers the meeting cutoff when legal and
a week after the later of today and the saved due day (start day for an undated loan). The Calendar
can choose another legal day. These choices only edit a draft. Check for a still overdue date or a date
after the cutoff before submitting. Earlier due dates cannot be negotiated here. A successful extension
beyond the cutoff stays visible as a receipt beside the updated results. Reopen **Loan details** for the current
record, including when it no longer matches the plan. [Personal lending comparison](../../research/product-visits/loanbook.md)

## Taking due dates to a personal calendar

Open **Loans → Calendar**. Select dated loans across pages, then **Review events**. Check each
binding, date and proposed event title. An undated agreement needs a due day first. Closing discards
the selection. **Download .ics** requests one local file for the checked events. Import it into the
intended calendar and manage alerts there. [Calendar comparison](../../research/product-visits/loanreturn.md)

A default title identifies direction and a short loan reference. Compare full IDs for ambiguous
references. A title you type goes into the file, so avoid names on shared calendars. Borrower fields,
holding details, filters and credentials stay out. Each private, transparent event carries a stable
UID based on the full Loan ID. Its sequence starts at zero and follows the native revision minus one.
The event covers the exact agreed day, including when overdue. Calendar dates have no time zone.
The exclusive end is the following day, with a duration of one day at 9999-12-31.

Check the receipt after extending a due date. Find the previous day and reference and move the
imported event. Alternatively download the new date and check how the calendar handles a matching
UID before importing again. A return or void leaves the original due day and removal reminder in
History. A later loan of the same copy has its own UID. Files remain independent snapshots. REZICS
cannot tell whether an import succeeded or change events in someone’s calendar.

## Installed web journey

Reviewing one dated open loan also offers a single event with an editable title. The copy inventory and
its loan panel show the exact copy ID. The panel's local label download uses that ID and the admitted Subject title.

Only the single event offers an unchecked option to include the localized `/library/loans/$id` address. The calendar
URL carries the same site's origin and the exact Loan ID. Credentials, private names, draft fields and page
filters stay out of the URL. The event keeps its original due day and UID. A visit follows the current Loan,
so the same reminder opens a renewed due day or a returned or voided record in a fresh session.

The exact page authenticates using the ordinary Web session and reads one native `copy_loan.get` result.
The Web adapter checks the viewer, locale and requested ID, retires private details and pending commands when
admission changes, and reads the same address again after a matching receipt. Read-only and terminal Loans have no Return
action. The existing Return command uses the revision from the admitted exact read. Its receipt and a later
read settle independently.

Decision: the `/library/loans` route imports Library `loans-current.tsx`, `loans-query.ts` and `loans-actions.ts` together with Web session/head composition. Loans pages consume the owning Web exposure, query, platform-closed, session and heading entries and Search page text.

The generated Kernel client supplies both Loan reads and the existing create, extend, return and void commands.

Decision: Web keeps one selected loan operation and one caller-owned command intent, retaining the original
operation, exact copy/loan revision, Gregorian dates, counterparty text, idempotency key and credential across explicit
uncertain retry. Only an acknowledged native receipt settles it; a later refusal or current read cannot settle an
earlier uncertain attempt. A definitive first refusal permits correction. Account, credential, route or accepted
source retirement clears the controls and prevents late effects. Closing a selected region retains its unresolved
command for reopening; another row cannot replace it while pending or uncertain.

`/library/loans` projects one native supplied page in order, with work/copy identity, direction, counterparty and
native date state. Review opens one contextual region; extend and return fields appear only after choosing that
operation. Results and retry stay there. Creation goes through Copies' existing selected exact-copy slot, without
a free-form ID or guessed revision. Both consumers share controls and return keyboard focus on Back/Close. Response
boundaries, rather than the browser clock, initialize dates. Only a fresh authorized read supplies new actions. A failed read leaves the receipt visible and offers a read retry.

The register, creation link, save action and recovery messages cover both directions. In the
[household example](../../research/product-visits/loandirection.md), the same person lends one copy and
borrows another. The name field follows the selected direction. Review and receipts use the loan's
direction to identify the lender or borrower. Return asks when the owner gave a borrowed copy back
or received a lent copy back. Inventory and default event titles keep the direction without the name.

The list and exact view pair each copy ID with its loan ID. Return review uses the selected record. A saved
receipt identifies the loan and copy from the acknowledged result, including after an exact retry. Back to loans
keeps the original list predicates. Keep the cursor until an acknowledged change invalidates it. After such a change the list
returns to the first matching page and keeps the receipt available. If another visit invalidated the cursor or it expired,
offer the same restart without labeling the list empty. History state can focus the matching review button in the
current owner's accepted page, never open a review or submit a command. If that loan has left the page, focus
returns to the list heading.

Decision: background reads stay passive; explicit focus moves target visible destinations while the user still owns them.

Review, operation, Back and Close focus their visible destination. A saved receipt or refreshed result receives
focus only while its source is current, its region is visible and the user has not moved from that transition. Copy
refresh keeps the mounted controls while reading; success focuses Inspect and failure focuses Retry. After a valid
refresh, only a settled saved/refused presentation resets in place to current operations. A changed Loans page focuses
its list heading. Leaving or closing the region cancels a late focus move, and a current read never settles an unknown
command.

Copy and loan day fields keep a locale Calendar grid that does not import `react-day-picker`
or `date-fns`. Host-b ready evidence: Worker discovery printed `(ssr) [optimizer] scanning dependencies...`
and then nothing for 150s; later `noDiscovery` plus an explicit include still printed no Vite
line inside the isolated network, with diagnostics showing only the storybook-dev command and no
CJS/`module` exception. The composition that reaches ready is Web's host-local `optimizeDeps`
cache: `vite optimize --force` plus a Node middleware-mode SSR warm keyed by `bun.lock`,
`patches/` and the pinned include/entries, then restamped onto the serve plugin list so an
isolated start reuses it. Worker `noDiscovery` keeps an explicit include of React, TanStack's
server store and `@inlang/paraglide-js/urlpattern-polyfill`. Copies still aliases
`urlpattern-polyfill` to ESM `index.js`, serves those files through filtered Worker resolve/load
hooks, and shims remaining CJS, because Workerd's export-type inspection uses
workerd/worker/module/browser conditions, not `import`. Adding `import` hung Rolldown before
ready. The nested package and `react-dom/server` stay off include and off exclude; calendar
packages stay on exclude. Finite checks prepare Paraglide output under a shared lock before Vite starts.
The test runtime reads those files without starting a second compiler. The interactive app uses
the live Paraglide plugin to pick up catalogue edits. A focused private-network check warms that cache
on the host, then starts one shared Vite for `/en` before the suite. Copies reuses it through
per-file Worker overlays; signed-in-routes copies that cache into a private config and compiles
after the shared server. Test Vite startup disables Miniflare's `Request.cf` metadata fetch and
uses its deterministic fallback, so the private-network server does not depend on network geo
metadata. The first pre hook aligns the cache before Cloudflare's eager Worker optimizer init and
restamps immediately before init. Vite config identity stays Node-loadable: `prepareViteDepCache`
and Bun process custody live in `vite-dep-cache-build.ts`, not in the module `vite.config.ts`
imports. `REZICS_WEB_SERIAL_VITE` and `--max-concurrency=1` keep exclusive Worker graphs off one
6 GiB slot. Isolation tests that need overlapping helpers leave that variable unset.
`WEB_TEST_STATE_DIR` remains the focused run root; Worker persistence still allocates its own
instance directory unless a caller passes `WEB_TEST_STATE_INSTANCE_DIR`. Return uses the mounted
`POST /v1/copy-loans/:loanId/return` path, not an AIP-136 `:return` method. signed-in-routes uses
the same `startDevServer` ready and `/en` first-response path as Copies.

Acceptance pins the mounted return path and the locale Calendar source, and keeps the existing Copies
page/browser cases. Loan route stories mount actual consumers with contract-shaped illustrative fixtures for
open/due/undated, returned history, concealed context, exact uncertain retry and conflict recovery. Existing native
and browser acceptance remains with the verifier; these fixtures claim no native or visual pass. Public contribution on LabelShelf is live id/kind/displayName,
id-free Deleted account/organization, or null unknown; loan counterparties stay loan-owned.

Cross-capability receiving keeps the existing exposure parity assertion narrow: run only its operation-to-group
case from `closed-controls.test.ts`, together with Home Continue admission and viewer-exposure lifetime, before the
Copies journey. The remaining closed-controls browser cases stay out of this selection. The Worker denied-file
loader resolves `/src/...` and realpath aliases before its browser guard; the served-startup case must still load the
Worker while browser reads of those files remain denied. Web exposure maps mounted `definitions.import` onto `definition_publication`, and the generated client supplies
`definitions.imports.post`. Parity keeps that operation-to-group case.
Worker SSR resolves TanStack Store's `use-sync-external-store/shim/with-selector` import to the local ESM adapter;
the package entry is CommonJS and reaches Workerd with a runtime `require` call. The browser keeps the package
implementation. Focused checks regenerate Paraglide when the generated message index refers to a module missing
from disk, even if the top-level output timestamp is fresh.

The native focused case does not yet cover concurrent create/disposal, foreign accounts and owner retirement,
concealed-person threats, lost-acknowledgement refresh, stale-cursor recovery or independent 64/512/4096 cost cases
for every pool. Complete measured costs for admission/currentness, SQL, locks, dispatch, receipts, hydration,
serialization, retention and cleanup remain unverified.

## Acceptance

The [mounted native journey](../../../services/kernel/test/library/loan-http.test.ts) covers exact create and return
receipt replay, one open loan per copy, inclusive due dates, overdue state, extension and stale revision,
disposal and deletion refusal while a loan is open, repeated return conflict, and returned history after copy
deletion. The date and model suites cover the calendar and lifecycle rules independently.

The same native suite opens an exact borrowed Loan after extension, compares its admitted presentation with the
open list, and rejects a return against the old revision. It then returns the current Loan, deletes the Copy and
reopens the retained record with its terminal status. A same-route outsider gets the missing outcome and a
read-only owner can see the Loan without receiving return, extension or void advice.

Current-owner credential assertions in [loan-current-credential.test.ts](../../../services/kernel/test/library/loan-current-credential.test.ts)
cover current and retired credentials on open, history and empty pages, including a floor advance while a response
is delayed. The mounted route also exercises credential retirement during copy enrichment before final admission.

The Web command intent source cases in `apps/web/tests/loan-intent.test.ts` cover replay, definitive refusal,
late effects and credential/source retirement. The selected controls and route story acceptance are described in
[the Web reading contract](../../../apps/web/src/library/loans-reading.md). Execution is deferred in the source-only window.
