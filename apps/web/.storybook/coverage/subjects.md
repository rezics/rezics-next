# Subjects and sources in Storybook

Check overview, individual sources, alternate views and relations. [Coverage map](README.md)

Each Story column applies at 390 and 1280 px. Links identify fixtures and interactions in source.
A pattern demonstrates only its own controls.

## Video works and placements

Start on the work or on a gallery entry. Storybook supplies the source list and playback grant.
On Video Work and Video Transcript, open Chapters before playing the
[Harbour Lights trailer](../media/video/play/harbour-lights/master.m3u8). Compare the four
thumbnails with the frames at 00:00, 00:12, 00:30 and 00:48. Open Transcript, select 00:36
and switch back to Chapters. The beacon scene should stay selected. Try English, Simplified
Chinese and Traditional Chinese. Storybook serves the silent cut and captions. Check the matching published gallery images.
[Recreate the cut](../../../../fixtures/storybook/README.md#harbour-lights).

The separate gallery quality example loads three AVC renditions and stereo AAC from
[Apple’s Bip Bop example](https://developer.apple.com/streaming/examples/). Its
[playlist](../media/video/play/storybook/master.m3u8) needs network access to play.
The [poster](https://storybook-media.rezics.com/art/observatory.jpg) comes from the
[observatory fixture](https://storybook-media.rezics.com/art/gallery-observatory.webp).

On Video Work, change theater mode and toggle the description. Play, scroll past the picture and follow a reviews link.
Return with the miniplayer.
Check the same route with automatic minimization disabled. For automatic system picture in picture use
a standalone HTTPS canvas with browser permission. Use Stream Failure to exercise recovery without a provider. The game story checks that expansion keeps the selected frame.

| Decision | Viewer | Story |
| --- | --- | --- |
| Give the work two cited viewing destinations. Mark only the studio link official. | contributor | apps/web/src/stories/catalogue/changes-and-corrections/catalogue-create.stories.tsx#CitedWatchLinks (interaction) |
| Open episode 10 directly, browse nearby episodes and expand the list alongside the discussion. | anonymous | apps/web/src/stories/subjects/screen-works/anime-showcase.stories.tsx#DirectEpisode |
| Use Back from episode 18, switch from 16–20 to 21–22 and return from the finale. | anonymous | apps/web/src/stories/subjects/screen-works/anime-showcase.stories.tsx#PublicEpisodeReturn (interaction) |
| Retry a failed episode read and move past a range without visible entries. | anonymous | apps/web/src/stories/subjects/screen-works/anime-showcase.stories.tsx#RecoverLaterEpisode (interaction) |
| Return from episode 21, open episode 18 and go Back after reader preparation. | member | apps/web/src/stories/subjects/screen-works/anime-showcase.stories.tsx#MemberEpisodeBack (interaction) |
| Inspect the last two episodes and return to the season. | member | apps/web/src/stories/subjects/screen-works/anime-showcase.stories.tsx#Episode |
| Select episode 22 by keyboard, close the list and return to its visible 21–22 range and row. | anonymous | apps/web/src/stories/subjects/screen-works/anime-showcase.stories.tsx#ChooseNearbyEpisode (interaction) |
| Seek to a chapter, switch to Transcript and select the next episode in the same panel. | anonymous | apps/web/src/stories/subjects/screen-works/anime-showcase.stories.tsx#EpisodeWithVideo |
| Start the trailer. Toggle settings twice, widen the picture and return from browser and device fullscreen. | member | apps/web/src/stories/subjects/games/game-showcase.stories.tsx#VideoWork |
| Expand the description. Open Chapters and Transcript above recommendations. Follow 00:37 from a Post and 00:12 from its reply. Write a comment with a time link, reply and change the order. | member | apps/web/src/stories/subjects/games/game-showcase.stories.tsx#VideoTranscript |
| Browse chapters before Play. Keep the paused cut, search and position while switching tabs. Close to the opener. | member | apps/web/src/stories/subjects/games/game-showcase.stories.tsx#WatchPanelNavigation (interaction) |
| Retry the gallery while other suggestions remain usable. Continue to the second gallery window. | member | apps/web/src/stories/subjects/games/game-showcase.stories.tsx#VideoRecommendationRetry |
| Read the comments before choosing to sign in. | anonymous | apps/web/src/stories/subjects/games/game-showcase.stories.tsx#VideoGuest |
| Read The keeper’s first shift without a playable source. | member | apps/web/src/stories/subjects/games/game-showcase.stories.tsx#VideoWithoutDelivery |
| Move from the first screenshot to the trailer with the keyboard. Select YouTube and expand the same frame. | member | apps/web/src/stories/subjects/games/game-showcase.stories.tsx#GalleryNavigation (interaction) |
| Open the selected trailer on its own page and go back. Keep the trailer selected and restore focus to its title. | member | apps/web/src/stories/subjects/games/game-showcase.stories.tsx#ReturnToTrailer (interaction) |
| Select the Fieldnotes walkthrough on Overview and check its address without embedding it. | member | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#OverviewVideo (interaction) |
| Follow the same walkthrough from Gallery and check the credit. | anonymous | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#GalleryVideoSelection |
| Change quality, seek by chapter, search the fullscreen transcript in another language and save two frames from the gallery. | anonymous | apps/web/src/stories/catalogue/presentation/subject-gallery.stories.tsx#MultipleSources |
| Send a local timed comment, change speed and seek back to it. Only this example enables on-screen timed comments. | anonymous | apps/web/src/stories/catalogue/presentation/video-danmaku.stories.tsx#Danmaku |
| Preview a captions filter, close the source picker and reopen it with all options intact. | anonymous | apps/web/src/stories/catalogue/presentation/subject-gallery.stories.tsx#PreviewSourceFilters (interaction) |
| Choose an external option after a simulated stream failure. | anonymous | apps/web/src/stories/catalogue/presentation/subject-gallery.stories.tsx#StreamFailure |
| See that a withdrawn source no longer opens. | anonymous | apps/web/src/stories/catalogue/presentation/subject-gallery.stories.tsx#RemovedBeforeOpening |
| Check the new statement before opening a replacement link. | anonymous | apps/web/src/stories/catalogue/presentation/subject-gallery.stories.tsx#ReplacedWatchStatement |
| Inspect the checked link at eight seconds. The destination can continue beyond the excerpt. | anonymous | apps/web/src/stories/catalogue/presentation/subject-gallery.stories.tsx#TimedWatchLink |

## Audio playback

Play or download to request CC0 [birdsong](https://freesound.org/people/myrinvp/sounds/423711/)
or [waves](https://freesound.org/people/3bagbrew/sounds/59564/) from Freesound. The open music
fixture repeats both recordings across a page boundary. A changed preview must pass the same
byte count and digest checks as a published recording. Verify any replacement against its source
before updating [the metadata](../../src/stories/support/audio-samples.ts).

| Decision | Viewer | Story |
| --- | --- | --- |
| Play the first recording, loop a selection and skip to the second recording. | member | apps/web/src/music/open-music.stories.tsx#Listening |
| Play an online sample or select a local file for Low Water. | anonymous | apps/web/src/stories/subjects/music/music-showcase.stories.tsx#Recording |
| Pick the third track and check that only that occurrence of Low Water is current. | anonymous | apps/web/src/stories/subjects/music/music-showcase.stories.tsx#Playlist |

## Creative assets and software

| Decision | Viewer | Story |
| --- | --- | --- |
| Choose 3D models. Limit glTF results to 35,000 triangles and CC-BY-4.0. Follow the matching lantern version in apps/web/src/stories/discover/search/creative-assets.stories.tsx#LanternVersion. | anonymous | apps/web/src/stories/discover/search/creative-assets.stories.tsx#Browse |
| Compare North Quay lantern 1.2 with 1.1. Distinguish the GLB file record from the published glTF location. | signed in | apps/web/src/stories/subjects/games/game-showcase.stories.tsx#ReusableLantern |
| Check the sprite sheet’s 4 × 2 grid and 32 px cells before applying local PNG details to the draft. | contributor | apps/web/src/stories/catalogue/changes-and-corrections/catalogue-create.stories.tsx#AssetFileDetails |
| Pick the Linux build from same-name ZIP files in one Fieldnotes release. Check the selected file’s requirements. | anonymous | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#BuildChoices |
| Compare two GLBs against a 35,000 triangle budget. | anonymous | apps/web/src/stories/discover/search/creative-assets.stories.tsx#InspectModel |
| Identify the 32 px grid among two moth sheets. | anonymous | apps/web/src/stories/discover/search/creative-assets.stories.tsx#InspectSheet |
| Limit triangles when the format choices are unavailable. | anonymous | apps/web/src/stories/discover/search/creative-assets.stories.tsx#ModelWithoutOptions |
| Choose a sprite grid while the format choices are loading. | anonymous | apps/web/src/stories/discover/search/creative-assets.stories.tsx#SheetWhilePreparing |
| Distinguish Winter Notes releases with the same name by version and date. | anonymous | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#WinterNotesHistory |
| Add the first summary to Paper Clock and return to its entry. | member | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#FirstSummary |

## Ratings and classification

Follow [Ratings and reviews](https://storybook.rezics.com/?path=/docs/journeys-ratings--docs) for the
question and community paths. [Tags and catalogue](https://storybook.rezics.com/?path=/docs/journeys-catalogue--docs)
pairs the reading view with the assessment form.

| Decision | Viewer | Story |
| --- | --- | --- |
| Decide whether to answer the one optional question on Overview. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#NarrationRating |
| Open Advanced ratings in Reviews and browse questions across communities. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#AdvancedRatings |
| Tell two Pacing questions from the same community apart by meaning. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#SimilarRatingQuestions |
| Find Voice 10000 by title without choosing a community. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#ManyRatingQuestions |
| Continue past a page with no visible questions. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#SparseRatingQuestions |
| Inspect a question and its scale before signing in. | guest | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#GuestRatingQuestion |
| Recognize a community by its name and introduction. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#RatingCommunities |
| Find Northlight Reading Club 10000 beyond the first page. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#ManyRatingGroups |
| Compare one community with Global and open the distribution in its own row. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#CommunityDistribution |
| Rate how distinct the narrators sound on a 0–4 scale. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#AnswerNarration |
| Compare the saved 3/4 with the unchanged overall 8.5/10. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#SavedNarration |
| In Filters, choose the writing style question when the overall question has the same label. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#ReviewQuestions |
| Switch the question source without leaving Filters, then return to the toolbar. | member | apps/web/src/stories/community/reviews/rating-citations.stories.tsx#ChangeQuestionSource |
| Distinguish the current question’s scale from a cited value whose original scale is unknown. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#CitedWritingStyle |
| Check what “Time loop” means without leaving a tag assessment in progress. | signed in | apps/web/src/stories/subjects/work-profiles/work-tag-reading.stories.tsx#AssessTags |
| Reconsider an earlier vote and its independent flag for a particular meaning of “Time loop”. | signed in | apps/web/src/stories/subjects/work-profiles/work-tag-reading.stories.tsx#TimeLoopVote |
| Use the source attached to Navigator when drafting a new keyword. | member | apps/web/src/stories/catalogue/characters/character-classification-family.stories.tsx#NavigatorDraft |
| Check which public keywords remain after proposing Cartographer. | member | apps/web/src/stories/catalogue/characters/character-classification-family.stories.tsx#CompareKeywords |

## Subject Sources visit

The Upstream updates patterns supply illustrative reports and commands to the Global Subject Sources region.
The [Imports acceptance inventory](../../../../docs/areas/imports.capabilities.md#on-demand-contribution-acceptance)
links the installed Web and native checks.

See [Realm readings](#realm-readings) for the starting choices.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug_.sources.tsx | Inspect the edition’s ISBN fact and return focus to its reference. | anonymous | apps/web/src/stories/subjects/sources/catalogue-sources.stories.tsx#EditionEvidence |
| apps/web/src/routes/subjects/$id_.$slug_.sources.tsx | Follow the book’s synopsis to its reference and inspect the way back. | anonymous | apps/web/src/stories/subjects/sources/catalogue-sources.stories.tsx#ReadSynopsis |
| apps/web/src/routes/subjects/$id_.$slug_.sources.tsx | Distinguish two works by author, check the selected citation and return to the same Works row. | member | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#KeyboardReturnInteraction |
| apps/web/src/routes/subjects/$id_.$slug_.sources.tsx | Follow Sources from the selected novel and recover from an interrupted read. | anonymous | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#SourcesInterrupted |
| apps/web/src/routes/subjects/$id_.$slug_.sources.tsx | Review recent upstream reports. | reader, pattern | apps/web/src/stories/subjects/sources/upstream-updates.stories.tsx#RecentReports |
| apps/web/src/routes/subjects/$id_.$slug_.sources.tsx | Open the report form. | contributor, pattern | apps/web/src/stories/subjects/sources/upstream-updates.stories.tsx#ContributorFormOpen |
| apps/web/src/routes/subjects/$id_.$slug_.sources.tsx | Find retry when the reports cannot be read. | reader, pattern | apps/web/src/stories/subjects/sources/upstream-updates.stories.tsx#UnavailableRead |
| apps/web/src/routes/subjects/$id_.$slug_.sources.tsx | Retry the read, correct the URL and date, then recover an uncertain submission. | contributor, pattern | apps/web/src/stories/subjects/sources/upstream-updates.stories.tsx#RecoverSubmission |

## One paperback link after a merge

Open the same paperback address with and without `?slot=save`. In this simulated merge the two editions
share a title. The paperback has ISBN 9784991000034. The digital edition has ISBN 9784991000126.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Read the Japanese digital edition at the surviving address. Check the format, ISBN and Work link. | anonymous | apps/web/src/stories/subjects/library-and-rating/shared-edition.stories.tsx#MergedReading |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Stop after sign-in. Choose whether to open the current item without a save request or go to the Library. | member | apps/web/src/stories/subjects/library-and-rating/shared-edition.stories.tsx#MergedReview |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Start before the merge. Select Add to library and follow the simulated sign-in link to the stopped review. | anonymous → member | apps/web/src/stories/subjects/library-and-rating/shared-edition.stories.tsx#Merged |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Try the same return after withdrawal. There is no replacement to inspect. | anonymous → member | apps/web/src/stories/subjects/library-and-rating/shared-edition.stories.tsx#Withdrawn |
| apps/web/src/routes/subjects/$id_.$slug.tsx | When the ID is unchanged, recheck the confirmed paperback after a lost reply without writing twice. | anonymous → member | apps/web/src/stories/subjects/library-and-rating/shared-edition.stories.tsx#RecoverAfterSignIn |

## Subject by ID and slug

In Saved addresses, use the `visitor` control to switch between Signed Out and Signed In.
The reading group link keeps the return position for that visitor’s Works shelf.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Identify The Little Prince even with a placeholder cover. | anonymous | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedOut |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Read the same book with personal controls. | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedIn |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Choose a private collection from the open menu. | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#CollectionMenuOpen |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Compare the cover credit in the viewer with the page credit. | anonymous | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#CoverViewerOpen |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Read with the spoiler concealed. | anonymous | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#HeroSignedOutSpoilersHidden |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Reveal the concealed passage. | anonymous | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#HeroSignedOutSpoilersShown |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Read with the spoiler concealed alongside member actions. | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#HeroSignedInSpoilersHidden |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Reveal the passage as a member. | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#HeroSignedInSpoilersShown |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Expand the long synopsis and inspect five creator credits. | member | apps/web/src/stories/book/works/letters-from-the-city-beyond-the-last-tide.stories.tsx#ExpandLongSynopsis |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Read the work when a specific contribution is refused. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#PermissionLimited |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Identify the application and version from its current software release. | member | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#CurrentRelease |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Compare release files, recover the second page and handle a withdrawal on refresh. | member | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#FileRefresh |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Open book Details with access denied to the entire Editions section. Read the other facts and find Related works. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#RestrictedEditions |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Choose between retrying the first scoped overview, the site-wide reading and the original Works shelf. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#OpeningFailure |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Recover the failed opening and follow the chosen passage to its citation in Night Readers. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#RecoverSources |

The signed-out overview patterns isolate review sections on an identifiable book. Compare
apps/web/src/stories/subjects/subject-page/reading-overview.stories.tsx#BookRich,
apps/web/src/stories/subjects/subject-page/reading-overview.stories.tsx#BookSparse and
apps/web/src/stories/subjects/subject-page/reading-overview.stories.tsx#BookSectionFailure.
For a long fallback passage use apps/web/src/stories/subjects/subject-page/subject.stories.tsx#LongFallbackDescription.
A sparse record still has an identity. A missing ID has no overview.

### Realm readings

Start in [Realm Works](realms.md#realm-by-address) or open the novel by ID and slug. Follow Sources from that reading.

| Decision | Viewer | Story |
| --- | --- | --- |
| Check the east club’s selected synopsis and citation. | anonymous | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#SelectedNovel |
| Compare the west club’s inherited reading of the same novel. | anonymous | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#Inherited |
| Decide where to go when access changes on the way to Sources. | anonymous | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#AccessLostAtSources |
| Identify the selected Realm and find the Global reading. | member | apps/web/src/stories/subjects/subject-page/subject-context.stories.tsx#SelectedRealm |
| Inspect Global rating and review links on fallback. | member | apps/web/src/stories/subjects/subject-page/subject-context.stories.tsx#GlobalFallback |

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Distinguish a namesake edition from its parent by the Work link and Realm. | anonymous | apps/web/src/stories/subjects/editions/edition-work.stories.tsx#SameTitle |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Follow an edition to its work and back through the scoped Editions list. | member | apps/web/src/stories/book/works/the-atlas-of-borrowed-days.stories.tsx#EditionReturnInteraction |

## Named Subject view

The compact frame links back to the title. Its thumbnail does not open the overview cover viewer.
An unsupported view can return to Overview. An empty Gallery still opens its own view.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Use Details and Editions from the work. Details has its own destination outside the inline tabs. | member | apps/web/src/stories/book/works/the-atlas-of-borrowed-days.stories.tsx#TabNavigationInteraction |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Inspect both account links back to Details and dismiss the prompt. | anonymous | apps/web/src/stories/subjects/library-and-rating/subject-library-view.stories.tsx#DetailsSignedOut |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Use Library controls directly from Details. | member | apps/web/src/stories/subjects/library-and-rating/subject-library-view.stories.tsx#DetailsSignedIn |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Keep the selected Realm on the sign-in return to Credits. | anonymous | apps/web/src/stories/subjects/library-and-rating/subject-library-view.stories.tsx#RealmCredits |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Identify the sole edition that shares its work’s title. | anonymous | apps/web/src/stories/subjects/editions/edition-work.stories.tsx#SameTitleEditions |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Continue from twelve editions to fifteen in the selected Realm. | anonymous | apps/web/src/stories/subjects/editions/edition-work.stories.tsx#EditionsOverTwelve |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Continue the author list without advancing the illustrator list. | anonymous | apps/web/src/stories/subjects/editions/edition-work.stories.tsx#IndependentRoles |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Retry a failed Editions section and read independent reviews. | member | apps/web/src/stories/book/works/the-atlas-of-borrowed-days.stories.tsx#SectionRetryInteraction |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Leave Paper Clock’s empty Gallery. | anonymous | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#EmptyGalleryReturn |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Identify an empty Reviews view. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#EmptyReviews |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Identify an empty search within existing reviews. | member | apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx#NoReviewMatches |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Find Rin Park and Alex Liu in application Credits. | member | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#Credits |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Check the same application’s release Credits for Lin Wu. | member | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#ReleaseCredits |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | From release history, inspect the ZIP and return to the exact second-page row. | anonymous | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#ReleaseFileReturn |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Return to changed release history after that row is withdrawn. | anonymous | apps/web/src/stories/subjects/software/software-showcase.stories.tsx#WithdrawnHistoryRow |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Open a reading group’s old Editions bookmark after a rename. Find the illustrated anniversary edition on the second page. | anonymous | apps/web/src/stories/book/works/edition-bookmark.stories.tsx#RenamedWork |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Choose between retrying that bookmark and starting again when the first read fails. | member | apps/web/src/stories/book/works/edition-bookmark.stories.tsx#Interrupted |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Retry, check ISBN 9784991000133 in the same reading group and return to the focused edition under the new title. | member | apps/web/src/stories/book/works/edition-bookmark.stories.tsx#RetryAndReturn |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Start again after the failed read. Reach the group’s first Editions page without a missing-row warning or a previous page. | anonymous | apps/web/src/stories/book/works/edition-bookmark.stories.tsx#StartAgain |

The isolated router in apps/web/src/stories/subjects/subject-page/subject-view-error.stories.tsx#DependencyUnavailable
uses an Editions address. Try again keeps the rejected cursor. Start again drops that cursor and retains the Realm,
node and fragment. Its loader always fails. The routed bookmark above fails once and can recover.

## Relations by ID and slug

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Open the sign-in choice with a return to Relations. | anonymous | apps/web/src/stories/subjects/library-and-rating/subject-library-view.stories.tsx#RelationsSignedOut |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Inspect Works and parts on the book. | member | apps/web/src/stories/book/works/the-atlas-of-borrowed-days.stories.tsx#Relations |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Continue Side stories to Letters from the lighthouse. | anonymous | apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#Continued |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Reach the end after duplicate and withheld rows. | anonymous | apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#Exhausted |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Distinguish an unavailable parent Work in the selected Realm from a missing edition. | anonymous | apps/web/src/stories/subjects/editions/edition-work.stories.tsx#SourceUnavailable |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Restart the changed directory after an expired continuation. | member | apps/web/src/stories/book/works/atlas-author-related.stories.tsx#ChangedDirectory |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Find More relations with the same property and next cursor on an empty Global window for Author of. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#SparseBibliography |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Distinguish a failed continuation from an empty window. Find Start again for this property. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#FailedBibliography |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Restart the failed read. Fetch the current first window for the same author and property without the old cursor. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#RestartBooks |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Browse the long list of related records under Nao Mizuno’s Author of heading. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#AuthorBooks |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Continue the sparse window and open River notebooks · Volume 48 from the end of the list. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#ContinueBooks |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Recognize a whole-page failure after a Relations bookmark resolves to the new book title. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#InterruptedRelations |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Retry at the inherited error boundary and reach the selected Side stories with the original fragment. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#RetryRelations |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Keep the selected inverse Side stories stream and fragment through an obsolete Relations slug. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#RenamedRelations |

The isolated `RelationsView` examples
apps/web/src/stories/subjects/relationships/subject-relations-reading-states.stories.tsx#Empty and
apps/web/src/stories/subjects/relationships/subject-relations-reading-states.stories.tsx#Unavailable
supply `property: null`. The routed reader needs an explicit property here. Without one it takes
the configured stream path. Neither example establishes a routed failure.

Compare a cast credit in apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#CitedCredit
with apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#EvidenceWithdrawn.
These patterns exercise regions. A route failure uses the inherited error page.

## Redirects and missing IDs

Short addresses resolve identity or fail before a page renders. The Subject resolver uses the requested Realm.
The Relations resolver starts with the global identity and forwards the query and fragment.
A [publisher link](../../save-to-rezics.md#reader-experience) can resolve a merge before a review names an ID.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id.tsx | Open an unknown ID from a public link. | anonymous | apps/web/src/stories/subjects/subject-page/missing-subject.stories.tsx#SignedOut |
| apps/web/src/routes/subjects/$id.tsx | Open an unknown ID while signed in. | member | apps/web/src/stories/subjects/subject-page/missing-subject.stories.tsx#SignedIn |
| apps/web/src/routes/subjects/$id.tsx | Choose View current item. The original ID opens the digital edition with its existing Read status. | member | apps/web/src/stories/subjects/library-and-rating/shared-edition.stories.tsx#MergedReview |
| apps/web/src/routes/subjects/$id.tsx | Resolve the short book address in Night Readers with its selected passage and Works return position. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#ShortReading |
| apps/web/src/routes/subjects/$id.tsx | Follow the verified novelist’s Subject ID to @haruka and identify the matching catalogue person. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#VerifiedPerson |
| apps/web/src/routes/subjects/$id_.relations.tsx | Keep the selected inverse Side stories stream and fragment from a short Relations address. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#ShortRelations |
| apps/web/src/routes/subjects/$id_.relations.tsx | Follow a short link with the Author of property directly to Nao Mizuno’s bibliography. | anonymous, member | apps/web/src/stories/subjects/subject-page/subject-addresses.stories.tsx#AuthorBooks |

## Access limits

The page fixtures supply signed-in and signed-out readers. A refused contribution and an empty set of
admitted operations do not establish a suspended session. Record a separate case when a specific restriction
changes the available action and the fixture can reproduce that response. There is no confirmed API
dependency for these gaps.
