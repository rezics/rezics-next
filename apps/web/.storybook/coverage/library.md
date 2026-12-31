# Library and progress in Storybook

Check private copies, loans, follows, import, progress and undo. [Coverage map](README.md)

## Drive and storage

These visits use the [website workspace](../../src/drive/README.md) with a simulated account and Drive transport.
Use the [service contract](../../../../services/kernel/src/content/files/README.md) for authorization, persistence
and byte-integrity evidence.

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/drive.tsx | Browse a project, a save or a package, then continue to the second page | owner | apps/web/src/stories/library/private-data/drive.stories.tsx#Browse |
| apps/web/src/routes/drive.tsx | Select a range and change pages without carrying hidden targets into a batch | owner | apps/web/src/stories/library/private-data/drive.stories.tsx#MultiSelect |
| apps/web/src/routes/drive.tsx | Return from a long file name on page two without losing the selected row | owner | apps/web/src/stories/library/private-data/drive.stories.tsx#ReturnToSecondPage |
| apps/web/src/routes/drive.tsx | Compare quota use, file sizes, platform coverage and contributions, then inspect a category warning | owner | apps/web/src/stories/library/private-data/drive.stories.tsx#Storage |
| apps/web/src/routes/drive.tsx | Review account and default limits or charging rules before applying a change | administrator | apps/web/src/stories/library/private-data/drive.stories.tsx#AdminPolicy |
| apps/web/src/routes/drive.tsx | Check a visible game's remaining media allowance and return to the member's account without admin tools | member | apps/web/src/stories/library/private-data/drive.stories.tsx#SubjectAllowance |
| apps/web/src/routes/drive.tsx | Adjust the game's media allowance, compare it with the type default and restore that default | administrator | apps/web/src/stories/library/private-data/drive.stories.tsx#SubjectPolicy |
| apps/web/src/routes/drive.tsx | Open an ineligible subject and verify that its media limits cannot be edited | administrator | apps/web/src/stories/library/private-data/drive.stories.tsx#SubjectIneligible |
| apps/web/src/routes/drive.tsx | Choose the exact version to share or submit for review | owner | apps/web/src/stories/library/private-data/drive.stories.tsx#Versions |
| apps/web/src/routes/drive.tsx | Locate the project trash and start its first upload | owner | apps/web/src/stories/library/private-data/drive.stories.tsx#EmptyProject |
| apps/web/src/routes/drive.tsx | Inspect progress and expiry before reselecting a file | uploader | apps/web/src/stories/library/private-data/drive.stories.tsx#Resume |
| apps/web/src/routes/drive.tsx | Check the sender and storage impact before confirming a transfer | recipient | apps/web/src/stories/library/private-data/drive.stories.tsx#Transfer |
| apps/web/src/routes/drive.tsx | Check the digest and release terms before deciding | reviewer | apps/web/src/stories/library/private-data/drive.stories.tsx#ReleaseReview |
| apps/web/src/routes/files.$linkId.tsx | Inspect an approved anonymous download without entering the private workspace | guest | apps/web/src/stories/library/private-data/drive.stories.tsx#PublicRelease |
| apps/web/src/routes/drive.tsx | Browse without upload or organize actions | read-only member | apps/web/src/stories/library/private-data/drive.stories.tsx#ReadOnly |
| apps/web/src/routes/drive.tsx | Visit directly before access is granted | signed-in member | apps/web/src/stories/library/private-data/drive.stories.tsx#Unavailable |
| apps/web/src/routes/drive.tsx | Recover from an interrupted listing | owner | apps/web/src/stories/library/private-data/drive.stories.tsx#Retry |

## My ratings

| Decision | Viewer | Story |
| --- | --- | --- |
| Edit the final-chapter answer on Kokoro. Two other questions share its title, including one on a different scale. | member | apps/web/src/stories/library/reading-activity/own-votes.stories.tsx#SimilarQuestions |
| Inspect those answers when editing is unavailable. | read-only member | apps/web/src/stories/library/reading-activity/own-votes.stories.tsx#ReadOnlyMatchingAnswers |
| Reconsider clearing a private rating after a public zero replaces it. | member | apps/web/src/stories/library/reading-activity/own-votes.stories.tsx#ClearAfterVisibilityChange |

## Private journal

