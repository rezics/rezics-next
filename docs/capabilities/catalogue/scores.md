# Scores, populations and classification assessments

Compare scores for the same Subject and question. Read the scale, population, vote count and
freshness beside each figure. A vote's audience controls who can see the reader's own answer.

[Catalogue guide](README.md) · [Analysis rules](entity-analysis.md) · [Review windows](community.md) · [Source observations](imports.md)

## Which book rating changes?

A reader gives a novel **8 overall** and **6 for characterization**. The cover uses the standard
question. A manager of a book club has [defined a second question](../../../services/kernel/src/rating/docs/questions.md)
about how convincingly the novel portrays its characters, on a 1–10 scale. Both questions concern
the whole work. Asking how much the reader likes one particular character would change the target too.

| Change one thing | Check the result |
| --- | --- |
| Raise characterization to 7 | Reopen both [answers](../../../services/kernel/src/rating/docs/votes.md#questions-votes-and-populations) by question ID. The cover still shows 8. Each question keeps its own distribution. |
| Correct the characterization caption | The answer stays with the same question. A different meaning, target grain or scale needs a new question, even if the caption matches. |
| Make a public answer private | Check [profile visibility](../library/visibility.md#profiles-and-publication). The vote still counts where eligible. A quotation already published in a review stays visible to its permitted readers. |
| Leave the club | After the [recount](../../../services/kernel/src/rating/docs/membership.md#voter-realm-membership), a previously counted answer drops out of the club's figure. Its Global contribution and original answer remain. Recheck access to protected questions. |
| Support “hard science fiction” | Inspect the [exact tag assignment](#classification-assessment-on-pages). The ballot changes neither score nor the catalogue's choice of tags. |

The club named on a question tells the reader where it was defined. The group beside an average
identifies whose answers it counts. To see [what changes with context](relationship-model.md#what-changes-with-context),
compare the **same** overall question for Global and club members. A community can define many questions.
The [page configuration](../../../apps/web/src/ratings/work-sources-config.ts) can nominate one for an invitation.
Reviews lets you find active questions independently.

## Scores on pages

Edit the standard work rating with five stars. A quarter-star is half a point on the visible 0–10
scale. Hover or drag to preview. Release to choose a draft, then save it with the selected audience.
Arrow keys move one quarter-star at a time. Select the number to type a score. Enter or leaving the
field accepts the nearest half point in range, rounding ties up. Escape or invalid input restores the
previous draft. Only Clear removes the answer. Zero is a valid vote. Custom questions retain their own scales.

Open the individual book to rate it. Book series, comic series, manga volumes and editions have
their own pages. In the book’s rating dialog, open **My questions** and choose a saved criterion or
**Add a question**.
For example, give *Characterization* the meaning “Do the characters’ decisions make sense as they change?”
Save a whole number from 0 to 10. The question is available across books and each book has its own answer.
Open it again to change or clear just that score. **Back to overall rating** returns to the separate star draft.
Only you see these questions and answers. They never count toward Global or Realm ratings or appear in
reviews. A new meaning needs a new question.

To remove a mistaken criterion from every book, open it and choose **Retire question**. Your saved
answers stay with their original wording. Choose **Undo** immediately or return to **My questions**
and open **Retired questions**. You can still clear an answer there. Choose **Restore question** to
use that criterion again. See [personal questions](../../../services/kernel/src/rating/docs/personal-questions.md).

To compare scores across books, open **My ratings → My questions**. The same link is available
under **Ratings** in your Library records. Pick active or retired questions and search by the start
of the name. Read the meaning before choosing between two questions called *Characterization*.
You see your highest scores first. The count covers the answers shown on this page. Book questions
and score comparisons skip empty windows, checking up to four at a time. **Next page** continues
a longer search.

If a book becomes a series or merges into another book, the original answer stays separate. For
example, a merged book can still have your 0 while the destination has your 8. Check the date,
score and original reference before you confirm **Clear answer**. The destination keeps its 8.
You can see and clear only answers you still have permission to read.

Overview can offer one optional community question. Choose **Skip** to dismiss it for this visit.
Open **Reviews → Advanced ratings** to explore other points of view.

- **By question** opens first. Browse active questions across communities or type the start of
  a title. Check the community, wording and scale when titles match.
- **By community** shows communities that rated the work. You can also check your memberships
  or follows, or search public communities by name or address. Use the introduction to identify
  a community. Compare its overall rating with Global, expand the distribution or browse its questions.

[Compare two Pacing questions](https://storybook.rezics.dev/?path=/story/book-works-ratings-and-reviews--similar-rating-questions)
or [find one across communities](../../journeys/ratings.md#try-find-a-rating-question-across-communities).
Each list keeps its own search and page when you open a question and go back.
Question lists, community pickers and your own reviews skip empty pages, checking up to four
windows at a time within the chosen source and search. Stop on a partial result. **Next page**
continues after the limit, **Previous page** returns to the last visible group, and Retry resumes
at the failed window. Repeated positions offer a restart. Selecting a question or another source
remains a separate choice.

Open a question to read your answer for that exact work. Use the same star control as the
overall rating on a scale it can represent. A zero on a scale that includes zero is a score.
Save the score and audience together. The confirmed answer appears beside **Edit answer**.
Return there to change it or confirm a clear. Private questions under **My questions** stay separate.

For example, giving the two narrators **3/4** for distinct voices leaves your **8.50/10** overall
rating intact. Your saved answer and audience confirm the change even when no community average
is available yet. Following a community or answering its question does not establish membership.

To rate a translation, open its edition and choose **Rate this edition**. Check the translator,
ISBN or Subject identifier. For games and applications, open the precise version, check its date or
version number and choose **Rate this release**. A named game edition has its own edition question.
The game and its genre views keep the same work rating.
Use the current Realm or choose a community you have joined. Select an active release question
whose wording fits this version. **Next page** can continue a longer search.
Realm managers maintain these questions under Publishing. The directory can span books, games and applications.
Return to the same edition or release, community and question to reopen the answer. A title match
never transfers a vote between versions.

The question under **Filters** in Reviews selects published citations. It grants no permission to vote.
After a conflict, the editor checks the exact question and your own rating once automatically.
Compare the score and visibility, then keep the current answer or explicitly save your choice against
the refreshed revision. A changed question or scale requires a fresh choice. When another tab changes
an answer before you clear it, the comparison includes the latest score and visibility. Confirming
the clear there applies only to that reviewed revision, even if only its visibility changed.

An uncertain personal score or clear retains one immutable original question/Subject/units/key envelope,
sender, credential and owning mounted reader lease. Explicit replay uses that command even after question or answer
observations change. A new choice creates a new intent. After an uncertain command, check the current answer
once automatically while the same authorized reader and exact question remain active. Label that observation
separately and preserve the unresolved request and private draft even on an exact match. Offer a deliberate
recheck and explicit replay of the original command. Reader retirement releases private intent and callbacks,
including account/credential replacement and A-to-B-to-A. Avoid polling, persistence, per-row hydration and
shared private intent caches.

The compact headline uses the standard question's eligible Global figure. Show the public 0–10 value to two
decimal places. The accessible name includes the
maximum. A numeric score without stars needs a visible scale. Display the rating count and any exact
review total independently. The initial Overview and Reviews reads request the bounded
[review count](../../../services/kernel/src/content/README.md). An incomplete count supplies no total.
Keep the published average and distribution together. On phones use one row of ten bars beside the
standard score when they fit. The ticks mark upper bounds. The first covers 0–1 and the ninth covers
8.5–9. Keep the exact range and vote count in the accessible label and show the selected range in Reviews.
A bar finds reviews that cite a score in that range. Selecting the active bar clears the range.
Its height counts votes, including votes without a review. At wider sizes print the intervals,
counts and shares. Let readers expand the ranges to inspect the count at each half point and see
that each eligible vote has equal weight in the average. On Reviews offer a jump from the score
to the first matching review. Custom questions keep their original scale.

In Advanced ratings compare Global with one chosen community for the standard Work question.
Show each score, scale and vote count together. Keep other questions on their own native scale.
A Realm visit selects its own admitted standard result when present. Global stays labeled Global,
including after fallback. Keep provenance and additional population choices in the expanded details.
The rating covers eligible current members, wherever they post. Reviews in that Realm follow the
publication place, including admitted visitors' posts. Either can exist alone.

From a comparison, open the same work's Reviews with `reviewPlace=<Realm UUID>`. This choice
starts a fresh Content window without selecting an editorial Context. Preserve the place through
search, ordering, continuation and return from writing. Show the actual publication destination by
the writing action. Offer Global reviews of that same work even if the placed read fails. Never
substitute Global rows or writing advice for a refused Realm read. See [ratings](../../../services/kernel/src/rating/docs/figures.md#display).

### Independent reading and population comparison

All remaining rating, reaction-count and personal reads carry their exact Query signal outside serialized
input through BFF preparation to native GETs; Query observers own shared transport, while the existing
admission registries retain reader and write fences. Population cache mutation events alone replace
admission: observer-result notifications preceding success preserve the accepted directory, including
terminal empty pages. Public count Retry is localized, manual and independent of private recovery; focused
retry settles on its surviving action or current counts group, and reader movement or replacement retires
focus intent.

The question, published public figure,
Global aggregate/distribution and imported source statistics have independently settled serializable outcomes and
separate public query keys. Each failed source has its own explicit retry, which reads that source once and keeps
successful siblings and the personal vote draft intact. A focused Retry that is removed for idle or
ready returns keyboard focus to that source's named group when the Subject, selected population,
locale and source incarnation are still current and the reader has not moved focus. An absent, failed,
unavailable or terminal source is never
a successful zero. Genuine zero, privacy suppression and native updating/as-of observations remain distinct.
Imported scales, dates, source names, licence and attribution come from their own source DTO; they are not Realm
populations or community votes. Public head and JSON-LD consume only the eligible anonymous published figure.
A healthy Global distribution can remain readable when that figure's request fails; it still requires the real
question scale, threshold, supplied mean/buckets and a non-updating aggregate. When a headline is supplied, its
eligibility and matching count continue to constrain the distribution. No buckets are inferred from a mean.

For a multi-community comparison in **Source details**, a reader opens the installed
`GET /v1/subjects/:id/ratings/populations` directory for the exact Subject
and question. One native page examines at most twenty candidates. The mounted directory follows
opaque continuations through empty pages, with four reads per turn. Stop at a disclosed result, a
partial or refused reading, a wait, an error or a repeated cursor. Next continues after the limit.
Retry uses the last attempted position, and Previous returns to the preceding visible group.
Global is explicit and read separately. Avoid membership enumeration and unbounded history.
A pending or failed transport read, including an explicit first-page restart, keeps the currently disclosed directory
window. A current refusal removes it. Keep bounded evidence of recent cursors and cycles. A repeated
cursor offers a fresh traversal. Successful forward progress has no page ceiling. Directory moves and
restarts preserve ordered comparisons, their independent disclosure and source-local retry.
The reader can select up to twenty Realm populations across pages. The selected aggregate request carries the exact
complete selection in one call; it never silently truncates it or includes Global beyond the native twenty limit.
Removing a selection retires its held response and callbacks. Page transitions and removal place keyboard focus at
the next useful field or legend; native labelled checkboxes, shared fields and wrapping actions support phone use.
Directory and comparison queries carry cancellation through the BFF Request to native reads. Each comparison's
aggregate and bounded Realm label reads share one signal; retirement prevents later stages and aborts started
siblings best effort. Superseding a comparison preserves the observed directory window and public sources.
Cancellation is not a cached failure or automatic retry; deliberate retry reads only the current selection.
Response and visit fences still apply when native transport ignores abort; vote writes retain uncertain settlement.

Private directory and selection readers live only in `subject-rating-populations.ts`, its actions and its view.
Each BFF read prepares the actual Request once, derives actual reader provenance from its credential/subject and
returns a serializable envelope. Expected reader only compares the result; it supplies neither authentication nor
a browser authority stamp. Current Realm identity/labels come from generated `client.realms({realmId})` reads,
bounded to the current page or selected items. A masked aggregate zero alone never establishes readability.
Refused Realm names/counts disappear from comparison and current choices, including after clearing; only a fresh
matching private response can restore them. Signed-out readers use a fresh anonymous envelope, as the native
picker permits; signing out retires the prior
private visit before that read. Healthy same-subject signed-in observations with null CSRF may read.
The original non-null-token native vote command, bodies, rollback and finally ownership remain unchanged.

Browser keys separate actual readers and visits. The cache listener subscribes before async work. Observed session
Query replacement/removal, every committed session success (including equal data), sign-out, Subject/question,
QueryClient, transport and visit replacement and unmount retire old work monotonically. Selection/page versions
prevent ABA restoration; source successes replace callback ownership before React commit, and explicit source
replacement/removal requires a fresh private response. Useful ordinary fetch, invalidation, observer and non-success
notifications preserve current work. Ownership is checked before reads, completion/publication, dispatch, focus and
retry; late responses or queued callbacks cannot revive the old visit. Private payloads/provenance never enter
public aggregate caches, loader head operands or JSON-LD.

Use four independent anonymous source reads, one per requested source. Targeted retry touches one.
A private turn uses at most four native directory calls and twenty exact Realm reads in total,
because only windows with no candidates can advance automatically. A selected batch uses at most twenty aggregate
operands and twenty exact Realm reads concurrently, with no per-render requests or hidden page loop. Global has its
own call. Mounted metadata retains only current/selected keys; unrelated members, votes or imported history do not
increase the request count. Native examined-work and physical cost remain the producer's verification obligation.

### Population reader ownership and evidence

Population admission keeps its per-client `browserObservation` and incarnation-bound visit lease, and captures the
public session owner's monotonic active-QueryClient revision. Server rendering stays unknown until hydration.
Replacing that owner retires the previous comparison even when the same reader later returns. Source-isolated
caches, actual-reader comparison, fresh anonymous/null-CSRF admission, route/Context/view binding and bounded
current Realm labels remain part of the real generated-client BFF boundary.

Content retains questions, privacy/math, aggregates and native vote authority; Accounts/Auth retain session and
Realm disclosure authority; Search retains public composition, canonical frame and its shared-file regions.
Reaction and personal-vote consumers keep their existing contracts. Public figure/head receive no private credential,
population payload or provenance. Subject assessment, provider SourceStatistics and enjoyment remain independent.

Exercise selection and removal, sparse continuations and independent source failure at phone and
desktop widths in the eight interface languages. Inspect the native request, refusal and recovery.
Include delayed work, replacement by an equal result, revisiting a previous reader, replacing the
QueryClient and unmounting. The public head must remain free of private evidence throughout.

## Classification assessment on pages

The installed work-tag reader pages twelve disclosed assertions at a time and returns to the exact
property and statement through its Concept link, including later windows. A changed reading consumes the old focus
intent; missing or newly concealed selections focus the section. Unknown spoiler evidence contributes no row, count
or unavailable-status hint. Source weights retain exact decimal range comparisons and their original citation groups.

The book overview stays a short list of Concept links. In Categories and the full work tag reader,
**Vote on tags** adds an action to eligible rows. **Back to tags** restores the reading layout.
The controls use the reader's own disclosed window. A selected row opens one editor in place.
Close and Escape return focus to its opener. Other Subjects retain their classification
entry with the rating evidence. Only the selected disclosed Global association can be assessed. An assessment
expresses whether that tag fits. Catalogue correction stays with the original statement review, while
whole-work provider scores stay with Ratings.

Label short references **Concept** for different Concepts with the same name and **Association** for
separate assertions of one Concept on the same property. The name opens the full Concept.
For namesakes, choose **Show meaning** on each row to compare definitions in place. Keep the inspected
meaning with the exact statement when entering voting mode, opening a ballot and returning to reading.
Inspecting another meaning leaves the current draft alone. **Hide meaning** or Escape from the disclosure
collapses that explanation. Each opening reads just the selected original Concept. The
[Concept reader](../../../apps/web/src/features/pages/source-concept-reading/README.md) checks scheme
memberships against the current spoiler preference. Keep at most twelve inspected results per visit.
Changing the reader, work, source reading, locale or spoiler preference retires those results.
Never attach a late response to a new reading or a different statement.

Keep the source weight and citation beside the originating tag. **Inspect this association** opens the
original statement's value explanation. Changes and the original references remain under Association
and provenance.

Use the [exact Global association](../../../services/kernel/src/rating/docs/assessments.md#what-a-ballot-establishes)
for the displayed property and assertion. Wait for the reader's own answer before enabling changes.
Leave an empty ballot unselected.

The work page and private inventory share [assessment controls](../../../apps/web/src/ratings/classification-ballot.tsx).
Show the saved vote and flag together. Changing Support to Oppose or vice versa keeps the independent
false-positive flag. Point out the retained flag beside its checkbox so the reader can remove it
without withdrawing the vote. Show both draft values before saving. Discarding restores both saved values.
Confirm withdrawal of the whole answer. Keep an interrupted request distinct from the last read and
retry only the original request. After a successful request or a conflicting edit on the work page,
read the current slot and aggregate once. Compare a conflicting vote and flag with the retained draft.
A conflicting withdrawal never establishes who removed a ballot.
A disclosed retained answer links to its original pair in My classification assessments when the
private inventory is available. After a confirmed withdrawal and a fresh absent result, link to the
inventory without selecting the former slot. Keep a pending withdrawal distinct from an absent answer.
The inventory keeps native order. Offer a jump to a disclosed selected answer further down the list.
Technical references stay collapsed on entry. Keep both overview links. Offer **Definition and schemes**
when the disclosed Concept matches the original target.

Use the generated [ballot methods](../../../services/kernel/src/rating/docs/assessments.md#write-and-read-a-ballot).
Check read and write access independently. Acknowledgement and the reader's own pending state
give no assurance that the published count has changed. For a suppressed result, omit counts,
fractions, progress and ordering hints. For a published result show the supplied counts, support
fraction, independent flag count and observation time. Public pending is unknown. Do not infer
that the result is current or add an updating indicator.

Keep each [provider figure](../../../services/kernel/src/rating/docs/provider-figures.md) on its own scale
with its source, observation date, licence and attribution. A valid zero mean differs from a missing
or cleared figure. A concealed VNDB row cannot remove an independently disclosed Bangumi row.
Record links use the admitted Subject Sources route. Treat the observation digest as provenance.

Own states: preparing, signed-out, absent, acknowledged, actor-local pending, denied, concealed, unavailable, conflict
and stale. Subject, association, viewer or session replacement retires public/private rows, callbacks and effects.
Concealment never leaves a stale own ballot or public aggregate visible. An uncertain write keeps the original sender,
credentials, idempotency key and operands; explicit retry replays that command. A new edit is deliberate only after
native outcome is reconciled.

Cost: for one selected disclosed association the fixed installed components C are current-reading, own-ballot, native
aggregate and source-statistics. The provider array has at most two independent rows. Web projection/retention is
O(one bounded association response + one own ballot + one aggregate + two bounded source rows); calls are at most C,
independent of eligible voters N or provider observation history H. A deliberate set/delete uses one addressed native
command plus a fixed reconciliation sequence. Acknowledgements do not authorize unbounded aggregate polling. Growth
acceptance is `apps/web/tests/subject-classification-assessment.test.tsx` at 20, 200 and 2,000 eligible historical
ballots with the selected association and two provider rows held fixed. Unknown native scan bounds remain unknown.
No engine adapter is added; existing native engines stay producer-owned.

Verify imported classifications separately from native ballots, provider statistics and enjoyment.
Use the generated client to reach the native result and inspect the displayed provenance.
