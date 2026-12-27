# Library and progress in Storybook

Check private copies, loans, follows, import, progress and undo. [Coverage map](README.md)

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

## Library Collections

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/collections.tsx | populated | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections |
| apps/web/src/routes/library/collections.tsx | populated | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections |
| apps/web/src/routes/library/collections.tsx | populated | suspended | missing |
| apps/web/src/routes/library/collections.tsx | empty | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#NoCollections |
| apps/web/src/routes/library/collections.tsx | empty | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#NoCollections |
| apps/web/src/routes/library/collections.tsx | empty | suspended | missing |
| apps/web/src/routes/library/collections.tsx | long content | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections |
| apps/web/src/routes/library/collections.tsx | long content | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections |
| apps/web/src/routes/library/collections.tsx | long content | suspended | missing |
| apps/web/src/routes/library/collections.tsx | preparing / unavailable | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#Unavailable |
| apps/web/src/routes/library/collections.tsx | preparing / unavailable | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#Unavailable |
| apps/web/src/routes/library/collections.tsx | preparing / unavailable | suspended | missing |
| apps/web/src/routes/library/collections.tsx | error | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#Error |
| apps/web/src/routes/library/collections.tsx | error | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#Error |
| apps/web/src/routes/library/collections.tsx | error | suspended | missing |
| apps/web/src/routes/library/collections.tsx | no pins | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsNoPins |
| apps/web/src/routes/library/collections.tsx | three pins | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsThreePins |
| apps/web/src/routes/library/collections.tsx | nine pins | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsNinePins |
| apps/web/src/routes/library/collections.tsx | unavailable pin target | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsUnavailablePin |
| apps/web/src/routes/library/collections.tsx | pins unavailable | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinsUnavailable |
| apps/web/src/routes/library/collections.tsx | phone Collection selector open | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#SelectorOpen |
| apps/web/src/routes/library/collections.tsx | pin and unpin | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinAndUnpin |
| apps/web/src/routes/library/collections.tsx | pin order changed | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#MovePinnedCollection |
| apps/web/src/routes/library/collections.tsx | pin revision conflict | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinConflict |
| apps/web/src/routes/library/collections.tsx | pin list at capacity | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinAtCapacity |

## Copies

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/copies.tsx | populated | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#ManyCopies |
| apps/web/src/routes/library/copies.tsx | populated | owner or curator | apps/web/src/stories/library/copies/library-copies.stories.tsx#ManyCopies |
| apps/web/src/routes/library/copies.tsx | populated | suspended | missing |
| apps/web/src/routes/library/copies.tsx | empty | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#None |
| apps/web/src/routes/library/copies.tsx | empty | owner or curator | apps/web/src/stories/library/copies/library-copies.stories.tsx#None |
| apps/web/src/routes/library/copies.tsx | empty | suspended | missing |
| apps/web/src/routes/library/copies.tsx | long content | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#LongContent |
| apps/web/src/routes/library/copies.tsx | long content | owner or curator | apps/web/src/stories/library/copies/library-copies.stories.tsx#LongContent |
| apps/web/src/routes/library/copies.tsx | long content | suspended | missing |
| apps/web/src/routes/library/copies.tsx | preparing / unavailable | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#Unavailable |
| apps/web/src/routes/library/copies.tsx | preparing / unavailable | owner or curator | apps/web/src/stories/library/copies/library-copies.stories.tsx#Unavailable |
| apps/web/src/routes/library/copies.tsx | preparing / unavailable | suspended | missing |
| apps/web/src/routes/library/copies.tsx | error | member | apps/web/src/stories/library/copies/library-copies.stories.tsx#Error |
| apps/web/src/routes/library/copies.tsx | error | owner or curator | apps/web/src/stories/library/copies/library-copies.stories.tsx#Error |
| apps/web/src/routes/library/copies.tsx | error | suspended | missing |

## Exact Copy and Loan details

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Web `/library/copies/$id`, open a selected holding as its owner or conceal it from a different member | apps/web/src/stories/library/copies/library-copies.stories.tsx#ExactCopyOwner, apps/web/src/stories/library/copies/library-copies.stories.tsx#ExactCopyConcealed | `pages-library-copies--exact-copy-owner`, `pages-library-copies--exact-copy-concealed` |
| Web `/library/loans/$id`, open the addressed overdue or undated loan or conceal it from a different member | apps/web/src/stories/library/copies/library-loans.stories.tsx#ExactLoanOverdue, apps/web/src/stories/library/copies/library-loans.stories.tsx#ExactLoanUndated, apps/web/src/stories/library/copies/library-loans.stories.tsx#ExactLoanConcealed | `pages-library-loans--exact-loan-overdue`, `pages-library-loans--exact-loan-undated`, `pages-library-loans--exact-loan-concealed` |