| Decision | Viewer | Story |
| --- | --- | --- |
| Recover a saved correction when the journal fails to reload. | member | apps/web/src/stories/library/private-data/private-diary.stories.tsx#AcceptedWithoutReadback |
| Compare a retained draft with a correction made on another device. | member | apps/web/src/stories/library/private-data/private-diary.stories.tsx#ConflictingRevision |

## Private entry

The [session guard](../../src/session/guard.ts) sends signed-out visitors to sign-in before loading the shelf,
Collections, Copies, Following, a progress detail, an operation or a VNDB review. An uncertain session stops that
load. Progress overview can offer sign-in in place. Published log detail has a public reader.

On private pages a member reads their own records. Curation alone grants no access. [Suspension](../../../../docs/areas/accounts.capabilities.md)
invalidates the previous credential and blocks sign-in. A member who still has a session can separately lose
permission to read a list or perform an action. The tables distinguish those decisions and identify supplied
region examples. Use the same story at both viewport sizes. These source references do not certify production
authorization or browser behavior.

## Library Collections

[My collections](../../src/library/collections/directory/mine-collections-page.tsx) offers Library when the shelf is admitted.
Without shelf access the destination is Search subjects. The member in ListRefused has shelf access.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/collections.tsx | Browse personal reading lists | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections |
| apps/web/src/routes/library/collections.tsx | Find the link to create the first Collection | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#NoCollections |
| apps/web/src/routes/library/collections.tsx | Read long titles in the Collection menu | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#LongCollectionTitles |
| apps/web/src/routes/library/collections.tsx | List unavailable | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#Unavailable |
| apps/web/src/routes/library/collections.tsx | List read failed with an alert | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#Error |
| apps/web/src/routes/library/collections.tsx | Retry the list while the pins remain available | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#HealthyPinsCollectionsRecovery |
| apps/web/src/routes/library/collections.tsx | Sign-in link retains the layout and cursor in the page region | signed out | apps/web/src/stories/library/collections/library-collections.stories.tsx#SignedOutNextStep |
| apps/web/src/routes/library/collections.tsx | Lose access to a visible Collection list and find the link back to Library | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#ListRefused |
| apps/web/src/routes/library/collections.tsx | No pins | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsNoPins |
| apps/web/src/routes/library/collections.tsx | Three pins | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsThreePins |
| apps/web/src/routes/library/collections.tsx | Nine pins | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsNinePins |
| apps/web/src/routes/library/collections.tsx | Unavailable pin target | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsUnavailablePin |
| apps/web/src/routes/library/collections.tsx | Pins unavailable | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinsUnavailable |
| apps/web/src/routes/library/collections.tsx | Pin and unpin | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinAndUnpin |
| apps/web/src/routes/library/collections.tsx | Change pin order | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#MovePinnedCollection |
| apps/web/src/routes/library/collections.tsx | Pin revision conflict | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinConflict |
| apps/web/src/routes/library/collections.tsx | Pin list at capacity | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinAtCapacity |

## Copies

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/copies.tsx | Browse holdings | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#ManyCopies |
| apps/web/src/routes/library/copies.tsx | No copies yet | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#None |
| apps/web/src/routes/library/copies.tsx | Twelve copies with individual notes | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#LongContent |
| apps/web/src/routes/library/copies.tsx | Edit refused on a single copy while the list remains readable | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#DeniedDetail |
| apps/web/src/routes/library/copies.tsx | Lose access to the entire inventory, including previously visible notes and actions | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#InventoryRefused |
| apps/web/src/routes/library/copies.tsx | Inventory read fails with 503 | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#Unavailable |
| apps/web/src/routes/library/copies.tsx | Inventory read fails with 500 | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#Error |

## Exact Copy and Loan details

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Web `/library/copies/$id`, open a selected holding as its owner or conceal it from a different member | apps/web/src/stories/library/copies/library-copies.stories.tsx#ExactCopyOwner, apps/web/src/stories/library/copies/library-copies.stories.tsx#ExactCopyConcealed | `pages-library-copies--exact-copy-owner`, `pages-library-copies--exact-copy-concealed` |
| Web `/library/loans/$id`, open the addressed overdue or undated loan or conceal it from a different member | apps/web/src/stories/library/copies/library-loans.stories.tsx#ExactLoanOverdue, apps/web/src/stories/library/copies/library-loans.stories.tsx#ExactLoanUndated, apps/web/src/stories/library/copies/library-loans.stories.tsx#ExactLoanConcealed | `pages-library-loans--exact-loan-overdue`, `pages-library-loans--exact-loan-undated`, `pages-library-loans--exact-loan-concealed` |

