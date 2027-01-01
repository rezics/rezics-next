# Read and revisit Search results

[Search interface](README.md) · [Results region](search-regions/results.tsx) · [Native row identities](discovery-public-results.md)

## Catalogue presentation

Give the submitted query one home in the header. Use an accessible page heading and show the
executed query when a different draft is in the input. On the catalogue toolbar, the result type
opens its eligible alternatives. Keep the current order and Search options beside it. Preserve the
same controls and recovery on an empty result.

One [filter system](criteria.md#edit-a-book-search) composes short groups such as character ranges
above the rows and longer vocabularies such as genres and Book tags in a collapsible right rail.
Keep visible choices selected in place. Show a removable chip only when its control is hidden.
A measured summary reserves room for Clear and exposes remaining values through the editor.
Collapsed and phone layouts use the same groups. The phone sheet stages choices until Apply.
Include and Exclude are explicit. A change restarts the same search at its first matching window.

Number duplicate labels to match the operands in details. Name a [released filter](criteria.md#inspect-a-released-filter)
by its current public label and stable reference. Keep the reference visible if the name disappears.
Label a whole expression by its outer operator. Its details show exactly what that action removes,
apart from separately controlled resource scopes, ranges and Book tags.

[Order](sort.tsx) uses the Feed selector with ordinary destinations for each direct choice.
Preserve modified clicks and Back. Only the rating source needs a separate form with Apply, help and
its dependencies. Keep the current order until submission. Show readiness and recovery for a
selected Realm population with the results.

[Search options](search-context/coverage.tsx) holds criteria, refresh and index status. Keep any
catch-up warning visible outside it. On the compact catalogue toolbar, group **Edit search**,
[Search link](reuse.md#query-sharing), admitted save actions and [page analysis](#page-analysis)
in Search options. Elsewhere place Search link beside the order and an admitted
[Feed action](reuse.md#correct-and-save-a-search) with the filters. Explain who can
read a link and when it is the available way to repeat a query. Offer signed-out readers a way
back to the same search after sign-in.

| Shared view                                              | Caller’s responsibility                                                                                                                                                                                                                                          |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CatalogueFilterForm](catalogue-filter-form.tsx)         | Use a cursor-free GET action, distinct field names and a committed visit key. Supply labels, options and admitted hidden criteria. Keep `page` and `cursor` out. Replace drafts on Apply and history traversal. The route validates fixed scopes and clear links |
| [GetChoiceField](get-choice-field.tsx)                   | Offer fixed GET choices from the same options before and after hydration. The shared trigger inherits the native select's draft and focus                                                                                                                        |
| [PublicResultWindow](public-result-window.tsx)           | Supply ready rows, sparse when a continuation exists or terminal when exhausted. Keep navigation outside the polite status. Use only producer counts. Preserve exact recovery addresses for unavailable and refused reads                                        |
| [CataloguePageNavigation](catalogue-page-navigation.tsx) | Supply known page and count plus the full address per page. Ordinary clicks and jumps can use `onPageChange` and `disabled`. Preserve modified clicks. Omit addresses for private in-memory selections to use buttons                                            |

Follow [the shared list decision](../../../../docs/design/lists.md#moving-through-a-list).
Keep the order, filters, source anchor and position on shareable catalogue addresses. Use the numbered
control for directly accessible destinations. For ranked Search results use
[continuous reading](#result-traversal-and-native-windows). Keep the controls and accepted results
mounted [during a compatible read](../../../../docs/design/lists.md#keep-loaded-content-visible-during-updates).
Retire superseded responses and suspend actions against a pending selection. An observed change of
identity, permission or disclosure scope retires the old results immediately.

## Change the type of a title search

A [title match](../../../../docs/capabilities/search/conditions.md#book-title-results) can group a printing
under its work. Even when the first hit is right, the reader may need a particular translation.
On a populated standalone [public catalogue](criteria.md#choose-the-native-request)
title search, place [the type menu](book-catalogue-navigation.tsx) in the result heading.
Keep the type choices in one menu so the applied alternatives remain recognizable.
Explain what each destination finds. Escape returns to the opener without changing the search.

Use [the admitted Type selection](search-request.ts) and current Definitions. Make a fresh
search for one type or the full catalogue. Replace the single Type predicate, retaining submitted
text, syntax and ordered display languages. Never intersect a new selector with the alternatives
or carry over a cursor. Removing one chip still removes only that alternative. Omit shortcuts
during filter edits, on failure, or with other criteria or scopes. Keep empty-result recovery
separate. No preview reads, facet counts or ranking changes are needed. At most three links
are built regardless of the number of results or registered types.

In [Winter](../stories/discover/search/book-results.stories.tsx), compare the two 2017
printings after the second batch appears. Open the paperback through **Search options → Analyze this page**
and return to its ranked link. Change the type to Edition. The new search starts at the first
translation. Going back through the type change restores the mixed results.

### Why a separate Edition search?

[Open Library's Search API](https://openlibrary.org/dev/docs/api/search) describes selecting
an edition for a matching work. Its [query implementation](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/plugins/worksearch/schemes/works.py#L414-L480)
projects applicable filters onto editions and boosts language, access and artwork.
[WorldCat Discovery](https://help.oclc.org/Discovery_and_Reference/WorldCat_Discovery/Search_in_WorldCat_Discovery/020Filter_search_results)
offers separate choices for retaining filters and grouping editions or variant records.

For REZICS the useful distinction is the reader's choice of record. An edition can match
independently and the results page has no evidence for a preferred printing or the number
of grouped records. Keep each admitted destination. Avoid choosing a representative by
language or cover, grouping namesakes in the browser or moving a work's restrictions onto
an edition. A new Type search can also find printings beyond this window.

## Distinguish same-name results

[Subject rows](results.tsx), public discovery rows and Home use the same
[FeedCard](../../../../packages/ui/docs/lists.md#feed-cards) presentation. It takes the facts
admitted to this result, without constructing a Home item or reading extra detail per hit.
The upper-right resource menu copies the canonical destination. It excludes private search
state and the return address. Personal bookmark state opens with that menu. One wrapping title link
covers artwork and plain text. A drag can select text. Linked credits and controls keep
their own targets. Keep qualifiers and links with the corresponding admitted statement.
Put aliases after the identifying facts. A named scope can supply the repeated type.

**Choose a game or application release.** Distinguish games, releases and add-ons even in a
named scope. Use the item's own published date, developer and platform at the available precision.
Add a short reference when these cues tie or when a game lacks all three on a page of its own. Preserve the same identifying facts in the link name and
[page analysis](#page-analysis) so keyboard and screen reader users can select the exact release.

**Find a release for the next session.** Bind local or online play, inclusive minimum and maximum
players, the exact platform and typical minutes to [one documented mode](game-session.ts).
Never test independent configurations as a group. Use the existing native Search condition,
preserve the original text and cursor traversal, and leave other authored predicates intact.
The optional played switch hides confirmed play states only from the current view. It does not
change Search totals or the server's continuation. Treat both missing status and access as unknown.

**Choose a Book.** Use the [reading layout](../../../../docs/design/lists.md#search-result-rows).
Keep the linked author with the title. Show up to two lines of synopsis, including a verified match
even if it occurs late in the text. In a single Book or Edition scope, give the full published
rating and sample size space when ordering by rating. Use the lower line for genre and recorded length.
Put [up to three complete topics](book-result-tags.tsx) on its trailing edge. Prefer a direct selected
topic, followed by the admitted order. Drop whole badges before taking space from identifying facts.
Use only associations disclosed for that exact Book. Omit empty names and duplicate genres. A facet,
ancestor, hidden statement or query term alone cannot establish a match. Badges are descriptive.
Try [the list](https://storybook.rezics.dev/?path=/story/discover-search-book-results--complete-book-list),
[a late match](https://storybook.rezics.dev/?path=/story/discover-search-book-results--synopsis-match)
and [two applied tags](https://storybook.rezics.dev/?path=/story/discover-search-book-results--coastal-archives).

Use the [facts in this result](work-context/facts.ts), including a genre when supplied for
display. Never request extra data per row. Keep a routine publication date on the
Subject and in [page analysis](#page-analysis). Show it in the row when comparing repeated
titles or applying a [publication date range](https://storybook.rezics.dev/?path=/story/discover-search-book-results--publication-window).
Read the executed bounds, including a condition or a retained expression from a link.
Keep the date's recorded precision. A missing author
or length leaves the remaining information and the original destination intact.

**Choose an Edition.** Keep its own translator, publisher, publication date and format visible.
Compare [two translations from the same year](https://storybook.rezics.dev/?path=/story/discover-search-book-results--same-year-translations).
Put disclosed credits before the preview. Without credits, emphasize a short distinguishing
description in the title language. Let a parent work link wrap with its own label. Typed and
mixed results respect the [native selection](../../../../services/kernel/src/semantic/docs/lists.md).
Allocate the four ordinary literary values across roles before repeating a role. An optional
batch supplies at most one further target per Edition role and three per row. Omit unavailable
details and preserve the exact destination.

Compare [recorded lengths](https://storybook.rezics.dev/?path=/story/discover-search-result-components--glass-almanac)
below the credits. Distinguish characters, words and chapters. Preserve exact zero and leave
missing or conflicting amounts out. The opened Book or Edition shows all its available totals
under its own credits. Never borrow a count from another record or treat the chapter total
as a count of chapters available to read.

[Compare visible titles](result-titles.ts) in the current window. Carry the applicable author,
date and printing into same-title links, shelf actions and expanded analysis.
For Books still tied by credit and date, compare returned lengths and a short description.
Use a short reference for unresolved ties. Never replace a destination with a matching label.

**Personal shelf.** For the exact Book, Edition or Game, place the admitted status or add icon beside
the resource menu. Omit the control for guests, unknown entries and unavailable grants. For a signed-in
Game result show an unavailable status if its entry was not confirmed. A play state never proves a
recorded Copy, a download right or an installation on this device. Each uses its own evidence. Use the
[batch for a typed page](result-shelf-entries.ts) or the mixed page's own viewer facts and current
permission check. Never carry entry state between different records, readers or observations.
Both actions open the exact record at `slot=collections`. Opening writes nothing. A title shared by
a work and an edition must retain its target and distinguishing facts in each action's accessible name.

For a single same-named parent work keep a separate direct link with its full accessible name.
Keep match evidence in the same list item. Highlight exact matches in place and disclose extra
explanations below the summary. [Mixed results](discovery-results.tsx) retain full native
identity and order. Use the [public row rules](discovery-public-results.md) for Account, Collection,
review, Realm and template summaries. The results region supplies admitted actions.

Compare [the matched Book and its author](https://storybook.rezics.dev/?path=/story/discover-search-result-components--subjects)
and [homonyms](../stories/discover/search/search-work-context.stories.tsx). The UI library’s
[Data Display → Feed Card](https://storybook.rezics.dev/ui/?path=/story/data-display-feed-card--with-match-and-credit) shows the primitive. Web’s **Discover → Search → Result Components**
shows complete synthetic row examples.

## Inspect asset specifications

Distinguish a creative asset from a version by the released type and version label. Keep
same-title, same-version items distinct with a short reference. Use admitted artwork when
present and a small decorative symbol when absent. Show compact format names beside the
kind. Keep exact MIME codes in [specifications](asset-result.tsx) and filters.

Only a ready public Global search can offer **Inspect specs**. Expanding a model or sprite
[reads one anonymous Subject](asset-result-inspection.ts) for that result. Keep the read
separate from ranking, analysis and the Search cache. Keep the record link on failure or
mismatch. Use that read's revision and unambiguous public quantities with their units and
bounds. Compare an exact triangle count, including zero, with the applied integer range in
unit `1`. A later reading may fall outside those limits. Never calculate from stated bounds.

**Keep for comparison** keeps one model's address and revision across pages. The second inspection
or retry reads both records in parallel and shows [both readings](asset-triangles.tsx) with their
own links and revisions. Flag a changed revision. Withhold the pair if either read fails or no longer
matches. End the comparison on close or a change of query, reader, locale or released definitions. See the
[model and sprite choices](../../../../docs/products/creation/assets.md#find-a-model-or-sprite-sheet)
and [mounted examples](../stories/discover/search/creative-assets.stories.tsx).

## Page analysis

Standalone Search offers [Analyze this page](../../../../docs/capabilities/catalogue/entity-analysis.md#compare-a-page-of-results)
when at least two Subject hits are available on a valid results page. On a mixed page, take only
catalogue Subjects. Analyze the current page on expansion. Keep the ranked rows and their order
unchanged. Do not issue a second search, fetch missing facts or infer totals for the query.

[The grouping code](result-analysis.tsx) counts each Subject ID once. Bars use that distinct
page count. A Subject can have several links, so link counts need not sum to the page total.

| Breakdown    | Identity and evidence                                                                                                                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Type         | Use the exact type ID when named. Put missing labels together as unnamed. Order by frequency. Omit a single type when shared links already distinguish the page                                                                                                                            |
| Date         | Group the first recorded date by property and year, newest first. Include dates omitted from compact rows. Show the precise date in the expanded entry. Keep missing dates separate. Label a single property once. Suppress a mixed-property breakdown when names are missing or ambiguous |
| Shared facts | Require a property label and linked Subject ID. Group by property and target ID, count a row once per pair and keep groups shared by at least two rows. Translated names alone cannot join groups                                                                                          |

Rows and analysis use the [same preview](work-context/facts.ts). Inspect at most four date
properties and three values each. For key facts inspect at most four properties and three values
each, retaining up to four ordinary values and any admitted Edition roles. Show five groups and expand the rest
in place. For n rows the summary uses O(n) space and O(n log n) worst-case sorting work.
Short references compare only unresolved ties in this window, up to O(n²) comparisons.

Check [shared authors and genres](../stories/discover/search/result-components.stories.tsx).
Open a shared author, follow one work, then go Back. Return to the unique ranked work link even
when the same destination appears in multiple groups.

## Exact kinds and metadata

[Kind navigation](result-kind-navigation.tsx) shows **All** and up to three shortcuts. Reserve
space for committed selections first, then Book, Account, Person and remaining page order.
**Other result types** opens the rest without a request, even before hydration. Wrap links
before tools on small screens. Hide a group containing only **All**.

A Subject type includes subtypes. When the only available exact kind matches that type and has a
current-language name, distinguish **Include subtypes** from **Book only**, or its equivalent.
Show both conditions in the applied chips. A single active destination has a check and `aria-current`.
Multiple selections stay visible without a single current link. Keep a missing selected type’s
destination with a numbered unavailable label and its exact ID in details.

A link changes only `kinds` and clears the hit cursor. Preserve other submitted fields, history,
focus and modified clicks. Use Filters to combine kinds or request more metadata.
[Kind continuation](kind-continuation.ts) keeps eight initial options with their counts and
replaces the next eight on each explicit read. Keep selections and their names when a page
leaves. Reject duplicates, repeated tokens and nonterminal empty pages. Bind the traversal to
query, locale and initial `as_of`. Each new page must contribute an ID from the
[configured directory](../../../../services/kernel/src/search/discovery-registry.ts) or end the list.
Keep only the distinct registry IDs, twelve recent tokens and one cycle checkpoint.
Offer a local return to the start. A complete initial directory needs no restart.

In [Filters](criteria.md#filters-and-condition-authoring), count all selected result types in the
draft and identify the subset outside the loaded choices. Keep those names for the same directory
when the sheet reopens. Unchecking the last visible type leaves any other selections in place.
**Use all types** clears only this type selection. Keep the submitted filter count on the opener
and current-filter list. Apply owns the change to the result window.

Check [keyboard selection](../../tests/search-constraint-identity.test.tsx) and
[Back with multiple selections](../../tests/search-route-session-owner.test.tsx). Compare
**Mixed Cards**, **More Kind Metadata** and **Types selected across pages** at 390 and 1280 pixels
under **Discover → Search → Results**.

## Result traversal and native windows

[The shared controller](search-window/use-search-window.ts) serves General Search,
[Character and People](character-person-window.md) and [Release groups](release-window.md).
Supply the full cursor-free address, locale, reader, sort, criteria, languages, scope,
rating basis and native checkpoint. Routes provide localized actions and positions.
[useContinuousSearch](search-window/continuous.ts) retains at most three adjacent batches.
[SearchReadingEdge](search-window/navigation.tsx) supports keyboard continuation, short results and
sparse batches. A visible reader follows up to 32 authorized continuations through empty results,
pausing offline. Stopping preserves the pending cursor. Hold the original focus and viewport guard
until a useful row arrives. The address stays stable while reading. No ordinary scroll creates a browser entry.

- [History](search-window/history.ts) accepts only successful addresses for this browser entry
  and reader observation. Keep up to 12 positions total, including the first while retained.
  Bound each cursor to 4,864 characters. Skip persistence if the request identity or address
  exceeds 131,072 characters. Validate stored positions and token uniqueness. Never store rows,
  labels, credentials, viewer advice or totals there.
- Append on approach to the end and bring back a retained predecessor near the top. Recheck
  direction, focus, visibility and identity at commit. Keep the visible occurrence anchored. Reject
  overlapping identities, self links and repeated tokens. A direct cursor has no assumed predecessor
  or absolute page number. Return to the first results using the cursor-free address.
- Browser return reads the selected native address with no-store. The first successful read
  rechecks the exact browser entry if loading began before traversal completed. Restore at most the two adjacent
  batches that intersected the viewport when the link opened. When an independent read returns
  a different continuation, follow that address at most once per boundary. Require the same
  ordered successor IDs, exhaustion and checkpoint. Do not retain the extra response.
  A changed successor cannot be prepended to the current results. An unfinished preparation
  gains no position. A pending Release search can revisit its current preparation token.
  The [cursor history](visited-pages.ts) keeps twelve recent tokens and a doubling checkpoint
  that detects longer cycles. Keep [recovery](README.md#distinguish-failures) explicit. Avoid chain replay.
  Escape closes the active composer or sheet without adding history. Back returns to the prior
  visit. A direct arrival has no synthetic Home entry.
- For an empty or sparse window, put the explanation in the live region and keep retry, restart
  and sign-in as separate controls. [ResultEmptyState](result-empty-state.tsx) also serves
  configured Type Lists. A Zone keeps its own address and cursor. Retry a failed Type List
  section at that address.

[Realm discovery](realm-discovery-owner.ts) binds its reader, locale, order and QueryClient.
Replacements hide old rows immediately. Injected readers have distinct cache identities.
Disposing one anonymous reader cannot cancel another. A [broken Realm continuation](realm-page-progress.ts)
keeps admitted rows and changes Retry into a first-page restart.

A [Realm catalogue](realm-catalogue-window.ts) window has at most 20 rows. Preserve prior rows
only while loading, preparing or unavailable. Drop the previous kind metadata and next token.
A native 409 requiring a restart offers a fresh first page.

[Composed Members](../features/pages/lists.md#composed-member-continuation) uses the planned
native page limit with at most 12 rows with facts when paged and 24 in previews. Reject malformed
or oversized pages as 422 before projection or cursor advancement. Retry-After applies to
outer and selected-leaf refusals, never to that admission error.

## Return focus to the right occurrence

When keyboard removal moves focus from a filter to Results, keep the start of Results clear of
the header and phone navigation as rows and labels load. Stop adjusting the view when the
reader interacts, focus leaves Results or navigation resumes.

[Activated navigation](search-window/focus.ts) can hand focus once to the surviving navigation
or recovery action, otherwise to the named results region. Leave room for controls when focusing
results. [Keyboard Retry](search-retry-focus.ts) follows the committed request, locale, browser
session, checkpoint and native observation. Preserve the distinction between an unknown session,
a signed-out session and an admitted subject. Unfinished filter edits and CSRF changes alone
do not identify that action. For Realm discovery prefer the same labelled action and then
the named discovery region. Passive reads never take focus.

[Same-tab return](search-window/result-return.ts) retains one identity and viewport position
in memory. Match the original browser entry, request, reader, locale and cursor. After a fresh
read focus the unique surviving link once. A Forward to that same detail and an immediate Back
restore the screen position again without taking keyboard focus. Keep the shelf action distinct from the same Subject’s
title. Leave the focused link clear of fixed navigation, including when personal rows appear.
Allow space to see which printing the title opens. For linked facts combine the result, property and
destination. For a Collection member combine the Collection, occurrence and Subject. A missing
or ambiguous match falls back to Results. A different interaction, reader, request or visit
cancels restoration.

When the opened Series leads to an ordered Work, retain the Search position across that one
membership link. **Back to the series** uses the original Series entry only for the matching Work
visit. Back from that Series restores the ranked title in the filtered results. A direct Work link
still carries its own volume address.

## Release child windows

Use the native group order, checkpoint, complete cards, destinations, standalone `workLink` and
each work’s child cursor. Group identity includes the role and Subject UUID. A work can also
appear as a release. Reject duplicate work identities or duplicate release identities across
previews and standalone releases. Check up to 20 groups and 60 preview cards in linear time.

A work starts collapsed with at most three preview children. Opening it performs no read.
[Numbered controls](release-child-window.tsx) use the preview as page one, the supplied next
address and up to eight earlier addresses. Page one reuses the preview. Each other activation
captures one request per work synchronously. Different works can proceed independently.
Preparation retries keep the intended number. Never persist child data or cursors in browser storage.

| Native outcome                          | Rows and continuation                                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Ready                                   | Replace the preview when rows arrive or the search ends. Follow an empty window with a fresh cursor automatically |
| Preparing                               | Keep the last accepted rows and check the supplied next token automatically. The same token can be valid here       |
| Unavailable                             | Keep the last accepted rows and requested token                                                                           |
| Restart, denied, invalid or unsupported | Withhold the old window                                                                                                   |

Each work uses the same bounded cursor history for its own ready and preparing responses.
Check up to 32 pending or empty windows at a time. Closing the group pauses new checks. A cycle offers **First window** using
the exact release form without the group-page cursor. Never treat a preview size as a total.

For W works and S standalone releases with W + S ≤ 20, retain at most
`W × (1 + 3 + 20) + S ≤ 480` rows. Display at most `W × (1 + max(3, 20)) + S ≤ 420`.
The native page retains its previews. Never append earlier child windows or slice an oversized
response into an accepted one.

Bind each child to the exact applied form, ordered operands, locale, initial native page and
checkpoint. Use the session owner’s address and response observations. Even an equal principal
or equal result under a new observation retires the old owner. Hide replaced windows during
render, abort their requests and reject late replies. Equivalent renders retain expansion.
Only the activated action can return focus to itself or its named work region. Closing,
replacement, disposal or reader movement cancels that intent.
