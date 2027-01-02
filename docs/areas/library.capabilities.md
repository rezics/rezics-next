# Library capability acceptance

Choose a user action, then verify the resulting native record, the next authorized read and
the mounted page. The [area brief](library.md) defines scope and dependencies. Use the
[Library owner guide](../capabilities/library/README.md) for behavior and wire contracts.

## Capability map

| Start with the user's question             | Verify                                                                                                                                                                                                         |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What happens when I add a work twice?      | [Curated and built-in Collections](library/collections.md#shared-curated-and-built-in-collections), occurrence editing, filters and bulk review                                                                |
| Why is this still in my Library?           | [Independent records](library/records.md#independent-personal-facts-and-library-presence), labels, holdings and annotations                                                                                    |
| Can I still read or clear a retired value? | [Profile changes](library/records.md#definition-driven-profiles-release-changes-and-historic-reads), release pins and recovery                                                                                 |
| What determines the next result?           | [Everything, Liked and Continue](library/collections.md#everything-liked-continue-filtering-and-bounded-owner-queries), readiness, cursor and [score order](library/collections.md#personal-score-shelf-order) |
| Did I finish this twice?                   | [Sessions, diary and statistics](library/progress.md), repeated works, partial dates and [episode completion](library/progress.md#canonical-episode-completion)                                                |
| What can another person see?               | [Visibility and follows](library/collections.md#following-private-counts-history-and-public-disclosure), publication, withdrawal and [personal feeds](library/collections.md#personal-feeds)                   |
| Can I reverse a removal?                   | [Exact Undo and terminal cleanup](library/records.md#exact-undo-and-complete-terminal-cleanup), stale replacements and downstream custody                                                                      |
| What travels with my archive?              | [Personal Library portability](library/portability.md), provider-specific review, export, recovery and consent                                                                                                 |
| Does this work on the actual site?         | [Served routes](#real-apis-and-storage-through-reviewed-pages), [visual examples](#review-a-story) and [evidence limits](#evidence-stage)                                                                      |

## Cross-device resources

Use the [cross-device acceptance journey](library.md#cross-device-acceptance) with the
[desktop stories](../../apps/library/src/renderer/resources/resources.stories.tsx)
and [Web fixtures](../../apps/web/src/stories/library/workspace/resources.stories.tsx).
Follow the same target by ID through a name change, an edited definition and a lost response.
Compare the live link with a pinned link. An offline project may be promoted into the
personal library once. A team copy must prompt for its own repository choices.

| Boundary | Outcome and evidence |
| --- | --- |
| [Portable contract](../../packages/library-contract/test/portable.test.ts) | Reject paths outside the repository and unrelated link fields. Preserve offline identity on personal promotion and isolate a team copy. |
| [Offline definitions](../../packages/library-core/test/local.test.ts) | Replay the same command, reject stale changes and retire referenced identities safely. |
| [Device choices](../../packages/library-core/test/bindings.test.ts) | Project a root, bind one missing component, resolve a particular worktree and review a moved object when its old path has been reused. |
| [Desktop host](../../apps/library/src/main/resource-library.test.ts) | Reject a substituted picker result and a review from another window or account. |
| [Assistant](../../apps/library/src/main/automation-library.test.ts) | Select through an opaque handle. Withdraw the offer during review. No later action can reuse that handle. |
| [Kernel](../../services/kernel/test/library/resources.test.ts) | Page through authorized team data, edit as owner, revoke access and check the disposition of personal and shared records separately. |

Story data exercises interaction and layout. Host review needs the real selection, authority
and dispatch boundaries. Kernel acceptance needs its own native stores.

## Native acceptance register

Follow [verification](../development/verification.md). Select the relevant suite from the
repository root. Each Kernel wrapper binds the original outcome specification to native stores,
commands and readers. Use the focused cases in the task articles for diagnosis or a specific edge.

| Operation                                 | Specification                                                           | Run                                                                               |
| ----------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Entry, progress, copies and curated lists | [Library](../../specs/library-outcomes.test.ts)                         | `bun run --cwd services/kernel check test/library/outcomes.test.ts`               |
| Independent labels                        | [Labels](../../specs/library-labels-outcomes.test.ts)                   | `bun run --cwd services/kernel check test/library/labels-outcomes.test.ts`        |
| Accepted meaning across releases          | [Profiles](../../specs/library-profiles-outcomes.test.ts)               | `bun run --cwd services/kernel check test/library/profiles-outcomes.test.ts`      |
| Curated and built-in membership           | [Dynamic Collections](../../specs/dynamic-collections-outcomes.test.ts) | `bun run --cwd services/kernel check test/library/dynamic-outcomes.test.ts`       |
| Bounded ordering and Continue             | [Shelves](../../specs/library-shelves-outcomes.test.ts)                 | `bun run --cwd services/kernel check test/library/shelves-outcomes.test.ts`       |
| Follower count authority                  | [Private counts](../../specs/follow-counts-outcomes.test.ts)            | `bun run --cwd services/kernel check test/library/follow-counts-outcomes.test.ts` |
| Mounted personal visits                   | [Web personal](../../specs/web-personal-outcomes.test.ts)               | `bun apps/web/scripts/check.ts --personal-host`                                   |

Use native fixtures for a curator, another authorized reader, a stranger, anonymous, suspended,
unscoped and terminal callers. Where delegation matters, check both actor and principal. Remove one
permission after the initial read. Reusing a cursor, cached page, pending command or original receipt
cannot bypass revocation. Separate hidden identity, stale revision, unsupported profile, unavailable
source and real absence.

## Real APIs and storage through reviewed pages

The [personal host](../../apps/web/tests/native/web-personal-driver.host.test.ts) binds the
[actual driver](../../apps/web/docs/native.md#personal-outcomes). Provision a Book and a Recipe.
Write through the served pages and inspect native facts independently.

1. Save state, a private label, a copy and progress. Match both the whole Library and a selected
   state to exact native entries across multiple pages.
2. Verify a curated list as the owner and again as an anonymous reader after publication.
   Under the permitted Zone fixture, find a mounted member. Compare exact native results for
   a Book word-count and tag filter on Library, state, curated and mounted members.
3. Confirm another reader receives none of the owner's private state, labels, copies or progress.
   Each personal backend read and write must use the current caller. Revoke and then suspend in
   separate cases. Verify loss of access on the next request and the
   [suspended sign-in response](accounts.capabilities.md#authentication).
4. Exercise independent [navigation](../../apps/web/tests/native/library-navigation.host.test.ts),
   [label](../../apps/web/tests/native/library-labels.host.test.ts),
   [Collection](../../apps/web/tests/native/native-curated-collections.host.test.ts) and
   [Following](../../apps/web/tests/native/native-following.host.test.ts) visits. Use the exact
   `tests/native/` path with [the Web host runner](../../apps/web/docs/checks.md#select-tests-and-network-access).
   The [Web walk guide](web/walk-evidence.md) separates seeded and isolated journeys.

### Open the route

Start at the link the user follows. Preserve the selected occurrence, order, note and return address.
Cross-check loading, preparing, unavailable, denied, hidden, empty and sparse states. For Settings,
Home, Subjects and Zones follow the owning page's controls and the same Library disclosure rules.

- Personal Library · [`library/index.tsx`](../../apps/web/src/routes/library/index.tsx)
- My Collections · [`library/collections.tsx`](../../apps/web/src/routes/library/collections.tsx)
- Dedicated Continue · [`library/continue.tsx`](../../apps/web/src/routes/library/continue.tsx)
- Following · [`library/following.tsx`](../../apps/web/src/routes/library/following.tsx)
- Private counts · [`library/follow-counts.tsx`](../../apps/web/src/routes/library/follow-counts.tsx)
- Private labels · [`library/labels.tsx`](../../apps/web/src/routes/library/labels.tsx)
- Copies · [`library/copies.tsx`](../../apps/web/src/routes/library/copies.tsx)
- Progress index · [`library/progress.index.tsx`](../../apps/web/src/routes/library/progress.index.tsx)
- Progress session/history · [`library/progress.$id.tsx`](../../apps/web/src/routes/library/progress.$id.tsx)
- My logs · [`library/logs.tsx`](../../apps/web/src/routes/library/logs.tsx)
- Published-log detail · [`logs/$id.tsx`](../../apps/web/src/routes/logs/$id.tsx)
- Bulk status · [`library/operations/$id.tsx`](../../apps/web/src/routes/library/operations/$id.tsx)
- Bulk Undo · [`library/operations/$id_.undo.tsx`](../../apps/web/src/routes/library/operations/$id_.undo.tsx)
- Curated Collection detail · [`collections/$id.tsx`](../../apps/web/src/routes/collections/$id.tsx)
- Curated Collection creation · [`collections/new.tsx`](../../apps/web/src/routes/collections/new.tsx)
- Saved rule detail/create · [`collections/$id_.rule.tsx`](../../apps/web/src/routes/collections/$id_.rule.tsx), [`library/rules/new.tsx`](../../apps/web/src/routes/library/rules/new.tsx)
- Selected Collection publication · [`collections/$id_.publish.tsx`](../../apps/web/src/routes/collections/$id_.publish.tsx)
- Subject actions and labels · [`subjects/$id.tsx`](../../apps/web/src/routes/subjects/$id.tsx)
- Settings Collection visibility · [`settings.tsx`](../../apps/web/src/routes/settings.tsx)
- Home Continue source · [`index.tsx`](../../apps/web/src/routes/index.tsx)
- Zone-mounted members · [`zones/$id.tsx`](../../apps/web/src/routes/zones/$id.tsx)

## Evidence stage

Check implementation, native execution, measured growth and mounted behavior
separately on the revision under review. Use the [Library lifecycle and cost
rules](../capabilities/library/lifecycle.md#acceptance-and-cost-evidence) for deletion and
ownership changes. A missing fixture leaves the corresponding outcome open.

## Review a story

Choose the closest example and inspect the full page at original size after the story and fonts
settle. Include 390 and 1280 widths, all eight launch locales, light and dark themes. If reviewing
a sample, record exactly which locales and states were observed. Check keyboard, touch, fine and
coarse pointers independently. Width alone cannot establish pointer behavior. Inspect focus order,
Escape and return, targets, retry, uncertain publication, intent, Continue, private counts, labels,
covers and progress. Use the [Web review procedure](../design/interface-review.md).

```sh
bun run --cwd apps/web screenshots --story 'pages-library-*' --width 390 --width 1280
```

The [story identity check](../../apps/web/tests/storybook-identities.test.ts) reads each linked
source filename and the following exports. The source identifies a case. The runtime story,
recording, visual judgment and native result require separate evidence. Include the actual Subject,
Home, Settings and Zone entries when the page selector omits them.

Check a retired Copy kind with its original label. Open an empty later page with a filter and
again without one. Sign out during selection, then separately revoke edit access while the
owner remains signed in. Verify the old selection cannot apply in either case. The sign-out
example covers only the first change of authority.

### Lists and publication

- [Collection editor](../../apps/web/src/stories/library/collections/collection-editor.stories.tsx)
  `#Details` `#Members` `#Reordering` `#Note` `#Selection` `#RemovalAndUndo` `#ExpiredUndo`
  `#SelectedRemoval` `#SelectedMove` `#AddItems` `#OwnerAddsOccurrence` `#UncertainOccurrenceRecovery`
  `#DynamicRule` `#Presentation`
- [Collection rule editor details](../../apps/web/src/stories/library/collections/collection-rule-editor-details.stories.tsx)
  `#Available` `#LongReferences` `#RetainedStateSet` `#UnavailableChoices` `#UnconfirmedSave`
  `#NewPrivateDraft`
- [Library collection dynamic](../../apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx)
  `#Everything` `#Liked` `#State` `#Paged` `#Preparing` `#Unavailable`
- [Library collection filters](../../apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx)
  `#Reference` `#ConceptSelected` `#WordRangeApplied` `#CombinedFilters` `#NoMatches` `#Preparing`
  `#FilterSourceUnavailable`
- [Library collection patterns](../../apps/web/src/stories/library/collections/library-collection-patterns.stories.tsx)
  `#FollowingEnabled`
- [Library collection preview](../../apps/web/src/stories/library/collections/library-collection-preview.stories.tsx)
  `#Members` `#Empty` `#Unavailable` `#Preparing`
- [Library collection publication](../../apps/web/src/stories/library/collections/library-collection-publication.stories.tsx)
  `#SelectedEmpty` `#SelectedNonempty` `#Denied` `#Stale` `#SourceUnavailable` `#Retry`
- [Library collection rule](../../apps/web/src/stories/library/collections/library-collection-rule.stories.tsx)
  `#Draft` `#ActualCreate` `#PrivateUnavailable` `#Denied`
- [Library collection](../../apps/web/src/stories/lists/collections/library-collection.stories.tsx)
  `#Curator` `#PrivateCurator` `#AnotherReader` `#PrivateNotFound` `#UnknownNotFound`
  `#UnlistedVisitor` `#PublicVisitor` `#Empty` `#OnePage` `#ManyPages` `#NotesAndDuplicates`
  `#Preparing` `#RestartAfterEpochChange` `#PublicItemListExport`
  `#PublicItemListExportOwnerUnavailable` `#PublicItemListExportIncomplete`
- [Library collections](../../apps/web/src/stories/library/collections/library-collections.stories.tsx)
  `#CreateValid` `#CreateInvalid` `#CreatePending` `#CreateFailed` `#NoCollections` `#ManyCollections`
  `#PreviewMembers` `#PreviewPending` `#PreviewUnavailable` `#PinAndUnpin` `#MovePinnedCollection`
  `#PinConflict` `#PinAtCapacity` `#SelectorOpen` `#CollectionsAndPinsUnavailable` `#ListRefused`
  `#LongCollectionTitles` `#Unavailable` `#Error` `#PinsUnavailable` `#LibraryNoPins`
  `#LibraryThreePins` `#LibraryNinePins` `#CollectionsNoPins`

### Entries, labels and copies

- [Copy editor journey](../../apps/web/src/stories/library/copies/copy-editor-journey.stories.tsx)
  `#Inline` `#SheetOrDialog` `#HistoricalClose`
- [Copy note reader](../../apps/web/src/stories/library/copies/copy-note-reader.stories.tsx)
  `#ExactNote` `#SeparatePhysicalCopies` `#UnresolvedHistory` `#RetiredCurrentKind` `#KeyboardReading`
- [Entry removal journey](../../apps/web/src/stories/library/shelf/entry-removal-journey.stories.tsx)
  `#RemovalAndUndo` `#OccupiedRecovery` `#StaleRecovery` `#ExpiredRecovery` `#RestoredFullText`
  `#UnavailableResult` `#ClosedResult` `#RemovedWithoutReceipt`
- [Library copies patterns](../../apps/web/src/stories/library/copies/library-copies-patterns.stories.tsx)
  `#AddFormOpen` `#EditFormOpen` `#CreateRefused` `#MultipleCopyTypes` `#HistoricalMeaningUnavailable`
  `#StaleDelete`
- [Library copies](../../apps/web/src/stories/library/copies/library-copies.stories.tsx)
  `#ManyCopies` `#None` `#OneCopy` `#LongContent` `#UnsupportedProfile` `#KnownHistoricalLabels`
  `#UnknownFormat` `#ExactCapturedStatusEdit` `#EmptyLaterPage` `#DeniedDetail` `#InventoryRefused` `#Unavailable`
  `#Error` `#RequiredReleaseUnavailable` `#HeadRenamedPairRetired`
- [Library entries](../../apps/web/src/stories/library/shelf/library-entries.stories.tsx)
  `#SignedIn` `#ExposureOpen` `#ExposureClosed` `#StateFilterCleared` `#FilteredEmpty`
  `#UndoAfterShelfRemoval` `#RestoreOccupied` `#RestoreStale` `#RestoreExpired` `#UndoRestored`
  `#SelectedLabelChoice` `#TypeSelected` `#TypeNoMatch` `#TypePickerUnavailable` `#SelectedLoadedPage`
  `#ChosenColumns` `#SelectionRefused`
- [Removal report and Undo](../../apps/web/src/stories/library/shelf/library-bulk-operation-recovery.stories.tsx)
  `#EligibleRemoval` `#RestoreFromReport`
- [Library entry undo](../../apps/web/src/stories/library/shelf/library-entry-undo.stories.tsx)
  `#NoJavaScriptUndo`
- [Library label shelf](../../apps/web/src/stories/library/labels/library-label-shelf.stories.tsx)
  `#Hidden` `#ThreeWorks` `#FortyWorks` `#Empty` `#ShelfActions` `#RetainedUndo` `#Unavailable`
  `#Preparing`
- [Library labels](../../apps/web/src/stories/library/labels/library-labels.stories.tsx)
  `#UnprofiledSubject` `#Undo` `#RetainedUndoAfterStale` `#SignedIn` `#SignedOut` `#Empty` `#NextPage`
  `#RenameConflict` `#LiteralPrefix` `#SparsePrefix` `#EmptyPrefix` `#LaterPagePrefix`
  `#UnconfirmedChange` `#Unavailable` `#Preparing` `#Capacity` `#PickerPages` `#PickerCancelAndReopen`
  `#CapacityRetainsDraft` `#RenameSelected` `#DeleteConfirmation`
- [Library page states](../../apps/web/src/stories/library/shelf/library-page-states.stories.tsx)
  `#EverythingAndLiked` `#ContinuePresent` `#PinnedCollections` `#Empty`
  `#LongContent` `#Unavailable` `#Error`
- [Library patterns](../../apps/web/src/stories/library/shelf/library-patterns.stories.tsx)
  `#EntryPresentations` `#SmallEntryGrid` `#MediumEntryGrid` `#LargeEntryGrid` `#StateFilterActive`
  `#SelectionMode` `#ViewerRetired`
- [Library personal library](../../apps/web/src/stories/library/shelf/library-personal-library.stories.tsx)
  `#SelectedPartialOutcomes` `#SelectedUnknownRecovered` `#SelectedNoCommonState`
  `#SelectedLabelPartialOutcomes` `#ChronologicalOrder` `#ChronologicalDenied` `#ContinueUnavailable`

### Progress, diaries and reading

- [Pick a book](../../apps/web/src/books/choice/choice.stories.tsx)
  `#MyShelf` `#Guest` `#Interrupted`. Try [a personal agent](../../examples/agents/README.md#pick-a-book-with-a-personal-agent)
  with a Chinese request. Keep 200,000 characters inclusive and unknown warnings separate.
  Stop on a busy source, resume that same window and replace an earlier duplicate with the later evidence.
- [Review a series](../../apps/web/src/stories/lists/collections/series-review.stories.tsx)
  `#Open` `#Review` `#Interrupted` `#RecoverReceipt`. Follow [a sparse series](../../packages/client/tests/agent-series.test.ts)
  through the gap between 2 and 4. Inspect the sources of same-name editions, select and reorder
  two, then recover a lost confirmation. Keep the receipt and show the rechecked remaining entry unselected.
  In `#SparseOrder` and `#ContinueOrder`, keep a chosen edition while the reviewer follows two incomplete
  windows. Allow eight more reads across a proposal, one at a time with the exact edition, series and cursor.
  Pause offline or hidden and respect retry delays. A changed anchor stops the check.
  After an intervening volume appears, the old gap must no longer pass review.
- [Book editions and queue](../../apps/web/src/stories/library/reading/reading-shelf.stories.tsx)
  `#Editions` `#ReadNext` `#Retry`. Keep a translation planned and distinguish two queue placements
  before and after a boundary move. A repeated save after a lost response must preserve the intended count.
- [Finish reading](../../apps/web/src/stories/library/activity/progress/reading-finish.stories.tsx)
  `#Past` `#Repeat` `#LostReply` `#InterruptedShelf`. Reopen the dated reading and the exact edition.
  Verify which parts were already saved before continuing.
- [Book report and days](../../apps/web/src/stories/library/activity/statistics/library-reading-insights.stories.tsx)
  `#BookPortrait` `#Days`. Compare two date ranges, narrow a custom length interval and change grouping.
  Preview one selected book and compare the private check-in calendar with known journal dates.
- [Reading club](../../apps/web/src/stories/lists/collections/reading-club.stories.tsx)
  `#ReadTogether` `#MissingReply`. Ask to show reactions after saving a finished reading.
  Keep the prompt closed, the reread independent and a missing reply unavailable.
  Check [partner consent and withdrawal](../capabilities/library/reading-matches.md) independently.

- [Book and edition feedback](../../apps/web/src/stories/subjects/literary-works/reading-signals.stories.tsx)
  `#Book` `#Edition` `#ChangedElsewhere` `#Author`. Save privately, share, revise and remove an answer.
  Compare unanswered warnings, explicit absence and reader reports with a verified declaration.
  [Owner and erasure acceptance](../../services/kernel/test/library/erasure-owned-graph.test.ts) exercises isolation and withdrawal.
- [Continue reader](../../apps/web/src/stories/library/continue/continue-reader.stories.tsx)
  `#RegionNavigation` `#DestinationNavigation` `#UnavailableRecovery`
- [Library continue patterns](../../apps/web/src/stories/library/continue/library-continue-patterns.stories.tsx)
  `#FractionProgress` `#PositionOnlyProgress` `#NoProgress` `#SessionOnly` `#Empty` `#Preparing`
  `#Unavailable` `#Denied` `#Navigation` `#Loading`
- [Library continue](../../apps/web/src/stories/library/continue/library-continue.stories.tsx)
  `#SavedUpdates` `#BranchingSequels` `#ChooseSequelEdition` `#Unavailable`
- [Library progress session](../../apps/web/src/stories/library/activity/progress/library-progress-session.stories.tsx)
  `#ProfileUnits` `#EmptyChanges` `#CompletedAmountHistory` `#SparseHistory` `#RetiredPair`
  `#HistoricScalar` `#Unavailable` `#UnresolvedUnit` `#WithheldSummaries` `#SignedIn`
  `#ProfileUnitsRecordingUnavailable` `#DeclaredRecordingRefused` `#LongContent`
  `#OriginalHistoryUnknownMeaning` `#Error` `#OpaqueCursor` `#SessionAccessLost`
- [Library progress](../../apps/web/src/stories/library/activity/progress/library-progress.stories.tsx)
  `#SignedIn` `#FilteredLaterPageEmpty` `#UnknownUnitLongTitles` `#Unavailable`
  `#ExplicitVersionChoice` `#UnsupportedProfile` `#UnknownUnitDetailsOpen` `#ExposureOpen`
  `#ExposureClosed` `#Empty` `#Error` `#ActiveSessionReturn` `#ActiveSessionsRefused`
  `#ActiveAccessLost` `#WorkDiscoveryRecovery` `#NoSessions`
- [Private diary](../../apps/web/src/stories/library/private-data/private-diary.stories.tsx)
  `#YearOnlyUnallocated` `#EmptyYear` `#PreparingOrUnavailable` `#PastMonth` `#BusyHistory`
  `#ReadingTimeline` `#NovemberJournal` `#PrivateWriting` `#LongMultilingualNote` `#FirstUse`
  `#FirstJournalEntry` `#CurrentSubjectUnavailable` `#SparseContinuation` `#ExactFailedSaveRecovery`
  `#JournalWriteDenied` `#AcceptedWithoutReadback` `#ConflictingRevision`
  `#ConflictRefreshUnavailable` `#HistoryUnavailable` `#ReopenWithDraft` `#AlreadyReopened`
  `#OccurrenceRetirementReview`
- [Progress history reader recovery](../../apps/web/src/stories/library/activity/progress/progress-history-reader-recovery.stories.tsx)
  `#ShortZeroDuplicatesAndLifecycle` `#FirstPageEmpty` `#LaterEmptyIndependentRecovery`
  `#SparseFirstPageWithContinuation` `#AbsentOperation` `#RetiredCurrentAuthority`
- [Progress index historical meaning](../../apps/web/src/stories/library/activity/progress/progress-index-historical-meaning.stories.tsx)
  `#MissingHistoricalMeaning` `#ExactValuesByKeyboard` `#KnownUnitUnchanged`
- [Progress log reader recovery](../../apps/web/src/stories/library/activity/progress/progress-log-reader-recovery.stories.tsx)
  `#LaterPageEmpty`

### Follows, feeds and public logs

- [Feeds](../../apps/web/src/stories/library/following/feeds.stories.tsx)
  `#BookClub`
- [Following controls](../../apps/web/src/stories/library/following/following-controls.stories.tsx)
  `#FollowAndRemove` `#UnavailableTarget` `#Pending` `#AmbiguousRetry` `#Conflict` `#Revoked`
  `#DeleteOnly`
- [Home feed](../../apps/web/src/stories/feeds/home/home-feed.stories.tsx)
  `#SignedIn` `#PartialSources` `#Preparing` `#Unavailable` `#Empty` `#Following` `#KindSelection`
  `#KindChoicesUnavailable` `#KindChoicesNextPage`
- [Library following](../../apps/web/src/stories/library/following/library-following.stories.tsx)
  `#SignedIn` `#Empty` `#HiddenTarget` `#UnfollowFailure` `#Unavailable` `#Error` `#UnfollowMenu`
  `#InactivePage` `#AfterLastUnfollow` `#FirstListRecovery`
- [Library log](../../apps/web/src/stories/library/activity/logs/library-log.stories.tsx)
  `#SignedIn` `#SignedOut` `#Refused` `#Withdrawn` `#UnavailableRecovery`
- [Library logs patterns](../../apps/web/src/stories/library/activity/logs/library-logs-patterns.stories.tsx)
  `#Snapshot` `#ConfirmDelete` `#Deleted` `#Restored` `#RestoreRefused`
- [Library my logs](../../apps/web/src/stories/library/activity/logs/library-my-logs.stories.tsx)
  `#Owner` `#Empty` `#LaterEmptyRecovery` `#Long` `#UnknownSubject` `#Denied` `#Unavailable`
  `#Preparing` `#NewestPage` `#Restarted` `#SignedOut`
- [Library private follow counts](../../apps/web/src/stories/library/following/library-private-follow-counts.stories.tsx)
  `#ReadyZero` `#ReadyNonzero` `#ContextualZero` `#DeniedContext` `#Unavailable` `#Loading`
  `#InvalidContext` `#RecoveryToFollowing` `#BackToLibrary` `#LongCountAndGuidance`
  `#IndependentRecoveryAndWithdrawal`

### Import and recovery

- [Archive collection recovery](../../apps/web/src/stories/library/collections/archive-collection-recovery.stories.tsx)
  `#TenStories` `#Upload` `#PreparingArchive` `#ArchiveReadFailed` `#Review` `#UnsealedReview`
  `#StaleReviewConflict` `#PartialResult` `#UnsupportedCollectionsRemainVisible` `#SparseContinuation`
  `#UnknownApplicationRecovery` `#CompletedResult` `#ExplicitPresentationChoice`
  `#UnsupportedArchivedPresentation` `#SealedTypeReview` `#AdoptedPresentation` `#StalePresentation`
  `#ReceivingCollectionPages` `#ReceivingCollectionFailedPage` `#ReceivingCollectionSparsePage`
  `#ReceivingCollectionEmptyPage` `#ReceivingCollectionDenied` `#ReceivingCollectionUnavailable`
  `#ExpiredRestart`
- [Archive entry recovery](../../apps/web/src/stories/library/shelf/archive-entry-recovery.stories.tsx)
  `#UploadReady` `#InterruptedUpload` `#ChooseBook` `#PopulatedReview` `#UnsupportedEvidence`
  `#SparseContinuation` `#UnknownApplicationRecovery` `#CompletedResult` `#MatchPrivateNote`
  `#RestorePrivateNote`
- [Archive progress recovery](../../apps/web/src/stories/library/activity/progress/archive-progress-recovery.stories.tsx)
  `#UploadReady` `#PopulatedReview` `#UnsupportedEvidence` `#ChooseBook` `#SparseContinuation`
  `#UnknownApplicationRecovery` `#CompletedResult` `#InterruptedRemoval`
- [Personal anilist import](../../apps/web/src/stories/library/imports/personal-anilist-import.stories.tsx)
  `#ScoreReviewConsentAndReadback` `#ObservedPreviousAndFirst` `#FailedPreviousExactRetry`
  `#RetainedEdgeFirst` `#ReplacementCleanupUnknown` `#ReplacementCleanupUnavailable`
  `#CatalogueReview` `#ScoreScaleAndPreview` `#JumpToUnreviewedTitle`
- [Personal bangumi import](../../apps/web/src/stories/library/imports/personal-bangumi-import.stories.tsx)
  `#BookReview` `#ReviewedSetNeedsConsent` `#JumpToEditedTarget` `#ObservedPreviousAndFirst`
  `#FailedPreviousExactRetry` `#RetainedEdgeFirst` `#ReplacementCleanupUnknown`
  `#ReplacementCleanupUnavailable` `#ExpiredPage`
- [StoryGraph and Goodreads book transfer](../../apps/web/src/stories/library/imports/book-transfer.stories.tsx)
  `#StoryGraph` `#Interrupted`
- [Page-by-page Goodreads import](../../apps/web/src/stories/library/imports/personal-goodreads-import.stories.tsx)
  `#ChooseSource` `#CatalogueEditions` `#MatchingEditions` `#PreviewAndConfirm` `#RetryOriginal`
- [Personal mal import](../../apps/web/src/stories/library/imports/personal-mal-import.stories.tsx)
  `#ScoreConsent` `#ObservedPreviousAndFirst` `#FailedPreviousExactRetry` `#RetainedEdgeFirst`
  `#XmlIntakeAndReview` `#JumpPastRecordedSkip`
- [Vndb import](../../apps/web/src/stories/library/imports/vndb-import.stories.tsx)
  `#CatalogueReview` `#Upload` `#Review` `#LargeLibrary` `#JumpToUnrecordedChoice` `#ScoreReview`
  `#EditSavedMatch` `#UnchangedReopen` `#ChangedReimport` `#Results` `#RemovedReceipts`
  `#WithdrawnReceipts` `#LibraryReturn` `#OtherViewer` `#ReplacementCleanupMissing`
  `#ReplacementCleanupUnknown` `#ReplacementCleanupUnavailable` `#RefusedReplacementReview`
  `#ImportDeadline` `#ResumeRemaining` `#DifferentMember`

### Subject, Settings and Zone entry points

- [Library subject return context](../../apps/web/src/stories/subjects/library-and-rating/library-subject-return-context.stories.tsx)
  `#RealmReader` `#CurrentReaderView` `#CanonicalFallback` `#PrivateParametersExcluded`
- [Settings page](../../apps/web/src/stories/account/settings/settings-page.stories.tsx)
  `#SignedIn` `#StaleVisibility` `#SavedVisibility` `#CollectionsClosed` `#SignedOut`
- [Subject labels](../../apps/web/src/stories/subjects/library-and-rating/subject-labels.stories.tsx)
  `#NoLabels` `#PickerOpen` `#UndoVisible` `#ThreeLabels` `#ThirtyTwoLabels`
- [Subject library controls](../../apps/web/src/stories/subjects/library-and-rating/subject-library-controls.stories.tsx)
  `#LoadedCollectionChoices` `#LabelPickerAndAssignment` `#LabelRemoveAndUndo`
- [Subject library view](../../apps/web/src/stories/subjects/library-and-rating/subject-library-view.stories.tsx)
  `#DetailsSignedOut` `#DetailsSignedIn` `#RealmCredits` `#RelationsSignedOut`
- [Subject](../../apps/web/src/stories/subjects/subject-page/subject.stories.tsx)
  `#CollectionMenuOpen` `#ExposureOpen` `#ExposureClosed` `#UndoAfterLibraryRemoval` `#UndoRestored`
  `#RestoreOccupied` `#RestoreStale` `#RestoreExpired`
- [Zone](../../apps/web/src/stories/zones/reader/zone.stories.tsx)
  `#Home` `#Subject` `#UnknownZone` `#PrivateOwner` `#Unavailable`