These synthetic fixtures mount the installed routes and their existing point-read adapters. Index publication,
desktop and phone interaction acceptance remain pending.

## Following

The [browser route](../../src/routes/library/following.tsx) leaves the first read to the [list](../../src/library/mine-following-page.tsx).
Unavailable (503) and Error (500) keep the retry control in the list. FirstListRecovery retries the initial
unfiltered read. SameCursorRetry starts with a successful read.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/following.tsx | Browse different target types | member | apps/web/src/stories/library/following/library-following.stories.tsx#SignedIn |
| apps/web/src/routes/library/following.tsx | Nothing followed yet | member | apps/web/src/stories/library/following/library-following.stories.tsx#Empty |
| apps/web/src/routes/library/following.tsx | Twenty items | member | apps/web/src/stories/library/following/library-following.stories.tsx#LongContent |
| apps/web/src/routes/library/following.tsx | Recover inline when the first list request fails | member | apps/web/src/stories/library/following/library-following.stories.tsx#FirstListRecovery |
| apps/web/src/routes/library/following.tsx | Retry the same Collection filter and cursor after an interruption | member | apps/web/src/stories/library/following/library-following.stories.tsx#SameCursorRetry |
| apps/web/src/routes/library/following.tsx | Only the selected target’s inspection is denied | member | apps/web/src/stories/library/following/library-following.stories.tsx#InspectionDenied |
| apps/web/src/routes/library/following.tsx | Reopen a changed target after losing and regaining list access | member | apps/web/src/stories/library/following/library-following.stories.tsx#ReturnReadmission |
| apps/web/src/routes/library/following.tsx | Unavailable target | member | apps/web/src/stories/library/following/library-following.stories.tsx#HiddenTarget |
| apps/web/src/routes/library/following.tsx | Unfollow a target that can no longer be opened | member | apps/web/src/stories/library/following/library-following.stories.tsx#RemoveUnavailableTarget |
| apps/web/src/routes/library/following.tsx | Unfollow fails | member | apps/web/src/stories/library/following/library-following.stories.tsx#UnfollowFailure |
| apps/web/src/routes/library/following.tsx | Open Kokoro from its row | member | apps/web/src/stories/library/following/library-following.stories.tsx#ListRowBehavior |
| apps/web/src/routes/library/following.tsx | Open the unfollow sheet on phone or menu on desktop | member | apps/web/src/stories/library/following/library-following.stories.tsx#UnfollowMenu |

## Games and visual novels

| Route | Decision | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/index.tsx | Compare minute and percent records on the game shelf and find the visual novel shortcut. | member | apps/web/src/stories/library/shelf/game-playlog.stories.tsx#Games |
| apps/web/src/routes/library/visual-novels.tsx | Resume the same game session from the visual novel shelf. | member | apps/web/src/stories/library/shelf/game-playlog.stories.tsx#VisualNovels |
| apps/web/src/routes/library/visual-novels.tsx | Advance past an empty window of games to the matching work and return to the first window. | member | apps/web/src/stories/library/shelf/game-playlog.stories.tsx#SparseVisualNovels |
| apps/web/src/routes/library/progress.index.tsx | Choose minutes with a separate percentage, then switch to percent alone. | member | apps/web/src/stories/library/shelf/game-playlog.stories.tsx#GameMeasures |

## VNDB import

