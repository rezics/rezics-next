# Search rating population

A Collection filter selects matching Subjects. The optional `ratingPopulation` field identifies
one Realm whose standard-question ratings determine order. It does not select Subjects discussed
in that Realm or add a membership condition. An absent or blank population means Global. Keep
malformed selections on the correction path. Custom questions and a reader’s own vote do not
select the order. [Card figures](../features/pages/public-rating-figure.tsx) stay Global.

## Choose and apply an order

The [Collection toolbar](../library/collections/reader/collection-reading-toolbar.tsx) opens a new search over the
whole Collection, separate from finding a row on the current page. Start with one Collection
ID and no member-page cursor, notes, filters or occurrence order. The [Realm home](../community/realm-home-actions.tsx)
offers a standard rating search outside its discussion. Both entries use the [existing gates](advanced-admission.ts).
A choice or a label cannot grant access. Kernel checks Global Subject read and each protected source.

On a [dedicated site](../../docs/public-pages.md#product-addresses) where Search would leave the current site,
these actions show their labels as unavailable. Finding a member still works within the current window.
The [local Realm catalogue](../community/realm-catalogue-navigation.md#a-community-visit) can search by membership.
It cannot replace a search over all Subjects ordered by one Realm's ratings.

[Order](sort.tsx) uses the [shared selector](../../../../packages/ui/docs/lists.md#order-and-view).
Relevance, Name in a wordless Collection, Top rated and Distance in a radius are direct links
when supported. Omit the trigger for a fixed sequence. Top rated uses the existing rating basis
and names a Realm basis on the trigger and link. Choosing another order keeps the dormant selection
in the address. The native request omits that selection until Top rated.

Use **Ratings from** to choose a different basis. Offer the
[reader’s directory or an exact lookup](../community/realm-picker.tsx) only with the Search grants.
Otherwise keep the authorized options and any retained Realm reference available for correction.
Keep the results unchanged while choosing. Confirm the Realm, then Apply to run Top rated.
An open picker pauses submission. Clearing the choice and applying selects Global. Show the basis
and its effect on the order separately from the Global figures on the rows.

Changing order or population starts at the first window with the submitted query and predicates.
The current link keeps its window. Back restores the executed visit.
[Saved searches](../feeds/search-query.ts) keep the predicate
and order separately from the current window. Standard public sharing stays closed for private searches.

## Collection search in Web

[Request assembly](search-request.ts) uses the existing
[Subject catalogue POST](../../../../docs/capabilities/search/sources.md#search-within-one-collection) for a
Collection or standalone Realm rating. Submit the complete filter, exact ranges, text and display
languages. Omit the sort for name order without words or relevance with words. Top rated sends
`sort: "rating"` with `population: {realm: id}` only for a selected Realm. No mixed representation,
kind continuation, expanded recovery or inline facet preview enters this request. Collection
facet options have their own [scoped request](refinement/scoped-refinement.ts).

A full Collection search requests and renders the [Library list page](../library/read-query.ts) of
up to 100 Subjects. Keep the smaller editor and explicit preview limits. A preview can exceed
its own budget even when the full search fits. The page limit counts returned results.
A [preparing Collection](scoped-search-session.md#check-a-collection-in-progress) can span multiple pages.
The native plan must authorize the complete curated or sealed population, resolve and
deduplicate Subjects and apply the predicate and order before pagination. Web takes rows
and the opaque continuation directly from the response. Never rank a loaded page.

[Apply](search-scope-restart.ts) accepts a single required Collection on an AND path.
Keep incompatible expressions editable. No Geo, owner predicates, mixed results or tag
hierarchy expansion in this plan. Native admission owns released definitions, size, source
eligibility and work limits. On an unsupported request keep the address and offer the
[original Collection](discovery-public-links.ts) without search terms or filters. Preserve
text diagnostics and correction separately. A discussion scope still uses name order.

## Native outcomes

Preserve the selected population and respond to the native result.

- **Ready:** use the returned Subject order, including any unscored tail.
- **Preparing:** keep the current search basis and retry when the native index is ready.
- **Unavailable:** explain the failure and offer a fresh retry. Never substitute Global order or sort the loaded
  preview.
- **Refused:** keep the refusal useful by inviting a supported Realm choice, corrected search conditions, or
  Relevance. Do not reinterpret it as a Global request.
- **Generation change:** restart the same query, filters and population from a fresh first page. This is recovery, not
  an authored condition correction.

The control accepts only the native owner’s authorized population choices and outcome. It shows no Realm totals,
means, scores, readiness estimates or candidate counts. Private figures remain in the authorized native response
and do not enter public kind, card or index data. The Global standard-question and prior meaning remain unchanged.

The protected producer and its disclosure boundary are defined by
[the Realm rank source](../../../../services/kernel/src/rating/realm-rank.ts) and
[Rating’s protected Realm rank contract](../../../../services/kernel/src/rating/docs/realm-order.md).
The installed [Search rating contract](../../../../services/kernel/src/search/docs/rating-order.md) retains
query/filter integration and native cursor ownership.

Before hydration, keep the direct links and an ordinary GET form for supplied rating choices.
Carry an edit to the [native field](get-choice-field.tsx) into the rating form during hydration.
If the selected Realm cannot be named, retain its reference. Clear private rows, labels and
picker state when the reader changes. [Session recovery](scoped-search-session.md) keeps the
full return destination. Loading and transient failures do not authorize another population.
