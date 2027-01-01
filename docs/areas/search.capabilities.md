# Acceptance for Search and composed pages

Compare a [Book visit](#find-the-right-book) and [visible page](#compare-the-visible-page).
Trace the first change to the [request](#refine-and-recover),
[disclosure](#query-privacy), [freshness](#freshness-and-recovery) or
[installed runtime](search/runtime.md). [Search owners](search.md)

## Find the right book

Give a Book, its series and an edition the same distinctive text. Include another printing
and two works with the same title but different people. Confirm native identities before opening
the site. Use a guest, an owner with one saved item and a different account.

1. On **Books** choose each of the three literary destinations. Follow the actual Search link,
   submit the title once and check the exact Type and text on the address and HTTP request.
   Each result links to the intended identity and excludes siblings of the other two Types.
   Changing the selected Type retains the title.
2. Try ISBN-10, ISBN-13 and an Open Library ISBN link. A lone confirmed match can open an
   edition. Multiple matches require comparing actual publication details. A failed or incomplete
   lookup cannot justify creating another record. Check the complete no-match handoff with the
   selected Work and the ISBN retained. A short numeric title such as *1984* stays text.
3. Read the row before opening it. Check the admitted name, actual language, Type, key
   facts and reason for the match. Compare Books by author and available length. Verify dates
   for namesakes, a publication range and Editions. Distinguish two same-year printings in
   the list, shelf prompt and page analysis. Identical titles retain distinct links. A linked contributor
   opens the right identity without activating the title. Descriptions stay text, including
   markup-like content. A withdrawn alias, hidden fact or private label cannot explain a match.
4. Open the Subject, inspect its edition or credit and go Back. Restore the submitted query,
   language order, result window, row and viewport. Repeat after changing pages and via Forward.
   A matching title in another row cannot stand in for a retired destination.
5. Follow the matching Library destination and confirm the exact Type and Subject. Change one
   state and compare the acknowledged revision with an independent read. Return to Books.
   Reopen anonymously and check that the previous reader’s state is absent. A sign-in return
   must recover the intended item under the newly authorized reader.

[Same-title Books and private save](../../services/kernel/test/library/discovery-to-library.test.ts) ·
[Edition to Work and Continue](../../apps/web/tests/native/hosted-book-resume.host.test.ts) ·
[Served Book journey](../../apps/web/tests/native/book-catalogue-journey.host.test.ts) ·
[Default public runtime](../../services/kernel/test/search/default-public-runtime.test.ts) ·
[Result rows](../../apps/web/tests/search-results.test.ts) · [Public scope](../products/scope.md#public-systems)

## Compare the visible page

Use three visible Subjects A, B and C. Credit the same writer twice on A and once on C. Give B a
different writer with the same name. Give A and B a common genre. Include a repeated A as a
control and, where admitted, an Account, Collection, Review, Realm and template.

| Observation | Expected answer |
| --- | --- |
| Open **Analyze this page** on a settled standalone search | Three distinct Subjects are the denominator. The repeated A and the other resource kinds add nothing. A preview, pending replacement, recovery view or single result offers no comparison. |
| Expand the shared writer and genre | The writer group contains A and C, the genre contains A and B. Each shows two of three. A can be inspected in both groups. A namesake, a director role with the same target or an unnamed field creates no additional shared author. |
| Compare dates | Use a publication year zero omitted from a Book row, a creation year zero and an entry without a date. Count both years under their respective properties. Keep the gap separate. Omit an ambiguous comparison when several properties lack distinct names. |
| Expand a larger sample | Shared links descend by number of Subjects, years run newest first, entries keep result order. Check more than five groups, an unknown Type label and the same relation outside the displayed facts. |
| Open A in either group | The link keeps A’s ordinary destination. After inspecting its [citations](semantic.capabilities.md#check-what-the-citations-support), Back targets A in the ranked list. Preserve the executed selection through the visit. |
| Turn the page or withdraw a result | The next admitted page supplies the entire new sample. No withdrawn link or prior group can contribute. Do not infer catalogue totals, missing dates elsewhere or independent sources from these numbers. |

Compare against the [row preview](../../apps/web/src/search/work-context/facts.ts). It examines
at most four date properties and three values per property, and displays at most four key facts.
The [breakdown](../../apps/web/src/search/result-analysis.tsx) builds on demand without any
additional request, persistent aggregate or event collection. Check space linear in page size
and sorting bounded by `O(n log n)`. Expand the extra groups in place.

[Page analysis contract](../capabilities/catalogue/entity-analysis.md#compare-a-page-of-results) ·
[Namesake and date examples](../../apps/web/tests/search-results.test.ts) ·
[Shared credits](../../apps/web/src/stories/discover/search/result-components.stories.tsx) ·
[Ranked return](../../apps/web/src/search/search-window/result-return.ts)

## Observe six connected journeys

The [served walk](../../apps/web/scripts/search-first-public-walk.ts) combines native HTTP and
browser steps. Identify which steps require a platform grant. A granted mixed query, a visual
novel or a source-backed Zone cannot stand in for an ordinary literary search. Use 1,280 and
390 pixel widths, English, Traditional Chinese and Japanese with current source identities.

| Visit | What a reader or editor must be able to verify |
| --- | --- |
| Mixed Search | Submit, open a permitted result and return to the same query. Compare phone results and continuation. Withdraw a previously visible resource and recheck. |
| Refine and continue | Apply a Type and other admitted operands, inspect current facet values, follow More and Previous, then restart. Replace the reader or source before using the old cursor. |
| Multilingual names | Look up an original-script title and a current alias. Follow a suggestion and return. Change locale without losing the query, language order or actual match language. |
| Search recovery | Enter an unterminated quotation, correct it and resubmit. Lose the index generation mid-visit. Restart the executed request and get a useful page. |
| Configured reading | Check selected profile, Subject lists, permitted static Zone content, document order, independent list continuation and retry. Keep unaffected siblings usable. |
| Published composition | Publish A, edit B and verify public A from another session. Lose or refuse a response. Reconcile the same request and reread the selected profile. |

Keep setup time and actual journey time separate. Save each completed observation before the
next one. If a shared prerequisite fails, identify the blocked steps and continue independent
cases. Record revision, UTC, audience, operands, duration, first failure and safe evidence
privately. A successful request covers only the step observed.

## Refine and recover

Use the [current Search request](../../services/kernel/src/search/http/search-request.ts) and
[Web behavior](../../apps/web/src/search/README.md#route-query-recovery-and-navigation).
Compare server rendering, initial hydration and the same interaction without client JavaScript
where native GET is supported.

### Choose two lengths

As a guest, start in the [catalogue](https://storybook.rezics.dev/?path=/story/discover-search-book-results--complete-book-list).
Choose 100K–200K and 500K–1M. Dismiss the panel and reopen it. The list still shows the
old search until Apply. Compare the result with the
[reopened selection](https://storybook.rezics.dev/?path=/story/discover-search-book-results--character-bands).
Expect 168,000, 500,000 and 710,400 characters, including the title from a later page. Remove
one choice and keep the other. Confirm 200,000 only under 200K–500K. Keep an inclusive manual
maximum of 200,000 distinct. Check an empty match and a missing amount separately.

Compare the [public predicate](../capabilities/search/conditions.md#book-character-bands)
from Web, agent and native requests. Check the [current reader and next page](../../services/kernel/test/search/book-character-pages.test.ts)
and the [late ranked match](../../services/kernel/test/search/subject-literal-pages.test.ts).
A completed sample shows only its fixture behavior. A missing permission or unfinished read must
keep its cause and query. A [Zone selection](https://storybook.rezics.dev/?path=/story/zones-examples-light-novels--character-bands)
retains its own sources, fixed terms and sibling lists.

### From draft to a result

- Keep committed choices while editing. Composition events for an input method cannot submit,
  add a language or dismiss the filter. Preview shows at most three matches. Apply commits
  the complete request and resets traversal. Revert restores the prior choices.
- Change a property with an item-valued operand. Retain the item only for the same released
  target set. Confirm a reset when a target or inverse direction becomes incompatible.
  Cancel restores the original occurrence. Retire confirmation on replacement of that occurrence,
  draft, metadata, reader or locale.
- Repeat `language` in preference order and use the locale fallback when absent. On reorder,
  focus stays on the surviving move control. On removal, focus the next Remove, then previous,
  then the language selector. A recent search restores these choices. Replacing the history
  bucket or session permanently retires older writes and feedback, even for the same account.
  Keep current sibling updates distinct from remote confirmation.
- Search a Chinese title in both scripts, voiced Kana in different widths, full-width Latin,
  romanization, an alias and a phrase present only in a description. Check original-language
  highlights, locale-independent alias matching and word prefixes. An unrelated title,
  longer nonmatching phrase or arbitrary statement text cannot satisfy the same request.
  Repeat after replacing the source before indexing.
- Check suggestion prefixes at 64 code points with limits 1 and 10 and reject values past
  each bound. Only eligible public Subjects can appear, including on a Collection or Zone.
  Invalid native suggestions fail as a whole. Replace the locale, scope, loader or session
  while a suggestion is in flight. No retired suggestion can be opened.

### Distinguish correction from restart

| Input or interruption | Decisive check |
| --- | --- |
| Invalid request | HTTP 400 for a malformed envelope, wrong field shape, unknown field or invalid limit. Check exact operand pointers, including nested filters. No absent optional fields materialize. |
| Unsupported request | HTTP 422 for a deliberately unsupported plan. Compare malformed quotes, escapes, grouping and over-budget input with a valid phrase, OR and exclusion. Refusal of a required supported query fails that case. |
| Broken visit address | Preserve each in-budget operand for correction or explicit removal. An over-budget address offers a payload-free restart. Never reflect the rejected payload. |
| Authoritative empty page | A recovery draft keeps the executed request, reader, locale, checkpoint and page response. New valid text passes ordinary admission. An unready producer cannot produce an empty success. |
| Missing authority | Keep sign-in, revoked credentials, closed system, denial and concealed resource responses distinct. A changed reader or scope retires hits, facets and continuation. Never fall back to Global because a resource is unreadable. |
| Invalid or stale cursor | Malformed, tampered or mismatched input fails validation. An authenticated expired or obsolete basis requires a first-page restart of the same executed operands. A temporary source failure allows retry of the unchanged request. |
| Index or source unavailable | Preserve the usable address and typed readiness or retryable 503. Subject reading remains independently available during a Search outage. Require a current native response before showing success. |

Probe [text and condition bounds](../capabilities/search/conditions.md#text-and-order) exactly at and beyond
512 UTF-8 bytes, four groups deep, 64 text leaves and 32 phrase tokens. Empty text differs
from omission. Bound the fully expanded filter at 32 leaves, depth four, 16 OR children,
64 values per `in` and four qualifiers. Check page limits 1–100. Do not silently drop a clause.

### Keep the reader in control

1. For a rate limit, capture the native Retry-After once as an absolute deadline. If it expires
   between server render and hydration, the initial markup still matches. Expiry enables a
   manual retry without sending a request. Use each failed source’s own delay. A replaced
   source or old response cannot invalidate siblings.
2. Start a keyboard retry and let its control disappear. Keep focus on a surviving retry or
   move to the named current results region after success. Configured lists may first focus
   the pending status while the read settles. Keep retry on failure. A background completion,
   locale or reader change, replaced visit, superseding action, unmount or user focus move
   cannot take focus back.
3. Cancel a visit before session preparation finishes and after the request leaves the browser.
   Carry cancellation to the native request. Other mounted subscribers retain their read.
   Ignore late responses even when cancellation was ignored. Reopening uses a new observation.
   Include configured lists, header and Recent Realm browsing, Agent overview and named views.

[Executed HTTP recovery](../../services/kernel/test/search/canonical-executed-recovery.test.ts) ·
[Native recovery](../../services/kernel/test/search/native-recovery.test.ts) ·
[Analyzer evidence](search/runtime.md#installed-analyzer-acceptance)

## Released fixture definitions and logical records

Use the [versioned native builder](../../services/kernel/test/support/released-discovery.ts)
and [fixture contract](../../packages/definitions/src/released-discovery-fixtures.md).
Bind the actual returned IDs, release, definition, candidate, adoption heads and sources to
these shorthand names. A fixture value supplies a controlled case, never a claim about provider
coverage. Read each record independently before using it as a search expectation.

| Question | Population and counterexample | Expected matches |
| --- | --- | --- |
| Strictly over one million words | B-long 1,200,001, B-edge 1,000,000, B-short 999,999, B-unknown absent or unknown. B-characters has no word count. Exercise 1,400,000 characters separately where the producer exists. Include an edition page count. | Only B-long for `gte: 1000001` in unit `1`. |
| Light novel with the selected scheme’s harem tag | B-long, B-edge and B-characters have both. B-short and B-form-only lack that tag. B-unknown has a tag but unknown form. B-tag-only has a different form. | All five tagged books for the tag alone. Exactly B-long, B-edge and B-characters for both. The known light novels without that tag are B-short and B-form-only. |
| Form, tag and word count together | Reuse the same records and exact public Concepts, with no title or private-label match. | B-long alone. |
| Vegetarian in at most 30 minutes | R-quick 25, R-edge 30, R-slow 31, R-cooked 20 and R-other-cooked 20 are vegetarian. Include R-meat and R-unknown at 20 and a missing-duration control. | R-quick, R-edge, R-cooked and R-other-cooked. No ingredient inference. |
| Which of those have I never cooked? | Alice supports all four and completed R-cooked. Only Bob completed R-other-cooked. Bind real owner history and clear current state. | Alice gets R-quick, R-edge and R-other-cooked where the owner predicate is admitted. Public callers cannot ask about Alice. |
| Which release was in Japanese on Switch? | One Switch/Japanese and one PC/English statement. Vary representation, date and qualifier placement. | Match the first statement. Reject a constructed Switch/English tuple. A work-level platform list cannot establish one. |

### Catalogue jobs

For each supported question compare all [six consumers](semantic.capabilities.md#use-the-same-facts-across-lists)
with the same reference set. The catalogue supplies the public set. Intersect it with a real
curated Collection, Alice’s Everything without a state requirement, her selected state,
a Zone with overlapping mounts and saved scope, and the configured TypeList. Keep a duplicate
occurrence with its own note, alias, private and unlisted sources and a published dynamic
generation. Make B-long eligible through a label or holding with no entry. Retain two releases
and an unprofiled Person as controls. Check authorized membership on every page.

Use the [native privacy and catalogue cases](../../services/kernel/test/search/query-privacy-user-cases.test.ts)
for the four public predicates and their reductions. They include the six surfaces.
The authored names R-cooked and R-other-cooked cannot establish actual sessions. Require
the separate owner producer for personal predicates and the released tuple producer for
platform claims. A fixture descriptor or a saved query alone cannot satisfy a mounted visit.

### Check the facet against the result

- Match an adopted author beyond the relation preview. Compare positive and negated filters,
  then change or withhold the endpoint. Recheck requested labels and the source membership.
  A refused qualified relation control must leave admitted unqualified semantics intact.
- Select a Concept in its actual scheme. Compare exact and complete descendant selection.
  Check tag-weight ranges against the same statement, retaining metric and spoiler context.
  In Works mode combine a selected kind with text on the same credit. A name on a different
  credit cannot satisfy it. An identity epoch change invalidates the credited request.
- Exercise one to eight distinct [facets](../capabilities/search/facets.md), size 1–20, default 10.
  Require request order, current labels and distinct native keys. Continue one property
  independently of another past the preview. Check failed continuation and repeated opaque
  tokens. A cycle stops paging and offers restart without losing accepted values.
- Public hits and ordinary property/value facets omit totals and counts. For the
  [kind exception](../capabilities/search/conditions.md#kind-facets-and-generic-hits), remove only the
  designated kind leaf directly under the top-level AND. Preserve nested OR and NOT. Authorize
  the broader population independently. Count distinct current identities. A positive witness
  supports a lower bound such as **3+**. Exact counts, including zero, require complete proof.
  Omit unavailable evidence. Page length and engine estimates supply neither proof.
- Check eight initial result types and a replaceable eight-option continuation. Preserve an
  off-window selection once. Only accepted initial options keep their count evidence.
  Exercise duplicate progress, exhaustion and the 32 successful-read bound. Local return
  to the original directory does not renew the mounted request’s budget.

[Tagged work plans](../../services/kernel/test/search/tagged-work-plan.test.ts) ·
[Native paging](../../services/kernel/test/search/tagged-work-native.test.ts) ·
[Mounted Concept](../../apps/web/tests/concept-tagged-works.test.ts) ·
[Relation cases](#native-search-and-page-checks)

## Query privacy

Keep the same [actors and suspension checks](semantic.capabilities.md#recheck-disclosure-and-progress)
across native and served reads. Verify the exact current grant on the requested resource.
An editor on a public route sees the public projection. Test a delegated reader, withdrawn
principal, unscoped account and revoked credentials. The pre-suspension bearer gets HTTP 401
`invalid_credentials` with `WWW-Authenticate: Bearer error="invalid_token"`. A public route
cannot downgrade invalid credentials to a guest. Suspended sign-in is a separate observation.

1. Record a useful first page, continuation, current facets, name order, rating order and
   requested fields. Pause only Search. Hide or take down a source, withdraw consent, conceal
   a related target and make a Collection private. Repeat with only the affected match and
   with unrelated eligible siblings. No hidden ID, private value or lookahead key may escape.
2. Withhold the harem tag on a readable Book. Exercise the positive result, the excluded
   book in a negative query, ranking, suggestions, value labels and kind evidence. Removing
   a returned row alone cannot protect exclusions or order. Require preparation while a
   relevant local or foreign dependency blocks the answer. After a complete repair compare
   against the new exact population and refuse the old continuations.
3. Change an irrelevant excluded key. A trusted unaffected query should still serve useful
   pages during lag. A blocked kind need not block independently safe kinds. Never substitute
   a smaller set for a combined query whose coverage is incomplete.
4. Race a reduction with each of engine response, hydration, sibling projection, label
   lookup and cursor construction. Include repair and acknowledgement between the opening
   and final observations. Check the immutable original predicate and the current rows,
   including two batches of 100 for 200 candidates. A nested owner change that requires
   restart reaches HTTP as `search_restart_required`.
5. Compare one valid continuation, one disclosed kind witness and a whole-population
   aggregate. Each requires its own evidence. Withhold an unsafe aggregate even when an
   individual permitted row or a positive lower bound is still available.

[Privacy cases](../../services/kernel/test/search/query-privacy-user-cases.test.ts) ·
[Hidden and mixed contributors](../../services/kernel/test/search/deletion-count-outcomes.test.ts) ·
[Rejected lookahead](../../services/kernel/test/search/cursor-confidentiality-outcomes.test.ts) ·
[Repair evidence](search/runtime.md#prove-current-disclosure)

## Freshness and recovery

Measure from the accepted source change to a useful response through the actual relay,
dependencies, preparation and refresh. Observe a consumer after it reads the changed source.
A current checkpoint or worker startup alone cannot prove that result.

| Change | Expected observation |
| --- | --- |
| New Subject in the original Search suite | Search and suggestions expose the same Subject within 15 seconds with current `as_of`. Keep that focused deadline alongside the ordinary catalogue rule. |
| Adopted ordinary catalogue edit | A genuine changed word count moves across the threshold within 60 seconds in healthy operation. More than five minutes of actual lag requires readiness. |
| Privacy reduction, takedown or consent loss | Apply current disclosure immediately, even while indexing is paused. Withhold unsafe membership, exclusion, facts, order and counts. |
| Private owner write | The next authorized read reflects the new state, label, holding or session. A retained owner result cannot mask it behind index lag. |
| Sparse or deep fixed population | Reach filled pages or a final exhausted page. If more work is needed, retain finite progress. No unproductive empty-success chain or permanent preparation. |
| Interruption | Restart the worker with the same durable job, expiry, original observation and progress. Resume after at most one interrupted step of rereading. Revalidate the source and principal. |
| Engine outage and recovery | Keep the ordinary Subject reader useful. Recover Search and suggestions through the real service after reconnecting. Exercise a rebuild while serving the previous generation. |

At each scale measure first, deep, sparse and final pages, including a stable empty result.
Use the [native measurements](search/runtime.md#measure-the-work) and
[filtered-list contract](../capabilities/search/filtered-lists.md#freshness). A sparse raw scan internal to an
owner, such as [profile contributions](#profile-contribution-search), has its own wire rules.

### Canonical keysets and generation

- Page through equal names, compatibility ligatures, native null sort keys, aliases, duplicate
  supporting rows and overlapping sources. Use a group of 4,096 originals with the last one
  eligible. Test hidden original with readable terminal and the inverse. Check a single
  canonical result across pages, while occurrence editing retains all notes and order.
- Seek strictly after the last consumed key. Every source contributes its next head or proves
  exhaustion. Unused prefetched rows remain reachable. Charge duplicates, discards and consumed
  rejected lookahead. A pending source cannot be silently omitted. Preserve the physical
  generation even when there are zero hits.
- Bind confidential cursors to principal, operation, raw request, scope, language order,
  sort, release, physical generation and published identity basis. Change each independently,
  tamper with a token, expire it and try another reader. Malformed or mismatched input returns
  400. A verified obsolete generation or identity epoch returns 409 `search_restart_required`.
  Recheck current Access even when the token remains valid.
- Exercise merge and undo, late publication, a generation switch after readiness and a missing
  mapping. Only a published mapping can establish canonical self. Require preparation or typed
  unavailability until the mapping is known. Preserve every original and eligible owner's
  conflicts, labels, sessions and copies. Check a changed public generation against saved scopes.

[Consumed key and token bounds](../capabilities/search/conditions.md#global-consumed-frontier) ·
[Name cursor](../../services/kernel/test/search/bounded-name-cursor-outcomes.test.ts) ·
[Generation pin](../../services/kernel/test/search/bounded-generation-readiness.test.ts) ·
[Identity delivery](search/runtime.md#receive-a-new-identity)

## Check other discovery surfaces

These cases require the corresponding grant, route and real owner evidence. Apply the
[public scope](../products/scope.md#public-systems) before interpreting any passing case as available.

### Follow an event across timelines

Open [Event Search](../../apps/web/src/stories/discover/search/events.stories.tsx) from
[Browse by type](../../apps/web/src/discovery/browse.tsx). Compare it with the
[two Zone examples](../capabilities/zones/examples.md#build-a-history-or-a-story-timeline).

1. On the mathematics page, enter year `-300`. Include estimates to find the approximate
   Euclid entry. Open its source. On a later page follow a title and return to the same row.
2. In the curated Collection, restrict dates to 1993 through May 1995. Select a participant
   and a role. Another participant's role on the same Event cannot satisfy this pair.
3. In the story, inspect episode 19 in story order and first-disclosure order. Narrow by Last
   Order. Move back to episode 18. The selected name, suggestions and linked evidence for the
   later disclosure must disappear. Publication dates still belong to the novel series.
4. In the owner editor, change the page size, save and preview. Compare a topic scope with
   a Collection using that topic. Include an approved Context predicate in a third visit.
   An unrecognized predicate must fail and leave the source unchanged.

Storybook demonstrates interaction. Use the [native cases](../../services/kernel/test/search/event-timeline-native.test.ts)
for reader changes, selected evidence and continuation across bounded preparation windows.
[Kernel Search](../../services/kernel/src/search/docs/events.md) owns the ordering and recovery rules.

### Guest Collection search

Use the full [Subject search POST](../capabilities/search/sources.md#search-within-one-collection) with
the actual Web fields. Run as a permitted guest, an unrelated account and a curator, then
close the grant. Include public and unlisted curated lists and a sealed output. A directory
search finds Collections. Members GET lists placements. Neither exercises this operation.

- Straddle the [direct window](../../services/kernel/src/library/cost-collection-reads.md#direct-collection-search)
  with the fields that select each plan. At 100 slots try 99/100 ordinary placements,
  150/151 expanded curated placements and 149/150 published originals. Include a cold source
  and a warm one. Check the response without a visit header and the first committed retry with it.
- In name order, compare a cold opening with an already built shared index. Cross a page
  boundary within a run of identical names. Account for the inclusive next match exactly
  once. Change an earlier title between pages. Replacing a build must invalidate its cursor.
  Include preparation, repair and retirement in the [comparison](../capabilities/search/filtered-list-cost.md#complete-collection-visits).
- Put the only match last, then the highest-ranked match last among several pages. Compare
  canonical IDs through exact exhaustion. Include ties, zero and missing ratings, duplicate
  supports, a withheld original, an excluded keyword and an empty result.
- Interrupt work, lose a reply, follow Next, open a hit and return. Distinguish an unmarked
  503 from progress. Try an expired cursor and a new tab. A disjoint edit with complete exact
  keyword coverage should allow progress. Change an off-page winner or revoke access before
  disclosure. Require safe restart or denial without widening the audience.
- Record the caller, query, revision, expected and reached result, time to first useful page,
  total work, peak retained bytes and outstanding cleanup under competing visits.
  [Growth checks](../capabilities/search/filtered-list-cost.md#three-scale-checks) and
  [capacity](performance.md#large-data-acceptance) answer separate questions.

### Mixed discovery

Use one admitted predicate, one ranked list and one continuation. Keep exact kind plus canonical
identity. A Person and a verified Account may both appear with the same label. A Review is
identified by its thread and a Realm by its Realm ID, including when it has a public address.
A template retains one identity across editions. A private draft cannot make the public template
match. Inspect the authorized summaries without a follow-up read for each row.

- Ask for a Collection by presentation kind, including an unset kind, curator and contained
  Subject. Order by recency and by current follower popularity. Include a match beyond the
  first 100 owner identities within the 600-candidate bound. A working rule or preview cannot
  establish membership. Pin the last complete public output A while private changes produce B.
  Lose an acknowledgement and reconcile A in the pinned generation. Then withdraw the source.
- Follow and unfollow a Collection across a lost response, refusal, conflict and reader change.
  Only an explicit retry of the identical intent can resend the write. Recheck through the
  bounded page refresh. Retire private controls without losing the usable public card.
- Omit an unready Review producer from new generation allocation without disabling independent
  catalogue kinds. Loss of readiness later retires the affected generation. Unknown coverage,
  missing directory capability and unexpected metadata produce typed readiness or unavailability.
  Preserve the committed progress of unrelated eligible producers.
- Browse Realms one page at a time. More replaces up to 20 rows on success. Pending or failed
  continuation preserves the page. A broken token offers first-page restart. Focused Retry or
  final More lands on the current remaining action or named region. No stale read or superseded
  action may reclaim focus.

[Producer boundaries](../capabilities/search/conditions.md#second-scope-producer-boundaries) ·
[Collection directory](../../services/kernel/test/search/collection-directory.test.ts) ·
[Selected output](../../services/kernel/test/search/catalogue-publication.test.ts) ·
[Review readiness](../../services/kernel/test/search/review-population-readiness.test.ts)

### Profile contribution search

Use an exact Account ID and current canonical handle with `gate:profile_search` and Search
read authority. Check Posts, Comments and Discussion, including a same-named person, retired
handle, different Realm audiences and hidden spoiler text. Search literal text up to 256
characters. A mismatched handle returns not found. A withdrawn public Posts view returns no
hits or continuation even to its owner and even with a previously good token.

Open the original contribution and return to the query, activity view and page on desktop and
phone. Check current Content and Realm access again on continuation. Use 1–20 results, at most
80 examined candidates and one extra locator. This private, nonstored response may be sparse
with an encrypted continuation. It exposes neither facet nor total.

[Profile contract](../../services/kernel/src/search/docs/profile-and-history.md#profile-contribution-search) ·
[Native HTTP](../../services/kernel/test/search/profile-contribution-search-http.test.ts)

### Global rating order

Use 21 eligible Subjects, five independent voters and real votes on the Global standard question.
Observe the [published figure](../../services/kernel/src/search/docs/rating-order.md)
through the default worker and HTTP. Vary the prior with 50 and 100 answers, then drop a
threshold population from five to four to zero while indexing is paused.

- Sort scored entries first, including zero ahead of null. Check normalized name and ID ties,
  then the unscored tail. Preserve honest insufficient or updating states and recheck current
  disclosure after a takedown. Reject tampering, obsolete epochs and unknown question overrides.
- Change rating order and population as a single draft. Only Submit applies the pair in the native
  GET and starts a traversal, retaining other operands. An unchanged request keeps ordinary
  canonicalization. A new request, reader, locale or rating advice retires pending edits.
  Restart with the executed pair, including an unlisted population. A useful page during
  same-generation catch-up cannot certify complete freshness.
- Add an actual extreme private Realm population for isolation. It cannot affect Global
  ordering or enter the public index. Where a selected Realm is admitted, require its own
  prior, authority, scored and unscored population and complete ordering. Missing native
  evidence leaves the result unavailable. Refusing an override alone cannot prove isolation.
- Check the same published Global score over each admitted eligible list. A private label,
  personal score or local population cannot replace it. On a failed aggregate read preserve
  labelled rows. A denied Realm label stays concealed. A rating population cursor over its
  4,096-character request limit preserves the page and offers restart without issuing that token.

[Native votes](../../services/kernel/test/search/native-rating-outcomes.test.ts) ·
[Rating HTTP](../../services/kernel/test/search/rating-api-outcomes.test.ts)

## Publish and read a composed page

Select a released profile for each applicable Book, Recipe, visual novel, anime, manga, game,
series, Character and Agent. Compare route, Type, base and generic fallback with the ordinary
standalone read. Include two immutable profiles, a private source, a malicious template and
one component that fails independently.

### Publish the reviewed version

- Verify the actual registry and grant before publishing. Reject executable HTML, scripts
  and unsafe links with field pointers. Probe the 64 KiB document, 256 nodes, depth eight,
  1 MiB profile and 128 templates at and past their limits. Exercise repeated keyed entries.
  A removal confirmation applies only to the reviewed entry and unchanged content. A sibling
  edit alone cannot invalidate it. Default an integer to its effective lower bound when
  present, otherwise zero when legal, otherwise the negative upper bound.
- Admit an editor baseline only when the native active metadata and returned profile agree
  on the canonical digest. Confirm success against the submitted digest and a nonnegative
  head. Unknown response fields cannot replace the reader or manufacture success.
- Persist A, activate it and start B. Lose a response and verify the selected profile from
  a separate session before claiming publication. If activation is refused, preserve the
  original head and idempotency keys for retry, keeping later edits separate. Exercise a
  conflicting head. A wait never publishes automatically. Only a focused retry or revised
  activation can hand focus to the named recovery region when the action disappears.

### Read the configured page

1. Invoke each distinct descriptor with the caller’s standalone authority. Check no more than
   16 distinct reads, 128 slots, four concurrent reads and one dispatch per identical request.
   Merge the caller and child sessions with at most 16 × 32 child components. Compare a guest,
   editor, curator, owner, outsider and suspended reader. Private state cannot enter public
   caches, the anonymous page or structured data.
2. Resolve lists through the same declared slots and structural nodes as rendering. Skip
   unavailable components and leave malformed slots empty. Preserve supported sibling order.
   A TypeList accepts only the proper native Search family within its planned `body.limit`.
   A wrong family or excessive raw page makes the whole leaf unavailable.
3. Continue each sibling separately. A failed Relation continuation keeps the admitted window
   and cursor. An oversized page is invalid even if it provides a retry delay. A genuine rate
   limit uses the outer or selected leaf’s wait and retries only that leaf. Check the current
   node and request before restoring focus. Preserve occurrence multiplicity on a Members view.
4. Inspect actual server HTML before client JavaScript. Compare canonical link, redirect,
   language, document order and JSON-LD with the same public aggregate. A 25-minute recipe
   uses `PT25M` with admitted diet, ingredients and instructions. A published Account image
   uses the largest suitable variant, WebP on ties, with Subject cover or shared fallback when
   dimensions are unusable.

[Composition](../../packages/composition/README.md) ·
[Dispatch cases](../../services/kernel/test/presentation/reads.test.ts) ·
[Workers rendering](../../apps/web/tests/pages-workers.host.test.ts) ·
[Native cost](search/runtime.md#measure-the-work)

### Subject context and traversal

Follow [relations, references and history](semantic.capabilities.md#traverse-an-identity-and-its-history)
past every preview. Confirm exact window return, qualifiers, credited roles, spoiler choices
and citation targets. Only a matching released digest supplies the shared tag presentation.
A malformed localized path remains a link to the supplied address. A valid one opens the
canonical Subject.

- Compare Global with a chosen Realm where the route admits it. Vary accepted facts, reviews,
  membership and publication. Resolve Agents globally. Distinguish unpublished fallback from
  private concealment. Require a real Context-bearing request before certifying that composed
  path. A standalone relation response covers only the relation step.
- Switch populations. Clear `context`, `node` and `cursor`, preserve the localized Subject,
  named view and fragment, and retain `realm` only on Realm retry. One keyboard Next, Restart
  or Retry intent survives status recovery until its own page settles, including a terminal
  empty page. Superseding it or moving away retires that intent.
- Close a cover back to the opener. On a changed image incarnation return to the named cover
  group with the current localized Subject title. A focused preview Close returns once to
  the surviving enabled Inspect control. Target, address, Realm, read or locale replacement
  cancels the handoff.

## Native Search and page checks

For the registered cases, commands and required evidence, use the
[live verification guide](search/runtime.md#native-search-and-page-checks).

### Search

[Check text, freshness, identity and outages](search/runtime.md#search).

### Relation facets

[Check membership and withheld targets](search/runtime.md#relation-facets).

### Public pages

[Check publication, disclosure and fallback](search/runtime.md#public-pages).