CatalogueReview and LargeLibrary open retained reviews through the route. ImportDeadline, ResumeRemaining
and DifferentMember use the same retained address and synthetic HTTP responses. The [Kernel lookup](../../../../services/kernel/src/library/list-import-vndb.ts)
scopes the upload to its owner. OtherViewer opens the import region signed out without an upload address.
The illustrative XML download belongs to the regional examples.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/import-vndb.tsx | Match a row in a retained review from its upload address | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#CatalogueReview |
| apps/web/src/routes/library/import-vndb.tsx | Review a later page of a large retained import | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#LargeLibrary |
| apps/web/src/routes/library/import-vndb.tsx | Choose an XML export in the import region | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#Upload |
| apps/web/src/routes/library/import-vndb.tsx | Inspect preview rows in the review region | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#Review |
| apps/web/src/routes/library/import-vndb.tsx | Review the score independently of Library status | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#ScoreReview |
| apps/web/src/routes/library/import-vndb.tsx | Inspect a changed source row and a score without an exact match | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#ChangedReimport |
| apps/web/src/routes/library/import-vndb.tsx | Retry a replacement choice after a 503 | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#RefusedReplacementReview |
| apps/web/src/routes/library/import-vndb.tsx | Retry an unacknowledged apply, then distinguish saved status from an unavailable score | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#Results |
| apps/web/src/routes/library/import-vndb.tsx | Refresh the current Library view and retire an old inspection | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#LibraryReturn |
| apps/web/src/routes/library/import-vndb.tsx | Signed-out message in the import region without an upload | signed out | apps/web/src/stories/library/imports/vndb-import.stories.tsx#OtherViewer |
| apps/web/src/routes/library/import-vndb.tsx | Open the same address as another member and get a fresh upload form after a 404 | different member | apps/web/src/stories/library/imports/vndb-import.stories.tsx#DifferentMember |
| apps/web/src/routes/library/import-vndb.tsx | Choose whether to resume or review two changes after the server deadline leaves one saved | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#ImportDeadline |
| apps/web/src/routes/library/import-vndb.tsx | Resume only the remaining Library state and separate vote and see all three receipts | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#ResumeRemaining |
| apps/web/src/routes/library/import-vndb.tsx | Save separate Library states and votes for two similar titles, leave an unsaved edit and reopen the unchanged upload | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#UnchangedReopen |

UnchangedReopen uses the [retained review fixture](../../src/kernel/fake/vndb-review.ts). After Leave and Back,
a fresh owner read restores four choices. The unsaved pause is gone and no changes have been applied.
Results retries an uncertain command. ImportDeadline receives a [partial acknowledgement](../../src/kernel/fake/vndb-import.ts).
ResumeRemaining is the hidden interaction that checks the resumed requests against the original review IDs.

## Library overview

