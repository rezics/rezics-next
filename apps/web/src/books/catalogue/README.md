# Books Zone and catalogue

Books opens Search, the chosen work or edition and personal shelves in the current tab.
Use Back to return through the reader and the Search results to Books.

`/{locale}/books` opens the [Books Zone](../../../../../docs/book-discovery.md#visiting-the-books-zone).
The optional `BOOKS_ZONE_ID` shortcut resolves the current public Zone identity before routing.
A valid configured Zone owns its own Search scope and list destinations. A direct ISBN URL keeps
the explicit lookup and a path back to the Zone. Losing an explicit binding withholds catalogue
choices and offers recovery.

The built-in Books Zone offers Book,
BookSeries and Edition separately, using the exact released `schema:Book`, `schema:BookSeries` and `bf:Instance`
identities. Each choice reads its current descriptor through the existing definitions directory. Missing and
unavailable descriptors remain visible without an actionable catalogue or shelf destination; a failed read can
reload the same three choices. Supplied labels retain their language. Short localized cues distinguish a work from its series and editions. A missing or technical label
falls back to the localized display name for the type.

A visitor can open a work directly from the cover, title or author area. Back restores focus to that same
link if it is still present. Each ready type has one Browse link spanning the row. The supplied name
keeps its own language inside the localized action.
Guests get one Library link that explains sign-in. While session status is unknown the link uses the
private Library label. Signed-in readers can open each ready shelf and Continue, even when only Continue
is available.

A ready Book descriptor admits the [shared discovery shelves](../../feeds/book-discovery.tsx).
Guests and readers without interests can try current catalogue topics. A signed-in reader can
[choose interests and save feeds](../../../../../docs/feeds.md#book-interests-and-topic-feeds).
The [Zone navigation](zone-bar.tsx) links Discover, Updates, Catalogue, My Library and Feeds. A compact checkpoint
opens the first available saved chapter in the Library preview and preserves the return address.
The empty, exhausted Book shelf offers the [same picker](empty-shelf.tsx) on request. It keeps
the clear-filter action, the originating shelf and its current permissions.

## Discovery and reading

**Discover** opens on `/{locale}/books` and uses the same predicate for each shelf's preview,
saved feed and destination. [Phrase searches and the catalogue sample](../../../../../docs/book-discovery.md#visiting-the-books-zone)
work without tags. A sample uses ID order and links to the complete catalogue in title order.
Refreshing a literal shelf retains its ranked sequence. Back from a work, Search or an opened feed
rechecks the selected windows and restores the opener.

**Catalogue** opens on `/{locale}/books?view=catalogue`. It pairs
the complete list of types with one Search preview of up to three Books in the supplied order.
The preview needs the current Book descriptor, an empty field, an admitted work summary and
a readable title. Its cards use the supplied covers and author facts. Changing type, typing
or starting an ISBN lookup removes the preview. The type links stay usable if it fails.
Discover and Catalogue never load both sets of previews for the same view.

Browse uses `discoverySearchHref`. The search form submits `q` and the selected released `type`
to the same localized Search route. Search owns admission, ranking, disclosure, pages, recovery
and destination return. The applied type already names an exact list. Individual results keep
the type for a mixed list, a different type or a repeated title.

The header has one **Title or ISBN** field. For titles the chip shows the selected type. The expanded
header offers the other ready types as replacements. Changing the type keeps the title. A hidden GET form
submits the query and exact type. Without a mounted header the same form supplies the
input and selector. Replacing the ready set resets the selection. ISBN lookup remains available when
none of the type descriptors can be read.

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
the results in place. Distinct matches use the same on-demand [current facts](../../features/catalogue/encyclopedia-isbn.tsx)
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

The [mounted catalogue fixture](../../../tests/book-library-catalogue.test.tsx) describes an Edition return
after a label and order change, a copy return with and without the selected Edition, and a contribution
return when a match becomes available. It also covers editing during a delayed return read.

### Native ISBN returns

The [installed Book catalogue journey](../../../tests/native/book-isbn-return.ts) compares the Subject and
creative work pickers with general Search open and closed. It then uses the localized Books entry with
general Search closed. A signed-in reader enters an ISBN-10 and follows the Edition and Add a copy links
for two distinct Editions. The copy draft must carry exactly the chosen Edition ID.

Back reconstructs the Books document and makes one anonymous ISBN-13 read. The corresponding link
regains focus. Withdrawing an Edition while the reader is away must remove both of its actions and leave
the remaining Edition available without automatically opening it. A second browser with back-forward
cache enabled records whether the browser actually restored the page. Only a new submission can open
the single match automatically. With both Editions withdrawn, the empty result receives focus and offers
contribution. The reader can return to that link and choose the Book for a draft with the same ISBN.
The mounted fixture covers editing during an outstanding return read.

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
count-free facet batch and up to three native windows for the visible shelves. Catalogue uses a
single public Search preview without private state, facets, per-work queries or continuation.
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
The **Library → Reading → Book Library Visit** stories use the actual application router.
`pages-books-catalogue--public-entry` opens `/books?view=catalogue` and `--member-shelf-handoff` presents the signed-in shelf handoff.
The preview follows the entry's links and GET forms in its mounted router. The public entry uses sourced classics for Book and separate illustrative records for BookSeries and Edition.
[Book Library visit stories](../../stories/library/reading/book-library-catalogue.stories.tsx)

In **Discover → Search → Book Results**, `discover-search-book-results--complete-book-list` opens the global Book results.
`--empty`, `--sparse` and `--unavailable-recovery` cover Search recovery. `--large-book-list` supplies 240 Book
results through the same exact-type Search route. Each cursor replaces a window of up to 20 results.
[Book Search result stories](../../stories/discover/search/book-results.stories.tsx)

The illustrated **Zones → Books → Catalogue** opens at `zones-books--index`.
The result grid uses the shared `CoverCard`, placing each portrait cover above the title and creator.
Each opened work uses the shared Book overview. Returning restores the query, filters and result focus.
[Books Zone stories](../../stories/zones/discovery/books.stories.tsx)

The isolated `a-collection-review.ts` fake transport supplies eight invented Books, separate Series and Edition
identities, descriptions, original local covers and supplied native facts. Missing creator, date and cover remain
absent. Search predicates and rating order execute in that transport; consumers retain the admitted filters and
opaque frontier. The same Subject envelopes serve every item destination. Public fixtures are illustrative,
separate from recordings and native evidence; the private shelf retains its installed recorded Library transport.
Shared locale, phone390/desktop1280 and light/dark globals remain freely changeable. The related complete Book and
mixed-media Collection visits are owned by [Collection presentation](../../library/showcase-collection/README.md).

## Source orientation

The design follows [Web](../../../../../docs/goals/web.md), [Search](../../search/README.md),
[catalogue context](../../features/pages/catalogue-list-context/README.md),
[literary reading](../../features/catalogue/literary-reader/README.md), [Library](../../library/README.md),
[navigation](../../shell/navigation.ts), [UI](../../../../../packages/ui/README.md) and
[verification](../../../../../docs/development/verification.md). The read-only
`legacy-final:apps/web/features/library/books-library-recorded-page.tsx` supplies the behavior floor of recognizable
books, current personal state and useful Library entry. Its combined snapshot does not replace the installed native
Search, literary and private Library authorities.

## Check a proposed catalogue sample

Run `bun run --cwd apps/web books:coverage "$KERNEL_ORIGIN" "$MANIFEST"` with an absolute path to a JSON
array of selected public Subjects. The [reader coverage command](../../../scripts/book-coverage.ts) uses an
anonymous Kernel client. Supply the bare origin and keep the input and report under the checkout's `.temp/`.
This example describes the format. Replace the illustrative IDs with approved public identities.

```json
[
  {
    "id": "0192f3a0-6c1e-7b2a-9d4e-000000000001",
    "type": "schema:Book",
    "query": "Island",
    "language": "en",
    "chapter": {
      "catalogueId": "0192f3a0-6c1e-7b2a-9d4e-000000000002",
      "occurrenceId": "0192f3a0-6c1e-7b2a-9d4e-000000000003",
      "language": "fr"
    }
  }
]
```

Select 1–100 distinct Book, Book Series or Edition IDs per run, up to 1 MiB. Each row has 30 seconds.
Check the exact current Subject and type, a label in the requested language and presence on the first page
of a public title search. A continuation without a hit leaves the title outside this first window.
Omit `chapter` for a bibliographic record. Only requested chapters enter the reading denominator.
For those, check the Subject association before and after opening the exact current chapter with the
reader's body, language and placement checks. Omitting the chapter language accepts the publication default.
An unseen association after four pages of 20 remains incomplete if the last page still has a continuation.

The report includes the selected IDs and results. It omits search text, chapter text and continuation tokens.
Exit status 0 means every requested observation succeeded, 1 records gaps, and 2 indicates an invalid
invocation. Record the chosen sample, locale and observation time with the report. Keep distinct runs for
different language expectations. Counts apply only to the selection and establish neither rights clearance
nor a complete inventory.
