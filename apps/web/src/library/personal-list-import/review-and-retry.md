# Review and retry a personal list import

[Import review interfaces](README.md)

Web provides signed-in visits for a person's own VNDB XML, [AniList JSON](../personal-anilist-import.md),
[MAL XML](../personal-mal-import.md), [Bangumi export](../personal-bangumi-import.md) and
[Goodreads CSV](../../../../../docs/capabilities/library/import-goodreads.md). This guide owns shared review,
consent and retry admission; those provider guides retain their format-specific presentation and native bounds.
Each visit binds its installed typed `libraryImports` provider methods. Native owners supply parsing, bounds,
matching, review, apply and retention. The visits show bounded native pages, match states and private source evidence;
targets, released Library state and native scores require independent explicit choices, with skip and retain explicit.

## Locate a row during review

[Jump to a row on this page](review-jump.tsx) searches only the displayed title strings on
the current review page of each provider. Each match shows its one-based row in the source. Two identical titles
still have distinct destinations on a later page. Enter moves to the first match. A separate action finds the first
row without a recorded choice on this page, independent of the search. A recorded choice can include skipping
a row. It implies neither complete review of every field nor application. Neither jump hides other rows, changes
drafts or issues a request. The page owner replaces the finder when its current window or admission changes.

In [VNDB review](row.tsx), catalogue search belongs to the individual source row. Choose the proposed
match or select a search result to see the Library status options. A saved match can reopen for editing.
Repeating an active work, status action or vote action preserves the draft and its confirmations. Compare
catalogue IDs even when the reader found the proposed work through search. Editing search text withdraws
the draft target and status. Switching works also clears vote editing and approvals. The previous saved
choice remains in review until the reader saves a replacement. Skipping or keeping private evidence
needs no target.

The [review summary](review.tsx) counts each loaded source row with a saved choice once. A vote alone
counts even if a Library decision remains open. The button counts outstanding changes, including skips
and private retention. A status and a vote on one row count twice. Confirmation groups them under that row
and uses only the reviewed target's state labels. A missing title preview leaves the target ID and the choices intact.

## Review page navigation

[Review pages](page-navigation.tsx) use a single native read to reach an arbitrary
page when the displayed rows, total and continuation agree with the source's fixed page size. An import
with 157 VNDB rows can go straight to page 20, rows 153–157. The reader can jump again from either end
of a long page. Page links never contain the file, review authority or decision data.

| Source | Rows per page | Request for zero-based start s |
| --- | ---: | --- |
| AniList | 20 | after = s − 1 |
| Bangumi | 10 | after = s − 1 |
| Goodreads | 8 | after = s − 1 |
| MyAnimeList | 20 | after = s |
| VNDB | 8 | offset = s |

An irregular response or unaligned entry uses the provider's own navigation. AniList, Bangumi, Goodreads
and MyAnimeList keep up to eight acknowledged predecessor coordinates for that case. Failed navigation
keeps the displayed items and retries the exact read. A successful change focuses the page status. No jump
grants consent or sends a write. Retire coordinates and late reads when the owner, upload or access changes.

AniList and Bangumi retain their off-page review metadata. MyAnimeList confirms only the displayed page
and retains draft fields for the next native read. A returned page retires missing or replaced review authority.
VNDB counts distinct rows with recorded choices across visited pages. Returning to a saved skip or retain
selects the corresponding action without selecting a new target or confirming a replacement.