Shortcut patterns supply the links directly in a guest preview. Use the Library pin stories for a member’s actual shelf.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/index.tsx | Resume a saved chapter or inspect progress alongside tracked books | member | apps/web/src/stories/library/shelf/library-entries.stories.tsx#MixedShelf |
| apps/web/src/routes/library/index.tsx | Inspect a shelf record, choose another book in the current list and return to the first trigger | member | apps/web/src/stories/library/shelf/library-entries.stories.tsx#ShelfRecord |
| apps/web/src/routes/library/index.tsx | Browse a large shelf in table view | member | apps/web/src/stories/library/shelf/library-entries.stories.tsx#MemberLarge |
| apps/web/src/routes/library/index.tsx | Review a shelf filtered by status and type | member | apps/web/src/stories/library/shelf/library-entries.stories.tsx#MemberFiltered |
| apps/web/src/routes/library/index.tsx | Open the personal shelf and select entries | member | apps/web/src/stories/library/shelf/library-entries.stories.tsx#SignedIn |
| apps/web/src/routes/library/index.tsx | First use, no Continue rows, with a link to browse | member | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Empty |
| apps/web/src/routes/library/index.tsx | Twelve entries | member | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#LongContent |
| apps/web/src/routes/library/index.tsx | Entries request fails with 503 | member | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Unavailable |
| apps/web/src/routes/library/index.tsx | Entries request fails with 500 | member | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Error |
| apps/web/src/routes/library/index.tsx | Sorted shelf is preparing in the shelf region | member | apps/web/src/stories/library/shelf/library-personal-library.stories.tsx#ChronologicalPreparing |
| apps/web/src/routes/library/index.tsx | Sorted shelf read denied in the shelf region | member | apps/web/src/stories/library/shelf/library-personal-library.stories.tsx#ChronologicalDenied |
| apps/web/src/routes/library/index.tsx | Sorted shelf unavailable in the shelf region | member | apps/web/src/stories/library/shelf/library-personal-library.stories.tsx#ChronologicalUnavailable |
| apps/web/src/routes/library/index.tsx | Selection, titles and actions disappear on sign-out in the shelf region | member signing out | apps/web/src/stories/library/shelf/library-patterns.stories.tsx#ViewerRetired |
| apps/web/src/routes/library/index.tsx | After selecting on the routed shelf, a refused read retires the selection | member | apps/web/src/stories/library/shelf/library-entries.stories.tsx#SelectionRefused |
| apps/web/src/routes/library/index.tsx | Open the exact progress session and return focus to the shelf | member | apps/web/src/stories/library/shelf/library-entries.stories.tsx#OwnerProgressRoundTrip |
| apps/web/src/routes/library/index.tsx | Use the shelf with progress withheld | member | apps/web/src/stories/library/shelf/library-entries.stories.tsx#OwnerProgressWithheld |
| apps/web/src/routes/library/index.tsx | Switch between table, grid and list | member | apps/web/src/stories/library/shelf/library-patterns.stories.tsx#EntryPresentations |
| apps/web/src/routes/library/index.tsx | Small grid | member | apps/web/src/stories/library/shelf/library-patterns.stories.tsx#SmallEntryGrid |
| apps/web/src/routes/library/index.tsx | Medium grid | member | apps/web/src/stories/library/shelf/library-patterns.stories.tsx#MediumEntryGrid |
| apps/web/src/routes/library/index.tsx | Large grid | member | apps/web/src/stories/library/shelf/library-patterns.stories.tsx#LargeEntryGrid |
| apps/web/src/routes/library/index.tsx | Change grid density | member | apps/web/src/stories/library/shelf/library-patterns.stories.tsx#EntryGridSizes |
| apps/web/src/routes/library/index.tsx | Clear the state filter | member | apps/web/src/stories/library/shelf/library-patterns.stories.tsx#StateFilterActive |
| apps/web/src/routes/library/index.tsx | Select entries | member | apps/web/src/stories/library/shelf/library-patterns.stories.tsx#SelectionMode |
| apps/web/src/routes/library/index.tsx | Find destinations for recorded states | member | apps/web/src/stories/library/shelf/library-patterns.stories.tsx#ProfileStateDestinations |
| apps/web/src/routes/library/index.tsx | Open a progress session with no tracked entries | member | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#ContinuePresent |
| apps/web/src/routes/library/index.tsx | No pinned shortcuts | guest preview | apps/web/src/stories/library/workspace/library-collection-shortcuts-patterns.stories.tsx#None |
| apps/web/src/routes/library/index.tsx | Three pinned shortcuts | guest preview | apps/web/src/stories/library/workspace/library-collection-shortcuts-patterns.stories.tsx#Some |
| apps/web/src/routes/library/index.tsx | Overflow beyond the shortcut limit | guest preview | apps/web/src/stories/library/workspace/library-collection-shortcuts-patterns.stories.tsx#Many |
| apps/web/src/routes/library/index.tsx | Everything and Liked Collections | member | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#EverythingAndLiked |
| apps/web/src/routes/library/index.tsx | Pinned Collections | member | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#PinnedCollections |
| apps/web/src/routes/library/index.tsx | Pins unavailable | member | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#PinsUnavailable |
| apps/web/src/routes/library/index.tsx | No pins | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryNoPins |
| apps/web/src/routes/library/index.tsx | Three pins | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryThreePins |
| apps/web/src/routes/library/index.tsx | Nine pins | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryNinePins |
| apps/web/src/routes/library/index.tsx | Unavailable pin target | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryUnavailablePin |
| apps/web/src/routes/library/index.tsx | Inspect shortcut limits and full destinations in the navigation region | member | apps/web/src/stories/library/workspace/library-navigation-patterns.stories.tsx#SelectorOpen |
| apps/web/src/routes/library/collections.tsx | Open the Collection selector from the routed shelf | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#SelectorOpen |

## Continue

