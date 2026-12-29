# Subject and profile page budgets

Read [the routing contract](../README.md#routing) before adding a request. Server rendering uses anonymous
defaults and public data. The browser waits for hydration and a signed-in session before asking for personal
reading preferences, Library state, reactions and scores. The [catalogue guide](../../../docs/capabilities/catalogue/README.md)
owns the individual reading and editing workflows.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Subject page (`/<locale>/subjects/<id>`)

- **Touches:** One public K `POST /v1/pages:read` supplies the template, Subject and planned reads.
  Rendering follows locally. A merged ID redirects without another K.
- **Bound:** The planned page uses at most 1 K with up to 16 planned reads and 512 facts. Public rendering
  uses 0 D, R or A. Parsing, buffering and rendering cost O(s) for s facts.
  Account separately for Subject and type identity, definitions, private document labels and the
  [Subject library slot](#subject-library-slot). The page bound excludes those requests.
- **Growth check:** `tests/request-cost.test.ts`: `subject page stays within its bound as s grows`;
  `services/kernel/test/semantic/growth-reads.test.ts`: `the fact writer refuses more than 512 facts for one subject`;
  `Anchored subject read stays within its bound as the subject's history grows`

## Subject reactions

- **Touches:** In parallel with the public page, one K `GET /v1/subjects/<id>/reactions` for counts (at most five
  rows). After hydration, a signed-in reader uses one K `GET /v1/subjects/<id>/reaction` with the session token for their
  own kind; a change is one `PUT` or `DELETE` `/v1/subjects/<id>/reaction`/K with a new `Idempotency-Key`. A failed
  counts read shows a sentence in place of the cluster and does not break the page
- **Bound:** 1 K signed out and 2 K signed in per page view, 1 K per change; counts and kinds are at most five whatever
  the number of reactions; 0 D/R/A
- **Growth check:** `tests/subject-reactions.test.ts`: `reading a subject costs one counts read, plus one own-reaction read when signed in, at 1, 10 and 100 reactions`

## Rating reads and writes

The subject overview reads the public Global rating aggregate and imported source statistics in parallel with the
page. Signed-in readers request their own vote after hydration. The overview does not read Realm memberships, so it shows Global
alone; imported figures retain their source's scale.

Subject rating controls retain the exact question, credential evidence, units and request key after an
uncertain response. Readers can deliberately replay that request or discard it and reload the current answer;
source, route and reader replacement retire those controls through the existing personal lease.
Subject and Discovery Score writes import the declared Library `score-write.ts` entry; result classification
and original-key retry stay one implementation.

Acknowledged votes from a current Subject reader invalidate personal Library, My ratings and Collection queries,
as well as the Subject's asynchronously published figure. Pending, uncertain, rejected and retired-reader results
leave those readbacks untouched; invalidation never copies a private vote into a public figure.

## Subject overview presentation

- **Touches:** The same page read and reaction reads as above; rendering only.
- **Bound:** Unchanged. The header compares its description with the chosen summary once, in linear time in the two
  texts' lengths; the alternate names are filtered against two titles.
- **Order:** header, About (summary, key facts, tags), editions, relations, ratings, reviews, discussion, lists,
  sources. About is the `Summary` node's section: it also draws the first `Statements` node's facts and the subject's
  `schema:keywords` as tags, and that `Statements` node then draws nothing. The header leaves out a description that
  is the summary or starts it (compared as words, ignoring case, spaces and punctuation), and leaves out alternate
  names equal to the title or the original title.
- **Phones:** Below `sm` the reaction row keeps the two most used kinds and the reader's own, on one line; the picker
  lists every kind with its count. `sm` and above show every kind as before. The Library state select is the page's
  one filled primary button; Add to collection is an outline button.
- **Recording:** `bun run --cwd apps/web record -- subject-page` rewrites only `src/kernel/recorded/subject-page.json`. It reads the page
  from the spawned kernel after the collections gate is open and the relation and listing projections ran. The
  subject's own statements stay those of `subject.json`.
- **Growth check:** the subject page cost tests above stay as they are.

## Subject page header and reading settings

- **Touches:** One definitions read for the type's name and cover frame, served from the cache when warm (the active
  pointer for 60 s, a release by digest for good). After sign-in and hydration, one session
  credential read and one `GET /v1/accounts/<id>/preferences` for `spoilerLevel` and `suitability`; an anonymous reader
  uses the defaults and reads nothing. The header, value views, reveal controls and Sources render locally from the
  page read's subject, cover summary and related fills
- **Bound:** at most 2 K for definitions on a cold cache and 0 when warm, whatever s is; signed in, 1 more K and at most
  1 more D, and a failed settings read shows the default (hidden) page; 0 R/A. Cover images load through the media
  route, one image per cover variant the browser picks, counted under Download. Rendering stays O(s)
- **Growth check:** `tests/request-cost.test.ts`: `subject page stays within its bound as s grows`

## Subject data components

- **Touches:** No request of their own. `Cover`, `Summary`, `Sources`, a forward `Appearances` or `Credits`, and the
  subject header share the page's one subject read; `RelationGroups`, an inverse `Appearances` or `Credits` and
  `CollectionList` render the bodies of the template's planned `links` and `collections` reads. `RatingSummary`,
  `ThreadList` and `ReviewList` plan no read. A read that did not succeed renders its section as a failed state with a
  retry link, and the other sections render from their own reads
- **Bound:** 0 K, D, R and A beyond the page read, and no more than the template's 16 planned reads. A preview renders
  at most its `limit` items (24 for links, 6 for collections) whatever the read returned, so rendering is
  O(limit × sections) plus O(s) for the shared subject read
- **Growth check:** `tests/subject-data-components.test.ts`: `Cover, Summary, RelationGroups, Appearances, Credits, CollectionList and Sources render from their page reads with a bounded preview, a count and a link to the full view`

## Subject relations and lists

- **Touches:** No request of their own beyond the subject route's definitions read for relation labels, which the type
  frame read already warms (the active pointer for 60 s, a release by digest for good). `RelationGroups` and
  `SubjectList` render the bodies of the template's planned inverse `links` reads; `TypeList` renders its `search`
  read. A directed property reads under its inverse label and a symmetric one under its own, a property without a
  relation definition under its own label in the other group. The first `RelationGroups` node renders every
  `RelationGroups` node of the page by relation group. Every list draws its subjects as `CoverCard`s through
  `features/pages/cover-list.tsx`: a preview is one snapping `CoverRow` below `sm` and a `CoverGrid` from `sm` up, a
  full view is a `CoverGrid` at every width. A preview emits both layouts and CSS shows one, so the page needs no
  viewport width on the server
- **Bound:** 0 K, D, R and A beyond the page read and at most 2 K for definitions on a cold cache, 0 when warm. A
  preview renders at most its `limit` items per read (24) whatever the in-degree, twice (row and grid), so rendering is
  O(limit × reads);
  the count is the read's exact or "at least" count, never a total computed here
- **Growth check:** `tests/subject-relations-lists.test.ts`: `SubjectList and TypeList show an exact or at-least count and a See all link to a paged view`

## Subject relations view (`/<locale>/subjects/<id>/relations`)

- **Touches:** In parallel, request the Subject title and one `GET /v1/subjects/<id>/links` page of at most
  100 holders for one property (`?property=`) or all properties. Use the cached definitions for labels.
  The continuation is the Kernel's opaque cursor. Personal preferences load after hydration.

Full subject views page through their owner list read with the first page's parameters and a cursor. Pages beyond the first are marked `noindex, follow`.

- **Bound:** 2 K (+ 1 K for signed-in preferences and 1 D for the credential) and at most 2 K for definitions on a
  cold cache; one page of at most 100 rows however large the in-degree, so rendering is O(page) and independent of the
  count; 0 R/A
- **Growth check:** `tests/subject-relations-view-cost.test.ts`: `the relations view renders one page of the continuation however large the relation count grows`

## Subject views (`/<locale>/subjects/<id>/<view>`)

- **Touches:** One public K `POST /v1/pages:read` for the view's document and its planned reads, and one for the
  overview, whose previews decide the tab bar. Use cached definitions for the type. The overview route
  computes the tab bar from its own read with no extra K.
- **Bound:** At most 2 K for `pages:read`. The signed-in preferences query adds at most 1 D and 1 K. The
  kernel behind each read is one subject read plus the document's planned reads (at most 16, cost 128); 0 R/A. A full
  view reads one page at the component's `limit` (at most 24), so rendering stays O(limit × sections) plus O(s)
  The Book overview leads with the reading. Its More menu keeps secondary views and their disclosed counts.
  Each named page links back to the work before its own heading. Its compact identity, admitted destinations and
  edition links reuse the supplied overview data. A withheld count cannot establish an empty view.

`tests/subject-views.test.ts` covers the Book, Screen and general navigation choices.
`tests/subject-view-frame.test.ts` covers the compact return and the named Realm view.
`tests/subject-reading-composition.test.tsx` covers public rating recovery and the editions cursor.
`tests/subject-data-components.test.ts` covers preview bounds.

## Agent page (`/<locale>/@<handle>` and `/<locale>/@<handle>/<view>`)

- **Touches:** One public K `POST /v1/pages:read` for the account target: the kernel reads the handle once and, chained
  on the account id, the overview's previews. A view page adds one for the overview, whose previews decide the tab bar,
  and a `?cursor=` page adds one `GET /v1/accounts/<id>/posts|threads|collections` for the next list page.
  Use cached definitions and render locally.
- **Bound:** At most 2 K, plus 1 K for a continuation. The signed-in preferences query adds at most 1 K and
  1 D after hydration. The Kernel behind the page
  read is the handle probe plus the document's planned reads (at most 16, cost 128), each list bounded by its `limit`
  (4 in the overview, at most 20 posts, 20 reviews or 24 collections in a view), so the page is O(limit × lists)
  whatever the account's history; 0 R/A
- **Growth check:** `tests/agent-pages-cost.test.ts`: `an agent page reads and renders what its limits bound at 1, 10 and 100 threads, posts and collections`
- **Routing and metadata:** `agentPageQuery` and `agentViewQuery` are public reads ensured by the route loaders and
  reused with `useSuspenseQuery`. The reader's preferences use `agentReaderQuery` with `personalRead`, start in the
  browser after hydration, and keep the server render session-free. The overview and each view supply their own
  locale paths; `pageHead()` describes the public identity with the localized summary, profile card and one
  `ProfilePage` plus `BreadcrumbList` graph.

## Subject library slot

- The first slot read starts a public Collections page alongside credential resolution. A signed-in
  reader starts the existing label exposure request as soon as the credential resolves. Omit the
  FULL entry lookup only when that response successfully excludes its gate. A failed discovery
  leaves the native decision in place. An admitted label list and the chooser remain independent.
- Public Collections and the entry still cost at most 2 K and 1 D signed in, or 1 K and 0 D signed
  out. Include the signed-in label exposure (1 K) and any admitted label assignments (1 K) in the
  total. That gives 2–4 K and 1 D signed in before the chooser. Opening the chooser adds 1 K and
  at most 1 D. With a fresh credential there are 0 R/A. Each Collections list has at most 20 rows
  and labels at most 32. Charge a separately rendered label document to that request.
- **Growth check:** `tests/library-subject-slot-cost.test.ts`: `subject library slot stays within its bound as its collections grow`

## Mounted cross-media catalogue navigation

Home now includes the existing native route TypeLists without replacing the Home feed or Search adapters. Realm
catalogues continue through the Realm composer and native publication shelf. The real seed must have
independently admitted Realm publications; a source import alone never creates that authority. Subject overviews mount the authenticated Connections
reader for work relations, character appearances/qualified voice credits and incoming person credits. It uses the
current release and actual native `relations`, `links` and explicitly requested bounded graph method; it never
loads a canned Imports manifest or hydrates related endpoints per row.

The reader owns three independently replaceable 12-row pages, bounded no-store response windows and a single
optional native graph. Target, selected reading and current session/CSRF replacement erase old pages and pending
results. Existing editors keep command and immutable retry authority. Eight launch locales include selection,
preparing, empty, denied, stale, unavailable and recovery text. Links retain one validated public return destination
and acquire fresh authority when followed. Graph exploration remains unavailable in Realms until Semantic supplies
a Context selector; qualifiers remain on the native relation streams. Imports source gaps and unresolved endpoints
keep their exact producer identities.

The [Subject owner contract](../../../docs/capabilities/catalogue/connections.md#mounted-cross-media-visits) defines caps, disclosure,
return navigation and the final native capture. Focused boundary tests live in `tests/subject-connections.test.ts`;
they are response-double coverage, not a native execution claim. Native `tests/native/cross-media-pages.test.ts`
requires a retained mounted stack and authentic selected full-graph seed via `REZICS_CROSS_MEDIA_VISIT`; it creates
no replacement native stack and preserves the existing browser and native handles. Its final 56-image core set
must cover 390/1440 light/dark after the native journey.

## Publish Recipe structured data

- **Touches:** Only the public subject, related identities and validated document snapshots already supplied to the
  page. No network request, Source read or metadata lookup is added. `schema:cookTime` uses the released integer
  minute unit (`http://www.wikidata.org/entity/Q7727`): `+25` becomes `PT25M`, including zero and safe large integers.
  Unknown units, malformed or unsafe amounts and uncertain bounds cannot produce a duration. Other quantities retain
  their existing representation. Instructions use the page's rank and document language selection, document reading
  units and language attributes. Paragraphs, including those in nested lists and tables, become ordered `HowToStep`
  items, grouped under authored
  headings as `HowToSection` items. Concealed statement and inline spoiler branches stay out; opaque components supply
  only their visible fallback. A related diet keeps its disclosed identity; a label alone supplies no ontology mapping.
- **Bound:** O(public statement and document bytes), with the existing page descriptor limits (16 reads, cost 128) and
  document caps unchanged. Serialization adds no cached authority or aggregate. JSON-LD escapes HTML-sensitive text.
- **Growth check:** `tests/recipe-page-structured-data.test.ts` counts the composed page request with unrelated records
  held outside the selected Recipe and checks exact public instruction text and serialized byte growth.
  `tests/native/recipe-publication.host.test.ts` creates actual released Recipes through the ordinary APIs and compares
  public/page reads and served HTML/JSON-LD, including unrelated record growth, a Japanese instruction body in an
  English page and authored-document owner erasure. The released instruction property stays single-valued; language
  cases create separate Recipes. The erasure control uses the existing document owner grant, without changing scopes.
  These counters describe this publication slice, not whole backend or private population cost.

A stored `{language, document: id, digest}` reference alone grants no permission to emit text.
The [Recipe reader](../src/features/pages/recipe-publication/README.md) needs a checked snapshot admitted for
this Subject, candidate, digest and language. Never fetch `/v1/documents/:id` from the serializer.
Diet enumeration requires explicit mapping metadata. Public related identities remain usable without it.

## Recipe release recovery

After a definite released-definition refusal, the Recipe editor requires an explicit current-definition read before retry;
compatible draft values remain intact, while changed or removed fields stay visible and read-only until removed, and
uncertain commands retain their original payload and key.
