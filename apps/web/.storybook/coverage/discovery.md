# Books, Search and presentation in Storybook

Check discovery, authoring, search results, Home and curation. [Coverage map](README.md)

## Book catalogue

The built-in catalogue opens at `/books?view=catalogue`. The [Books loader](../../src/routes/books.tsx)
redirects ordinary visits to a configured Books Zone when present. A direct ISBN lookup stays on the
identifier path. Filters update the catalogue. Submitting a title opens Search with those filters. Entries here identify story states at phone390 and
desktop1280. Browser observations and native acceptance are recorded separately.
Use the [Visitor toolbar](../../../../docs/development/storybook/preview.md#visitor) for rows marked
**member or guest**. They open signed in and restart the same entry when the visitor changes.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/books.tsx | Browse the full catalogue and switch between books, series and editions | anonymous | apps/web/src/stories/library/reading/book-library-catalogue.stories.tsx#PublicEntry |
| apps/web/src/routes/books.tsx | Search by title from a filtered catalogue | member or guest | apps/web/src/stories/library/reading/book-library-catalogue.stories.tsx#LongBooks, apps/web/src/stories/library/reading/book-library-catalogue.stories.tsx#FilteredTitleReturn (interaction) |
| apps/web/src/routes/books.tsx | Reach the personal shelf link | member | apps/web/src/stories/library/reading/book-library-catalogue.stories.tsx#MemberShelfHandoff |
| apps/web/src/routes/books.tsx | Switch type when results are unavailable | member or guest | apps/web/src/stories/library/reading/book-library-catalogue.stories.tsx#CatalogueUnavailable |
| apps/web/src/routes/search.tsx | Compare the same Book results with and without a personal shelf | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#CompleteBookList |
| apps/web/src/routes/search.tsx | Keep reading past a sparse batch of Books | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#Sparse |
| apps/web/src/routes/search.tsx | Find retry on an unavailable Book continuation | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#UnavailableRecovery |

The illustrated Books Zone index is `apps/web/src/stories/zones/discovery/books.stories.tsx#Index`
at `zones-books--index`.

`apps/web/src/stories/book/works/the-meridian-register.stories.tsx#InlineChapterReturnsToPublishedWindow`
uses the installed Reader and the synthetic Meridian catalogue. Story
`pages-book-catalogue-stress--inline-chapter-returns-to-published-window` opens chapter 561 with Enter from
the second Published Volumes window, reads the exact chapter text, and uses Back to work to restore the same
ranked rows and focus the originating volume. The explicit Reader link carries the cursor and row ID.

## Book editions and Studio

| Decision | Viewer | Story |
| --- | --- | --- |
| Compare the paperback’s 120 catalogue chapters with three online. On page two, open Reading options for the 80-chapter serial too. | anonymous | apps/web/src/stories/book/works/the-atlas-of-borrowed-days.stories.tsx#EditionCoverage |
| Choose between Japanese editions and keep separate reading positions for chapters with the same name. | member | apps/web/src/stories/book/works/the-atlas-of-borrowed-days.stories.tsx#ReadingEditions |
| Open either of two chapters from the edition’s Contents. | anonymous | apps/web/src/stories/book/works/the-atlas-of-borrowed-days.stories.tsx#EditionContents |
| Quote a print chapter with no linked text. Go to the previous chapter for a reading link. | contributor | apps/web/src/stories/book/works/dream-of-the-red-chamber.stories.tsx#PrintChapter |
| Confirm which occurrence needs a reading link. Switching to a different occurrence blocks submission. | contributor | apps/web/src/stories/book/works/the-lantern-ships.stories.tsx#ProposeReading (interaction) |
| Copy the opening excerpt link, propose it for No. 1, check the pending proposal and return to compare the unchanged No. 6. | guest source → contributor | apps/web/src/stories/book/works/the-lantern-ships.stories.tsx#OpeningExcerpt, apps/web/src/stories/book/works/the-lantern-ships.stories.tsx#LinkOpening, apps/web/src/stories/book/works/the-lantern-ships.stories.tsx#PendingOpening (interaction) |
| Choose a book or a discussion draft on Studio home. | author | apps/web/src/stories/content/studio/studio-entry.stories.tsx#Overview |
| Browse My books. | author | apps/web/src/stories/content/studio/studio-entry.stories.tsx#Works |
| Write a chapter from the outline of The Last Ferry. | author | apps/web/src/stories/content/studio/studio-manuscript.stories.tsx#PlacedChapter |
| Check a saved draft before adding it to the outline. | author | apps/web/src/stories/content/studio/studio-manuscript.stories.tsx#AppendReview |
| Check the published title before sharing an opening with a private rename pending. | author | apps/web/src/stories/content/studio/studio-manuscript.stories.tsx#ShareOpening |
| Recover when the opening is withdrawn before copying. | author | apps/web/src/stories/content/studio/studio-manuscript.stories.tsx#ShareWithdrawn |
| Review or withdraw a chapter release separately from the opening. | author | apps/web/src/stories/content/studio/studio-manuscript.stories.tsx#ChapterRelease |
| Compare two same-title openings in place and keep both reading links. | anonymous | apps/web/src/stories/discover/search/book-criteria.stories.tsx#OriginalOpenings |
| Withhold the preview if a listing disappears or the opening changes under the same title. | anonymous | apps/web/src/stories/discover/search/book-criteria.stories.tsx#OriginalOpeningChanged |
| Open the author’s shared link to The Last Ferry, read A ticket for two and return to the same opening without a linked Subject. | anonymous | apps/web/src/stories/book/reader/shared-original.stories.tsx#Guest |
| Reopen the same link after withdrawal. | anonymous | apps/web/src/stories/book/reader/shared-original.stories.tsx#Withdrawn |

## Interactive posts in Studio

| Decision | Viewer | Story |
| --- | --- | --- |
| Find a pending version among submissions with matching names and times. | reviewer | apps/web/src/stories/content/studio/studio-interactive.stories.tsx#Queue |
| Cross a sparse results page and return to the selected submission. | reviewer | apps/web/src/stories/content/studio/studio-interactive.stories.tsx#MoreSubmissions (interaction) |
| Read the text, inspect source and compare the exact destination. | reviewer | apps/web/src/stories/content/studio/studio-interactive.stories.tsx#Review |
| Recover a lost approval or reread a concurrent decision. | reviewer | apps/web/src/stories/content/studio/studio-interactive.stories.tsx#LostApproval (interaction), apps/web/src/stories/content/studio/studio-interactive.stories.tsx#ChangedSelection (interaction) |
| Suspend and restore execution for the same publication. | reviewer | apps/web/src/stories/content/studio/studio-interactive.stories.tsx#ExecutionControls (interaction) |
| Recognize a submission that needs another reviewer. | author | apps/web/src/stories/content/studio/studio-interactive.stories.tsx#AwaitingReview |
| Inspect source without a launch grant. | reviewer | apps/web/src/stories/content/studio/studio-interactive.stories.tsx#WithoutPreview |
| Find the version to continue editing or withdraw. | author | apps/web/src/stories/content/studio/studio-interactive.stories.tsx#Mine, apps/web/src/stories/content/studio/studio-interactive.stories.tsx#Approved, apps/web/src/stories/content/studio/studio-interactive.stories.tsx#Withdraw (interaction) |
| Start a new revision from an earlier publication and open Edit on the current post. | author | apps/web/src/stories/content/studio/studio-interactive.stories.tsx#EarlierPublication, apps/web/src/stories/content/studio/studio-interactive.stories.tsx#PrepareEarlierVersion (interaction) |
| Follow feedback after rejection. | author | apps/web/src/stories/content/studio/studio-interactive.stories.tsx#Rejected |
| Reopen a restricted submission or a closed queue. | signed in | apps/web/src/stories/content/studio/studio-interactive.stories.tsx#Inaccessible, apps/web/src/stories/content/studio/studio-interactive.stories.tsx#Closed |

## Video Studio

| Decision | Viewer | Story |
| --- | --- | --- |
| Find a work and set the rights for a private video draft. | uploader | apps/web/src/stories/content/studio/studio-video.stories.tsx#Intake |
| Compare hosted and external cuts through an empty results page. | uploader | apps/web/src/stories/content/studio/studio-video.stories.tsx#ExistingCuts |
| Change Context while matching an external cut and confirm the exact ID on the saved draft. | uploader | apps/web/src/stories/content/studio/studio-video.stories.tsx#MatchExternalCut (interaction) |
| Refresh after the transfer start and verification submission were saved but could not be read back. | uploader | apps/web/src/stories/content/studio/studio-video.stories.tsx#SavedTransfer |
| Drop source retention from a draft after losing permission and continue to file selection. | uploader | apps/web/src/stories/content/studio/studio-video.stories.tsx#DropRetention (interaction) |
| Inspect the confirmed parts of an interrupted transfer. | uploader | apps/web/src/stories/content/studio/studio-video.stories.tsx#InterruptedTransfer |
| Recover an approval response without making a second decision. | reviewer | apps/web/src/stories/content/studio/studio-video.stories.tsx#LostReview (interaction) |
| Suspend a work that has only external viewing links, without upload access. | moderator | apps/web/src/stories/content/studio/studio-video.stories.tsx#ExternalOnly |
| Retry a lost restriction decision, erase the last package and restore the work by title. | moderator | apps/web/src/stories/content/studio/studio-video.stories.tsx#AfterErasure (interaction) |
| Verify that a public release in the Cinema Context needs the matching Realm. | publisher | apps/web/src/stories/content/studio/studio-video.stories.tsx#RealmScope |
| Compare the old release with its proposed replacement and check the audience before confirming. | publisher | apps/web/src/stories/content/studio/studio-video.stories.tsx#Replace |

## Reader, authoring and admitted Search entries

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Auth `/signup`, registration advice, field validation, pending submission, verification retry and acknowledged creation | apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#Ready, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#FieldErrors, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#CreationPending, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#VerificationFailure, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#CreationAcknowledged, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#AdviceRetry | `pages-account-sign-up--ready`, `pages-account-sign-up--field-errors`, `pages-account-sign-up--creation-pending`, `pages-account-sign-up--verification-failure`, `pages-account-sign-up--creation-acknowledged`, `pages-account-sign-up--advice-retry` |
| Auth `/signup`, preserve the authorized continuation and account-switch addresses for a viewer who already has a session | apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#AlreadySignedIn | `pages-account-sign-up--already-signed-in` |
| Web `/drafts`, private inventory, empty, exact resume retry and viewer mismatch | apps/web/src/stories/community/authoring/own-drafts-route.stories.tsx#Inventory, apps/web/src/stories/community/authoring/own-drafts-route.stories.tsx#Empty, apps/web/src/stories/community/authoring/own-drafts-route.stories.tsx#ResumeRecovery, apps/web/src/stories/community/authoring/own-drafts-route.stories.tsx#ViewerMismatch | `pages-community-own-drafts--inventory`, `pages-community-own-drafts--empty`, `pages-community-own-drafts--resume-recovery`, `pages-community-own-drafts--viewer-mismatch` |
| Shared `/settings#shelf`, choose a default for opening books | apps/web/src/stories/account/preferences/settings-shelf-defaults.stories.tsx#BookOpening | `pages-account-settings-shelf-defaults--book-opening` |
| Shared `/settings#shelf`, Library type discovery and unsaved layout draft | apps/web/src/stories/account/preferences/settings-shelf-defaults.stories.tsx#TypeLayoutDraft | `pages-account-settings-shelf-defaults--type-layout-draft` |
| Web `/books/$id/read`, direct publication selection and resuming an exact member checkpoint | apps/web/src/stories/book/reader/installed-reader.stories.tsx#PublicationSelection, apps/web/src/stories/book/reader/installed-reader.stories.tsx#ContinueReading | `pages-book-installed-reader--publication-selection`, `pages-book-installed-reader--continue-reading` |
| Web `/knowledge/new`, Subject chooser and signed-out return with the exact Subject | apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#ChooseSubject, apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#SignedOutHandoff | `pages-knowledge-create-entry--choose-subject`, `pages-knowledge-create-entry--signed-out-handoff` |

### Event timelines

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/search_.events.tsx | Find a date, follow a participant or choose a story Work | member or guest | apps/web/src/stories/discover/search/events.stories.tsx#Calendar |
| apps/web/src/routes/search_.events.tsx | Change an approved local relation within its Context | member or guest | apps/web/src/stories/discover/search/events.stories.tsx#ResearchProblem |
| apps/web/src/routes/search_.events.tsx | Compare 1993 through 1995 inside a Collection | member or guest | apps/web/src/stories/discover/search/events.stories.tsx#Collection |

### Character, people and release searches

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/search_.characters.tsx | Reopen the Genji criteria after a platform refusal | anonymous | apps/web/src/stories/discover/search/character-search-entry.stories.tsx#Closed |
| apps/web/src/routes/search_.characters.tsx | Start in People mode with Mira and a Japanese-first language order | member or guest | apps/web/src/stories/discover/search/character-search-entry.stories.tsx#People |
| apps/web/src/routes/search_.releases.tsx | Open the Japanese criteria editor for the February–March 2024 search | member or guest | apps/web/src/stories/discover/search/release-criteria-input.stories.tsx#JapaneseReleaseCriteria |
| apps/web/src/routes/search_.releases.tsx | Find Harbour Lights and its collapsed group of related releases | member or guest | apps/web/src/stories/discover/search/release-criteria-input.stories.tsx#GroupedReleases |
| apps/web/src/routes/search_.releases.tsx | Expand Harbour Lights, distinguish the Windows reissue by date, open its Subject and return to the same query | member or guest | apps/web/src/stories/discover/search/release-criteria-input.stories.tsx#GroupedReleaseReturn |

The People example supplies an address. The Japanese example opens the editor with two standalone
releases. The grouped example uses one public game and three matching releases in the mounted
[release reader](../../src/search/release-search-query.ts). Back restores the query with the group
collapsed. This example covers the preview only, without child pagination or a live search index.

## Presentation editor

The private `/curate/presentation` route redirects guests to sign-in. Read access, publish advice and activation
advice are separate decisions. The opening examples enter through the signed-in route. A reader with
access can receive a successful response with no active profile. A concealed refusal returns 404 and
offers no reload. When a temporary failure leaves the loader without an admitted reader, the mounted
editor checks the current reader again. The visible wait occurs during this check.
Start at apps/web/src/stories/catalogue/presentation/curation-opening.stories.tsx#TemporaryFailure to try Reload.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/curate/presentation.tsx | Compare the published view with a draft and return to the editor | curator | apps/web/src/stories/catalogue/presentation/presentation-draft-preview.stories.tsx#PreviewAndReturn |
| apps/web/src/routes/curate/presentation.tsx | Start from an active profile with no blocks and draft locally with both commands denied | member with read access | apps/web/src/stories/catalogue/presentation/curation-advice.stories.tsx#ReadOnly |
| apps/web/src/routes/curate/presentation.tsx | Select a long route key by keyboard | curator | apps/web/src/stories/catalogue/presentation/presentation-view-editor.stories.tsx#LongKeysFocus |
| apps/web/src/routes/curate/presentation.tsx | Keep a draft when command advice is unavailable | member with read access | apps/web/src/stories/catalogue/presentation/curation-advice.stories.tsx#AdviceUnavailable |
| apps/web/src/routes/curate/presentation.tsx | Retain edits on failed reload | curator | apps/web/src/stories/catalogue/presentation/presentation-view-editor.stories.tsx#ReloadUnavailable |
| apps/web/src/routes/curate/presentation.tsx | Keep edits after a profile conflict | curator | apps/web/src/stories/catalogue/presentation/presentation-view-editor.stories.tsx#StaleProfile |
| apps/web/src/routes/curate/presentation.tsx | Retry activation after publication | curator | apps/web/src/stories/catalogue/presentation/curation-publication.stories.tsx#PartialActivation |
| apps/web/src/routes/curate/presentation.tsx | Enter through the private loader with no active profile | member with read access | apps/web/src/stories/catalogue/presentation/curation-opening.stories.tsx#MissingProfile |
| apps/web/src/routes/curate/presentation.tsx | Wait for the initial private read, then retry a temporary failure as the same reader | member with read access | apps/web/src/stories/catalogue/presentation/curation-opening.stories.tsx#RetryOpening |
| apps/web/src/routes/curate/presentation.tsx | Refuse the initial private read | member without read access | apps/web/src/stories/catalogue/presentation/curation-opening.stories.tsx#ReadRefused |

## Home

A ready feed with no rows, a feed still preparing and an unavailable catalogue section lead to different choices.
The [Home loader](../../src/features/pages/home-queries.ts) requests the fallback catalogue only when Discover is not ready.
Compare the [member’s Following feed](../../src/features/pages/home-feed-read.ts) with the separate [list of follows](library.md#following).
Start at apps/web/src/stories/feeds/home/home-feed.stories.tsx#EmptyGuest for the built-in Book catalogue.
In apps/web/src/stories/feeds/home/home-feed.stories.tsx#GuestFirstFailure the interruption lasts through
the automatic first-page retry. The catalogue remains available while the reader retries Discover.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/index.tsx | Browse a credited Work without Following | anonymous | apps/web/src/stories/feeds/home/home-feed.stories.tsx#SignedOut |
| apps/web/src/routes/index.tsx | Compare personal reading with guest recommendations | member or guest | apps/web/src/stories/feeds/home/home-feed.stories.tsx#SignedIn |
| apps/web/src/routes/index.tsx | Switch to Following and check that Discover cards leave the feed | member | apps/web/src/stories/feeds/home/home-feed.stories.tsx#Following |
| apps/web/src/routes/index.tsx | Keep the previous cards inert while switching streams, then return to personal reading | member | apps/web/src/stories/feeds/home/home-feed.stories.tsx#MemberStreamReturn |
| apps/web/src/routes/index.tsx | Use the Book catalogue from a ready empty feed and return | anonymous | apps/web/src/stories/feeds/home/home-feed.stories.tsx#EmptyGuestReturn |
| apps/web/src/routes/index.tsx | Reach the end with ready sources and no items | member | apps/web/src/stories/feeds/home/home-feed.stories.tsx#Empty |
| apps/web/src/routes/index.tsx | Read a long Work title | anonymous | apps/web/src/stories/feeds/home/home-feed.stories.tsx#LongTitle |
| apps/web/src/routes/index.tsx | Read long Home cards | member | apps/web/src/stories/feeds/items/content-cards.stories.tsx#LongKeyboard |
| apps/web/src/routes/index.tsx | Wait for the feed with catalogue sections unavailable | anonymous | apps/web/src/stories/feeds/home/home-feed.stories.tsx#WaitingCatalogue |
| apps/web/src/routes/index.tsx | Use Books when other catalogue sections fail | anonymous | apps/web/src/stories/feeds/home/home-feed.stories.tsx#MixedCatalogue |
| apps/web/src/routes/index.tsx | Distinguish sources still preparing | member | apps/web/src/stories/feeds/home/home-feed.stories.tsx#Preparing |
| apps/web/src/routes/index.tsx | Recognize unavailable sources | member | apps/web/src/stories/feeds/home/home-feed.stories.tsx#Unavailable |
| apps/web/src/routes/index.tsx | Retry a failed first feed request | anonymous | apps/web/src/stories/feeds/home/home-feed.stories.tsx#GuestFirstRetry |
| apps/web/src/routes/index.tsx | Respond to request failures and timeouts in the feed region | member | apps/web/src/stories/feeds/home/feed-recovery.stories.tsx#RecoveryJourney |
| apps/web/src/routes/index.tsx | Retry a failed continuation while keeping prior items | member | apps/web/src/stories/feeds/home/home-feed.stories.tsx#ContinuousInteraction |

## Search results

Search results live in the main page. The header opens a separate composer. The filter editor opens as a
sheet on a phone and inline on desktop. A blank query, a submitted query without matches and a failed read
each have their own recovery. The result window keeps the last three successful batches while reading continuously.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/search.tsx | Keep reading a regional archive with the last three successful batches in view | member or guest | apps/web/src/stories/discover/search/search-result-windows.stories.tsx#RegionalArchive, apps/web/src/stories/discover/search/search-result-windows.stories.tsx#WindowNavigation (interaction) |
| apps/web/src/routes/search.tsx | Start with a blank query | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#EmptyQuery |
| apps/web/src/routes/search.tsx | Start with a blank query and choose a recent scope in the header | member | apps/web/src/stories/discover/search/search-history-page.stories.tsx#ChangeScope |
| apps/web/src/routes/search.tsx | Review two recorded results and inspect search options | anonymous | apps/web/src/stories/discover/search/search-rating.stories.tsx#SignedOut |
| apps/web/src/routes/search.tsx | Review two recorded results | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#SignedIn |
| apps/web/src/routes/search.tsx | Narrow mixed results to accounts and restore all kinds | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#MixedCards |
| apps/web/src/routes/search.tsx | Keep the unrestricted query visible after zero hits | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#NoResults |
| apps/web/src/routes/search.tsx | Broaden an empty Book search to the family, still find no hits and restore the original recovery link | member | apps/web/src/stories/discover/search/search-rating.stories.tsx#MemberNoResults |
| apps/web/src/routes/search.tsx | Review a selected genre and stage a result kind in the filter editor | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#ResultFilters |
| apps/web/src/routes/search.tsx | Load available genres on demand | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#Facets |
| apps/web/src/routes/search.tsx | Recognize a preparing facet index in the refinement region | anonymous | apps/web/src/stories/discover/search/search-refinement.stories.tsx#Preparing |
| apps/web/src/routes/search.tsx | Exclude a same-name Book tag in Collection filters and clear it after the simulated choices change | anonymous | apps/web/src/stories/discover/search/search-refinement.stories.tsx#ExactCollectionTag |
| apps/web/src/routes/search.tsx | Keep usable asset hits and edit the grid while facet choices prepare | member or guest | apps/web/src/stories/discover/search/creative-assets.stories.tsx#SheetWhilePreparing |
| apps/web/src/routes/search.tsx | Work with model hits while options are unavailable | member or guest | apps/web/src/stories/discover/search/creative-assets.stories.tsx#ModelWithoutOptions |
| apps/web/src/routes/search.tsx | Wait for the result index | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#MixedPreparing |
| apps/web/src/routes/search.tsx | Retry after index preparation in the Search region | anonymous | apps/web/src/stories/discover/search/search-recovery.stories.tsx#IndexNotReady |
| apps/web/src/routes/search.tsx | Find retry after a result read fails | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#MixedUnavailable |
| apps/web/src/routes/search.tsx | Restart without an expired cursor and keep the query | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#RestartRequired |
| apps/web/src/routes/search.tsx | Compare Collection results with Global figures | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#CollectionMembershipWithGlobalRating |
| apps/web/src/routes/search.tsx | Correct an invalid Realm filter | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#MalformedResourceRemainsCorrectable |
| apps/web/src/routes/search.tsx | Open the original Collection when a result kind is incompatible and return to the same search | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#RealmRatingUnavailable |
| apps/web/src/routes/search.tsx | Keep an unsupported combination editable without losing the current window | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#CollectionOrderDraft |
| apps/web/src/routes/search.tsx | Read the complete filtered Collection in standard Realm order with Global card figures | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#CollectionRealmRating |
| apps/web/src/routes/search.tsx | Retry a temporary scoped result failure as the same member, open a hit and return | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#CollectionRetryAndReturn |
| apps/web/src/routes/search.tsx | Search from a Collection, choose the rating Realm and follow an injected continuation | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#CollectionFromReading |
| apps/web/src/routes/search.tsx | Keep an exclusion while adding a Collection and deliberately switching back to Global | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#CollectionFromEditor |
| apps/web/src/routes/search.tsx | Open standard Realm order without a discussion or Collection filter | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#RealmTopRated |
| apps/web/src/routes/search.tsx | Resume a saved Collection search and edit the same ranked criteria | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#SavedCollectionOrder |
| apps/web/src/routes/search.tsx | Choose how to check a shared Collection while signed out | anonymous | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#SharedCollectionVisit |
| apps/web/src/routes/search.tsx | Exclude an exact tag from the second page while full choices wait, then remove the absent ID after Next | anonymous | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#SharedBookTags |
| apps/web/src/routes/search.tsx | Stop on an unmarked outage, resume 120 steps with one opt-in, then open and return to the second namesake | anonymous | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#SharedCollectionContinuation |
| apps/web/src/routes/search.tsx | Choose a single check or continued checks for a large private Collection | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#PreparingCollection |
| apps/web/src/routes/search.tsx | Pause while hidden, cross a 100-result boundary and return to the second same-title Work | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#PreparedCollectionReturn |
| apps/web/src/routes/feeds_.$feedId.tsx | Stop checking an open saved search and distinguish an ordinary 503 or invalid delay | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#PreparingSavedCollection |
| apps/web/src/routes/search.tsx | Open the 21st and 42nd matches and return to the same rows | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#CollectionFullPage |
| apps/web/src/routes/search.tsx | Restart an injected continuation after changed evidence with the exact quantity, scope and population | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#CollectionChanged |
| apps/web/src/routes/search.tsx | Offer the original Collection on native refusal without retrying or changing the population | member | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#CollectionPlanRefused |

The [scoped sessions](../../src/stories/discover/search/search-scoped-session.stories.tsx)
use the routed Web reader and simulated Subject responses. In *Stories for a slower afternoon*,
Nao Mizuno’s *The Atlas of Quiet Harbours* leads globally. *Islands Written in Blue* leads
in *Readers Across Languages*. Card figures remain Global. The complete two-book order
and the 42 matches both fit on one page. Only the small protocol examples marked above and
under reader loss inject a short page with a continuation.

The separate [preparation](../../src/search/scoped-search-session.md#check-a-collection-in-progress)
fixture supplies 420 distinct Books in name order. Two different authors’ Works titled
*Harbour Journal 100* occupy positions 100 and 101. Pages come from the simulated
transport. They do not establish native capacity or release qualification. [The native contract](../../../../docs/capabilities/search/sources.md#search-within-one-collection)
owns complete selection, order, access and refusal. Custom questions are outside Search.

### Books and returning to results

The [request selector](../../src/search/search-request.ts) uses Subject search for a single Book-family type
predicate. The Glass Almanac example starts with four Works under `schema:Book`. Adding counts and tags
uses Discovery. In **Length & tags**, set minimums of 1,000,000 characters and 100 chapters. Require
**Stargazing** and exclude **Warfare**. Only Mira Vale’s Work qualifies. Remove Warfare to bring back
Glass Almanac of the Siege. Eric Lin’s namesake has no chapter count. His pocket edition has its own counts.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/search.tsx | Compare the two authors in the four title matches before refining | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#GlassAlmanac |
| apps/web/src/routes/search.tsx | Add an exclusion to the open form with two minimums and a required tag | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#LengthAndTags |
| apps/web/src/routes/search.tsx | Read the sole match and remove the Warfare exclusion independently | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#MatchingAlmanac |
| apps/web/src/routes/search.tsx | Enter from Books, refine, remove only Warfare and restore the surviving row and filters after Back | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#GlassAlmanacReturn |
| apps/web/src/routes/search.tsx | Compare the Work, its edition, an unknown count and an explicit zero in result rows | anonymous | apps/web/src/stories/discover/search/result-components.stories.tsx#GlassAlmanac |
| apps/web/src/routes/search.tsx | Compare the two Lantern Ferry authors and available search actions | anonymous | apps/web/src/stories/discover/search/book-criteria.stories.tsx#Namesakes |
| apps/web/src/routes/search.tsx | Remove an exclusion from an empty search and restore it with Back | member or guest | apps/web/src/stories/discover/search/book-criteria.stories.tsx#RemoveOne |
| apps/web/src/routes/search.tsx | Broaden a Book miss, open a matching edition and return twice | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#Empty |
| apps/web/src/routes/search.tsx | Reach a separate ISBN lookup after a Book miss | anonymous | apps/web/src/stories/discover/search/book-results.stories.tsx#IsbnEdition |
| apps/web/src/routes/search.tsx | Read a large Book list continuously | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#LargeBookList |
| apps/web/src/routes/search.tsx | Return to a title in a later batch of Book results | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#BookPageReturn |
| apps/web/src/routes/search.tsx | Reach same-year editions from Books and recover as results disappear | anonymous | apps/web/src/stories/discover/search/book-results.stories.tsx#EditionPageReturn |
| apps/web/src/routes/search.tsx | Restore a selected genre and the title after pointer navigation | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#ActiveFacet |
| apps/web/src/routes/search.tsx | Restore the title by keyboard | member | apps/web/src/stories/discover/search/search-rating.stories.tsx#MemberBookReturn |
| apps/web/src/routes/search.tsx | Distinguish a Work from its same-title edition | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#SameTitle |
| apps/web/src/routes/search.tsx | Restore the separate shelf controls after each return | member | apps/web/src/stories/discover/search/search-rating.stories.tsx#SameTitleShelves |
| apps/web/src/routes/search.tsx | Review a large Book search with a genre already selected | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#MemberCriteria |
| apps/web/src/routes/search.tsx | Inspect results already sorted by rating | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#TopRated |
| apps/web/src/routes/search.tsx | Stage rating order in a form that drops the old cursor | member or guest | apps/web/src/stories/discover/search/search-rating.stories.tsx#SortNavigation |
| apps/web/src/routes/search.tsx | Open a Series result, follow an ordered Work and return through both selected rows | member or guest | apps/web/src/stories/discover/search/book-results.stories.tsx#SeriesSearchReturn |

The Lantern Ferry fixture answers combined filters with an empty page. The member genre example starts
with an applied selection and stops before saving.

SeriesSearchReturn starts in Search. The guest opens The Tide Archive, follows its second volume
and returns through both the Series page and the filtered results.
For the return to the volume alone, see
apps/web/src/stories/subjects/literary-works/literary-reader.stories.tsx#VolumeReturn.
The member archive in apps/web/src/stories/zones/encyclopedia/the-siltglass-meridian/siltglass.stories.tsx#ArchiveCatalogueQueryJourney
opens its own Series view.

### Creative assets

Start at apps/web/src/stories/discover/search/creative-assets.stories.tsx#Browse on `/discover`.
The following guest visits continue through Search to an asset or version.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/search.tsx | Keep model criteria when the result index is unavailable and no hits can be shown | member or guest | apps/web/src/stories/discover/search/creative-assets.stories.tsx#ModelIndexUnavailable |
| apps/web/src/routes/search.tsx | Refine a lantern by format, licence and triangle limit, inspect version 1.2 and return to the result | member or guest | apps/web/src/stories/discover/search/creative-assets.stories.tsx#LanternVersion |
| apps/web/src/routes/search.tsx | Find a 4 × 2 sheet of 32 px tiles and remove dimensions while keeping PNG | member or guest | apps/web/src/stories/discover/search/creative-assets.stories.tsx#PackedSheet |

## Access changes

[Suspension revokes the previous credential](../../../../docs/areas/accounts.capabilities.md#authentication).
The relevant question is how the page retires private content and offers recovery when access is lost.
The Search session challenge in apps/web/src/stories/discover/search/search-recovery.stories.tsx#SessionExpired
and the editor admission change in apps/web/src/stories/catalogue/presentation/presentation-draft-preview.stories.tsx#AdmissionReplacementPreservesDraft
cover related transitions. Neither fixture revokes a suspended account’s credential.

Home, Search and Curate show the mounted session becoming signed out. Search starts with the
complete private Collection result on page one. The signed-out reader sends the same scoped
request and receives a simulated 404. The private names, rows and result tools disappear.
The reader can edit the entered criteria or sign in with the original search as the return address.

The two continuation stories inject Next only to distinguish a 401 credential challenge from
a 403 denial. PageStory has no suspended visitor. Account revocation belongs to the contract above.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/index.tsx | Retire personal feed content on suspension | member losing access | apps/web/src/stories/feeds/home/home-feed.stories.tsx#PersonalFeedRetired |
| apps/web/src/routes/search.tsx | Ignore a late page-three response after the member checking a large Collection signs out | member losing access | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#PreparedCollectionSessionEnded |
| apps/web/src/routes/search.tsx | Retire the complete private Collection on sign-out and retain the exact search for recovery | member losing access | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#PrivateCollectionSessionEnded |
| apps/web/src/routes/search.tsx | Retire private results on credential loss during an injected continuation and keep the exact sign-in return | member losing access | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#CollectionCredentialRevoked |
| apps/web/src/routes/search.tsx | Retire ranked results on denial during an injected continuation and retain the entered criteria | member losing access | apps/web/src/stories/discover/search/search-scoped-session.stories.tsx#CollectionReaderLoss |
| apps/web/src/routes/curate/presentation.tsx | Close the private editor on suspension | curator losing access | apps/web/src/stories/catalogue/presentation/curation-opening.stories.tsx#SessionEnded |