These synthetic fixtures mount the installed routes and their existing point-read adapters. Index publication,
desktop and phone interaction acceptance remain pending.

## Following

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/following.tsx | populated | member | apps/web/src/stories/library/following/library-following.stories.tsx#SignedIn |
| apps/web/src/routes/library/following.tsx | populated | owner or curator | apps/web/src/stories/library/following/library-following.stories.tsx#SignedIn |
| apps/web/src/routes/library/following.tsx | populated | suspended | missing |
| apps/web/src/routes/library/following.tsx | empty | member | apps/web/src/stories/library/following/library-following.stories.tsx#Empty |
| apps/web/src/routes/library/following.tsx | empty | owner or curator | apps/web/src/stories/library/following/library-following.stories.tsx#Empty |
| apps/web/src/routes/library/following.tsx | empty | suspended | missing |
| apps/web/src/routes/library/following.tsx | long content | member | apps/web/src/stories/library/following/library-following.stories.tsx#LongContent |
| apps/web/src/routes/library/following.tsx | long content | owner or curator | apps/web/src/stories/library/following/library-following.stories.tsx#LongContent |
| apps/web/src/routes/library/following.tsx | long content | suspended | missing |
| apps/web/src/routes/library/following.tsx | preparing / unavailable | member | apps/web/src/stories/library/following/library-following.stories.tsx#Unavailable |
| apps/web/src/routes/library/following.tsx | preparing / unavailable | owner or curator | apps/web/src/stories/library/following/library-following.stories.tsx#Unavailable |
| apps/web/src/routes/library/following.tsx | preparing / unavailable | suspended | missing |
| apps/web/src/routes/library/following.tsx | error | member | apps/web/src/stories/library/following/library-following.stories.tsx#Error |
| apps/web/src/routes/library/following.tsx | error | owner or curator | apps/web/src/stories/library/following/library-following.stories.tsx#Error |
| apps/web/src/routes/library/following.tsx | error | suspended | missing |
| apps/web/src/routes/library/following.tsx | hidden target | member or visitor as applicable | apps/web/src/stories/library/following/library-following.stories.tsx#HiddenTarget |
| apps/web/src/routes/library/following.tsx | unfollow failure | member | apps/web/src/stories/library/following/library-following.stories.tsx#UnfollowFailure |
| apps/web/src/routes/library/following.tsx | ListRow behavior | member or visitor as applicable | apps/web/src/stories/library/following/library-following.stories.tsx#ListRowBehavior |
| apps/web/src/routes/library/following.tsx | phone menu sheet open | member | apps/web/src/stories/library/following/library-following.stories.tsx#UnfollowMenu |
| apps/web/src/routes/library/following.tsx | desktop menu open | member | apps/web/src/stories/library/following/library-following.stories.tsx#UnfollowMenu |

## VNDB import

Named owner lifecycle states use recorded Library rows and native-shaped import pages. Browser and seeded native walks remain integration.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/import-vndb.tsx | private owner preview | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#Review |
| apps/web/src/routes/library/import-vndb.tsx | explicit score review | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#ScoreReview |
| apps/web/src/routes/library/import-vndb.tsx | partial result | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#Results |
| apps/web/src/routes/library/import-vndb.tsx | unchanged reopen | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#UnchangedReopen |
| apps/web/src/routes/library/import-vndb.tsx | changed reimport | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#ChangedReimport |
| apps/web/src/routes/library/import-vndb.tsx | current Library return | owner | apps/web/src/stories/library/imports/vndb-import.stories.tsx#LibraryReturn |
| apps/web/src/routes/library/import-vndb.tsx | privacy | other member | apps/web/src/stories/library/imports/vndb-import.stories.tsx#OtherViewer |

