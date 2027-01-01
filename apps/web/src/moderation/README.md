# Moderation interfaces

Web owns moderator-facing routes, private reader lifetime and presentation. Content owns queue candidates, case
identity, native scope, projection, authorization and disclosure. Reporter status and the author's decision/appeal
pages remain separate journeys. The workbench does not derive moderation scope coverage from Realm membership or
Realm membership lists. Case review uses the exact Workbench case route or the catalogue review queue.

## Affected-author decision receipt

`/moderation/decisions/{id}` is the affected person's exact private receipt. Content's response contract composes the
retained reason, decision time, deadline, current appeal result, closed `viewer.appeal` advice, optional `targetContext`
and final source provenance in `GET /v1/moderation-decisions/{id}`. The installed generated response supplies
closed advice and context. The final source observation is the producer's opaque `rezics-session-token` response
header, hashed before crossing the server boundary. Missing native source observation keeps the read unavailable.
Web selects that exact endpoint once and never hydrates a post or thread. Available context supplies only current
native publication place and Thread destinations through the existing localized route helpers. Concealed and unavailable
context remain distinct without hiding the independent receipt or native operational reasons. Only native permitted
advice together with current browser command admission presents the form. Authorship, readability and browser time
never create appeal authority; the appeal command repeats native authorization.

Decision: bind the final opaque native session header as the decision source observation, independently of the prepared
reader origin; never decode it or invent an actor/session/source response DTO.

The [private-reader guide](private-reader-lifetime.md) records retirement across account, session/CSRF, locale,
exposure, route and native source replacement. Explicit recovery admits a fresh visit. An uncertain command retains
its exact decision, statement, key and credentials for explicit retry; acknowledgement and current readback remain
independent. Original intent, drafts and late callbacks retire with the visit.

When the affected author's decision contains an existing appeal, its appeal section can check the exact appeal
receipt through `GET /v1/moderation-appeals/{id}`. The response must match the displayed appeal and decision
IDs and the original private reader before the current outcome is shown. The existing decision and Inbox routes
remain the places to rediscover the appeal.

Web confirms submission from the native creation receipt with an appeal ID and session header. When
readback includes an appeal, its ID must match the receipt. An exact appeal check can update the outcome
of a Thread, Post or manuscript appeal. When that check first observes a resolution, Web reads the same
decision once for the review text and current target. An ambiguous submission also reads the decision once.
Neither read acknowledges a command. A definitive conflict uses its existing decision readback before
offering a correction. Keep the draft and require a separate submission.
An explicit access refusal or reader replacement retires the private view. Temporary failures leave an
unconfirmed command available for exact retry. A delayed response cannot write into a different visit.

### Cost

- Touches: one selected composed decision read plus existing session preparation; one explicit appeal command and
  one selected current decision readback after submission. Only a confirmed appeal ID still missing from a
  successful read can trigger up to three visible follow-ups. Stop at its first appearance. Checking an existing
  appeal is explicit and can require one composed read for newly completed review details.
- Bound: one decision ID and one visit. There is no target hydration, queue scan, polling of human review, persistent draft, or
  accumulated receipt history. Statement, optional context, advice, draft, original intent and readback live only for
  that admitted visit.
- Growth: Content's current schema declares no `maxLength` or byte cap for retained decision statements, appeal
  resolution statements, or context titles. Appeal submissions have `maxLength: 2000`; takedown reason writes have
  `maxLength: 1024`. Web varies supplied text/context and unrelated fixture history while asserting one selected
  response. This does not bound Content's nested native reads or serialized bytes; Content/controller owns that
  physical cost evidence.

## Interface hierarchy

Name the selected scope once. A current read admits the queue and its navigation. Each action still needs
its own authority. Show the submitted reason once and compare the reported revision with the independently
available current content before the review action. Exact report, appeal, decision and target references stay
selectable in disclosure controls. Dangerous action operands remain visible beside the editable reason before sending.
Unavailable target context does not conceal the retained receipt or its independent appeal status. Queue and History
return frontiers, focus recovery, original uncertain retries and feature gates keep their existing owners.

Board Appeals and the exact Workbench appeal share named regions for the statement, original decision and current
target. Each caller supplies current target context from its own admitted read. Workbench queue and Board Decision
History share the Previous, Refresh and First page controls. The queue shows Next with a continuation and names
the particular movement available for retry. History keeps Next with its receipt list and retries the current read.

