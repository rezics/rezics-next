# My ratings

`/library/ratings` is the private account view of the native current-vote inventory. The row's original
`(questionId, targetId)` is its identity even when its admitted Subject summary points to a merged terminal. The
summary is opened through the localized Subject route; the native `subjectHref` is never used as a browser URL.
Public figures, source statistics and Library membership do not come from this inventory.

All, Public and Private use native audience selection on shared questions with separate cursors.
Both owner surfaces link to [My questions](../personal-questions/README.md) independently of this
inventory’s contents. Public profiles expose neither the link nor any personal question or score. The owner’s Ratings tab in
Library records uses the same reader, editor and exact-key readback. An editable vote shows its saved
visibility. Save sends the new audience, units and expected revision together. A change that moves a row out
of the current selection removes it without refilling the window. A filtered page never seeds a different
audience. Public profile links always use the anonymous account endpoint, even for the account holder.
Only a current public handle and disclosed ratings are shown there. Each public vote links to its Subject.

The personal navigation contribution places My ratings before Consumption history, preserving existing import
positions. The shared shell remains the navigation renderer.

The route reads the installed native page through the generated `@rezics/client` operation
`me['rating-votes'].get`, and its page and row types come from that operation's published response. A server-only
closed validator in `response.ts` still admits each page before use. Vote PUT, DELETE and exact original-key readback
use the same typed client. The producer owns identity resolution, question lifecycle, suppression, write admission and
readback. Do not broaden the Subject assessment writer.

The page renders at most twenty original keys in native question/Subject order and keeps the opaque cursor byte for
byte. The standalone and embedded readers follow up to three empty continuations
after admission. Replace each empty address, keeping the previous visible group
for Back. Stop on a repeat, refusal, failure or the fourth page. A return to an
exact original pair and an on-page removal keep their outcome in place. A same-key
update retains its position. A clear removes only that visible row.
The next page is always a fresh native request. A dependency failure exposes an explicit retry at the identical
opaque cursor, even when no successful read remains. Signed-out/revoked access, unavailable dependencies, empty
terminal pages and concealed empty pages with continuation have separate outcomes.

Opening **My ratings** from a review keeps the editor in its original tab. On the ratings page, retry
an unavailable sign-in check through the browser session query. If the signed-in reader's access check
failed, retry that observation's exposure query. A refusal ends recovery. Once admitted, retry a failed
page preparation or inventory read at the same audience and cursor. A completed preparation failure
can explain a failed page move without supplying an account, answers, action advice or a return target.
Only a matching current read can commit that move. None of these retries sends a rating command.