## Library overview

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/index.tsx | populated | member | apps/web/src/stories/library/personal-library/library-entries.stories.tsx#SignedIn |
| apps/web/src/routes/library/index.tsx | populated | owner or curator | apps/web/src/stories/library/personal-library/library-entries.stories.tsx#SignedIn |
| apps/web/src/routes/library/index.tsx | populated | suspended | missing |
| apps/web/src/routes/library/index.tsx | empty | member | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#Empty |
| apps/web/src/routes/library/index.tsx | empty | owner or curator | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#Empty |
| apps/web/src/routes/library/index.tsx | empty | suspended | missing |
| apps/web/src/routes/library/index.tsx | long content | member | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#LongContent |
| apps/web/src/routes/library/index.tsx | long content | owner or curator | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#LongContent |
| apps/web/src/routes/library/index.tsx | long content | suspended | missing |
| apps/web/src/routes/library/index.tsx | preparing / unavailable | member | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#Unavailable |
| apps/web/src/routes/library/index.tsx | preparing / unavailable | owner or curator | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#Unavailable |
| apps/web/src/routes/library/index.tsx | preparing / unavailable | suspended | missing |
| apps/web/src/routes/library/index.tsx | error | member | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#Error |
| apps/web/src/routes/library/index.tsx | error | owner or curator | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#Error |
| apps/web/src/routes/library/index.tsx | error | suspended | missing |
| apps/web/src/routes/library/index.tsx | tracked entries list in grid, list and table | member or visitor as applicable | apps/web/src/stories/library/entries/library-patterns.stories.tsx#EntryPresentations |
| apps/web/src/routes/library/index.tsx | grid small | member or visitor as applicable | apps/web/src/stories/library/entries/library-patterns.stories.tsx#SmallEntryGrid |
| apps/web/src/routes/library/index.tsx | grid medium | member or visitor as applicable | apps/web/src/stories/library/entries/library-patterns.stories.tsx#MediumEntryGrid |
| apps/web/src/routes/library/index.tsx | grid large | member or visitor as applicable | apps/web/src/stories/library/entries/library-patterns.stories.tsx#LargeEntryGrid |
| apps/web/src/routes/library/index.tsx | each grid size | member or visitor as applicable | apps/web/src/stories/library/entries/library-patterns.stories.tsx#EntryGridSizes |
| apps/web/src/routes/library/index.tsx | state filter active | member or visitor as applicable | apps/web/src/stories/library/entries/library-patterns.stories.tsx#StateFilterActive |
| apps/web/src/routes/library/index.tsx | selection mode | member or visitor as applicable | apps/web/src/stories/library/entries/library-patterns.stories.tsx#SelectionMode |
| apps/web/src/routes/library/index.tsx | status chip for each state | member or visitor as applicable | apps/web/src/stories/library/entries/library-patterns.stories.tsx#ProfileStateDestinations |
| apps/web/src/routes/library/index.tsx | Continue with fraction progress | member or visitor as applicable | apps/web/src/stories/library/continue/library-continue-patterns.stories.tsx#FractionProgress |
| apps/web/src/routes/library/index.tsx | Continue with position-only progress | member or visitor as applicable | apps/web/src/stories/library/continue/library-continue-patterns.stories.tsx#PositionOnlyProgress |
| apps/web/src/routes/library/index.tsx | Continue with no progress | member or visitor as applicable | apps/web/src/stories/library/continue/library-continue-patterns.stories.tsx#NoProgress |
| apps/web/src/routes/library/index.tsx | Continue present | member | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#ContinuePresent |
| apps/web/src/routes/library/index.tsx | Continue absent | member | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#Empty |
| apps/web/src/routes/library/index.tsx | Collection navigation: none | member or visitor as applicable | apps/web/src/stories/library/collections/library-collection-shortcuts-patterns.stories.tsx#None |
| apps/web/src/routes/library/index.tsx | Collection navigation: some | member or visitor as applicable | apps/web/src/stories/library/collections/library-collection-shortcuts-patterns.stories.tsx#Some |
| apps/web/src/routes/library/index.tsx | Collection navigation: many | member or visitor as applicable | apps/web/src/stories/library/collections/library-collection-shortcuts-patterns.stories.tsx#Many |
| apps/web/src/routes/library/index.tsx | Everything and Liked Collections | member or visitor as applicable | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#EverythingAndLiked |
| apps/web/src/routes/library/index.tsx | pinned Collections | member or visitor as applicable | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#PinnedCollections |
| apps/web/src/routes/library/index.tsx | pins unavailable | member or visitor as applicable | apps/web/src/stories/library/personal-library/library-page-states.stories.tsx#PinsUnavailable |
| apps/web/src/routes/library/index.tsx | no pins | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryNoPins |
| apps/web/src/routes/library/index.tsx | three pins | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryThreePins |
| apps/web/src/routes/library/index.tsx | nine pins | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryNinePins |
| apps/web/src/routes/library/index.tsx | unavailable pin target | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryUnavailablePin |
| apps/web/src/routes/library/index.tsx | phone Collection selector open | member or visitor as applicable | apps/web/src/stories/library/personal-library/library-navigation-patterns.stories.tsx#SelectorOpen |

