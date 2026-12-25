# Book catalogue entry

Decision: retain the installed canonical typed Search handoff and separate-tab exact-type Library/reader visits;
extend their native composition and currentness assertions, with native/browser acceptance in the dev verifier. Route
composition imports the declared `route.tsx` facade, which re-exports the existing page and loader owners.

`/{locale}/books` is the public Book catalogue entry. Its owner navigation contribution is installed in the shared
shell, including phone navigation. Interface copy covers all eight launch locales. The entry offers Book,
BookSeries and Edition separately, using the exact released `schema:Book`, `schema:BookSeries` and `bf:Instance`
identities. Each choice reads its current descriptor through the existing definitions directory. Missing and
unavailable descriptors remain visible without an actionable catalogue or shelf destination; a failed read can
reload the same three choices. Supplied labels retain their language. Short localized cues distinguish a work from its series and editions. A missing or technical label
falls back to the localized display name for the type.

Search comes first. Each ready type has one Browse link spanning the row. The supplied name keeps its own language inside the localized action.
Guests get one Library link that explains sign-in. While session status is unknown the link uses the
private Library label. Signed-in readers can open each ready shelf and Continue, even when only Continue
is available. Search and Library links announce that they open a new tab.

## Discovery and reading

The installed discovery seam is the canonical Search address. Browse uses `discoverySearchHref`; the search form
submits `q` and the selected released `type` to the same localized Search route. No query parsing, result fetching,
filtering, sorting or pagination is implemented here. Search owns admission, its bounded native page, exact failed
page retry, explicit restart, sparse continuation, result rendering and its existing destination-return lifetime.
The entry does not imply that an available definition makes Search's production source ready.

The header has one **Title or ISBN** field. For titles the chip shows the selected type. The expanded
header offers the other ready types as replacements. Changing the type keeps the title. A hidden GET form
opens the query and exact type in a separate tab. Without a mounted header the same form supplies the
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

Discovery opens in a separate tab, retaining the entry. Search's existing result links open the supplied Subject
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

### Deferred ISBN return acceptance

Extend the [installed Book catalogue journey](../../../tests/native/book-catalogue-journey.host.test.ts) with
two distinct publicly readable Editions that share one valid ISBN. Use the normal localized `/books` route and
the installed anonymous resolver. Keep the Book catalogue's browser and native receipts on the same source.

1. Submit the ISBN, observe both exact rows, and open one canonical Edition. Force a new Books document on Back
   with back-forward cache disabled. Verify the document changed, one new read carries the normalized ISBN,
   both currently permitted rows render, the chosen row regains focus, and the Books URL stays current.
2. Repeat through the other row's **Add Copy** link with a signed-in reader. Verify the existing copy draft
   receives exactly that Edition ID. Leave without saving and force the same Books reconstruction on Back.
3. Leave through a candidate again, then withdraw that Edition from the native public ISBN result before Back.
   Verify the fresh resolver and reconstructed page return only the surviving row, Browser Back stays on Books,
   and the withdrawn row provides neither an Edition link nor a copy action. Repeat the return with
   back-forward cache enabled and record whether `pageshow.persisted` was true for that run. When both rows are
   withdrawn, verify the empty result takes focus if the reader has not moved it.

4. Submit a complete single match, then use Back. The fresh result stays on Books until the reader acts.
   Repeat with a contribution from a complete empty result. Editing the input while the return read is
   pending must prevent that response from restoring an old match or navigating away.

## Personal Library handoff

For signed-in readers each released choice offers its exact native type-filtered shelf through `shelfHref`. A current released literary
reader also offers the shelf for the actual Subject type, including a released descendant; an Edition never links
to a guessed work's shelf. This link disappears with the existing retired reading. Unsupported shelf type syntax
does not fall back to an unfiltered private list.

Decision: native Book discovery evidence seeds actual Book, BookSeries and Edition identities, waits for the installed
default Search response, follows exact types into the literary reader and separate Library shelf, changes Book state
through its existing shelf command, and reads the new revision independently. Native execution remains post-integration.

Shelf links open separately so the originating entry or reader remains at its current window. The shelf receives
only `type`: omitted state, order, layout, size and columns retain native URL/default-preference resolution. The
destination's existing private route owns safe sign-in, session admission, private request retirement, entry actions,
progress and readback. The entry uses shell session status and never reads private shelf data. Closing the shelf tab
returns to the initiating visit; existing owners still re-admit results when required.

Continue links to its existing localized route without a type condition. A book shelf is not a replacement for
that independent progress stream. Book, Series and Edition shelves are separate exact-type visits, not a fabricated
union of private rows.

## Capability and integration boundaries

The initial entry performs three finite definition metadata reads in parallel. An ISBN submission or return
bookmark adds one bounded native lookup. Following a destination uses its installed Search or Library application
and transport. The entry keeps no private payloads and makes no background catalogue requests.
Source readiness, native search/facet execution and private Library capabilities remain their owners' decisions.

Route-tree and Paraglide message generation belong to integration; source declarations are provided without generated
output. The focused [composition assertions](../../../tests/book-library-catalogue.test.tsx) cover released metadata,
all eight localized entries, exact shelf/default and Search filter/frontier propagation, bounded page requests,
literary reading retirement, safe sign-in and the existing shelf entry action/readback.

Decision: the maintainer's source-only review window retains existing test files unchanged and defers test writing,
tests, typing, builds, browser checks and captures to the dev verifier; the existing Web publisher owns publication.

The **Library → Reading → Book Library Visit** stories use the actual application router.
`pages-books-catalogue--public-entry` opens `/books` and `--member-shelf-handoff` presents the signed-in shelf handoff.
The preview follows the entry's separate-tab links and GET forms in its mounted router. The public entry uses sourced classics for Book and separate illustrative records for BookSeries and Edition.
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
