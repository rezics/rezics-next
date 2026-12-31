# Collections, saved items and sharing in Storybook

Start in [Favorites with a public Collection](https://storybook.rezics.dev/?path=/story/pages-collection-exact-member-share--saved-collection).
Compare [the same reader after the author makes it private](https://storybook.rezics.dev/?path=/story/pages-collection-exact-member-share--saved-collection-now-private).
Use either toolbar width throughout. This [coverage map](README.md) locates examples in source. It does not certify a published build.

## Fic in Lists

Start from [the reading visit](../../src/library/fic/README.md). The final four discovery examples
exercise the shared region without a page shell. The other examples use the real page routes.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/collections/index.tsx | Reopen the exact version and record progress | Member | apps/web/src/stories/lists/fic.stories.tsx#Today |
| apps/web/src/routes/collections/index.tsx | Start a personal entry or ask a group | Member | apps/web/src/stories/lists/fic.stories.tsx#FirstVisit |
| apps/web/src/routes/collections/index.tsx | Keep a record in this browser and take a file away | Guest | apps/web/src/stories/lists/fic.stories.tsx#InThisBrowser |
| apps/web/src/routes/collections/index.tsx | Return to a later version or compare an exported diary with all 27 entries. Two covered entries skip comparison. | Member | apps/web/src/stories/lists/fic.stories.tsx#ReadingAcrossPages |
| apps/web/src/routes/collections/index.tsx | Find the same private cue in two readings after a full page and reopen the right dated note | Member | apps/web/src/stories/lists/fic.stories.tsx#RepeatedReadingNotes |
| apps/web/src/routes/collections/index.tsx | Find a paused serial at position 27 and exclude matching notes on stopped and covered versions | Member | apps/web/src/stories/lists/fic.stories.tsx#PausedSerial |
| apps/web/src/routes/collections/index.tsx | Resume the same filtered search after 500 entries and reach the sole match on page 27 | Member | apps/web/src/stories/lists/fic.stories.tsx#PausedSerialAfterContinuation |
| apps/web/src/routes/collections/index.tsx | See how many readings a version can hold, correct a full history and keep updating an open reading | Member | apps/web/src/stories/lists/fic.stories.tsx#ReadingLimit |
| apps/web/src/routes/collections/index.tsx | Recover the receipt after an uncertain save | Member | apps/web/src/stories/lists/fic.stories.tsx#SaveInterrupted |
| apps/web/src/routes/collections/index.tsx | Keep a draft when the current revision changed | Member | apps/web/src/stories/lists/fic.stories.tsx#ChangedInAnotherTab |
| apps/web/src/routes/collections/index.tsx | Read personal notes after a group becomes unavailable | Member | apps/web/src/stories/lists/fic.stories.tsx#AfterLeaving |
| apps/web/src/routes/collections/index.tsx | Inspect a transferred link before keeping it | Member | apps/web/src/stories/lists/fic.stories.tsx#FromConnect |
| apps/web/src/routes/collections/index.tsx | Choose between two recommendations for one version | Member | apps/web/src/stories/lists/fic.stories.tsx#TwoGroups |
| apps/web/src/routes/collections/index.tsx | Keep the other recommendation after access changes | Member | apps/web/src/stories/lists/fic.stories.tsx#OneGroupLeft |
| apps/web/src/routes/collections/index.tsx | Check a version outside the first page of matches | Member | apps/web/src/stories/lists/fic.stories.tsx#OlderTranslation |
| apps/web/src/routes/collections/index.tsx | Consider a new recommendation while the wording stays covered | Member | apps/web/src/stories/lists/fic-community.stories.tsx#FirstVisit |
| apps/web/src/routes/collections/index.tsx | Keep the premise covered at chapter seven | Member | apps/web/src/stories/lists/fic-community.stories.tsx#WaitingForChapterEight |
| apps/web/src/routes/collections/index.tsx | Reveal the recommendation and later comment separately | Member | apps/web/src/stories/lists/fic-community.stories.tsx#ReadyToRead |
| apps/web/src/routes/collections/index.tsx | Review a request for one protected Realm | Member | apps/web/src/stories/lists/fic-community.stories.tsx#AskTheGroup |
| apps/web/src/routes/collections/index.tsx | Find a discussion after an empty group page | Member | apps/web/src/stories/lists/fic-community.stories.tsx#EarlierRequests |
| apps/web/src/routes/collections/index.tsx | Answer a particular reader with a recommendation | Member | apps/web/src/stories/lists/fic-community.stories.tsx#RecommendToAReader |
| apps/web/src/routes/collections/index.tsx | Correct or withdraw a recommendation | Author | apps/web/src/stories/lists/fic-community.stories.tsx#CorrectionAndWithdrawal |
| apps/web/src/routes/collections/index.tsx | Recover after a revision changes before disclosure | Member | apps/web/src/stories/lists/fic-community.stories.tsx#EditedDuringReveal |
| apps/web/src/routes/collections/index.tsx | Lose access before opening the recommendation | Member | apps/web/src/stories/lists/fic-community.stories.tsx#LostAccess |
| apps/web/src/routes/collections/index.tsx | Create a private destination before placing a reference | Member | apps/web/src/stories/lists/fic-community.stories.tsx#NoPrivateLists |
| apps/web/src/routes/collections/index.tsx | Recheck the recommendation before saving a reference | Member | apps/web/src/stories/lists/fic-community.stories.tsx#LostGroupDuringListReview |
| apps/web/src/routes/collections/index.tsx | Reject a destination whose audience changed | Member | apps/web/src/stories/lists/fic-community.stories.tsx#ListPublishedDuringSave |
| apps/web/src/routes/collections/index.tsx | Repeat only the reviewed placement after a lost response | Member | apps/web/src/stories/lists/fic-community.stories.tsx#ListReceiptInterrupted |
| apps/web/src/routes/threads/$id.tsx | Find a recommendation in its own conversation | Member | apps/web/src/stories/lists/fic-community.stories.tsx#InTheThread |
| apps/web/src/routes/moderation/cases.$id.tsx | Inspect the exact reported revision | Moderator | apps/web/src/stories/lists/fic-community.stories.tsx#InspectReport |
| apps/web/src/routes/collections/index.tsx | Find entries by a linked work | Member | apps/web/src/stories/lists/fic-discovery.stories.tsx#FromWork |
| apps/web/src/routes/collections/index.tsx | Distinguish an exact character from a similar name | Member | apps/web/src/stories/lists/fic-discovery.stories.tsx#FromCharacter |
| apps/web/src/routes/collections/index.tsx | Filter known and uncertain matches | Member | apps/web/src/stories/lists/fic-discovery.stories.tsx#Search |
| apps/web/src/routes/collections/index.tsx | Review a count before copying | Member | apps/web/src/stories/lists/fic-discovery.stories.tsx#Year |
| apps/web/src/routes/collections/index.tsx | Resume an interrupted year | Member | apps/web/src/stories/lists/fic-discovery.stories.tsx#InterruptedYear |
| apps/web/src/routes/collections/index.tsx | Continue a year after 500 entries | Member | apps/web/src/stories/lists/fic-discovery.stories.tsx#LongYear |

## Public directory

The [directory](../../src/routes/collections/index.tsx) uses the [public Search request](../../src/search/public-collection-directory/request.ts)
even when the visitor has signed in. One result is one Collection. A book in its preview can appear in another result too.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/collections/index.tsx | Browse a populated directory | Guest | apps/web/src/stories/discover/directories/collection-directory.stories.tsx#Many |
| apps/web/src/routes/collections/index.tsx | Retry a continuation, cross an empty page and find the final Collection | Guest | apps/web/src/stories/discover/directories/collection-directory.stories.tsx#Continuation |
| apps/web/src/routes/collections/index.tsx | Change the order while keeping the curator and Subject filters | Guest | apps/web/src/stories/library/collections/collection-discovery-filters.stories.tsx#RetainAndChange |
| apps/web/src/routes/collections/index.tsx | Find Stories for a slower afternoon | Member | apps/web/src/stories/discover/directories/collection-directory.stories.tsx#Directory |
| apps/web/src/routes/collections/index.tsx | Open a book preview, then return to the same occurrence | Member | apps/web/src/stories/discover/directories/collection-directory.stories.tsx#PreviewReturn |
| apps/web/src/routes/collections/index.tsx | Search for two same-title Collections and return to the right preview | Member | apps/web/src/stories/discover/directories/collection-directory.stories.tsx#SearchReturn |

## Revisit someone else’s Collection

To start before the save, open [Mira’s reading list](https://storybook.rezics.dev/?path=/story/pages-collection-exact-member-share--save-public-collection).
Choose **More actions → Save link**, then **Favorites** in the account menu. Avery already saved another
list with the same title. **Last saved in this tab** identifies Mira’s list even if the other one moves to the top.
**Private** describes the save. Both lists start public.

The paired visits above start with an existing save of **Books I come back to** and a private reminder.
Open the title to read the whole list. A separate shared link points to the second placement of **The Little Prince**.

`ReturnToSavedCollection` opens that link before and after the author withdraws access. Back returns to Favorites in
the same visit. The reader can still edit the reminder or open the book they saved separately.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/favorites.tsx | Saved title opens the parent Collection, alongside a separate save of the book | Signed-in non-curator | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#SavedCollection |
| apps/web/src/routes/favorites.tsx | Unavailable source keeps the private note and loses its title and link | Signed-in non-curator | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#SavedCollectionNowPrivate |
| apps/web/src/routes/favorites.tsx | Open the parent, return with focus, read the shared placement, lose access and recover the same save | Signed-in non-curator | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#ReturnToSavedCollection |
| apps/web/src/routes/collections/$id.tsx | Choose Save link on another reader’s public list | Signed-in non-curator | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#SavePublicCollection |
| apps/web/src/routes/favorites.tsx | Save from the menu, find and reopen the exact list beside a namesake, then return after withdrawal | Signed-in non-curator | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#SaveAndFindCollection |
| apps/web/src/routes/favorites.tsx | Browse mixed saves including a Collection owned by this account | Signed-in curator | apps/web/src/stories/library/reading-activity/saved-links.stories.tsx#SavedItems |
| apps/web/src/routes/favorites.tsx | Make an unavailable public save private and keep its note | Owner of the save | apps/web/src/stories/community/favorites/private-favorites.stories.tsx#HideUnavailableLink |

The [Favorites contract](../../../../services/kernel/src/content/private-favorites.md) keeps the reader’s
note private even when they share a link. The new save and the change in order use one simulated account visit.

## Public Library activity

Compare [record visibility](../../src/library/records.md#record-visibility) across two visits.
In `ManageFavorites` the owner’s save of **Books I come back to** is private. `SharedLinks` omits
that save even though the Collection itself is public.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/records.tsx | Review save audiences and check the link to the Collection | Owner of the saves | apps/web/src/stories/library/reading-activity/saved-links.stories.tsx#ManageFavorites |
| apps/web/src/routes/library/records.tsx | Read shared Favorites without private notes or audience controls | Guest | apps/web/src/stories/library/reading-activity/saved-links.stories.tsx#SharedLinks |
| apps/web/src/routes/library/records.tsx | Check the localized `@mira` link on Tracked entries and confirm the Following link keeps Mira’s account | Signed-in visitor | apps/web/src/stories/library/reading-activity/records.stories.tsx#PublicProfile |
| apps/web/src/routes/library/records.tsx | From Mira’s profile, open Rowan’s public Following list, make the follow private and revisit the empty list | Signed-in follower | apps/web/src/stories/account/profile/public-profile.stories.tsx#FollowAsVisitor |

`PublicProfile` checks the link without opening it. Use `SignedIn` for the [profile overview](accounts.md#profile-by-handle).
In `FollowReadback`, Rowan’s Collections switch is off, so **View as a visitor** is absent.

[`WithdrawnCollections` and `WithdrawnCollectionsAsMember`](accounts.md#profile-views) start from an old
profile link after the owner hides the listing. Both return to the overview without the cursor.
In the [native withdrawal case](../../tests/native/README.md#18c-public-profile-collection-withdrawal),
the guest opens the list before the owner hides it, then uses Back, revisits the old cursor and opens
the still-public Collection directly.
[Persisted Back](../../tests/native/README.md#persisted-back-observation) requires separate browser evidence.

## Share a particular occurrence

The [point read](../../src/library/collections/reader/collection-public-reading/guide-start-query.ts) always omits credentials.
Even a signed-in recipient can see only the currently disclosed placement and curator note.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/collections/$id.tsx | Copy the second placement from the grid and open its address | Guest | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#ShareFromCollection |
| apps/web/src/routes/collections/$id.tsx | Find the same occurrence in context after a reorder | Guest | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#FindExactOccurrenceInCollection |
| apps/web/src/routes/collections/$id_.members.$memberId.tsx | Open the shared item and return from its book to that placement | Guest | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#ReadExactOccurrence |
| apps/web/src/routes/collections/$id_.members.$memberId.tsx | Missing placement reveals no Collection details | Guest | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#MissingOccurrence |
| apps/web/src/routes/collections/$id_.members.$memberId.tsx | Restricted Collection gives the same missing result | Signed-in recipient | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#RestrictedCollection |
| apps/web/src/routes/collections/$id_.members.$memberId.tsx | Return after the author removes one placement | Guest | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#WithdrawnAfterVisit |
| apps/web/src/routes/collections/$id_.members.$memberId.tsx | Return after the author withdraws the whole Collection | Guest | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#PrivateAfterVisit |
| apps/web/src/routes/collections/$id_.members.$memberId.tsx | Lose access to the surrounding list while away | Signed-in recipient | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#PrivateContextAfterVisit |

## Collection detail

`PrivateSessionExpires` opens the owner menu on a private list. The owner can edit and inspect
follower counts. The owner view has no Follow button. When the session read returns signed out,
the same address shows Page not found and the open menu closes.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/collections/$id.tsx | Read the public list and inspect its cover | Guest | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor |
| apps/web/src/routes/collections/$id.tsx | Filter a mixed list by game and return to the same grid position | Guest | apps/web/src/stories/lists/collections/collection-showcase.stories.tsx#GameReturn |
| apps/web/src/routes/collections/$id.tsx | See an empty public list | Guest | apps/web/src/stories/lists/collections/collection-showcase.stories.tsx#Empty |
| apps/web/src/routes/collections/$id.tsx | Open an unlisted address with no visible members | Guest | apps/web/src/stories/lists/collections/library-collection.stories.tsx#UnlistedVisitor |
| apps/web/src/routes/collections/$id.tsx | Continue past an empty window and return to the first window | Guest | apps/web/src/stories/lists/collections/collection-showcase.stories.tsx#BrowseSparseWindow |
| apps/web/src/routes/collections/$id.tsx | Retry and recover the second page | Guest | apps/web/src/stories/lists/collections/collection-showcase.stories.tsx#RetryLaterPage |
| apps/web/src/routes/collections/$id.tsx | Find Retry after the initial Collection read fails | Guest | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Error |
| apps/web/src/routes/collections/$id.tsx | Open a concealed private list | Guest | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateNotFound |
| apps/web/src/routes/collections/$id.tsx | Concealed address offers Search in the access pattern | Guest | apps/web/src/stories/library/collections/library-collection-access.stories.tsx#Concealed |
| apps/web/src/routes/collections/$id.tsx | Public ItemList export and clipboard failure | Guest | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicItemListExport |
| apps/web/src/routes/collections/$id.tsx | Withhold public export on an incomplete list | Guest | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicItemListExportIncomplete |
| apps/web/src/routes/collections/$id.tsx | Read without editing or follower management | Signed-in non-curator | apps/web/src/stories/lists/collections/library-collection.stories.tsx#AnotherReader |
| apps/web/src/routes/collections/$id.tsx | Follow privately from the reading region | Signed-in non-curator | apps/web/src/stories/library/collections/library-collection-patterns.stories.tsx#FollowingEnabled |
| apps/web/src/routes/collections/$id.tsx | Keep reading while bulk status controls are unavailable | Signed-in reader | apps/web/src/stories/lists/collections/collection-comparison.stories.tsx#UnavailableActionsDisclosure |
| apps/web/src/routes/collections/$id.tsx | Remove personal reading facts on reader change in the member region | Replacement reader | apps/web/src/stories/lists/collections/collection-viewer.stories.tsx#ReaderReplacement |
| apps/web/src/routes/collections/$id.tsx | Lose access to a private Collection and its tools after session expiry | Signed-out former viewer | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateSessionExpires |
| apps/web/src/routes/collections/$id.tsx | Open a public list with owner actions | Curator | apps/web/src/stories/lists/collections/collection-showcase.stories.tsx#Owner |
| apps/web/src/routes/collections/$id.tsx | Read a private list and check its visibility | Curator | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateCurator |
| apps/web/src/routes/collections/$id.tsx | Start with no members | Curator | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Empty |
| apps/web/src/routes/collections/$id.tsx | Read one page | Curator | apps/web/src/stories/lists/collections/library-collection.stories.tsx#OnePage |
| apps/web/src/routes/collections/$id.tsx | Find the continuation of a longer list | Curator | apps/web/src/stories/lists/collections/library-collection.stories.tsx#ManyPages |
| apps/web/src/routes/collections/$id.tsx | Distinguish repeated placements by their notes | Curator | apps/web/src/stories/lists/collections/library-collection.stories.tsx#NotesAndDuplicates |
| apps/web/src/routes/collections/$id.tsx | Read long notes and continue through sparse pages | Curator | apps/web/src/stories/lists/collections/library-collection.stories.tsx#LongNotesSparseContinuation |
| apps/web/src/routes/collections/$id.tsx | Restart after a stale cursor | Curator | apps/web/src/stories/lists/collections/library-collection.stories.tsx#RestartAfterEpochChange |
| apps/web/src/routes/collections/$id.tsx | Wait for members while the title remains readable | Signed-in reader | apps/web/src/stories/lists/collections/library-collection.stories.tsx#MembersPreparing |
| apps/web/src/routes/collections/$id.tsx | Retry and see that members remain unavailable | Signed-in reader | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Unavailable |
| apps/web/src/routes/collections/$id.tsx | Edit Collection details | Curator | apps/web/src/stories/library/collections/collection-editor.stories.tsx#OwnerEdit |
| apps/web/src/routes/collections/$id.tsx | Move an occurrence and reopen the saved order | Curator | apps/web/src/stories/library/collections/collection-editor.stories.tsx#Reordering |
| apps/web/src/routes/collections/$id.tsx | Select repeated titles beside an unavailable work | Curator | apps/web/src/stories/library/collections/collection-editor.stories.tsx#Selection |

## Filter and reopen results

Open `UnsupportedFilter` to try the correction by hand. The [simulated members reader](../../src/kernel/fake/collection-filters.ts)
returns `422 unsupported_query` for this combination of Book filters. The response does not identify a field.
In this example, remove **author** to keep the keywords and word count on the first page of the same Collection.
`UnsupportedFilterRecovery` makes that choice with Enter.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/collections/$id.tsx | Inspect the filter panel before choosing criteria | Guest, pattern | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#Reference |
| apps/web/src/routes/collections/$id.tsx | Review a selected concept | Guest, pattern | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#ConceptSelected |
| apps/web/src/routes/collections/$id.tsx | Review an applied word range | Guest, pattern | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#WordRangeApplied |
| apps/web/src/routes/collections/$id.tsx | Remove the range while keeping the concept in the URL | Guest | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#ActualCombined |
| apps/web/src/routes/collections/$id.tsx | Distinguish no matches from an empty Collection | Guest, pattern | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#NoMatches |
| apps/web/src/routes/collections/$id.tsx | Keep the selected concept while results prepare | Guest, pattern | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#Preparing |
| apps/web/src/routes/collections/$id.tsx | Clear a failed filter while retaining the type | Guest, pattern | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#FilterSourceUnavailable |
| apps/web/src/routes/collections/$id.tsx | Review the unsupported combination before editing | Guest | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#UnsupportedFilter |
| apps/web/src/routes/collections/$id.tsx | Recover from an unsupported filter | Guest | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#UnsupportedFilterRecovery |
| apps/web/src/routes/collections/$id.tsx | Public saved query has no results | Guest | apps/web/src/stories/lists/collections/library-saved-query-results.stories.tsx#Empty |
| apps/web/src/routes/collections/$id.tsx | Wait for a public saved query | Guest | apps/web/src/stories/lists/collections/library-saved-query-results.stories.tsx#Preparing |
| apps/web/src/routes/collections/$id.tsx | Public query results are unavailable | Guest | apps/web/src/stories/lists/collections/library-saved-query-results.stories.tsx#Unavailable |
| apps/web/src/routes/collections/$id.tsx | Conceal a private query | Guest | apps/web/src/stories/lists/collections/library-saved-query-results.stories.tsx#Denied |
| apps/web/src/routes/collections/$id.tsx | Leave a rule draft and return to the same results page | Query owner | apps/web/src/stories/lists/collections/library-saved-query-results.stories.tsx#OwnerReady |
| apps/web/src/routes/collections/$id.tsx | Read results without permission to edit the rule | Query owner | apps/web/src/stories/lists/collections/library-saved-query-results.stories.tsx#OwnerWithoutRuleGrant |
| apps/web/src/routes/library/collections.tsx | Open an exact post from Liked and return with focus | Library owner | apps/web/src/stories/library/collections/library-collections.stories.tsx#ReturnToLikedPost |
| apps/web/src/routes/collections/$id.tsx | Recognize an empty Everything list | Guest pattern, display only | apps/web/src/stories/lists/collections/dynamic-collection-page-recovery.stories.tsx#FirstEverythingEmpty |
| apps/web/src/routes/collections/$id.tsx | Recognize an empty state list | Guest pattern, display only | apps/web/src/stories/lists/collections/dynamic-collection-page-recovery.stories.tsx#FirstStateEmpty |
| apps/web/src/routes/collections/$id.tsx | Recognize an empty Liked list | Guest pattern, display only | apps/web/src/stories/lists/collections/dynamic-collection-page-recovery.stories.tsx#FirstLikedEmpty |

Find Everything and Liked on the [owner’s shelf](library.md#library-overview).
The [older dynamic fixture](../../src/kernel/fake/dynamic-collections.ts) returns private Everything, state
and Liked data to signed-out previews. Those aliases cannot establish guest access or an owner’s session.
Use [built-in visibility rules](../../../../docs/capabilities/library/collections.md) when choosing a reader.

## Create a Collection

Find the first create link in [Library Collections](library.md#library-collections).
Start with [a private reading list](https://storybook.rezics.dev/?path=/story/pages-library-collections--create-private-draft).
Before entry, a permission failure offers Retry only if the check was inconclusive. Neither entry state
offers a form. After a [definite refusal](https://storybook.rezics.dev/?path=/story/pages-library-collections--create-refused)
the draft remains editable in the original visit. If delivery is uncertain, only the original request can be
retried. Switching readers clears the form and feedback.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/collections.tsx | Return to the selected row after searching by title | Collection owner | apps/web/src/stories/library/collections/library-collections.stories.tsx#LaterTitleMatch |
| apps/web/src/routes/collections/new.tsx | Start with an empty title | Signed-in member | apps/web/src/stories/library/collections/library-collections.stories.tsx#NewCollection |
| apps/web/src/routes/collections/new.tsx | Return focus to the invalid title | Signed-in member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateInvalid |
| apps/web/src/routes/collections/new.tsx | Keep title and description after choosing to stay | Signed-in member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateDraftDeparture |
| apps/web/src/routes/collections/new.tsx | Submit a short public title and reach the recorded destination | Signed-in member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid |
| apps/web/src/routes/collections/new.tsx | Prevent a second submit while creation is pending | Signed-in member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreatePending |
| apps/web/src/routes/collections/new.tsx | Review departure when delivery is uncertain | Signed-in member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateFailed |
| apps/web/src/routes/collections/new.tsx | Review a long title and description before submission | Signed-in member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreatePrivateDraft |
| apps/web/src/routes/collections/new.tsx | Review the retained private draft after a definite refusal | Signed-in member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateRefused |
| apps/web/src/routes/collections/new.tsx | Start blank on the same page and block submission of the previous draft | Replacement member | apps/web/src/stories/library/collections/library-collections.stories.tsx#ReplaceDraftReader |
| apps/web/src/routes/collections/new.tsx | Show a closed page when creation is denied | Signed-in member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateDenied |
| apps/web/src/routes/collections/new.tsx | Offer retry when creation permission cannot be checked | Signed-in member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateUnavailable |

[CreateValid’s fixture](../../src/kernel/fake/collection-page-stories.ts) returns a fixed ID. The destination
uses a recorded title. It cannot demonstrate readback of the submitted title.

## Redirects and gated sources

- [New Collection](../../src/routes/collections/new.tsx) redirects a guest to sign in with a return address.
  [Suspension](../../../../services/kernel/src/access/accounts-contract.md) invalidates the previous session
  and blocks sign-in. Test loss of access in a mounted visit. There is no ordinary suspended editor.
- The [owner’s built-in Favorites address](../../src/library/collections/reader/collection-load.ts) redirects to `/favorites`.
  Another reader can browse disclosed public records separately.
- [Zone sources](../../../../docs/products/scope.md#public-systems) require platform grants. The editor owns the
  mounting decision. In the simulated visit, one public Collection supplies every book in Field Notes.
  After removal the Zone still opens with no results. A guest with the original Collection address can
  still read the list under its own permissions. The Zone does not redirect to it.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/my/zones/$id/edit.tsx | Choose a Reading list in Sources | Zone editor, pattern | apps/web/src/stories/zones/owner-workspace/zones-configuration.stories.tsx#Configuration |
| apps/web/src/routes/my/zones/$id/edit.tsx | Handle unavailable source choices | Zone editor, pattern | apps/web/src/stories/zones/owner-workspace/zones-configuration.stories.tsx#SourceUnavailable |
| apps/web/src/routes/my/zones/$id/edit.tsx | Identify the Collection already included in a public Zone | Authorized editor | apps/web/src/stories/zones/settings/configured-sites.stories.tsx#MountedCollection |
| apps/web/src/routes/my/zones/$id/edit.tsx | Remove a mount and reopen the independently public original | Authorized editor and guest | apps/web/src/stories/zones/settings/configured-sites.stories.tsx#RemoveCollectionMount |

## Saved Shelf, private Knowledge, Reading Insights and device authorization

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Shared `/settings#shelf`, recover a Shelf layout save and read the stored version | apps/web/src/stories/account/preferences/settings-shelf-defaults.stories.tsx#SaveLayoutReadback | `pages-account-settings-shelf-defaults--save-layout-readback` |
| Web `/knowledge/new`, privately create a notebook and document and read its exact head, or withhold commands without the grants | apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#SignedInCreate, apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#CreateNotGranted | `pages-knowledge-create-entry--signed-in-create`, `pages-knowledge-create-entry--create-not-granted` |
| Web `/library/insights`, open a genuine empty year, retry the private overview and withhold it after refusal | apps/web/src/stories/library/activity/statistics/reading-insights-route.stories.tsx#OpenEmptyYear, apps/web/src/stories/library/activity/statistics/reading-insights-route.stories.tsx#RetryRead, apps/web/src/stories/library/activity/statistics/reading-insights-route.stories.tsx#DeniedReader | `pages-library-reading-insights-route--open-empty-year`, `pages-library-reading-insights-route--retry-read`, `pages-library-reading-insights-route--denied-reader` |
| Auth `/device`, signed-out return, explicit approval, missing platform grant and recovery from a stale review | apps/auth/src/stories/account/security/device-authorization.stories.tsx#SignedOut, apps/auth/src/stories/account/security/device-authorization.stories.tsx#GrantedApproval, apps/auth/src/stories/account/security/device-authorization.stories.tsx#MissingGrant, apps/auth/src/stories/account/security/device-authorization.stories.tsx#StaleReviewRecovery | `pages-account-device-authorization--signed-out`, `pages-account-device-authorization--granted-approval`, `pages-account-device-authorization--missing-grant`, `pages-account-device-authorization--stale-review-recovery` |
| Shared `/settings#account`, recover the initial session read and recheck the session after an unconfirmed sign-out POST | apps/web/src/stories/account/settings/installed-settings-recovery.stories.tsx#RetryInitialSession, apps/web/src/stories/account/settings/installed-settings-recovery.stories.tsx#ReviewSessionAfterSignOutPost | `pages-account-settings-installed-recovery--retry-initial-session`, `pages-account-settings-installed-recovery--review-session-after-sign-out-post` |

These stories use synthetic account responses.

The [Knowledge Notebook Directory story](https://storybook.rezics.dev/?path=/story/pages-knowledge-notebook-directory--open-notebook-and-retry)
starts a synthetic owner at the installed Web `/knowledge` route. Open the owned notebook at
`/knowledge/notebooks/$notebookId`, then choose **Retry this page** after the initial outline read fails.
The recovered outline links to the exact document in that notebook.
Use `apps/web/src/stories/content/knowledge/knowledge-notebook-directory.stories.tsx#OpenNotebookAndRetry`.

The Settings stories use the installed session guard and recovery control. The sign-out story captures
the native form submission in the iframe. The full redirect requires a product browser check.