Board Reports, Appeals and Automated signals show the current task, the selected publication place and a public
return link. A current admitted read supplies one [workspace navigation](../shell/README.md#current-workspace-navigation)
in the desktop rail or phone Menu. The main page retains filters, evidence and editable decisions when the Menu
closes. A closed or recovering read supplies no task links or private title. Recovery stays beside its status.
The Board readers and exact Workbench report and appeal use the same status notice with their own recovery actions.
My Reports, exact reporter and Board Decision History receipts share the native disclosure for selectable references.
Each reader supplies the fields its view may display. Exact reporter receipts continue to own clipboard settlement.
Board review and a retained Catalogue command share a disclosure for admitted submission evidence. An exact case
places the submission, reported revision and independently admitted current context before review. Enable only
advised actions. Identify the current revision for a whole takedown. For an exact case with affirmative
[Post restriction advice](../../../../services/kernel/src/content/decisions-contract.md#reports-about-one-post-revision),
require an explicit scope and identify the selected version beside the editable reason.
Keep the reported revision ID with the submission references. Withheld content supplies only its state.
When supplied with image presentations, reported and current documents keep separate sources below their
respective bodies. The inspection response supplies both observations. An exact case can separately read a
[cited rule](#cited-community-rules). It links disclosed revisions and current content to their independent
readers for full media and source details. The recipient sees the decision outcome
with the disclosed current target and, before submission, the appeal deadline. Missing context never grants
an appeal. Keep the full reason available alongside the appeal on desktop. On small screens offer a jump
to a permitted form and show an existing review before long reasons. A new result stays where the form was.
Explain reviewer visibility before submission. Keep confirmation independent of the latest status read.

### Catalogue review and queue return

The [2026-12-12 reference review](../../../../ref/web/reference-structure.md#outside-references) found GitHub
Discussions kept the selected category beside the results. Keep selection and filters with the bounded report
list here. On phones the list takes only part of the viewport. Selecting a row focuses its evidence and the
return control focuses that row. Selecting the same row again only returns focus to the evidence.
It preserves the draft and leaves any target reread to explicit recovery. Following the distinction between reports and removals in Reddit Mod Insights,
present the recorded outcome separately from the current subject and the visibility command receipt.

Catalogue lists and publication signals keep separate page positions for the same browser session, locale and
queue filters. Each can revisit up to eight earlier cursor addresses, the first page and the offered continuation.
A direct cursor has no page number until the reader restarts. Each destination requires a fresh private read.
No report, evidence or signal body is retained by the page controls.

Request the selected catalogue kind explicitly, including Subject. A list can pass up to three empty native
windows under the original authorization, kind, anchor and ten-second deadline. Stop on any native rows,
a missing continuation, cycle, refusal, expiry or failure. Offer the final continuation when the cap is reached.
Only the displayed window selects a first report for inspection. Previous rereads the earlier displayed anchor.
Switching kinds starts at the beginning of the new queue, cancels the old visit and clears the prior selection.
Exact receipt and current Subject reads never follow list continuations.

An exact Catalogue visit reads one report and omits the list and filters. A same-locale visit from the local
Catalogue workbench reconstructs the queue link from validated queue, order and cursor values. Direct entry
links to the local Catalogue queue. No return URL is accepted from search and no queue coordinates reach the
exact read. Refresh retains selection only if the fresh page still includes that report. Guard departure from
an edited reason and keep the original target, report, action and reason together through uncertain retry,
even when another report is inspected.

On a Catalogue list visit, rows about the same disclosed target show how many reports on this page share
that target, including the row itself. Open the disclosure beneath the selected evidence to compare the
other reports in native order. Each keeps its own report ID, submitted reason and time, disposition and any
reported revision. Version comparisons refer to the selected submission. Opening another report uses the
ordinary inspection and draft guard. Back to report list focuses the selected row in the original queue.

The index uses only the admitted page of at most 50 reports. It matches the selected target kind and exact
target ID, skips missing or malformed references and suppresses grouping if report IDs are ambiguous.
The disclosure does no additional reads and retains no data across visits. Exact report visits have no
group. The comparison grants no target access or decision authority. Each report keeps its own review,
and the existing action receipt remains bound to the original command.

The Catalogue review page can refresh a ready queue, including a sparse or empty page, or its
exact report. Keep the current address and clear evidence while the fresh read is pending. An
edited reason, an unresolved action or an open appeal detail prevents a general refresh. Keep
recovery on the affected receipt while an outcome is unavailable. A confirmed command leaves
independent cases ready for a new decision with a blank reason. Recovery never resends a write.

## Workbench queue and scope

A signed-in moderator enters `/moderation/workbench` and opens one publication place, Realm or catalogue queue.
A Realm filter lists its admitted publication places. Reports about the Realm itself use a separate queue.
Realm management checks `realm.reports` for that queue and `publication_place.reports` for discussions. Exact
advice is bounded by a read deadline. Returning to a scope or reader prepares a fresh observation.

An admitted directory row links its label to the public scope or catalogue and offers the available queues.
Denied or unavailable rows keep their status without links. A moderator can paste a local queue, case or publication signal link that explicitly identifies a publication place, or enter its ID,
choose the queue and open it directly, or open the catalogue. Each destination checks access again.
Return to queues rechecks the captured directory page. Only publication places offer appeals, history and
automated signals. Reports about a Realm and catalogue reports each keep their own submitted and resolved
queues. The catalogue alone links to account reports.

`/moderation/workbench?place={id}` opens submitted reports. Insights and Board links with `tab=appeals` open pending
appeals for that place. An explicit `queue` takes precedence. Task links mark the current page, retain the publication
kind and drop a sibling queue's continuation. Workbench queues retain the independent directory return. History retains the exact appeal,
filters and queue cursor for return. Keyboard return focuses the task heading even with the phone Menu closed.
Discussions and Reviews have separate page histories. Target and order filters stay with report lists, and Pending
and Reviewed stay with signals. A task change goes through the existing unsaved-work checks.

Reports, pending board appeals and resolved reports are distinct queues. Reports use native `status=pending|resolved`
with `targetKind` and `order`; appeals use the board's pending list. Continuation uses the native queue cursor. Each
row retains its independent report or appeal ID and selected queue snapshot. Catalogue reports require current Global
`moderation:read_reports`; the catalogue has no native appeal queue. The queue reads installed native list declarations
only. It does not hydrate target documents or reported revisions. Private evidence and appeal statements appear only
when that list returned them. Denied, unavailable and retired reads render no cases. Viewer or session replacement
retires the mounted private owner. Installed list failures use the numeric top-level HTTP status: 400/409 cursor
failures remain stale, 401/403/404 deny Reports or close Appeals, and 503 keeps Reports retryable and Appeals
unavailable. A ready empty Appeals page retains Refresh without rows or resolution actions.

The local public directory contract in `workbench-queue/directory.ts` is backed by the installed
`nativeModerationDirectory` adapter and generated `GET /v1/me/moderation-directory` call. Unselected discovery reads
that native page and admits only the supplied scope labels and queue advice. A sparse page with continuation
does not establish complete coverage. See
[Installed producer bindings and remaining limits](#installed-producer-bindings-and-remaining-limits) for the current
binding and acceptance boundaries.

### Public directory consumer contract

A page has closed `state` advice. `preparing`, `unavailable`, `denied` and `stale` retain no items or continuation.
`ready` has at most 20 items, nullable opaque `next`, opaque final native `source` (up to 256 characters) and exclusive
`validUntil`. The horizon must cover both candidate coverage and current actor/authority lifetime, at most 180 seconds.
Each item has a native `scope` (`publication` with `id`, or independently authorized `catalogue`), current `label`, nullable
safe Realm `parent` (`id`, `label`), supported `queues` and closed `viewer.open` advice (`permitted`, `denied`,
`unavailable`). Board IDs and parent IDs are at most 128 characters and labels are at most 1024 characters. Catalogue
has no parent or appeals. No counts, reporters, evidence, grants or membership facts cross this seam. Discovery advice
is never command authority. Only native permitted advice creates enabled queue controls or a native destination.

`directoryCursor` is independent of the selected queue's `cursor`; it belongs to the private read key and captured
URL. A failed continuation retries the same search/frontier. The [mounted directory](workbench-queue/README.md) advances
through sparse results in bounded batches. Unknown or malformed source data becomes unavailable. Expired
observations discard all directory labels, cursors and controls. Selection handlers check the original observation and
private visit at activation, so retained or late callbacks cannot navigate with retired advice. The private reader
owns account, credential/session, locale and route retirement and async generation guards.

### Cost: workbench queue and scope

- Touches: unselected discovery reads one native page and up to three more for an empty page with continuation.
  Each explicit directory continuation reads up to three pages. A selected Workbench queue reads its requested
  page and follows at most three [empty windows](workbench-queue/README.md) without directory, Realm membership
  or Realm board-list reads. A selected appeal keeps one exact captured page.
- Bound: the mounted directory keeps up to five contributing pages of twenty records alongside the loader page.
  Each record has up to three queue choices, 128-character identifiers and two 1024-character labels. Each page has
  a 256-character source observation and 4096-character opaque cursors. The last twenty cursor addresses
  guard against cycles. Queue reads retain one native page, up to eight earlier cursor addresses and the
  offered continuation. No target or reported-revision hydration or queue rows from prior pages are needed. These
  browser bounds do not establish native materialization or work bounds.
- Growth check: `tests/moderation-directory-consumer.test.tsx` covers consumer admission and retained limits. Native
  candidate, grant, membership and repair populations, final disclosure observations and actual worker operations
  remain producer/controller work; no native Cost claim follows from these fixtures.

## Workbench case and exact appeal

A Board, Thread, Post or Realm case uses `/moderation/cases/{reportId}` and selects that exact report independently
of queue pagination. Its captured scope, queue, status, filters, order and cursor restore the return destination.
Unknown and concealed IDs share the unavailable response. Realm case inspection requires both ordinary
container read and exact report-read authority. The case offers native dismissal advice and keeps lifecycle commands
at their owning resource. Subject reports remain on `/moderation/catalogue`. See the
[case and appeal guide](workbench-case.md) for the source, disclosure, retirement and operation Cost boundaries.

Report, decision, appeal and target IDs remain distinct references. The case route uses the stable report ID, and an
exact appeal selection uses the native appeal ID.

An exact appeal selection preserves its native appeal ID and captured workbench search. It is independent of the
bounded pending page and is never resolved by searching, scanning or refilling queue rows. Its presentation keeps the
original decision target separate from the current board/thread destination; it uses only disclosed appellant display
names and handles, never an appellant account ID or a current target body. Pending board and thread reads do no per-row
target, identity or media hydration. Board targets remain operational appeals.

Case dismissal and takedown continue to use the existing review commands. An uncertain command retains its original
sender, credentials, idempotency key and operands for explicit retry; current readback does not replace that intent.
An appeal resolution acknowledges only its matched native appeal ID; RFC9457 `idempotency_conflict` remains a definitive conflict rather than uncertain delivery. Selected workbench retry stays inside its admitted private reader and preserves the exact search, including the appeal
selection and captured cursor. Keyboard recovery returns to the retry control or workbench boundary unless focus moved
or the owner retired. Pending or uncertain resolution blocks refresh until settlement.

## Installed producer bindings and remaining limits

Connected list and case reads are `publication-places/{placeId}.reports`, `publication-places/{placeId}.appeals`,
`realms/{id}.reports`, catalogue reports (with status and order forwarded through the existing catalogue client
seam), and exact moderator report inspection at
`GET /v1/reports/{reportId}`. Exact case inspection takes the report ID independently of queue pagination.
The reader checks any disclosed destination against the selected scope. Workbench rows preserve their report
or appeal ID when opening the corresponding case, catalogue or appeal destination.

Scope discovery uses the installed `nativeModerationDirectory` adapter and generated
`me.moderation-directory` call. Board and thread appeal reads forward the selected native appeal ID as `inspect` and
admit the matching inspect reply. Decision uses the installed closed appeal advice and presents its form only for
native `permitted` advice with current browser command admission. Catalogue appeals have no native list. These
bindings do not establish native outcomes, candidate completeness, browser acceptance, or physical work and
serialized-size bounds. Those native, browser and cost acceptance gaps remain with their respective
producer/controller integration; native commands remain authoritative and retain their original sender, credentials,
key and operands.

## Bulk review focus regression

Bulk review focus recovery is keyboard-only. Its regression sends Enter before activation and compares DOM focus by
Boolean identity. The bounded-memory incident came from a failed HTMLElement assertion after a programmatic click
skipped that keyboard intent, causing Bun to format the large Happy DOM graph; no production render/subscription
loop was reproduced.

The integration command is
`bun apps/web/scripts/focused.ts --private-network -- bun scripts/moderation-memory-regression.ts`. Its guard samples
process-tree RSS and cgroup usage every 10 ms, fails at 1,700,000,000 bytes, and applies 60-second isolated-case,
120-second file, 480-second combined-suite and 600-second overall deadlines. Integration owns running it with the
same-process moderation suites; the command and guard contract do not establish an executed acceptance result.

## Cited community rules

A `realm_rule` report on a Post or Thread keeps its [submitted rule reference](report-rule.ts) separate from
the reported revision. History and queue details preserve the rules Post, its revision and the heading block ID.
Staff assignments show the reason and link to the case. Lists and related-case lookups make no rule reads.

Only after checking the exact report and its owner or moderation scope, the receipt and case readers can make
one private, uncached revision GET with the same credential. They match the published Post, revision and
[section ID](../../../../packages/document/src/realm-rules.ts) in the original Text document, bounded to 64 KiB.
The title, ordinal and plain wording of that section accompany the reason. The link opens the exact revision
in a separate tab. Reordering or adopting a newer version cannot redirect the citation. A missing ID, unavailable
source or expired three-second read leaves the report intact with an unavailable notice and no rules link.
A moderator can still inspect a retained report after reporter erasure removes the citation.

## Own reporter inventory

`reporter-history/model.ts` derives the query and response from the installed `@rezics/client` declaration for
`GET /v1/reports/me`. `read.ts` uses that generated callable with private no-store transport and validates native
ownership, disclosure advice, exact safe destinations, selection and the original retry frontier before retaining
rows. The server prepares the signed-in session once and accepts only cursor and exact report selection; there is no
browser account selector. A native session header fingerprint remains independent from the prepared reader origin.
Preparing, denial, cursor expiry and dependency failure remain distinct from an empty ready page.

My reports is a localized, signed-in Library destination backed by public native exposure. Web admits a visit through
the current session incarnation and native account authorization; it does not require a private-control operation
grant. The served route uses one replacement page, exact selected-report confirmation and a fixed local return
carrying its opaque cursor and original selection. Session, credential, exposure, locale, source and
navigation replacement retire the visit.

The public report dialog names the kind of item and includes the supplied discussion or Subject title when available.
A failed or expired verification offers another challenge in the same form. Retry preserves the draft and never
submits it. An uncertain delivery opens a separate recovery dialog. Closing it preserves the same request
for fresh verification in the current visit. Stopping retry drops that option without withdrawing a report.
The receipt link and history show a short copyable report reference.
Use the exact report ID for navigation and selection. Compare history references against the admitted page
to distinguish similar reports. Keep the copy control separate from the link that opens a report.
A reason code without a known label remains available in the history details.

Each admitted history entry includes its own report GET. A single ListRowLink opens that exact private
receipt under fresh reporter admission. Keep the target reader and reference disclosure independent.
The history cursor binds the original native selection, including its absence. Reuse both operands unchanged
on return. A local fragment identifies the opened report for focus among newly admitted rows. It never
selects a report in Kernel. The current visit remembers that ID for browser Back. If the row disappeared,
show the missing-row message and focus the heading. Never substitute another row.

### Reporter reading hierarchy

Show the outcome and reason together above the public target label, then the submission and review times. An
unavailable target has no label, target ID, kind or destination in history markup or attributes. It still has its
own report reference, outcome and exact status action. Report and submitted-revision
references remain inspectable in a native disclosure; available target references never substitute for report identity.
Unknown native reason strings remain readable. Rows keep native order and frontier, with no lookup, hydration or
invented context.

The row outcome describes the history observation. The receipt leads with the fresh outcome. Before withdrawal,
show the submitted target kind and full ID separately from the full report ID. Repeat both in the confirmation.
An available account can show its current public @handle only from the same [exact receipt](../../../../services/kernel/src/content/reports-contract.md).
Otherwise show the current availability and keep the submitted reference, even for a missing target. Never
reuse a history label, route text or earlier handle. Only history offers a separate target action for a supplied
public destination.

On phones the timeline follows the submitted reason and evidence. Times use UTC and describe only observed
events. A missing review time on a resolved receipt is explicitly unavailable.

History maps disclosed Thread, Subject and Realm resources to their localized Web readers. A Post opens
the exact submitted revision when present. A Post ID alone provides no Web destination. No native API
address appears as a reader link. After access loss or session replacement, the recovery link opens
My Reports without a report ID or cursor. The original reader can still return to its admitted selection.

An opening links to the localized opening Reader with the reported revision. A changed public introduction
requires a separate action to open the new version. The link cannot retrieve a historical draft.
For chapters, history supplies a publication release, occurrence
and optional language but no body digest. Only activating Read chapter asks the Reader server function for current
publication metadata, the frozen release when different and one occurrence. It reads no chapter body. The same
signed-in reader and history page must still be current. The admitted release, occurrence, served language,
manuscript document and submitted revision must all match before Web opens the localized chapter with the returned
digest. A fallback language or a changed selection leaves the reporter on the page with a retryable action.
History exposes neither the native body URL nor an unpinned chapter link.

While the current exact report is pending, its status page offers a confirmed withdrawal. The dialog includes
the reason, submission time and a short excerpt when evidence exists. Focus starts on Keep report and dismissal
returns to the trigger without sending a command. On confirmation Web sends the one
report ID through the same-session CSRF-protected server action. An uncertain delivery retains the command key
for retry within the visit. A dispatched command triggers one fresh exact report read under the original
browser and reader binding, even if the response was lost. Only a matching withdrawal receipt confirms the
command. If the report is still pending after confirmation, retain the receipt and hide old evidence. Check
the report up to three more times while visible and online, without reading a rule for a lagging pending report.
An unavailable read or a remaining delay after the last check offers read-only recovery. A refusal and
an uncertain delivery never start a series. The first current terminal read can admit the new native position even after
an intermediate pending response. A refusal alone never confirms withdrawal. The status and history show
the withdrawn outcome and keep the original submission available.

Loading drops private rows and controls. While visible and online, an admitted empty preparation retries
the same address. A ready, empty window can follow a fresh native cursor immediately unless an exact selected
report or a status return must stay at this address. Share a budget of three follow-up reads across both cases,
waiting 1.5, 3 or 6 seconds when preparing. Each follow-up needs the same browser visit and a server check of
the original reader against the exact requested operands before the native read. Stop on a repeated cursor,
expiry, failure, changed source or reader, meaningful rows, or a terminal empty window. A remaining delay or
sparse continuation offers explicit recovery. A source or reader mismatch requires fresh history admission. Exact status loading, failure, closed platform
and concealed report retain the history return without old submission fields. Journey, coordinates, private-reader,
clipboard and cancellable keyboard-focus owners are unchanged: keyboard status entry or return orients only the
current reader; pointer use and later focus movement do not request orientation. Source, account or locale replacement
retires the old visit and focus request. Controls wrap and retain 44 px targets and visible focus in all eight locales.

Presentation adds O(N) supplied-row rendering, zero I/O, scans or private persistence to the existing one native
history page and one deliberate exact status read. Acceptance covers a single recognizable outcome, independent
target/status destinations, deliberate selection/status entry with exact cursor return, and retained unavailable states.
Story fixtures illustrate these states; they do not establish native, keyboard, phone, theme or locale acceptance.

Decision: a missing configured native origin remains unavailable, including development; never present fixture data as a delivered inventory.

Decision: My reports retains up to eight admitted predecessor coordinates, current and one staged target per eligible
Router/QueryClient visit. Coordinates contain only opaque cursor and report selection operands; there is no cursor
length or response-byte bound. Previous rereads exact operands; First preserves selection, while changed selection
starts its own first window. Only an admitted ready private page commits staged movement; failure retains its exact
Retry target. Forward movement after Previous abandons the old branch. The loader remains the sole served publisher.
The fixed exact status return preserves coordinates, never the old reader. Browser incarnation, locale, source or
independent navigation replacement clears them. Existing localized Previous and First page vocabulary is reused.
Keep one replacing page (twenty ordinary rows plus one selected row) without caching private rows. An automatic
forward step replaces the blank address and keeps its displayed page number and predecessor. In addition to the
ten navigation operands, track at most three visited cursor values during this handoff. None has a declared byte bound.

### Cost: own-history consumer read

- Each attempt prepares a session, requests one mounted own-history GET and validates the response and source.
  A user navigation can trigger at most four attempts, each with a ten-second browser read deadline.
- Bound: one page with at most twenty ordinary rows and one exact selected row; no target or identity hydration,
  page search, total calculation or row accumulation. The wire validator does not establish a native materialization
  or serialization byte bound.
- Growth check: focused consumer cases pin exact endpoint/operands, sparse and preparing results, selection,
  private projection and safe advice. Native independent-population growth remains controller/producer work.

The localized route prepares each replacing private visit from closed cursor/report operands. Continue, Previous, First, selection and
restart commit browser history; refresh and retry prepare the same address again. The retired visit cannot publish
alongside a route loader. Selected status and its validated local return use these same operands, with one keyboard
focus ticket that retires on movement, navigation or browser incarnation replacement. No private pages are cached in
this handoff. Native execution remains controller-owned.

`reporter-status-model.ts` narrows the installed root response's own-submission branch for Board, Thread, Post,
Subject and Realm. It preserves the submitted reference and disposition independently of target availability;
only history's admitted native advice can navigate to a target.

Decision: an own-history visit retains one replacement page and exact selection; failed movement retries its original operands, expiry restarts explicitly, and locale or native source replacement retires the visit.

Decision: My reports opens at `/moderation/reports`; its status return uses a fixed local destination carrying the exact cursor and selected report ID.

`reporter-history/journey.ts` owns prepared browser admission and page replacement through the shared private-reader lifetime; the localized Reports route mounts it through `view.tsx`.

Decision: served history next/previous/first/select/restart commit closed route operands; retry/refresh reload the same address. The loader alone publishes each new private visit, and sparse frontiers retain continuation without claiming completed emptiness. Invalid status return operands recover to My reports.

## Exact takedown from report review

A Post or Thread takedown from Board or Workbench review sends the current Post revision shown in the evidence.
For a Thread, this is the current opening Post revision. Submitted report evidence remains an independent historical
read. A missing current revision prevents takedown. A native 412 retires the reviewed command and requires a current
read before a new decision. An uncertain acknowledgement retains the same target, revision and idempotency key.
Native dismissal advice may still permit resolving the report when its current target has already been taken down.

## Publication signals

The review destination at `/moderation/publication-signals/{placeId}` is reachable from the admitted publication-place queue in the Workbench. The read delegates authorization and target disclosure to the native
`GET /v1/publication-places/{placeId}/moderation/publicationSignals` route. Web prepares the session once and retains one uncacheable,
10-item page. The normal entry opens Pending. Reviewed opens the same place's retained reviewed signals. Changing
the queue starts at its first page, and pagination retains the current queue and opaque cursor. The route owns the
signed-in visit, place, queue, cursor, locale and session replacement. The requested cursor anchors the displayed
page. Only an empty native window with a new signed continuation allows another read. Follow up to three under
the same authorization, place, publication kind, queue and ten-second deadline. Keep at most four visited
cursors and one ten-signal window. Stop on any rows, terminal emptiness, a cycle, expiry, cancellation,
denial or failure. A longer run of suppressed windows retains the explicit continuation at the last cursor.

A rapid-posting signal shows its detection time and rule threshold with an exact Post and revision reference.
The inspection link opens the ordinary current Post reader with the native Thread and Post IDs. Open the recorded
version separately through the exact revision reader and its current disclosure check. Optional automated assessment
advice may disclose its category, confidence and priority. Signal rows retain native order.

Only the native mark-reviewed advice and a current private command owner present Mark as reviewed. The POST uses
the exact publication place and signal IDs, the same-session CSRF token and one idempotency key. A lost response retains the
original operands and sender for an explicit retry. A later refusal leaves the pending acknowledgement unresolved.
The exact native confirmation replaces the button on that row, and keyboard activation hands focus to the receipt
within the same visit. A queue read cannot confirm an individual command. Never refresh away the current
receipt or an unresolved retry. Opening Reviewed or refreshing Pending explicitly loads the chosen queue.
