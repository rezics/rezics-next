# Moderator workbench cases

## Case reference and return navigation

Selected publication and Realm reports open `/moderation/cases/{reportId}`. The route selects the case through the exact
`GET /v1/reports/{reportId}`. The private read identity includes the selected publication place or Realm.
Web checks an available content destination against the selected place and a Realm target against the selected
Realm. Filters and the cursor restore the return address and never select evidence.

A board, thread or post case reference is `/moderation/cases/{reportId}` with the source queue's `boardId`, `queue`
(`reports` or `resolved`), `status`, `targetKind`, `order`, and optional `realm`, `thread`, `post` and `cursor`.
`reportId` is the stable native reference; the scoped queue fields preserve where the case was opened.
`workbenchCaseHref` on the workbench row builds this reference from the current snapshot. Returning reconstructs
`/moderation/workbench` with that board, queue, Realm, target-kind filter, order and cursor. The case route never
advances through pages to search for an ID. It loads the exact report independently, so pagination or resolution of
the captured queue does not invalidate the link. Unknown and concealed IDs share the unavailable response.

Subject reports stay on `/moderation/catalogue`, where the catalogue report reader independently loads the subject and
its reports. A Subject is never converted to a board, thread or post target. An appeal keeps its native ID on
`/moderation/workbench?queue=appeals&place={boardId}&case={appealId}` with the same cursor. Native `inspect` must select that exact ID independently of the pending page, including
resolved appeals. Missing inspection is unavailable and never triggers scanning or a refill. This report case page does not imply a platform-wide appeal.

A case opened from [Staff tasks](../staff/README.md) returns to that staff visit. A catalogue case opened from
the workbench returns to the originating catalogue filter, order and page. Bind the return to the adjacent
history entries and reader. Recheck the list on arrival. Opening an independent link grants no return state.

## Catalogue decisions

Keep the selected target and submitted evidence separate. Show the admitted current label and retain the exact
target ID when the public record is unavailable. A retry belongs to the command's original report and target
even when another row is selected. Session-bound commands send the current CSRF header.

Subject visibility and report outcome are independent observations. A visibility receipt confirms the change to
the Subject. Only a report read confirms its [resulting outcome](../../../../services/kernel/src/content/README.md).
After hiding a Subject or taking down a manuscript with an open report, check that exact report
under the same visit and reader. Match the report, target, revision and submission time. Omit internal notes.
Only a matching pending report permits three further visible checks after 1.5, 3 and 6 seconds. A failed or
still pending observation keeps the command receipt and offers another read. A change in identity or scope
hides the case. Keep the receipt bound to the submitted report while inspecting another one. A new decision
on a different target starts with an empty reason and ends observation of the earlier receipt.

Restoration leaves resolved reports closed. An ordinary missing Subject with an admitted report list can offer
a restoration request. A redirect, refused report read or failed load cannot establish that condition. The writer
checks the applicable Global permission independently for each command.

## Team coordination