## Progress detail

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/progress.$id.tsx | populated | member | apps/web/src/stories/library/progress/library-progress-session.stories.tsx#SignedIn |
| apps/web/src/routes/library/progress.$id.tsx | populated | owner or curator | apps/web/src/stories/library/progress/library-progress-session.stories.tsx#SignedIn |
| apps/web/src/routes/library/progress.$id.tsx | populated | suspended | missing |
| apps/web/src/routes/library/progress.$id.tsx | empty | member | apps/web/src/stories/library/progress/library-progress-session.stories.tsx#EmptyChanges |
| apps/web/src/routes/library/progress.$id.tsx | empty | owner or curator | apps/web/src/stories/library/progress/library-progress-session.stories.tsx#EmptyChanges |
| apps/web/src/routes/library/progress.$id.tsx | empty | suspended | missing |
| apps/web/src/routes/library/progress.$id.tsx | long content | member | apps/web/src/stories/library/progress/library-progress-session.stories.tsx#LongContent |
| apps/web/src/routes/library/progress.$id.tsx | long content | owner or curator | apps/web/src/stories/library/progress/library-progress-session.stories.tsx#LongContent |
| apps/web/src/routes/library/progress.$id.tsx | long content | suspended | missing |
| apps/web/src/routes/library/progress.$id.tsx | preparing / unavailable | member | apps/web/src/stories/library/progress/library-progress-session.stories.tsx#Unavailable |
| apps/web/src/routes/library/progress.$id.tsx | preparing / unavailable | owner or curator | apps/web/src/stories/library/progress/library-progress-session.stories.tsx#Unavailable |
| apps/web/src/routes/library/progress.$id.tsx | preparing / unavailable | suspended | missing |
| apps/web/src/routes/library/progress.$id.tsx | error | member | apps/web/src/stories/library/progress/library-progress-session.stories.tsx#Error |
| apps/web/src/routes/library/progress.$id.tsx | error | owner or curator | apps/web/src/stories/library/progress/library-progress-session.stories.tsx#Error |
| apps/web/src/routes/library/progress.$id.tsx | error | suspended | missing |

## Progress overview

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/progress.index.tsx | populated | member | apps/web/src/stories/library/progress/library-progress.stories.tsx#SignedIn |
| apps/web/src/routes/library/progress.index.tsx | populated | owner or curator | apps/web/src/stories/library/progress/library-progress.stories.tsx#SignedIn |
| apps/web/src/routes/library/progress.index.tsx | populated | suspended | missing |
| apps/web/src/routes/library/progress.index.tsx | empty | member | apps/web/src/stories/library/progress/library-progress.stories.tsx#Empty |
| apps/web/src/routes/library/progress.index.tsx | empty | owner or curator | apps/web/src/stories/library/progress/library-progress.stories.tsx#Empty |
| apps/web/src/routes/library/progress.index.tsx | empty | suspended | missing |
| apps/web/src/routes/library/progress.index.tsx | long content | member | apps/web/src/stories/library/progress/library-progress.stories.tsx#LongContent |
| apps/web/src/routes/library/progress.index.tsx | long content | owner or curator | apps/web/src/stories/library/progress/library-progress.stories.tsx#LongContent |
| apps/web/src/routes/library/progress.index.tsx | long content | suspended | missing |
| apps/web/src/routes/library/progress.index.tsx | preparing / unavailable | member | apps/web/src/stories/library/progress/library-progress.stories.tsx#Unavailable |
| apps/web/src/routes/library/progress.index.tsx | preparing / unavailable | owner or curator | apps/web/src/stories/library/progress/library-progress.stories.tsx#Unavailable |
| apps/web/src/routes/library/progress.index.tsx | preparing / unavailable | suspended | missing |
| apps/web/src/routes/library/progress.index.tsx | error | member | apps/web/src/stories/library/progress/library-progress.stories.tsx#Error |
| apps/web/src/routes/library/progress.index.tsx | error | owner or curator | apps/web/src/stories/library/progress/library-progress.stories.tsx#Error |
| apps/web/src/routes/library/progress.index.tsx | error | suspended | missing |

## Operation detail

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/operations/$id.tsx | bulk operation status | owner or curator | missing |

## Undo an operation

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/operations/$id_.undo.tsx | bulk operation Undo | owner or curator | missing |

## Log detail

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/logs/$id.tsx | populated | anonymous | apps/web/src/stories/library/published-logs/library-log.stories.tsx#SignedOut |
| apps/web/src/routes/logs/$id.tsx | populated | member | apps/web/src/stories/library/published-logs/library-log.stories.tsx#SignedIn |
| apps/web/src/routes/logs/$id.tsx | populated | suspended | missing |
| apps/web/src/routes/logs/$id.tsx | empty | anonymous, member, suspended | missing |
| apps/web/src/routes/logs/$id.tsx | long content | anonymous, member, suspended | missing |
| apps/web/src/routes/logs/$id.tsx | preparing / unavailable | anonymous, member, suspended | missing |
| apps/web/src/routes/logs/$id.tsx | error | anonymous, member, suspended | missing |