The shelf shows a summary. These examples supply the Continue region with position and access data directly.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/index.tsx | Fractional progress | member | apps/web/src/stories/library/continue/library-continue-patterns.stories.tsx#FractionProgress |
| apps/web/src/routes/library/index.tsx | Position only | member | apps/web/src/stories/library/continue/library-continue-patterns.stories.tsx#PositionOnlyProgress |
| apps/web/src/routes/library/index.tsx | No recorded position | member | apps/web/src/stories/library/continue/library-continue-patterns.stories.tsx#NoProgress |
| apps/web/src/routes/library/continue.tsx | Check the digital edition at its last chapter and choose between two sequels or the series directory | member | apps/web/src/stories/library/continue/library-continue.stories.tsx#BranchingSequels |
| apps/web/src/routes/library/continue.tsx | Decline a sequel, return to the original save and choose the French edition of the other sequel | member | apps/web/src/stories/library/continue/library-continue.stories.tsx#ChooseSequelEdition |
| apps/web/src/routes/library/continue.tsx | No items to continue | member | apps/web/src/stories/library/continue/library-continue-patterns.stories.tsx#Empty |
| apps/web/src/routes/library/continue.tsx | Retry a temporary read failure and find the session again | member | apps/web/src/stories/library/continue/library-continue-patterns.stories.tsx#Unavailable |
| apps/web/src/routes/library/continue.tsx | Access denied without a retry prompt | member | apps/web/src/stories/library/continue/library-continue-patterns.stories.tsx#Denied |

### Video positions