A publication, Realm or exact catalogue case displays the current assignment and the ten most recent internal
notes from its admitted moderator read. Current dismissal advice gates edits. Claiming, releasing, offering a
transfer, cancelling an offer, changing priority and writing a note use the [Content triage contract](../../../../services/kernel/src/content/moderation-contract.md#report-assignments-priority-and-internal-notes).
Offers leave the original moderator responsible until the recipient accepts. An acknowledged command triggers
a separate exact inspection. A conflict or an uncertain delivery also checks that report once, without a command.
Show the current assignment and notes to the same prepared reader. Retain a note draft through conflicts and keep
the original key, revision and intent for explicit retry after an uncertain response. Another moderator's changes
cannot confirm this request. A failed inspection or a revision older than the last observation or confirmed write
keeps new decisions locked and offers a read-only retry. Never clear a note on a read alone.

## Read and disclosure boundary

The route makes one exact report-resource read. The moderator response composes the retained report, its exact
reported post revision, current target state and destination, and current dismiss/takedown advice. Parent moderation
authorization precedes report detail, reporter disclosure and evidence. The reported revision remains separate from
current target availability. A concealed or unavailable current target supplies no body, destination or takedown.
The moderator can still dismiss the report when the response independently permits dismissal.

The reported revision must match the native revision ID and the reported Post or the Thread of its opening
Post. The exact revision link uses that Post ID and opens in a new tab. A disclosed current Post links to its
anchor in the Thread. Current Thread links start at the opening. The document readers check access again.
The queue and case never fetch additional target documents or media presentations per row.

The browser visit is bound to the prepared private reader, QueryClient, current session and route navigation. Scope or
session retirement hides the case and retires its decision controller. The mounted form clears on retirement; pending
native settlement cannot update a successor visit.

## Decisions and recovery

The exact case shows advised decisions immediately after the evidence. Board lists keep review behind each
row’s disclosure. Both use `ReportReviewCard`. Dismissal closes only the selected report and sends no draft
reason. Keep it separate from the current revision, required reason and takedown button.
Dismissal sends `POST /v1/reports/{reportId}:dismiss`
with the original idempotency key. A takedown sends `POST /v1/{threads|posts}/{targetId}:takeDown` with the
reviewed current revision as `expectedRevisionId`, a required 1–1024 character reason and the command's
idempotency key. Both commands use current credentials and repeat native authorization.

Keep the confirmed action, submitted reason and independent team draft in place. If the moderator selected
queue return, follow that decision directly. Otherwise check the same exact report once, including after
a revision restriction. Only a matching pending projection permits up to three further visible checks after
1.5, 3 and 6 seconds. A failed or still pending observation offers a read-only retry. A conflict or unavailable
command checks the same case once, retains the draft and clears the prior restriction choice. If the server
requests a wait, keep recovery explicit. No read repeats a command or opens a restricted original or a
separate rule revision.

Match the reader, visit, report, target, reported revision and submission time. A changed identity or refusal of
the exact read hides the case. Keep unavailable current or reported content visibly unavailable. When delivery
is uncertain, name the attempted action next to recovery. Allow only the exact retry with the original sender,
credentials, key and operands. Other refusals require explicit recovery.

Appeal resolution continues to use the existing minimal owner-scoped `AppealResolution` controls and native
`POST /v1/moderation-appeals/{appealId}:resolve` command on the selected workbench appeal. The original decision,
statement and target reference remain separate from the current destination. The selected presentation uses only the
native allowlisted appellant display name and handle plus the current board/thread destination reference. It never
falls back to `appellantId` or reads a current target body. Concealed and unavailable context keeps the appeal and its
resolution visible. Appeal reads do no per-row target, identity or media hydration. The independent selected
presentation consumes one exact appeal and its resolution, never a matching row from the pending page.

Decision: show only native appellant display names and handles and the current board/thread destination IDs; never
fall back to appellant IDs or render current target bodies. Keep concealed and unavailable states explicit.

A session, board, queue, page or reader replacement retires the mounted case or appeal and its command authority.
Uncertain retry keeps the original sender, credentials, key and operands. Authoring departure uses the existing
report-review and appeal navigation contexts.

## Inspection recovery

Decision: retry a selected appeal inside its mounted workbench owner with the identical captured search; do not
invalidate the route or refresh a pending or uncertain resolution. A keyboard retry returns focus to the next
recovery control or admitted workbench boundary. Pointer input, moved focus, departure or session retirement cancels
that handoff. A pending or uncertain resolution blocks refresh and retry reads. Uncertain recovery continues
to use only the original frozen command and sender.

A definitive resolution conflict starts one read of the same selected appeal under its original browser visit,
reader, scope and cursor. Check the exact decision, target, submission, source partition and epoch against
the prior inspection. The read has a ten-second deadline. A failed read offers an explicit read retry.
Show the rejected choice and statement apart from any independently observed resolution. If the same appeal
still admits a decision, restore the text as a draft. Only a fresh choice can send it with the new inspection's
native session and a new key. A resolved command already supplies the outcome. A refusal of access and an
uncertain command never start this read.

## Composed generated binding

The installed root client exposes board/thread `inspect`, `selectedAppeal` and final page `provenance`.
Both private appeal readers and the workbench use that installed operation, with the captured cursor and selected ID.
A successful exact read admits the selection and its opaque response header together; missing or malformed
selection, token or provenance discards the whole page. No pending row substitutes for selection.

The local composed inspection admission seam checks the selected ID, explicit pending/resolved field, source
partition/epoch and exact position against appeal-ID-bound final source observations, and actor/client/authentication epoch against the same
credential used by the successful native read and the prepared private reader. It requires the opaque native response
session header. The browser's prepared reader independently checks its current session fingerprint and retires on
replacement. Native provenance is an observation, not command permission; `canResolve` remains advice.

Decision: carry the opaque native response session token only on an admitted private read and its original frozen
resolution command; never decode it, render it or reconstruct it from provenance. The command adapter sends that
original token unchanged. A current resolved observation cannot settle an uncertain command or replace its sender,
CSRF headers, key, outcome or statement. A changed `canResolve` hint does not prevent that original explicit retry;
native authorization and idempotency still decide its result.

Decision: require every returned row and exact selection to match an appeal-ID-bound final source observation in
partition, epoch and exact position; missing, malformed, foreign or replaced coverage discards the whole inspection.
Parent provenance independently binds authorization and never supplies fallback row coverage.

Decision: an appeal opened from a listed row carries keyboard return focus only through its exact admitted selection
and the captured admitted queue address. Pointer input, changed selection, reader or session replacement, and a row
that is no longer present cancel the handoff.

The provenance type comes from the existing Board/thread callable. While the generated declaration lacks the
producer’s additive observations, the reader uses a runtime validation seam on that response and keeps the installed
type intact. No new native DTO or endpoint is authored by Web.

Decision: observations must be an own response property; inherited observations cannot admit a selection. Keep the
runtime seam until the complete-input publisher supplies the installed callable field. The mounted transport case
connects admission, lost-response exact command retry, acknowledgement and an independently admitted resolved visit
with the captured queue return; it does not replace native HTTP, installed publication or browser acceptance.

Decision: `provenance.source` remains the authorized parent observation; `provenance.sourceObservations` carries one
appeal-ID-bound final source anchor for each returned pending row and exact selection, without authorizing the parent read.

## Cost

### Cost: selected report inspection

- **Touches:** one exact report reference read, one parent moderation authorization before and after retaining the
  report, one exact private report read, and a final exact reference check. The composed read adds at most one exact
  reported-revision selection, the existing native reported-revision reader, one current target selection with its
  bounded containing Thread/Board observations, and one current action-advice authorization. It never calls a report
  queue reader. A [cited community rule](README.md#cited-community-rules) can add one independent revision read.
- **Bound:** selection is one `reportId`; report evidence retains its existing 4096-character limit. Revision and
  target content use the existing point readers and their body, label, actor and nested-disclosure limits. The result
  has one report, at most one reported revision, one current target and one rule excerpt. Withheld branches omit
  target values and destinations.
  Queue, unrelated report, revision and authority history do not expand selection cardinality.
- **Growth check:** the route transport regression proves an exact GET and no queue/target list calls; the native
  focused journey covers a pending report outside the first queue page and denied/unknown concealment. Independent
  256/1024/4096 source, authority and serialization growth measurements remain deferred; no physical-work ceiling is
  claimed here.

- **Touches:** one board or thread Appeals GET per explicit pending read; no Account, Media or current-target
  reads. Each exact inspection and explicit selected retry performs one identical captured composed read without
  scanning or refilling. The resolution
  adapter echoes the original opaque native session token unchanged, with the original key and operands. Pending or
  uncertain resolution blocks refresh and retry reads.
- **Bound:** one page of at most 20, one optional exact selection, the native continuation and one original command.
  Recovery retains one current projection, one in-flight read and one focus handoff, without a page history.
  An empty page with `next` stays sparse. A missing selection is unavailable even when the page contains its ID.
- **Growth check:** the focused inspection-boundary and current-selection tests retain sparse pages, reject invalid
  evidence and connect same-command recovery to a fresh exact read and captured return address. These transport tests
  do not measure physical database work; native all-pool growth acceptance remains required.
- **Growth:** pending adaptation retains the native page in O(rows + admitted bytes), with no deduplicated enrichment
  graph. Provenance validation is O(rows) with constant-size source comparisons. Inspection and same-input retry do not advance or refill the queue. Keyboard recovery adds constant work. Command retries retain the same sender, CSRF headers,
  frozen body, key and operands; they do not reread or recover request identity.

## Manuscript appeals from a catalogue report

An exact manuscript report on the catalogue page can open the pending appeals for its document. The reviewer
stays on that report. Each read of `GET /v1/manuscript-documents/{documentId}/appeals` requires its own Global
authorization and a matching browser visit for the exact address. The queue covers the document across decisions.
There is no platform-wide list, discussion alias or manuscript body read.

Opening, paging, refreshing or returning to the list follows empty authorized pages, up to four reads in ten
seconds. The first visible result ends that turn. A later invalid or expired list cursor can return to the
same document’s first page once within that limit. Explain the return and retain previous visible positions
only within the current traversal. A remaining continuation stays available. Pause follow-ups when hidden or
offline. A server wait, failed read, cycle or second expiry requires explicit recovery. An exact inspection
uses one request and never changes page or selects another appeal.

The list exposes appeal and decision IDs and submission time. Inspection sends the selected appeal ID as
`inspect` alongside the captured cursor. The selected result must match that appeal, decision and document,
independently of the pending rows. The prepared reader, native session, source observations and exact resolution
operation must agree. Unavailable or changed evidence clears the detail. Only the current appellant presentation,
permitted statement, decision, unavailable target and any retained resolution appear. A reversal cannot restore
an erased manuscript.

An unresolved exact inspection with explicit `canResolve` and current browser command admission uses the existing
`AppealResolution` form and `POST /v1/moderation-appeals/{appealId}:resolve`. Drafts and pending or uncertain
commands prevent replacing the report or appeal. The shared departure prompt protects route changes. An uncertain
result retains the original statement, sender, opaque native session and idempotency key for explicit retry.
The same conflict rule applies here with the report's browser visit, document, cursor, selected appeal,
decision and revision. The projection independently checks native provenance on each admission.
Return reads the same queue cursor again. Replacing the report or browser session retires the selection and fences
late responses.
