# Page story coverage map

Locate a story by outcome. The tables distinguish available fixtures from missing coverage.

## Find a page

- **[Books, Search and presentation](discovery.md)** [Refine a book search](discovery.md#search-results), [compare editions or write a chapter in Studio](discovery.md#book-editions-and-studio). Check Home and curation.
- **[Video](subjects.md#video-works-and-placements)** Follow a trailer into a game. Choose a source, [prepare a release](discovery.md#video-studio) or [resume the cut](library.md#video-positions).
- **[Accounts, organizations and staff](accounts.md)** Check the active viewer, account recovery, route guards and privileged actions.
- **[Discussions, notices and messages](community.md)** Trace publication and return paths across posts, the Inbox and direct messages.
- **[Check-in and economy](economy.md)** Check participation rewards, private auctions, Wallet access, offers and orders.
- **[Collections, saved items and sharing](collections.md)** [Browse the public directory](collections.md#public-directory). Check a shared item as a different viewer, including refusal and recovery.
- **[Library and progress](library.md)** [Edit one saved answer](library.md#my-ratings). Check private copies, loans, follows, import, progress and undo.
- **[Realms and Zones](realms.md)** [Choose a reading group](realms.md#realm-directory), check membership and compare community readings.
- **[Subjects and sources](subjects.md)** [Choose a model, sprite or software file](subjects.md#creative-assets-and-software), [rate a book or assess a tag](subjects.md#ratings-and-classification). Trace sources and relations.

Follow the [catalogue](../../../../docs/development/storybook.md#catalogue-and-ownership) for representative route and viewer states.
Record distinct outcomes at their owning page or region. List new stories in the interface brief.

A state that changes only one region of a page belongs in a shell-free pattern story, using the same recorded or fake data
as the page. A coverage-map cell may name a pattern story export when that export demonstrates the cell's outcome.

Each row identifies an outcome, the viewer and the story that can demonstrate it. A single Story column
applies to both viewport settings. Keep separate columns when the evidence or the gap differs by width.
Group viewers who share the same gap. Split a row when a viewer’s access or action changes the result.
Link each example as `apps/web/src/stories/<area>/<feature>/<file>#<export>`.
A `missing` cell records a gap. Reserve `planned: <dependency>` for an outcome waiting on an API.
The tables are the inventory of these gaps. A fixture only covers the state it actually renders.
The router owns the route inventory. A page may embed a region covered by its own pattern story.

To compare the seeded reader and its Kernel response, follow the [page data check](../../../../scripts/docs/page-data.md#compare-a-visit).
Use the same action and viewer as the story. Storybook supplies fixtures. The running stack supplies the native evidence.

Each preview keeps its interface language in its own document. Check a second preview in a different
language, then open a menu in the first one. Its labels, links and actions must keep the original locale.
The Storybook toolbar and scripted language changes leave the site's language cookie alone.

## Start with a decision

Use [Reader journeys](../../../../docs/journeys/README.md) to follow a task across pages,
or [Overview](https://storybook.rezics.dev/?path=/docs/overview--docs) for the starting views. The table
pairs each visit with an observable result. Hidden interaction stories exercise a transition from that
starting point. The source links identify what to review. They carry no claim of browser or native acceptance.

| Visit | Starting point | What to follow |
| --- | --- | --- |
| Find a book | apps/web/src/stories/zones/discovery/books.stories.tsx#Home | Open a chapter from a serial. In apps/web/src/stories/zones/discovery/books.stories.tsx#CataloguePageReturn return to the same catalogue page and row. |
| Manage a shelf | apps/web/src/stories/library/shelf/library-entries.stories.tsx#MixedShelf | Compare the same shelf with active filters in apps/web/src/stories/library/shelf/library-entries.stories.tsx#MemberFiltered. |
| Write a chapter | apps/web/src/stories/content/studio/studio-entry.stories.tsx#Overview | Open The Last Ferry. Use apps/web/src/stories/content/studio/studio-manuscript.stories.tsx#PlacedChapter to continue from its outline. |
| Pick a screening | apps/web/src/stories/zones/discovery/anime.stories.tsx#WeeklyBroadcasts | Follow a broadcast to airing works and back in apps/web/src/stories/zones/discovery/anime.stories.tsx#AiringReturn. Compare the runtime filter in apps/web/src/stories/zones/discovery/anime.stories.tsx#FilmReturn. |
| Read about a series | apps/web/src/stories/subjects/screen-works/anime-showcase.stories.tsx#Series | Find a director and open the selected synopsis from Sources in apps/web/src/stories/subjects/screen-works/anime-showcase.stories.tsx#SeriesInteractions. Inspect a specific episode at apps/web/src/stories/subjects/screen-works/anime-showcase.stories.tsx#Episode. |
| Browse history | apps/web/src/stories/zones/discovery/mathematics.stories.tsx#Home | Include an approximate BCE date and compare the curated proof history in apps/web/src/stories/zones/discovery/mathematics.stories.tsx#Fermat. |
| Limit story spoilers | apps/web/src/stories/zones/encyclopedia/a-certain-magical-index.stories.tsx#EpisodeNineteen | Change the order, move back one episode and compare the publication dates in apps/web/src/stories/zones/encyclopedia/a-certain-magical-index.stories.tsx#Publication. |
| Trace a fictional event | apps/web/src/stories/zones/encyclopedia/the-siltglass-meridian/siltglass.stories.tsx#Timeline | Follow the hearing to its cited chapter and return in apps/web/src/stories/zones/encyclopedia/the-siltglass-meridian/siltglass.stories.tsx#TraceSource. Compare the separate reading sequence in apps/web/src/stories/zones/encyclopedia/the-siltglass-meridian/siltglass.stories.tsx#FollowReadingOrder. |
| Browse a genre | apps/web/src/stories/zones/discovery/manga.stories.tsx#Catalogue | Follow Fantasy through a work and return to that genre in apps/web/src/stories/zones/discovery/manga.stories.tsx#NavigationInteraction. |
| Compare compatible choices | apps/web/src/stories/zones/discovery/game.stories.tsx#LocalCoOpOnSwitch | Compare play mode and platform with the task and platform intersection in apps/web/src/stories/zones/discovery/software.stories.tsx#AudioEditingOnLinux. |
| Discuss an edition | apps/web/src/stories/realms/little-prince-readers/little-prince-readers.stories.tsx#Home | Return to the community from the discussion in apps/web/src/stories/realms/little-prince-readers/little-prince-readers.stories.tsx#EditionDiscussionVisit. |
| Diagnose a missing list | apps/web/src/stories/zones/discovery/anime.stories.tsx#ReadyEmptyPreviewDeferred | Compare a successful empty response with apps/web/src/stories/zones/reader/zone.stories.tsx#PlatformClosed, apps/web/src/stories/zones/reader/zone.stories.tsx#SemanticNotReady and apps/web/src/stories/zones/reader/zone.stories.tsx#UnknownZone. |
| Switch browser workspaces | apps/browser-extension/src/stories/workspace.stories.tsx#ResearchDesk | Find the field journal in Coastal archive. Switch to Personal, then return and open the same workspace. |
| Review a browser resource | apps/browser-extension/src/stories/local-links.stories.tsx#MovedFile | Replace a file link without changing its display name. Compare the destination review in apps/browser-extension/src/stories/remote.stories.tsx#SavedDestination before reconnecting. |
| Review an agent request | apps/browser-extension/src/stories/agents.stories.tsx#ConcurrentRequests | Inspect the ferry excerpt, take over the tab and resume to review the updated departure. |
| Resume a game | apps/library/src/renderer/library/shelf/installed-games.stories.tsx#ReturningPlayer | Edit a journal entry in apps/library/src/plugins/visual-novel/journal.stories.tsx#SaveRoute and recover a concurrent edit in apps/library/src/plugins/visual-novel/journal.stories.tsx#ReloadAfterConflict. |
| Review an installation | apps/library/src/renderer/package-install-review.stories.tsx#ChangesReady | Compare the update with the new package. Cancel a pending download in apps/library/src/renderer/package-install-review.stories.tsx#CancelDownloadWithKeyboard. |
| Compare chapter placements | apps/web/src/stories/book/works/the-lantern-ships.stories.tsx#Editions | Follow the selected Post revision in apps/web/src/stories/book/works/the-lantern-ships.stories.tsx#EditionPlacements. Try apps/web/src/stories/book/works/the-lantern-ships.stories.tsx#Afterwords for an ambiguous reading. |
| Compare two Subjects | apps/web/src/stories/catalogue/work-relationships/subject-comparison.stories.tsx#FilmAndRecording | Separate same-name credits. Follow the roles and supporting evidence in apps/web/src/stories/catalogue/work-relationships/subject-comparison.stories.tsx#AlbumAndConcert. |
| Review a result page | apps/web/src/stories/discover/search/book-results.stories.tsx#LargeBookList | Follow a shared fact, then return to its ranked result. |
| Check citation coverage | apps/web/src/stories/subjects/sources/catalogue-sources.stories.tsx#RecordingCoverage | Follow a displayed value back to its supporting statements. |
| Compare reports | apps/web/src/stories/discover/benchmarks.stories.tsx#ComparedReports | Inspect the citation and conditions. Compare different releases with apps/web/src/stories/discover/benchmarks.stories.tsx#ComparedReleases. |