Goodreads rereads the requested page from the in-memory CSV through the native preview. Up to eight
explicitly reviewed choices from the same file can be confirmed together across pages. Saved decisions
open the exact source row or Edition. Expiry withdraws the batch for fresh review. Compare the bounded set of editions directly, including existing private status and exact IDs
for identical labels. Switching editions clears the status and review. The native label stays authoritative
when cover previews fail. Skip, retain and acknowledged results follow the current file by source row, including
the exact retained or added edition and its status. While confirmation is
uncertain, the visit offers only the frozen apply request for retry. The shared browser-observation lifecycle retires
the in-memory file and unacknowledged choices on departure, credential change or locale change.
The optional [Goodreads progress file](../../../../../docs/capabilities/library/import-goodreads.md#save-and-resume)
can suggest a draft or exclusion during a new review. It cannot resume a pending command.

Decision: bind the generated `KernelClient.libraryImports.vndb` methods from the mounted native route. Eden's
`libraryImports` surface is a function, so Web reads `vndb` by property access rather than an object/`in` check. A row
enters the apply selection only after explicit target and independent state or score review; confirmation applies only the
displayed admitted selection. Keep the visit unavailable if the generated methods are missing.

Web owns a signed-in visit for a person's own VNDB XML export. Commerce owns private upload admission, matching,
row review, and application. The Kernel routes are mounted at `/v1/libraryImports/vndb`, and the native contract is
documented in [Personal VNDB list import](../../../../../docs/capabilities/library/import-vndb.md). The installed `@rezics/client`
surface exposes typed `libraryImports.vndb` methods for preview, bounded page reads, source evidence, state review,
score review, apply, cancel, and deletion. Its released conditional score branch carries the current question, counted
own vote, native units and explicit consent. Native admission decides each effect; an unavailable conditional native
writer remains an unavailable result, never a successful vote. Web never substitutes an aggregate or a source-scale
value for a current own vote.

Decision: display native `fields.score` with its exact raw spelling, retaining `fields.vote` compatibility; keep the
installed generated request types as the boundary for independent state and score commands.

Decision: replacement review retires the previous confirmation before question or provider admission, including a
refusal. Native pages retaining that old review cannot restore its consent within the visit. Fresh admission must
supply a new review; uncertain commands retry only the retained operands. Score consent stays bound to the reviewed
target, question, source and native units or clear choice; a later question read cannot relabel it. MAL confirmation
shows the reviewed question even if a later question point read differs. Bangumi current inspection always reads the
exact reviewed Subject/question pair, independently of the acknowledged outcome.

Installed provider operations remain the only score command paths:

| Visit                         | Typed review and apply                                                   | Native producer          |
| ----------------------------- | ------------------------------------------------------------------------ | ------------------------ |
| VNDB (`personal-list-import`) | `vndb({uploadId}).$review` / `.$apply`, independent `scoreReviewId`      | `list-import-vndb.ts`    |
| AniList                       | `anilist({importId}).$review` / `.$apply`, `confirmNativeVoteEffects`    | `list-import-anilist.ts` |
| MAL                           | `mal({id}).review` / `.apply`, explicit `score` field                    | `list-import-mal.ts`     |
| Bangumi                       | `bangumi({uploadId}).$review` / `.$apply`, score selection and `consent` | `list-import-bangumi.ts` |

Each producer uses Content's `readVoteReview`, `preparePutVote`, `reconcilePutVote` and `putVoteOutcome` with its
retained source admission. Supported same-home question and identity participants admit zero, replacement and clear;
foreign homes can remain unavailable. VNDB, AniList and Bangumi read counted vote context through `readVoteReview`;
MAL additionally returns its exact `readOwnVote` observation on page/apply. The existing focused
`personal-list-import`, `personal-anilist-import`, `personal-mal-import` and `personal-bangumi-import` Web tests cover
independent choices, original uncertain replay and private evidence. Replacement-refusal cases pin consent retirement;
Bangumi inspection pins a later native zero without rewriting the acknowledged outcome. Native, browser and growth
acceptance remain separate from these caller tests.

Review inputs and selected apply commands are copied and frozen before sending, so a lost acknowledgement retries
the original operands and key even if the form changes. A new review returns to review before confirmation, and an
authoritative page without a decision removes the previous local selection.

A VNDB deadline returns receipts for the effects already attempted. An ordered prefix of settled effects
continues with only the unattempted remainder and later confirmed batches. Yield between commands and stop
on cancellation, failed admission, changed session or an uncertain result. A deadline with no progress
offers Resume. Match each receipt by ordinal, effect kind and review ID so a Library state cannot settle
a vote. An uncertain cancellation blocks Resume until resolved.
After a refused cancellation, only an explicit Resume can continue the queue. Returning to review retires
that queue and reads the retained page before a new confirmation. A missing initial upload (404) offers
a fresh file picker and Library exit without retaining the address for replacement, cancellation or deletion.

Decision: derive page, review and apply-result types from the installed generated methods, freeze apply operands
when confirmation opens, and withdraw the previous selection as soon as replacement review begins, including refusal.
The generated declarations include state, Progress and score review branches; state commands select the generated
state branch and require state review IDs. Score commands retain their separate score review IDs and exact target,
question revision, selection and consent. Neither review authorizes the other effect. A new explicit match refreshes
the retained native page before score consent, so the target and its counted vote come from the same current native
observation. A failed refresh retries the read and retains the acknowledged review. A conditional question
alone does not imply a vote read. Show source evidence independently and offer voting only for a matching
target with a usable question and current vote observation. A set vote can be cleared even with no valid source score.

Decision: derive score-only aliases from generated fields; source replacement immediately retires private review
authority even if deletion fails, and a credential change permanently retires its visit. Replacement retains only the
upload identifier and exact cleanup/new-preview retry commands until native cleanup succeeds. It cannot reread the
retired source, recover its selection or confirm an older review. A lost cleanup acknowledgement retries the same
deletion before submitting the replacement XML.

Decision: VNDB, AniList/MAL and Bangumi replacement and discard retire review rows, confirmation, question/score
consent and late reads before cleanup. Keep the original cleanup command and visit credential separate from one
selected replacement payload within the provider's file cap. A cleanup refusal or lost acknowledgement offers only
that exact cleanup retry; no current read infers deletion. Acknowledgement continues the latest explicitly submitted
replacement once. Editing its file or format withdraws that pending preview, including while cleanup is in flight;
discard withdraws it without changing the original cleanup intent. Acknowledged apply receipts survive cleanup,
which never rolls back Library or score effects. Recovery actions wrap and own focus when review retires.
Name the provider on the removal step. A missing upload is not an acknowledgement or an invitation to start
a new preview. Library browsing failures describe the independent page read and preserve its last visible page.

VNDB receipts identify a change by the file’s one-based row, Library state or vote and its outcome. Only the
same ordinal, action and original review can supply the destination of a Subject link. Include the result
context in the link name and distinguish identical outcomes with a compact review reference. Keep other
references together after the results, with exact copy. A withdrawn review or removed upload never uses
source titles or requests catalogue previews for receipts. Withdrawal keeps the Library return link. Removal
keeps only the acknowledged changes with their direct links. Neither changes the exact command or download.

Design sources: this owner; each provider's controller preview/discard/retry paths, contract, port, native lifecycle
adapter, upload/page components, cost ledger and focused tests. Source-only delivery leaves runtime acceptance to
the verifier.

Decision: all four import visits share browser-observation retirement, including a same-credential A→B→A round trip,
and remount private state for each observation and locale. Bind AniList through the callable generated client surface;
copy retained-label selections before review, withdraw old confirmation before replacement review, and retry only the
captured command. MAL retains only its bounded uncertain command custody for the returning owner. AniList custom lists
become private labels under their separate owner contract; creating Collections remains a separate action.

The native source accepts only the person's uploaded `vndb-export version="1.0"` XML. It does not claim another
account, fetch provider data, create catalogue subjects or identities, publish reviews, or turn private notes into
public facts. VN and release identifiers remain distinct. Titles can assist display and explicit catalogue search;
they do not select identity. Existing Library facts remain unless the person explicitly reviews and chooses an
admitted state replacement. Web calls the generated client methods directly and adds no local endpoint, parser,
synchronizer, or native implementation.

Native preview maps only an explicitly selected released Library state. VNDB status labels suggest roles but do not
choose state IDs. Source scores retain their original 1–10 scale and do not automatically become local ratings. This
visit shows that source scale beside the released native question and counted own vote. The review explains that 7.3
has no exact match on a native half-step scale, source 0 is invalid, native vote 0 is valid, and clearing is separate.
Uploading a score or choosing a Library state does not grant consent for a public or aggregate vote; existing votes
remain unchanged. Progress requires an explicit existing occurrence or start and released native measures; date
precision, notes, privacy, labels, reviews, release records, unknown XML and unmapped metadata remain private evidence
unless their native owner admits a field. A private note never becomes a public review.

Upload errors must preserve native distinctions. Invalid XML and XML above 2 MiB return HTTP 400. The independently
escaped JSON request wire limit is 12 MiB + 64 bytes and returns HTTP 413; browser `File.size` is not the wire size.
Web must not pre-parse XML or replace native admission. Preview changes no facts. Native pages and row outcomes are
bounded, and cancellation or departure stops new work without rolling back acknowledged rows. An unknown apply must
retain the original command and exact selection for explicit retry. Session or source replacement retires the upload,
preview, late callbacks, and retry authority. Upload contents, notes, and private evidence stay out of URLs, persistent
browser storage, public metadata, and diagnostics.

Score context cost follows the native owner: at most one question and one current-own-vote read per addressed VN
target on a page of eight rows. Each score review repeats that pair plus the bounded owner/upload read, tuple match,
target observation, review receipt and locked decision update. The native owner reserves 32 KiB per possible page row
within the existing 16 MiB evidence cap and keeps baselines and command operands within the 8 MiB decision bound.
An apply admits at most eight total actions and dispatches deliberate score effects only through the released
conditional Content writer; native score admission and current counted readback determine each vote effect. Journey
calls remain one upload plus bounded pages, explicit reviews, selected actions, lifecycle cleanup and exact retries.

MAL remains a separate uploaded format with its existing native prerequisite and journey owner. VNDB has a separate
Commerce producer dependency; neither is a generic multi-provider client parser or synchronizer.

AniList, Bangumi and MAL confirmation pages admit source observations through the installed
`libraryEntries(...).sourceObservations.post` method after the existing import apply. VNDB keeps its own generated
client contract and does not add a second parser or provider synchronizer.

Decision: after apply, an explicit fresh read shows up to eight current Library entries in activity order, with
native status, Progress and counted own-vote facts. Zero, absence and unavailable remain distinct in all layouts and
inspection. Vote rows and question come only from `viewerFacts.state === "current"`; other viewer-fact states omit
votes while keeping disclosed entries and occurrence order. Facts stay in native occurrence order; source scores and
apply receipts cannot fill a missing read.
One FULL page supplies these facts with no per-row query. Normal Library navigation owns continuation; returning
to source review repeats its native page read. Result and Library work links retain the public-safe return landmark
without carrying the private upload address.

Decision: VNDB results and deliberate return use `MemberReadingItem` for list/grid and its local
`MemberReadingDetail` outlet for the one selected native occurrence, following the
[shared member reading pattern](../../../../../packages/ui/src/components/list-presentation.mdx#member-reading).
The column-oriented semantic table remains an exception: detail follows its occurrence in an adjacent row with a
six-column cell. Equal Subjects keep separate positions. Opening preserves Inspect focus and viewport; Close or
unhandled Escape returns to the live opener with `preventScroll`. Layout, successful observation, viewer, locale,
admission replacement and unmount retire selection and focus ownership. Pending and failed reads retain only the
current page admitted by the existing browser; exact failed cursors and departure fences stay with that owner.
There is no inspection I/O: one FULL page of at most eight, O(N) projection and one selected detail. The existing
VNDB return regression and original Results/LibraryReturn stories cover shared-family placement, table semantics,
native facts, keyboard/pointer behavior and retirement as source; compiler, test and browser acceptance are deferred.

Decision: the VNDB Results action downloads one local version-1 JSON reconciliation file from the same projection
that renders the current effects. The file carries each source ordinal (zero-based), effect kind, review ID,
disclosed target ID or null, and the exact result or pending state. Multiple reviewed effects for one ordinal stay
separate. Applying, uncertain, refused and unattempted remain distinct; stopped outcome and scope are explicit.
The click rechecks the current account, operation admissions, mounted address and effect projection. It reads no
additional provider rows and retains only the current view and one transient local download. Source XML, titles,
notes, vote values, private upload addresses and native command operands stay out of the file.

Selecting another catalogue target reads that owner's current Entry before replacement consent. The extra cost is
one authenticated point read per selection and one eight-row native page refresh after a changed-target review.

Decision: the mounted review address carries only the native upload UUID and bounded page offset. Reopening reads
that owner's retained upload through the existing native page endpoint, restores acknowledged state outcomes, and
keeps unresolved rows reviewable without uploading again. Previously reviewed targets appear only when the current
native page independently discloses them; source titles never bind identities. Counts distinguish loaded entries
needing review from source rows not yet loaded. Ordinary departure retires local callbacks and preserves the native
upload; explicit Cancel still stops its native admission. An applying state decision can only resume its original
review ID. Progress and vote adoption retain their native admission policy.

On an unchanged upload, show saved Library state and vote choices beside their source title. Unsaved
edits expire on departure. Read the saved decisions by upload and ordinal and keep their separate review
IDs. Check the vote against the current target, question identity, revision, meaning, grain, numeric scale
and vote observation. Compare values independently of JSON key order. A changed question or vote
requires another score review and leaves the independent Library choice intact. A saved choice grants
no write until the reader confirms it.

- Touches: the existing upload, one addressed page and its current target/decision observations; no browser storage.
- Bound: one native page request per reopen or page navigation, at most eight rows; URL input admits a native UUID
  and an integer offset below 5,000. Reopening never calls preview, creates an entry or changes a review.
- Growth check: focused journey tests cover reopen, current refusal, native outcome restoration and exact retry;
  native owner/privacy, seeded browser and physical growth acceptance remain separate checks.

Decision: Web pins are reopen, lifecycle, library-return and generated Progress fixtures,
`m1-vndb-library-return.test.tsx` and the named import-vndb stories. Pin current versus non-current Library vote
omission with one focused return test, and keep generated `progress: null` on the existing reopened state-decision
fixtures. The importer pin is `showcase-personal-list.test.ts` for sealed preview/review/apply/reopen/changed-reimport,
Progress, cancel/delete and independent FULL Library. Native HTTP, coordinator and entry-metadata keep existing
assertions. Native guard and exact-self cases remain Kernel capability repairs; native, browser and growth acceptance
stay with controller verification.

Decision: compose all four private import visits as upload, bounded item review, explicit confirmation and results.
Keep supplied title, provider identity, matching state and chosen target together; place independent Library, score
and label controls in that item's card. Source evidence, exact keys and reopen identifiers use labelled secondary
details. Keep AniList's review subtree mounted through confirmation and results so label-search intent and native
review ownership survive returning; label confirmation remains a separate native operation. Use one metadata index
per bounded render, without fetching more private rows or refilling the page. Resolve nearby catalogue targets
together through the reader-scoped subject preview. Only subject IDs go into that lookup. Keep the original
provider title and selected ID authoritative through editing, confirmation and results. A missing preview or a
redirect never changes the command, and catalogue links open separately to preserve the draft.
Changing the destination withdraws prior approval to replace its Library state or vote. Show current facts only
for the observed target. A destination awaiting review is not evidence that no entry exists. Label reviews
with independent destinations show their own subject beside the label choices.
Preserve replacement/privacy warnings and unknown-command
custody at confirmation. Empty pages and unacknowledged results offer review and Library return.

Verification decision: deliver source and focused composition acceptance for the dev verifier. Compiler, test, native
mounted journey and keyboard/eight-locale phone/desktop checks remain unverified. Repair defects established by earlier
check results without submitting a new optional check under the current source-only policy.
Design sources: this owner; the AniList, MAL and Bangumi presentation owners; and each provider's existing page,
review, row, confirmation and results components.

Decision: MAL current label assignments are an explicit action within the item's result, separate from the apply
acknowledgement. A target change or unmount retires an outstanding assignment response; opening results does not
hydrate each row. Bangumi reuses its native label-receipt presentation in results without mounting a second label
reader. Its existing page loader adopts the returned upload identity so a retained page can reopen in a fresh visit;
the page shows only the supplied item count when the producer has supplied no upload total. Cancelled AniList and
Bangumi reviews can be inspected without returning the native controller to an admitting stage.

Stories use the existing routed hosts and actual provider pages with illustrative contract-shaped responses and
sample exports. ImportDeadline confirms a retained review once and checks the remaining commands after a partial receipt.
ResumeRemaining verifies that a later deadline without progress stops for Resume. DifferentMember
opens the same address under a second account. UnchangedReopen saves two Library states and two votes,
leaves through the Library link, then uses Back to read the same upload without submitting any effects.
Locale and viewport follow the toolbar.
Focused acceptance adds AniList mounted label-search retention, MAL explicit assignment readback and Bangumi retained
cancelled inspection; existing target retirement, zero/clear and exact-retry assertions remain unchanged. The necessary
additional source path is `personal-bangumi-import/controller.ts`; acceptance files are the existing provider tests.

An earlier Web typecheck exposed existing fixture drift in `kernel/fake/a-collection-review.ts`,
`kernel/fake/anime-showcase.ts` and `kernel/fixtures/collection-showcase.ts`. The coordinated repair narrows known
fixture values to their current public types and removes a collection cursor access absent from the read contract;
provider behavior and native consent protocols are unchanged.
