# Review Web pages and record their fixtures

[Launch Storybook or capture a selection](../README.md#storybook-and-page-recordings).
For a new page, choose an existing family below. Use [the fixture workflow](#fixture-and-recording-workflow)
to decide which responses the recorder can reproduce. See [the catalogue guide](../.storybook/README.md)
for composing and publishing examples.

## Book and Library visits

The Book showcase opens at **Book → Works → Dream of the Red Chamber → Book** as a visitor.
Choose **Continue reading** to return to the same work as a member.
Use **The Atlas of Borrowed Days** to compare translated editions, **Series and Reading Order** to follow
volume links, and **Ratings and Reviews** to edit the same rating from either location. **Rate or write a review**
opens at the Book invitation. **Write a Review** takes the reader to a dedicated page for that Book. Guests
sign in before composing. Separate examples cover authors and similar books, manga chapters and volumes, long multilingual titles, missing metadata
and large Web catalogues. The main reader and Books Zone use the shared
[classics fixture](../../../fixtures/literature/README.md). The showcase uses the application shell, released Book
composition, real router and development fake transport. Named synthetic cases cover large catalogues and
uncommon states, including 1,000 nested Web chapters, published volumes, manga chapters, shared chapter Posts
and an independently navigable volume Subject. Shared locale, viewport and theme globals cover multilingual and
responsive review. Web's existing publisher owns deployment and TG delivery of these entries.

Ordinary review entries stay on the named page. **Edit a saved rating** opens the existing private score
in the book’s rating dialog. The reviewer chooses whether to change it, save it or close the dialog.
Keep demonstrations of navigation, pagination, recovery and writes separate from these starting points.
Scripted journeys live in explicitly named **Interaction** entries tagged `interaction`, retaining their assertions.
Theme and viewport changes preserve the current visit. Locale, entry, viewer, fixture or refreshed source changes
start a fresh visit.

The composition and domain boundaries follow [Read a literary work](../../../docs/capabilities/catalogue/books.md#read-a-literary-work)
and [Subject pages, relations, editions and credits](../../../docs/areas/web.capabilities.md#subject-pages-relations-editions-and-credits).

Canonical entries for published Book examples

- Start at `book-works-dream-of-the-red-chamber--signed-out`. The same prefix offers `--home` for a member,
  `--contents`, `--characters` and `--reviews`.
- Start The Atlas of Borrowed Days at `pages-library-books--home`. Its tabs include `--editions`, `--credits`,
  `--relations`, `--discussion`, `--lists` and `--details`. Use `--edition-return` to follow an edition back
  to the work or `--section-retry` to recover an unavailable section.
- The series return opens at `catalogue-series-reading-visit--contents`.
- Open a saved rating in `book-works-ratings-and-reviews--member-readback` or inspect the limits in `--permission-limited`.
- The Books Zone index is `zones-books--index`. The public catalogue opens under **Book → Catalogue**.
  [Book catalogue owner](../src/books/catalogue/README.md)
- Open [Book Results](https://storybook.rezics.com/?path=/story/discover-search-book-results--complete-book-list)
  to compare one-line, two-line and truncated summaries. Switch the [visitor](../../../docs/development/storybook/preview.md#visitor)
  to inspect shelf actions. Compare the same layout on [Home](https://storybook.rezics.com/?path=/story/pages-discovery-home--portrait-recommendation).
  The same Search group has [a late description match](https://storybook.rezics.com/?path=/story/discover-search-book-results--synopsis-match),
  [two required tags](https://storybook.rezics.com/?path=/story/discover-search-book-results--coastal-archives)
  and [same-year translations](https://storybook.rezics.com/?path=/story/discover-search-book-results--same-year-translations).
- Scroll through [240 Book results](https://storybook.rezics.com/?path=/story/discover-search-book-results--large-book-list),
  open a later title and go Back. For a directly addressable list, try both editable gaps on
  [page 338](https://storybook.rezics.com/ui/?path=/story/navigation-pagination--cjk-labels).
  Follow the [list navigation rules](../../../docs/design/lists.md#moving-through-a-list).
- Start a signed-in shelf visit at `pages-library-entries--mixed-shelf`. Use `--member-large` for a longer
  table and `--member-filtered` to inspect the applied filters.
- For writing, start at [Studio home or the chapter editor](../.storybook/README.md#product-areas).
  The [coverage map](../.storybook/coverage/discovery.md#book-editions-and-studio) distinguishes private
  edits from the chapter and opening visible to readers.
- Start an editable reading room at `pages-zones-create--reading-room`. Enter a name and create the
  private Zone, save a change and open the saved page. The visit carries the submitted pages into the
  routed editor with fictional Books source data. For a member, `zones-candidates-books--member` opens
  the same starter. Continue through All books and Next page to The Little Prince to keep it in a
  first Collection. [Zone reader and source rules](../../../docs/capabilities/zones/README.md)
- Complete Collection lists are `pages-collections-showcase--books` and `pages-collections-showcase--mixed-media`.
  They use the installed Collection reader and matching Subject destinations.
  [Collection presentation owner](../src/library/showcase-collection/README.md)
- Scripted examples include `pages-library-books--editions-pagination-interaction`,
  `catalogue-series-reading-visit--series-return-interaction` and
  `book-works-ratings-and-reviews--review-return-interaction`.

The Book module answers the released read plans, including ordinary continuations; it keeps work, edition,
series and catalogue interlude identities separate. Interlude metadata does not promise hosted chapter text.
The [Storybook image table](../.storybook/images.ts) maps published example variants to
[online sources](../../../fixtures/storybook/README.md). Keep the native media identity on the record.
Personal library and vote writes read back per
subject for the mounted visit; the limited member receives native write denials without changing saved state.
Opt-in preview navigation keeps related-page links and GET forms in the mounted application router, including
destinations that normally open a new tab. Other stories retain their navigation policy.
`PageStory` prepares fixtures before mounting route consumers or loading its generated route tree. A stable
`prepareFixture` callback may return a release function; the same visit owns that fixture, query cache, memory
history and existing browser history bridge. Retirement detaches the bridge, aborts route/query work, clears the
cache and releases the fixture before the next visit starts. Book requests capture their visit's mutable state
before reading their body, so a late request from a retired story cannot write into the next story. Library
readback summaries use the request locale, including for destinations whose fallback label remains English.
The bridge keeps the outer Storybook URL and routes production links, GET forms and ordinary Back and
Forward visits through the same memory router. Its history traversal can skip draft blockers. Follow the
[preview guidance](../../../docs/development/storybook/preview.md#preview-navigation) for guarded navigation.

## Community readings of one novel

Start at **Realms → Reading room → From Works · controlled readings** in English or Simplified Chinese.
Load more, find **The Return Tide** (回潮), and choose **Open entry** on Lin Yu's novel, beside
Xu Tao's poetry. Check the source for the second lamp. Switch to the site reading, compare community
readings, then open Works at `r/tide-west`. Both Night Readers clubs publish the same novel.
Check the first edition there and return to the first shelf at `r/tide-east`.

**Keyboard Return Interaction** makes this trip from the second window through Sources and back
as a member. Reopen **Choice Removed At Sources**, **Withdrawn At Sources**, **Sources Interrupted**
or **Access Lost At Sources** and follow the source link to change the response. **Change Reader**
also works while Sources is open. **Discussion Only** and **Catalogue Not Configured** use the café.
The [fictional responses](../src/kernel/fake/book-club-reading.ts) control the Kernel boundary.
The shelf, Subject, Sources, session observation and navigation use the mounted Web routes.

## Home and interaction entries

The existing Home `pages-discovery-home--signed-in` and `--partial-sources` review entries follow the same rule;
their preserved continuation and retry assertions run in `pages-discovery-home--continuation-interaction` and
`--partial-sources-retry-interaction`. Other action-specific Home entries retain their named workflows.
Ordinary Library Following and Progress readiness also leaves focus, menus and pointer state alone. Following's
keyboard menu assertions live at `pages-library-following--keyboard-menu-interaction`; its action-specific menu
and removal examples retain their named workflows.
The [edition examples](../src/stories/book/works/the-atlas-of-borrowed-days.stories.tsx) retain tab navigation,
Back/Forward, continuation, edition returns and retry. The [rating examples](../src/stories/book/works/ratings-and-reviews.stories.tsx)
exercise personal readback, review filtering and recovery. `tests/book-showcase.test.ts`
pins transport, released views, locale readback and isolation across retired visits.

## Screen works and Anime

The canonical screen showcase lives at **Subjects → Screen Works → Film and TV**, with stable `pages-library-anime--*` IDs.
Its invented production, The Last Observatory, has three exact Season identities, 28 exact Episode identities,
a companion film, people, characters, original artwork on R2 and synthetic community writing. All fixtures
illustrate installed contracts; none is a provider recording or native API acceptance. Every entry shares canonical
IDs across locale, theme and viewport globals. The common Subject shell and released composition serve all tabs.
The main story has no play sequence: navigation and tab changes are deliberate reader actions.

Canonical Anime entries for the existing Web publisher:

- `pages-library-anime--series` is the main member page; `--signed-out` is its public visit.
- Direct tabs: `--contents`, `--characters`, `--credits`, `--relations`, `--reviews`, `--discussion`, `--lists`
  and `--details`, all with the same `pages-library-anime` prefix.
- `--season`, `--later-episode-window` and `--episode` enter the same Season One membership graph. Episode
  starts at the exact episode in its later parent window; Return restores that frontier and selected assertion.
- `--sparse-season`, `--failed-page-retry` and `--member-progress` expose missing facts, deliberate retry and
  the existing private scalar progress destination. A page retry consumes the single authored failure; no timer
  makes it succeed. Library state and public membership remain independent.

`src/kernel/fixtures/anime-showcase.ts` owns the shared identities and asserted graph;
`src/kernel/fake/anime-showcase.ts` answers the released page/read contracts and native continuation shapes.
The [page owner](../src/features/pages/work-readers.md#routed-anime-reading) owns reading composition and disclosure.
Cover summaries give exact dimensions and CC0 credit for the 320 and 640 px WebP variants on R2.
Publication remains with the Web publisher.

## Game product review

The canonical Game product visit is `pages-library-games--main` in `src/stories/subjects/games/game-showcase.stories.tsx`.
Harbour Lights is a synthetic CC0 catalogue with original covers on R2, six distinct software releases, native
exact/partial/TBA dates, creators, characters, story acts, related games, community reviews and collections.
Every installed tab uses the released composition and ordinary application loaders. The existing `PageStory`
router also handles preview new-tab links; personal library and score changes read back per Subject.
Fixtures live independently in `kernel/fixtures/game-showcase.ts` and `kernel/fake/game-showcase.ts`.

Canonical Game entries for the existing publisher:

- `pages-library-games--main` opens the populated **Subjects → Games → Works** overview.
  Its player and wish-list counts, included items and prices are synthetic. The linked titles lead to
  actual REZICS routes. No fixture grants ownership or starts checkout.
- `pages-library-games--contents` opens the same Contents panel directly, with Play and Buy channels,
  content editions, a bundle, add-ons and authored parts. The Main story also selects a localized About Post.
- `pages-library-games--releases` opens the separate, filterable catalogue of all six releases.
- `pages-library-games--series`, `--game-release` and `--expansion` open the series, exact release and add-on.
- `pages-library-visual-novel-detail--main` starts The Ferryman’s Letters on Overview. Find the translated
  Windows release and compare it with the other distribution under the same name. In Characters reveal minor
  spoilers, open Jun, then close the tab to resume the roster. The connected `--characters` and `--exact`
  examples isolate the roster choice and exact release.
- The [routed examples](../../../docs/design/detail-page-story-acceptance.md#routed-subject-examples) cover
  the other Subject families.
- `pages-library-games--exact-release-return` starts on the Switch release companion; follow its work, Editions and
  the exact release again, or use Back/Forward manually.
- `pages-library-games--sparse` starts on a title-only work with native missing data.
- `pages-library-games--release-section-failure` keeps work facts while the release window fails; Retry reacquires it.
- `pages-library-games--reviews-section-failure` isolates a review read failure from facts and releases.

Entries have no automatic tab/history traversal and do not pin viewport, theme or locale. Separate Game interaction
examples are linked in their story documentation. The existing publisher owns deployment; these IDs are stable.
See the [game work contract](../src/features/catalogue/game-reader/README.md#routed-product-visit) for fixture ownership
and [review publication cadence](../../../docs/development/storybook/publication.md#review-publication-cadence) for publishing.

## Fixture and recording workflow

Both previews use static docs source and disable the Code panel by default; rich page stories expose concise snippets. Web retains Docs and component prop documentation.

Add new fake routes, recordings and fixtures as new files under `src/kernel/fake/`, `src/kernel/recorded/` and
`src/kernel/fixtures/`; add no new routes or entries to `fake.ts` or `fixtures.json`. Each route module exports a
`routes` array typed as `FakeRoute[]` from `fake-modules.ts`: each route has a `method`, an exact pathname or regular
expression `path`, and a `story` answer, a `fixture` answer, or both. Answers receive `{ request, recordings, match }`
(plus `fixtures` for fixture answers) and return a `KernelRecording` or decline with `undefined`; async answers work
too. Read recordings by filename without `.json`, for example `recordings['new-page']`. Fixture JSON files contain
`subjects` and/or `accounts` arrays, appended after the base fixtures and demo accounts in filename order. Modules
are also tried in filename order before the existing routes, preserving their exported route order; explicit replay
recordings override discovered recordings for module answers. Bun tests, Storybook and the dev server discover the
files automatically once per process, with no shared index or import line.

A catalogue credit opens an account only when the recorded subject matches an active account. Leave unlinked
credits to the [shared account lookup](../src/kernel/fake.ts). The [credit example](../tests/edition-work-traversal.test.ts)
covers an unrelated account and a retired link in the same roster.

The recording check is in `tests/recorded-responses.test.ts`; it type-checks every committed kernel response against `@rezics/client`.
A file under `src/kernel/recorded/` is a response the recorder received from the kernel; a state the recorder stack cannot produce through the API is a fake route module under `src/kernel/fake/`, never constants written out by `record.ts`.
Page stories draw subjects from `src/kernel/story-subjects.ts` by ID, and recordings that embed subject labels exist for each story locale.

The browser stories replay committed Kernel responses as part of `bun run check`. Refresh them with
[the recording commands](../README.md#storybook-and-page-recordings). The recorder requests a check host
with Bun, Docker access to disposable PostgreSQL and OpenSearch containers and permission to run Kernel.
The recorder migrates the disposable database, creates a recording account with governance authority,
signs a short-lived test token and creates a Subject through `POST /v1/subjects`. It records a Subject
read, a missing ID, Global discussions, the opening thread and replies, and the public identities used for
bylines. A separate authored thread allows the story visitor to edit a post.

Search uses the disposable OpenSearch node and an in-process Kernel for `POST /v1/subjects:search`,
including a matching query and a query with no results. The recording account opens the `collections`
exposure group before reading `GET /v1/subjects/:id/collections`. The recorder starts a Kernel worker
and waits for the two edition links to project.

The checkout records use an in-process Kernel over the same database and a local Stripe fixture.
Record the two active offers, including the long CJK title. The public read hides delisted offers.
The [offer fake](../src/kernel/fake/checkout.ts) returns a 404 for the creator's withdrawn example.
Orders exercise paid, pending and failed settlement.
The recorder stops Kernel and removes the containers it started on success or failure. It uses no shared
database, search node or development Kernel.

The thread and subject recordings carry story content the recorder keeps when it re-records: the thread's `subjectIds`,
a cover `summary` on the recorded subject and a second recorded subject without a cover (`subject-uncovered.json`), so
the thread page shows an image and a placeholder. The generated cover comes from R2.
The recordings hold only the kernel contract's fields. The Storybook kernel derives the board row's reply
count and last activity time from the recorded posts.

The four `board-realm*.json` recordings use the native Realm publication place. They cover the Realm,
its discussion list, one thread and that thread's posts. To rewrite only those responses, run the
following from the repository root.

```sh
bun run --cwd apps/web record -- board-realm-realm board-realm-threads board-realm-thread board-realm-thread-posts
```

## Storybook checks

`tests/page-stories.test.ts` runs the Web Vitest catalogue once with the desktop and phone projects.
Stories own their interactions and accessibility checks. Dedicated browser checks cover router history,
cross-preview locale isolation, authenticated destinations and one Home visit in each supported language.
The story index and the published IDs connect these checks to the rendered catalogue. Keep the full
locale and theme screenshot matrix in the review workflow.

## Recording scope

[The recorder](../scripts/record.ts) has a fixed set of fixtures, including the Subject, missing Subject,
board, thread pages, posts and matching and empty searches. See the workflow above for additional setup.
Native recording uses a private view of the Kernel SQL analysis cache for the disposable schema.
The listener and worker share that view until shutdown. The recorder writes status and JSON under
`src/kernel/recorded/`. A named selection limits the output files.
Use `bun run --cwd apps/web record -- home-page` for the eight localized Home responses. The recorder
publishes the reviewed genre in a disposable database and creates games with actual selected statements.
Home runs the link consumer for the affected partitions before reading reviewed Subjects and indexing
the games. Each locale must return exactly the classified works. A plain indexed title cannot exercise
the genre filter. This selection skips unrelated Library and Studio setup. The `my-realms` selection
returns one file. Other remote requests return the recording directory.
`WEB_RECORD_OUTPUT` sets the native write directory. The declared artifact returns still use the standard paths.

## Screenshots

From `apps/web`, run `bun run screenshots` to capture every Web story in all eight locales and both themes for review by eye.
The tool uses Storybook's test build, which has no docs pages.
The run captures every job, then lists any failed stories. Capture failures produce a non-zero exit.
Screenshot builds reuse an immutable Storybook test artifact keyed by effective source, recordings,
configuration, toolchain and build mode; retain at most two completed artifacts and one in-progress build.

The command builds Storybook when that identity is absent, serves the matching completed artifact on a free port,
and writes a full-page PNG after the story has rendered and fonts have loaded. The default viewport is 1280×720 CSS
pixels. A capture reports its artifact identity, whether it built or reused it, recursive site payload bytes, and nested
build and reuse counts; reported bytes exclude publication metadata, cache metadata and lease files. The full static
build carries the identity into `build.json` while refreshing its publication commit independently of the cache key.
Identity examines `apps/web/.storybook`,
`apps/web/src` (including recorded responses), `apps/web/public`, shared preview scripts, translation sources,
reachable `packages/*/src` and their build configs. Full builds also include child catalogues such as
[Account Web](../../auth/development.md#account-web-storybook). The key includes workspace and root manifests, `bun.lock`, `bunfig.toml`, the screenshot/build scripts, relevant Storybook
environment values, Bun and Node versions, and the explicit build mode. Commit history and screenshot count do not
enter the key. The cache holds at most two completed site trees and one in-progress build workspace; construction is
serialized, and a changed key waits up to ten minutes for an idle lease before reporting a full cache. A failed build
publishes no partial site. If a child cannot be proved settled, its workspace keeps the one build slot until its
process owner exits, after which a later request can recover it. Browser cleanup releases only its own lease, so a
valid shared artifact survives an individual capture failure.

A single width writes `<story id>.<locale>.<theme>.png`. When selecting multiple widths, expect a
`.<width>px` suffix before `.png`. Output defaults to `.temp/screenshots/` in the repository root.
Relative output paths start at that root. Keep the requested return directory inside the selected checkout.

```sh
bun run --cwd apps/web screenshots --story 'patterns-collection-editor--details' \
  --locale en --theme light --theme dark --width 390 --width 1280 --receipt \
  --out .temp/review/collection
```

Repeat `--story`, `--locale`, `--theme` or `--width` to extend the selection. Quote story globs. Use
`--receipt` to record dimensions and render outcomes. The separate [interactive Storybook workflow](../../../docs/development/storybook/preview.md#agent-access)
can capture an indexed story on a running loopback server. Its explicit `--operator --origin` mode
requires at least one story and is unavailable in a worker check or test runtime.

The defaults are every story, `en`, `zh-Hant`, `zh-Hans`, `ja`, `ko`, `de`, `fr` and `es`, both `light` and `dark`,
1280 pixels wide, and `.temp/screenshots/`. Static capture uses up to four pages at a time. Live capture uses one.
The script prints each path, then the total, and stops its own server on exit.
