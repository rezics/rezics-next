# Books Zone and catalogue

Books opens Search, the chosen work or edition and personal shelves in the current tab.
Use Back to return through the reader and the Search results to Books.

`/{locale}/books` opens the [Books Zone](../../../../../docs/capabilities/catalogue/book-discovery.md#visiting-the-books-zone).
The optional `BOOKS_ZONE_ID` binding uses [shared Zone admission](../../../../../docs/capabilities/zones/README.md#public-directory).
A valid configured Zone owns its own Search scope and list destinations. A direct ISBN URL keeps
the explicit lookup and a path back to the Zone. Losing an explicit binding withholds catalogue
choices and offers recovery.

The built-in Books Zone offers Book,
BookSeries and Edition separately, using the exact released `schema:Book`, `schema:BookSeries` and `bf:Instance`
identities. Each choice reads a [current frame](../../features/catalogue/type-frame.ts). The directory checks
every required property ID without returning property bodies. Missing and unavailable choices remain visible
without browse or shelf links. Retry reloads all three. Labels keep their language. A missing or technical
name uses the localized Type name. Localized hints distinguish works, series and editions.

An ordinary first-page Book title search also offers **Find originals by full title**.
The reader can choose it even when a catalogue work has the same name. The
[separate lookup](../../../../../services/kernel/src/content/manuscript.md#find-an-independent-opening-by-full-title)
uses only the full title, its own continuation and anonymous access. It never runs per result.
When there are several matches or pages, choose **Preview** on one Book to compare its opening
without leaving the results. The [preview](../../search/original-openings.ts) checks the selected
Book and revision against the public opening, then checks that exact listing on the same title
page again. Readers can still use a direct opening link when a listing disappears. Reading
always checks the current public introduction. Compare Book IDs when excerpts are identical
or no visible text is available. Closing the dialog keeps the catalogue selection.
Scoped queries, tags, length conditions and exact Edition lookups retain their own semantics.

Visitors open a work from the result and a creator from the credit. Back restores the originating link
when it is still present. Each ready type has a link with its own localized name and hint.
Guests get one Library link that explains sign-in. While session status is unknown the link uses the
private Library label. Signed-in readers can open each ready shelf and Continue, even when only Continue
is available.

A ready Book frame admits the [shared discovery shelves](../../feeds/book-discovery.tsx).
Guests and readers without interests can try current catalogue topics. A signed-in reader can
[choose interests and save feeds](../../../../../docs/capabilities/community/feeds.md#book-interests-and-topic-feeds).
The [Zone navigation](zone-bar.tsx) links Discover, Updates, Catalogue, My Library and Feeds. A compact checkpoint
opens the first available saved chapter in the Library preview and preserves the return address.
The empty, exhausted Book shelf offers the [same picker](empty-shelf.tsx) on request. It keeps
the clear-filter action, the originating shelf and its current permissions.

## Discovery and reading

**Discover** opens on `/{locale}/books` and uses the same predicate for each shelf's preview,
saved feed and destination. [Phrase searches and All books](../../../../../docs/capabilities/catalogue/book-discovery.md#visiting-the-books-zone)
work without tags. Only **All books** sends the visit’s UTC day in `bookPreviewDay`, with no explicit
sort. Keep that day in the preview cache key and on every continuation. Search chooses a daily
starting point when available and otherwise uses title order. The Web sample spreads picks across
each page and rotates them by day. Saved searches and the complete catalogue use their own order.
Refreshing a literal shelf retains its ranked sequence. Back from a work, Search or an opened feed
rechecks the selected windows and restores the opener.

Following **Continue** from built-in Discover keeps the same applied topics, phrases and preview
windows for the originating entry and reader. The [saved chapter](../../library/continue/hosted-checkpoint-return.ts)
owns the return and focus. **Back to Books** returns to that visit. A direct chapter or shared
opening without a more specific return offers **Books** at `/{locale}/books`. Copying the reading
link leaves the Discover selection and personal checkpoint behind.

**Catalogue** opens on `/{locale}/books?view=catalogue`, initially showing Books. A reader can
browse, filter, order and scroll through Books, Series and Editions without leaving that route.
The [catalogue address](address.ts) uses Search's parser and serializer. A switch to a different
type keeps the display languages and starts its first page without predicates from the old type.
An unsupported type or invalid predicate offers recovery instead of silently broadening the list.
The type links remain usable when the results fail.

The [shared results view](../../search/search-visit.tsx) owns admission, ranking, disclosure,
filtering, [continuous reading](../../search/results.md), recovery and result return. A sort or
filter starts at the beginning. Keep the controls and the last accepted list visible while the
same reader waits for the new criteria. Only the new answer can admit another continuation.
The header's **Title or ISBN** field keeps the title editable while the underlying list stays visible.
The open composer shows the active type and applied criteria outside the field. Submitting with
or without a title sends `q`, the released `type` and committed conditions to Search using GET. It omits
the directory's `view` and cursor. Back returns to the originating catalogue result. The header offers
alternate types only when the switch would keep the conditions. The fallback form supplies a
title field and selector when the header cannot mount. ISBN lookup remains available when none
of the Type frames can be read.

Books and the Encyclopedia use [one identifier rule](isbn-intake.ts) for ISBN-10, ISBN-13, labelled
numbers and Open Library ISBN links. A title such as *1984* stays a title. The chip identifies an exact
lookup before submission. Only the normalized number enters `/{locale}/books?isbn=…`. Editing retires
the previous matches and any pending automatic opening. Clear returns to the plain Books entry and
keeps the field ready for the next query.

The installed Search recovery distinguishes a row-sparse page, whose native continuation remains usable, from an
empty continuable page, which offers an explicit restart. That restart retains the admitted query, Type, filters and
display-language chain and clears only the frontier. Unavailable recovery repeats the exact failed page. Neither
case triggers refill reads here.

Search results open the supplied Subject
identity and retain the initiating query, type, filters and opaque frontier through its existing return owner.
The ordinary Subject composition supplies covers, names, facts and admitted context. Its literary reader owns
the actual work, series or Edition identity and directed bibliography windows. Semantic bibliography does not
become Content's authored chapter table of contents. Missing creator or publication context is not hydrated here.

The anonymous Semantic resolver supplies the currently readable Editions. A complete single match
from a fresh submission opens the canonical Edition. An ISBN link or history return always presents
the results in place. Distinct matches use the same on-demand [current facts](../../features/catalogue/isbn-edition-row.tsx)
as the Encyclopedia. Books offers the reading and copy destinations for each identified Edition.
Add a copy carries only the selected Subject ID into the private inventory. Guests sign in on that
action. Library owns editing, cancellation and submission.

A complete zero result offers the Catalogue Publication contribution entry with the normalized ISBN as
editable draft input. The reader chooses the exact readable Work in Catalogue before continuing the edition
draft. An unavailable or incomplete zero result keeps the lookup retryable.

The Books history entry keeps the normalized ISBN and the initiating action when the current tab opens an
Edition, Add Copy or a new publication contribution. The first two also keep the chosen Edition ID. This
includes direct navigation after a single complete match. Back restores the header, rechecks the ISBN and presents the current
results as a list even if there is now only one match. Only explicit submission can open an Edition
automatically. The original link regains focus when still available and the reader has not moved focus.
If the link is gone, focus can move to the result status. A persisted departure removes the results
before freezing. Editing the ISBN or submitting again clears the return bookmark. History retains no labels,
candidate list or private draft data.

If a signed-in session changes during submission or a return lookup, show the current public answer
in place. Cancel the earlier reader’s automatic opening and focus restoration, even if the same
account signs back in before the answer arrives.

The [mounted catalogue fixture](../../../tests/book-library-catalogue.test.tsx) covers Back during Edition
loading, changed labels and order, a copy return with or without the selected Edition, a new match after
contribution and edits during a delayed return read.

### Native ISBN returns

The [installed Book catalogue journey](../../../tests/native/book-isbn-return.ts) compares the Subject and
creative work pickers with general Search open and closed. It then uses the localized Books entry with
general Search closed. A signed-in reader enters an ISBN-10 and follows the Edition and Add a copy links
for two distinct Editions. The copy draft must carry exactly the chosen Edition ID.

Back makes one anonymous ISBN-13 read, even if it interrupts an Edition opening before Books unmounts.
Withdrawing an Edition while the reader is away must remove both of its actions and leave
the remaining Edition available without automatically opening it. A second browser with back-forward
cache enabled records whether the browser actually restored the page. Only a new submission can open
the single match automatically. With both Editions withdrawn, the empty result receives focus and offers
contribution. The reader can return to that link and choose the Book for a draft with the same ISBN.

## Personal Library handoff

For signed-in readers each released choice offers its exact native type-filtered shelf through `shelfHref`. A current released literary
reader also offers the shelf for the actual Subject type, including a released descendant; an Edition never links
to a guessed work's shelf. This link disappears with the existing retired reading. Unsupported shelf type syntax
does not fall back to an unfiltered private list.

Decision: native Book discovery evidence seeds actual Book, BookSeries and Edition identities, waits for the installed
default Search response, follows exact types into the literary reader and separate Library shelf, changes Book state
through its existing shelf command, and reads the new revision independently. Native execution remains post-integration.

Shelf links supply only `type`. Library resolves state, order, layout, size and columns from native preferences. The
destination's existing private route owns safe sign-in, session admission, private request retirement, entry actions,
progress and readback. The entry uses shell session status and never reads private shelf data. Back returns to
the originating page, where the reader checks access to the requested window again.

Continue links to its existing localized route without a type condition. A book shelf is not a replacement for
that independent progress stream. Book, Series and Edition shelves are separate exact-type visits, not a fabricated
union of private rows.

## Capability and integration boundaries

The built-in entry performs three finite definition metadata reads in parallel. Discover uses one
count-free facet batch and up to three native windows for the visible shelves. Catalogue reads one bounded
Search window at a time, with the same facet admission and opaque continuation as Search.
A signed-in checkpoint preview uses the Library’s current-session read. An ISBN submission or return
bookmark adds one bounded native lookup. Following a destination uses its installed Search or Library application
and transport. Preview rows stay out of persistent storage and history state.
Source readiness, native search/facet execution and private Library capabilities remain their owners' decisions.

Route-tree and Paraglide message generation belong to integration; source declarations are provided without generated
output. The focused [composition assertions](../../../tests/book-library-catalogue.test.tsx) cover released metadata,
all eight localized entries, exact shelf/default and Search filter/frontier propagation, bounded page requests,
literary reading retirement, safe sign-in and the existing shelf entry action/readback.

The [Books journey stories](../../stories/feeds/home/book-interests.stories.tsx) cover guest discovery,
signed-in choices, filtered lists, an empty shelf, saved chapter return and a withdrawn Zone source.
`feeds-book-interests--guest-without-facets` and `--without-facets` use only titles and synopses for
their selection. `--pin-literal-search` exercises the compact save, pin and unpin controls by keyboard.
The **Book → Catalogue** stories use the actual application router.
`pages-books-catalogue--public-entry` opens `/books?view=catalogue` with classics and invented titles.
`--long-books` starts with a character filter and `--member-shelf-handoff` presents the signed-in shelf links.
The preview follows links and GET forms in its mounted router. Invented titles include Series and Editions.
[Book catalogue stories](../../stories/library/reading/book-library-catalogue.stories.tsx)

In **Discover → Search → Book Results**, `discover-search-book-results--complete-book-list` opens the global Book results.
`--empty`, `--sparse` and `--unavailable-recovery` cover Search recovery. `--large-book-list` supplies 240 Book
results through the same exact-type Search route. Each cursor supplies up to 20 more results.
Search bounds the number of mounted batches and restores the selected result on Back.
[Book Search result stories](../../stories/discover/search/book-results.stories.tsx)

The illustrated **Zones → Books → Catalogue** opens at `zones-books--index`.
The result grid uses the shared `CoverCard`, placing each portrait cover above the title and creator.
Each opened work uses the shared Book overview. Returning restores the query, filters and result focus.
[Books Zone stories](../../stories/zones/discovery/books.stories.tsx)

The isolated `a-collection-review.ts` fake transport supplies eight invented Books, separate Series and Edition
identities, descriptions, covers on R2 and supplied native facts. Missing creator, date and cover remain
absent. Search predicates and rating order execute in that transport; consumers retain the admitted filters and
opaque frontier. The same Subject envelopes serve every item destination. Public fixtures are illustrative,
separate from recordings and native evidence; the private shelf retains its installed recorded Library transport.
Shared locale, phone390/desktop1280 and light/dark globals remain freely changeable. The related complete Book and
mixed-media Collection visits are owned by [Collection presentation](../../library/showcase-collection/README.md).

## Source orientation

The design follows [Web](../../../../../docs/areas/web.md), [Search](../../search/README.md),
[catalogue context](../../features/pages/catalogue-list-context/README.md),
[literary reading](../../features/catalogue/literary-reader/README.md), [Library](../../library/README.md),
[navigation](../../shell/navigation.ts), [UI](../../../../../packages/ui/README.md) and
[verification](../../../../../docs/development/verification.md). The read-only
`legacy-final:apps/web/features/library/books-library-recorded-page.tsx` supplies the behavior floor of recognizable
books, current personal state and useful Library entry. Its combined snapshot does not replace the installed native
Search, literary and private Library authorities.

## Check a proposed catalogue sample

Use [books:coverage](../../../scripts/book-coverage.ts) to answer two questions for a pilot. How many
requested Editions can a guest find? How many promised chapters can that guest actually read?

### Try the controlled pilot

```sh
bun run --cwd apps/web books:coverage --example
```

This runs the [three-Edition manifest](../../../scripts/book-coverage-example.json) against an
[in-memory transport](../../../scripts/book-coverage-example.ts). It prints `source: "controlled-example"`
and exits 1 for the deliberate gaps. All ID, title, ISBN and chapter associations are illustrative.

| Request | Discovery | Promised text |
| --- | --- | --- |
| Print copy of *The Harbor Lanterns* | Exact ID on the first page | None |
| Digital edition with the same title | Only the print ID appears. Another page exists. | English resolves to the wrong language. French opens and stays linked. |
| French edition by ISBN-10 | Exact ID among two candidates for the normalized ISBN-13 | One body opens before the association disappears. A second promise has no placement yet. |

The report confirms **2 of 3 Editions** with one still unknown. It checks **2 of 4 promised bodies**
and confirms **1 of 4 readable**. A known Subject ID lets the agent check text independently of search
rank. A print-only run can have `catalogue.complete: true` with both chapter shares `null`.

### Read a native sample

[Prepare two readable Editions](../../../scripts/book-pilot.md) in an isolated local stack with
`books:pilot prepare`. It writes a title manifest, a second lookup by ISBN and a mixed list with an
independent author withdrawal. Use the ordinary Books entry to confirm what a visitor can reach.

[Correct and find a Book by counts and classification](../../../scripts/book-search-pilot.md) in a
separate local stack with `books:search-pilot prepare`. Compare two namesakes, a linked Edition and
the results with and without an excluded concept.

### Prepare an anonymous observation

Choose the list **before** looking up matches. Keep a private copy of the manifest, the approved bare
Kernel origin and the dated report under the checkout's `.temp/`. Use the example as a format guide.
Replace all fixture values with approved public targets. Keep unmapped requests in the list.

```sh
bun run --cwd apps/web books:coverage "$KERNEL_ORIGIN" "$PWD/.temp/pilot.json" > .temp/pilot-report.json
```

- Supply a JSON array of 1–100 requests, up to 1 MiB and 100 chapter promises in total. Each row shares
  a 30-second deadline across its reads. Use each known Subject `id` once. Use `id: null` for an unmapped
  request. It stays unknown without a network read. The private manifest distinguishes such requests by position.
- Give each request its exact `type` (`schema:Book`, `schema:BookSeries` or `bf:Instance`), a canonical
  `language` for the label and a `query`. A title uses the first 20 public results for that type.
  An [ISBN](isbn-intake.ts) targets an Edition and uses the anonymous ISBN resolver. A complete set must
  include the exact ID. A namesake or a different candidate cannot satisfy the request.
- Omit `chapters` for a bibliographic target. Otherwise list each promised `catalogueId`, `occurrenceId`
  and optional exact body `language` together. Omitting that language accepts the publication default.
  Two promised translations count twice even if they share a placement. Use `"unmapped"` for each
  promise still awaiting a placement. Keep separate runs for different discovery queries on the same ID.

### Read the report

| Field | Numerator | Denominator |
| --- | --- | --- |
| `editions.foundShare` | Exact current Edition ID and type found through the requested lookup | All `bf:Instance` requests, including print and unknowns |
| `chapters.checkedShare` | Exact bodies verified by the [reader](../reader/README.md) at the requested placement and language | All chapter promises across all Subject types |
| `chapters.readableShare` | Checked bodies with nonblank text and the same public association, release and structure on recheck | All chapter promises, including unchecked ones |

Shares are fractions from 0 to 1 or `null` for an empty denominator. `catalogue` counts current Subjects,
exact-language labels and lookup hits across every selected type. Exit 0 and top-level `complete: true`
require all three catalogue checks for every row and full coverage of both nonempty denominators.
Exit 1 preserves the report for a gap or missing denominator. Exit 2 means the invocation or input failed.

Follow `rows` and their `chapters` in manifest order. The report omits queries, titles, text and cursors.

- For `found: null`, check `subject` and `discovery`. Resolve unmapped identities. Retry unavailable or
  incomplete reads. `outside-first-page` leaves later title results unknown. `missing` means the completed
  lookup did not return this ID. A missing localized label has its own `label: false`.
- For a chapter gap, check `stage` and `state`. An association with more results after four pages of 20
  is `incomplete`. Check the placement and language for `wrong-language`, the body for `no-text`, and
  current publication links for `unlinked` or `changed`. Respect `denied`. A late loss of access or
  association leaves a checked body out of the readable count.

`source: "anonymous-kernel"` describes the read path. Record which environment and sample it used.
Observations are bounded to those requests and times. They establish neither catalogue-wide supply,
full-book completeness, translation quality, rights clearance nor future access.