An admitted editable question uses its integer minimum, maximum and step. Retired questions allow only the delivered
Clear action. Merged-source, identity-pending and read-only rows explain the current limitation without command or readback
controls. Read-only answers retain their original pair, scale, zero or nonzero units, change time and admitted Subject
navigation. Read-only advice is separate from retired-question Clear. Clear sends the displayed answer's
revision as [the DELETE query](../../../../../services/kernel/src/rating/docs/votes.md#http).
An admitted conflict checks the exact answer once. The refused command remains
separate from that answer. A new clear still requires confirmation. A missing answer after a refusal reports absence.
An uncertain retry reuses the frozen method, path, query, body and key. Acknowledgement is
reported separately from exact readback. An explicit exact read after an uncertain command reports the current
answer without confirming the original command, even if the value matches; the original intent remains available for
explicit same-intent replay while currently admitted. A clear is confirmed by readback 404. No public aggregate can restore a
cleared row.

After an acknowledged save, a missing exact answer on immediate or later readback removes only the original
pair and reports its absence. The same page and continuation remain available. An unavailable read keeps the
review action, and a missing answer during an uncertain request keeps the original retry intent. Returning from
a Subject to a page without the bookmarked pair focuses the heading if the reader has not moved focus.

Ratings owns the explicit operation/context descriptor, including the currently required `personal_library` exposure.
Web reader infrastructure composes the current viewer, that exposure, locale, route address/cursor and native source for the private
query. It is no-store, has zero query retention, and stays out of URL/history payloads and persistent storage.
Account, credential/CSRF, locale, exposure, address and admitted-reader replacement retire selection, draft and
callbacks. Replaced action advice also retires the form, confirmation and delayed command/readback callbacks; a
later editable row requires explicit selection and never replays the previous command. Returning
from Subject reading requests the current page again and restores focus. Dirty drafts use the shared departure
confirmation; pending or uncertain command ownership requires review before departure.

Decision: inspecting another answer uses that same departure decision. Stay retains the original pair, draft and
editor focus; discard selects only the first requested exact pair while its page, reader and row remain current.
Inspecting the selected row is inert, including with an empty or invalid draft. An unchanged editor may switch
directly. Page, advice or reader replacement cancels pending selection and its dialog synchronously; selection
never acknowledges or replays a command. Retain one pending target, with no per-row drafts or additional reads.

Decision: after return, retain only the exact original pair as a short-lived in-memory focus bookmark; hide prior advice while refreshing, then require a fresh Inspect action before editing or clearing.

Decision: during an eligible My ratings visit, retain up to eight admitted predecessor cursors plus the current cursor in the existing return provider; stage each move and commit it only after the target response is admitted.

## Answer presentation

Lead each row with its supplied Subject identity and exact original question, show the question’s display score including
zero, and keep saved visibility and time together. Show a compact age in the list. Selecting
**Manage answer** for an editable pair or **View answer** for another record reveals its date and time.
Mark a retired answer or one whose target type no longer fits **Clear only** when both Clear and
readback address its original pair.
A release answer must be recognizable even when it is alone on a filtered or later page. Keep the
original target and question references, grain and scale with the score. Use the admitted description
only for an exact Subject match. The language of a description or title says nothing about the edition's
language. Mark a merged link as the destination and identify the original target separately. Never
describe the original with details of the destination.

Show a Realm question's fixed [meaning](../question-presentation.ts) and the current source title from
the [private row](../../../../../services/kernel/src/rating/docs/my-ratings.md). Fall back to the supplied
Realm ID when the title is missing, and show the ID alongside shortened or matching titles. Compare
only entries in this observation. Keep normal edition notes and prompts intact. A middle excerpt can
hide the difference between two translations or two questions. Show the complete text below the selected action
and in Clear. Include the exact Realm ID with the original Subject and question details. No point reads or membership guesses are needed.

Keep the existing short references for coincident titles and captions. Reuse the row's visible identity
for action descriptions and repeat it with the saved score and audience in Clear. Return focus to the
current row action. Keep unsaved edits separate from the saved score. Show the scale beside the score
input and include it in the original answer details outside editing.
Selection mounts a fresh editor, so confirmation never moves to another pair. Show order guidance below
populated pages with a frontier. Reviewing the selected answer again
focuses its first available control and retains any unsaved value. Ordinary review entries
remain manually editable. The [Subject rating presentation](../../features/pages/overview.md#rating-presentation)
keeps public measurements and imported evidence separate from these private answers.

Selected work answers also show their vote revision and score in the original answer details. The standard question uses its ten-point display and custom questions retain their own scale.
Only the admitted private answer supplies this value. Neither a draft nor a review link supplies a historical
score or scale. Exact readback outside the question scale, older than the displayed vote or inconsistent with
the same revision follows the unavailable path. Pending, failed and missing reads omit the comparison.
A current read during an uncertain command can supply a comparison only if it describes the displayed answer.

My ratings and the work editor share the [rating recovery panel](../answer-recovery.tsx). Show the attempted
score and audience from the original command, or the clear request. Put checking the current rating first.
A separate observation has its own value and audience. Keep the original retry available even when the
observed score matches. Acknowledged writes with unavailable readback offer only a new check.

Both an edit and a clear can conflict with a newer answer. Check the selected work and question
once, retain the draft score and audience, and require another deliberate command against the current
revision. If the answer disappeared or left the selected audience, show that outcome alongside the draft
until the reader dismisses the edit or chooses to leave. A refused retry of an earlier uncertain request
cannot confirm the original outcome.

Inspect describes the exact work, question and current value to assistive technology. Editing focuses the
score field. The standard answer uses 0–10 and half-point steps in the list, editor, verification and clear confirmation.
Convert it back to stored units only for comparison, validation and submission. Custom questions retain the exact minimum, maximum and step. Enter submits a valid
answer through the same command as Save. An invalid draft stays editable with an associated error and
cannot dispatch. Closing the editor restores focus to Edit when the user has no other focused control.

## Reconsider a confirmed change

[Change a saved rating](../../../../../docs/products/community/reviews.md#change-a-saved-rating)
starts from the original pair. After an acknowledged edit, offer the earlier score and visibility
only when the exact read matches the submitted values at the [next vote revision](../../../../../services/kernel/src/rating/vote-update.sql).
A skipped revision, uncertain replay, separate check or disappearance from the audience window
cannot establish that comparison. Keep the previous values with the selected row's confirmation.
Using them fills the ordinary draft. Cancel keeps the confirmed answer. Saving uses its current revision
and a fresh command key. Switching rows or leaving retires the comparison with the selection.

Three different rating models inform that choice.

- [Letterboxd Help](https://support.letterboxd.com/hc/en-us/articles/15178802067855-When-I-rate-a-film-do-all-my-ratings-for-it-change)
  distinguishes a film's current score from earlier diary and review scores. Editing an older review's
  rating can update the film default. Keep a published quotation stable here and keep the reverse
  direction independent too. Editing a review must never change a saved answer.
- [BookWyrm](https://docs.joinbookwyrm.com/posting-statuses.html#star-ratings) allows a standalone
  rating or one with a review. Its [review model](https://github.com/bookwyrm-social/bookwyrm/blob/99ffe50c970826ea2398139cfecfe9658477e847/bookwyrm/models/status.py#L453-L463)
  inherits an [edition reference](https://github.com/bookwyrm-social/bookwyrm/blob/99ffe50c970826ea2398139cfecfe9658477e847/bookwyrm/models/status.py#L343-L348).
  Preserve that specificity for translations while using each question’s scale, including zero.
- [Open Library's rating write](https://github.com/internetarchive/openlibrary/blob/d9941d6191d7744524fb756f9760902a7eca2e6e/openlibrary/core/ratings.py#L177-L206)
  accepts an edition but replaces a rating by user and work. It can also mark a book as read.
  That replacement key would collapse distinct answers here. A correction changes one answer
  and leaves reading status alone.

## Local reading copy

The [selection dialog](review-copy-dialog.tsx) on the standalone route has a
separate cursor from the editor. Opening it starts at the first shared-question
window for the selected audience. The editor's draft, bookmarks and pagination
remain untouched. The same reader lifetime retires the dialog and aborts work.
Only explicit choices stay in memory across pages. No search term or selection
goes into browser storage or navigation.

The first omitted case is an uncited review beyond the displayed answers.
[Author threads](../../../../../services/kernel/src/content/authors-contract.md)
select the current author and review kind across works, or seek the original
Subject across places. Require current thread and opening disclosure, the
same author, board and sole original target. Use one preview batch for exact
Subject matches. Never use a redirect's label. Extract ordinary paragraphs
with the document reader, dropping spoiler runs, mention identities and
embedded references before sending text to the picker. Skip projected prose
above 65,536 UTF-16 units and tell the reader. A citation comes from the
opening revision alone. [Selection decision](../../../../../docs/research/product-visits/reviewcopy.md)

One turn reads up to 20 answers or 8 openings. When the visible window has
no match, wait 350 visible online milliseconds after typing, then search
up to four windows in sequence. Start at the first window of this scope
when a changed term could match earlier records. Stop at a match, the end,
a repeated cursor or an error. Pause and retry keep the exact address.
A new term or closing the picker retires outstanding reads. Keep one current window,
eight return cursors and twelve choices. Each transfer reopens the contributing
windows once in sequence, at most twelve page reads plus one
Subject batch per review page. Compare the exact key, revision and full output
for every choice. A changed, removed or displaced item stops the transfer.
An unavailable read allows retry. Closing cancels delivery. These are distinct
observations, with no cross-page snapshot or background download.

Download and Select all text use the same checked text, with a blank line
between entries and a final newline. Only an explicit selection opens the
read-only field. Focus and select its entire value without a clipboard write.
Back returns to the preview. Every transfer clears the field before reading
again, including another Select all text after a missing download.

## Cost

- **Touches**
  - One request per native cursor with the existing prepared session. An ordinary page movement checks up to
    four cursors. An exact return reads only that address. The return provider keeps only the accepted cursor path.
  - One O(N) exact-pair index per admitted page. Selection and row lookup are O(1); presentation is O(N).
  - Zero per-row question, vote, public-figure or aggregate reads. A deliberate write has one command and one exact
    original-pair readback. An explicit uncertain retry reuses the same intent; there is no polling.
- **Bound**
  - Native page: N ≤ 20; cursor ≤ 4096 characters. Web retains one page, one selected pair and one bounded draft or
    command intent. One confirmed comparison adds a score and audience in memory, with no history
    read or extra request to start a draft. It never refills or accumulates pages.
  - The in-memory visit path holds at most eight predecessor cursors plus current, each within the existing 4096-character cursor bound. A failed target leaves the accepted path unchanged for exact-cursor retry.
  - The inventory and command requests use private no-store handling. Query state has `gcTime: 0` and does not enter
    persistent storage, URL or browser history state.
- **Growth checks**
  - Presentation and indexing at N=1, 10 and 20 stay linear in the supplied page. A selected editor does not scan
    other rows or hydrate additional records.
  - Repeated terminal summaries remain distinct by original pair; zero remains a value; retired and merged-source
    and read-only action variants expose only their admitted controls.
  - Sparse continuation, exact clear/readback, uncertain same-intent retry and callbacks after account/locale/address
    retirement are covered by focused Web acceptance.
  - Native indexed raw-page and cold summary/account/Realm costs belong to Content's producer acceptance. Native
    256/1024/4096 growth is not asserted by this frontend.

Decision: vote PUT and DELETE send the command's Idempotency-Key as a quoted structured-field string, the form the Kernel
parses. Subject rating writes do the same, so a bare UUID is never sent as a command key.

Decision: HTTP 503 `atomic_guard_unavailable` is retryable. Own-votes and the shared rating control keep the original
intent for exact replay and do not treat that answer as a local reject. Same-logical-home reviewed writes still
commit; foreign-home provider votes stay deferred.

Decision: the seeded ratings walk is the fewest check that pins the served Subject and My ratings journey; native
vote, aggregate and figure suites stay the producer. It runs on a local walk stack after the Worker can load
denied config dependencies, so the pages actually start. Each walk retires leftover seed journals because the
stack database is new; the journey `bun test` runs from `apps/web` so root preloads cannot send it to check hosts.

Decision: own-votes tests that stub `kernel/client` keep the real `kernelClient` export, so a shared `bun test`
process can still load Subject ratings and mixed personal actions.

Decision: the installed generated own-votes operation is the only read seam. Web types re-export the published
`OwnVotesPage` and `OwnVoteEntry` from `@rezics/client`, so no Kernel schema import remains in the Web module graph.
Tests use those types. The Workers-safe validator stays because the outer envelope is additive while entries and action
advice remain closed; it adds no second native schema meaning.

The installed producer exports `createOwnVotesReader(deps).page(actor, { cursor? }, deadline)` and the register DTOs
and schemas. Its source examples in `services/kernel/test/rating/own-votes-page.test.ts` cover populated zero,
concealed continuation, identical-cursor dependency retry, fenced read-only advice and revoked access. Those cases
inform the typed Web states; they are not native execution evidence or published response recordings. Mounted response
recordings remain Content's seam. Connected stories exercise the
existing workspace boundary; they do not substitute for generated publication or native acceptance.