The [trailer](subjects.md#video-works-and-placements) has separate positions for different cuts.
Play the local Harbour Lights trailer and resume at 00:42.137. Seeking leaves the private position unchanged until Save position.

| Decision | Viewer | Story |
| --- | --- | --- |
| Find the original trailer and the recut in Continue. | member | apps/web/src/stories/library/continue/video-positions.stories.tsx#SavedCuts |
| Compare two device positions on the same cut. | member | apps/web/src/stories/library/continue/video-positions.stories.tsx#Conflict |
| Move to another moment and choose whether to save it. | member | apps/web/src/stories/library/continue/video-positions.stories.tsx#Playback |
| Confirm a clear after a later save arrives. Check that the new save survives. | member | apps/web/src/stories/library/continue/video-positions.stories.tsx#StaleClear (interaction) |

## Progress detail

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/progress.$id.tsx | Read the recorded Kokoro position with updates unavailable | member | apps/web/src/stories/library/activity/progress/library-progress-session.stories.tsx#SignedIn |
| apps/web/src/routes/library/progress.$id.tsx | Session exists with no changes | member | apps/web/src/stories/library/activity/progress/library-progress-session.stories.tsx#EmptyChanges |
| apps/web/src/routes/library/progress.$id.tsx | Twelve changes | member | apps/web/src/stories/library/activity/progress/library-progress-session.stories.tsx#LongContent |
| apps/web/src/routes/library/progress.$id.tsx | Inspect original cursor values and zero position with recording unavailable | member | apps/web/src/stories/library/activity/progress/library-progress-session.stories.tsx#OriginalCursorHistoryRoute |
| apps/web/src/routes/library/progress.$id.tsx | Reset stale changes without losing the units position | member | apps/web/src/stories/library/activity/progress/library-progress-session.stories.tsx#StaleChangesRecovery |
| apps/web/src/routes/library/progress.$id.tsx | Correction refused after review, original amount still readable in the editor region | member | apps/web/src/stories/library/activity/progress/library-progress-session.stories.tsx#DeclaredRecordingRefused |
| apps/web/src/routes/library/progress.$id.tsx | Retry the same change after the reply is lost | member | apps/web/src/stories/library/activity/progress/library-progress-session.stories.tsx#NativeFailureRecovery |
| apps/web/src/routes/library/progress.$id.tsx | Session request fails with 503 | member | apps/web/src/stories/library/activity/progress/library-progress-session.stories.tsx#Unavailable |
| apps/web/src/routes/library/progress.$id.tsx | Session request fails with 500 | member | apps/web/src/stories/library/activity/progress/library-progress-session.stories.tsx#Error |
| apps/web/src/routes/library/progress.$id.tsx | Lose access to a private session on editor refresh and find the link back to progress | member | apps/web/src/stories/library/activity/progress/library-progress-session.stories.tsx#SessionAccessLost |

## Progress overview

Compare the first three visits at `/library/progress?state=active`. The [current viewer](../../src/library/activity/progress/progress-server.ts)
and [filtered read](../../src/library/activity/progress/progress-reads.ts) distinguish a refusal from a sign-in prompt, a temporary
failure and an empty result. Feature access and list permission are separate decisions. ActiveAccessLost is a
hidden interaction that starts with a readable list. A filter with no matches still allows earlier sessions
in other states.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/progress.index.tsx | Finish reading 21 while preserving its zero score | member | apps/web/src/stories/library/activity/progress/reading-finish.stories.tsx#Repeat |
| apps/web/src/routes/library/progress.index.tsx | Record a past reading with only the year known | member | apps/web/src/stories/library/activity/progress/reading-finish.stories.tsx#Past |
| apps/web/src/routes/library/progress.index.tsx | Confirm a lost completion reply with the same reading | member | apps/web/src/stories/library/activity/progress/reading-finish.stories.tsx#LostReply |
| apps/web/src/routes/library/progress.index.tsx | Save the reading, then retry only its shelf status | member | apps/web/src/stories/library/activity/progress/reading-finish.stories.tsx#InterruptedShelf |
| apps/web/src/routes/library/progress.index.tsx | Read the active edition of The Glass Observatory and choose a session action | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#ActiveSessionReturn |
| apps/web/src/routes/library/progress.index.tsx | Return to the Library after a 403 hides all progress and actions | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#ActiveSessionsRefused |
| apps/web/src/routes/library/progress.index.tsx | Retry a temporary 503 with Active still selected | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#WorkDiscoveryRecovery |
| apps/web/src/routes/library/progress.index.tsx | Lose access on Refresh and see the previous session and More disappear | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#ActiveAccessLost |
| apps/web/src/routes/library/progress.index.tsx | Find the sign-in prompt in the progress region | signed out | apps/web/src/stories/library/activity/progress/library-progress-discovery.stories.tsx#SignedOut |
| apps/web/src/routes/library/progress.index.tsx | Progress feature withheld for a single work | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#ExposureClosed |
| apps/web/src/routes/library/progress.index.tsx | Filter all sessions to Active, continue to Kokoro and return from detail | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#OwnerDiscovery |
| apps/web/src/routes/library/progress.index.tsx | No matches for the selected filters in the list region | member | apps/web/src/stories/library/activity/progress/library-progress-discovery.stories.tsx#NoMatches |
| apps/web/src/routes/library/progress.index.tsx | Clear an empty Completed filter and return to all sessions | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#EmptyStateFilter |
| apps/web/src/routes/library/progress.index.tsx | No sessions at all on the unfiltered owner list | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#NoSessions |
| apps/web/src/routes/library/progress.index.tsx | Open Kokoro from a single-work list and return to its recorded position | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#SignedIn |
| apps/web/src/routes/library/progress.index.tsx | Selected work has no sessions | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#Empty |
| apps/web/src/routes/library/progress.index.tsx | Return from an empty later page with the subject still selected | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#FilteredLaterPageEmpty |
| apps/web/src/routes/library/progress.index.tsx | Inspect a long supplied title with an unknown unit in the list region | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#UnknownUnitLongTitles |
| apps/web/src/routes/library/progress.index.tsx | Single-work read fails with 503 | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#Unavailable |
| apps/web/src/routes/library/progress.index.tsx | Single-work read fails with 500 | member | apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#Error |

apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#LongContent supplies different work IDs to a
single-work request. Use it only for row density. It cannot establish that filtering or an owner-wide read works.

## Operation detail

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/operations/$id.tsx | Inspect applied, conflicting and failed removals in the report region and find Undo | owner | apps/web/src/stories/library/shelf/library-bulk-operation-recovery.stories.tsx#RemovalReport |
| apps/web/src/routes/library/operations/$id.tsx | Access refused in the report region | supplied without read access | apps/web/src/stories/library/shelf/library-bulk-operation-recovery.stories.tsx#ForbiddenAddress |
| apps/web/src/routes/library/operations/$id.tsx | An old report no longer matches the selected operation | supplied owner view | apps/web/src/stories/library/shelf/library-bulk-operation-recovery.stories.tsx#RetiredAddress |
| apps/web/src/routes/library/operations/$id.tsx | The report has expired | supplied owner view | apps/web/src/stories/library/shelf/library-bulk-operation-recovery.stories.tsx#ExpiredReport |

## Undo an operation

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/operations/$id_.undo.tsx | Identify restorable receipts and retry an uncertain attempt in the Undo region | owner with restore access | apps/web/src/stories/library/shelf/library-bulk-operation-undo.stories.tsx#ReviewAndRetry |
| apps/web/src/routes/library/operations/$id_.undo.tsx | Review an uncertain attempt after restore permission is lost | supplied read-only view | apps/web/src/stories/library/shelf/library-bulk-operation-undo.stories.tsx#RetiredWriteAdmission |
| apps/web/src/routes/library/operations/$id_.undo.tsx | A status change has no eligible removal to undo | supplied owner view | apps/web/src/stories/library/shelf/library-bulk-operation-undo.stories.tsx#WrongOperationAction |
| apps/web/src/routes/library/operations/$id.tsx | Inspect the one restorable removal in a mixed report | owner with restore access | apps/web/src/stories/library/shelf/library-bulk-operation-recovery.stories.tsx#EligibleRemoval |
| apps/web/src/routes/library/operations/$id_.undo.tsx | Follow Undo from a report, restore its eligible removal and return to the same operation | owner with restore access | apps/web/src/stories/library/shelf/library-bulk-operation-recovery.stories.tsx#RestoreFromReport |

Open [EligibleRemoval](../../src/stories/library/shelf/library-bulk-operation-recovery.stories.tsx) to try
the routed visit. Only the applied personal removal has a deletion receipt. Restoring it preserves the
original operation history. A Collection placement or a status change cannot supply that receipt.
The separate region examples reuse an operation ID with different targets and receipts.

## Log detail

One public log can be sparse or withdrawn. The owner’s private list has its own empty and preparation states.
For the sparse detail, take the next page in Owner and open the log without a current work.
The refusal examples use a constructed 403. The public read normally keeps the note visible after sign-out
and supplies a revision only to the owner. The owner's refusal and recovery examples start in My Logs and stop before any write.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/logs/$id.tsx | Read the public log and follow the credit | guest | apps/web/src/stories/library/activity/logs/library-log.stories.tsx#SignedOut |
| apps/web/src/routes/logs/$id.tsx | Read the public snapshot | member | apps/web/src/stories/library/activity/logs/library-log.stories.tsx#SignedIn |
| apps/web/src/routes/logs/$id.tsx | Read a retained note with a deleted author | guest | apps/web/src/stories/library/activity/logs/library-log.stories.tsx#DeletedAuthor |
| apps/web/src/routes/logs/$id.tsx | A withdrawn log leads to the missing page | guest | apps/web/src/stories/library/activity/logs/library-log.stories.tsx#Withdrawn |
| apps/web/src/routes/logs/$id.tsx | The public read is refused without exposing the title | guest | apps/web/src/stories/library/activity/logs/library-log.stories.tsx#Refused |
| apps/web/src/routes/logs/$id.tsx | Retry a temporary failure and read without a Delete action | guest | apps/web/src/stories/library/activity/logs/library-log.stories.tsx#UnavailableRecovery |
| apps/web/src/routes/logs/$id.tsx | Open the later log without a work or note | owner | apps/web/src/stories/library/activity/logs/library-my-logs.stories.tsx#Owner |
| apps/web/src/routes/logs/$id.tsx | Read the full long note, cancel withdrawal and return to the list | owner | apps/web/src/stories/library/activity/logs/library-my-logs.stories.tsx#Long |
| apps/web/src/routes/logs/$id.tsx | Read a long public note without owner controls and return from the credit | guest | apps/web/src/stories/library/activity/logs/library-log.stories.tsx#LongPublicNote |
| apps/web/src/routes/logs/$id.tsx | A refused read removes owner controls and closes an open withdrawal choice | owner | apps/web/src/stories/library/activity/logs/library-log.stories.tsx#OwnerReadRefused |
| apps/web/src/routes/logs/$id.tsx | Sign out before confirming withdrawal and return to a read-only log if checking access fails | owner | apps/web/src/stories/library/activity/logs/library-log.stories.tsx#OwnerReadUnavailable |
| apps/web/src/routes/logs/$id.tsx | Recover owner controls after a temporary read failure without resuming withdrawal | owner | apps/web/src/stories/library/activity/logs/library-log.stories.tsx#OwnerReadRecovery |
