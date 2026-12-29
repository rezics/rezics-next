# Web import review interfaces

The private Library import routes let an owner select a source, understand a match, seal the intended changes and
recover from a refused or uncertain operation. The official catalogue queue lets an authorized reviewer inspect
source evidence and make or revisit a decision. Each route's installed producer and visit still own authority,
source mapping and exact retry.

## Route and Storybook inventory

| Entry point                    | Mounted composition and Storybook                                                                                                            | Priority and contract                                                                                                                                                                                                                |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/library/import-goodreads`    | `GoodreadsImportPage`, Library / Imports / Book Transfer and Goodreads Import | First. [StoryGraph and Goodreads](../../../../../docs/capabilities/library/import-goodreads.md) match ISBN candidates across pages and require independent private detail consent. The page-by-page option accepts saved choices. |
| `/library/import-anilist`      | `PersonalAniListImportPage`, Library / Imports / AniList Import and label adoption                                                           | First. Mature paging and per-page review. Keep source scale, labels and vote consents independent. Keep retained JSON replacement and cleanup.                                                                                       |
| `/library/import-bangumi`      | `PersonalBangumiImportPage`, Library / Imports / Personal Bangumi Import and label adoption                                                  | First. JSON validation, retained page navigation and provider-specific score and label evidence.                                                                                                                                     |
| `/library/import-mal`          | `PersonalMalImportPage`, Library / Imports / Personal MAL Import and label adoption                                                          | First. XML browser read, two media kinds, separate consent and independent write/readback. Keep acknowledged and unattempted effects distinguishable.                                                                                |
| `/library/import-vndb`         | `PersonalVndbImportPage`, Library / Imports / VNDB Import                                                                                    | First for file selection and batch review. The responsive action area, cumulative effects, retained address and current Library return are mature. Keep its offset paging and bounded current Library read.                          |
| `/imports/review`              | `ProviderQueueJourney`, Imports / Official Review / Review Queue, Review Decisions and Person Comparison                                     | Second batch. Named Context, current versus proposed values, exact candidate selection, sealed accept/reject and partial results. Person identity review stays in the same visit with independent evidence and publication readback. |
| `/library/recover-archive`     | `ArchiveEntryRecoveryView` and `PassageNotebookRestore`, Library / Personal Library / Archive Recovery                                       | Upload, bounded mapping, sealed row review and current readback. The nested notebook keeps its own selection and restore.                                                                                                            |
| `/library/recover-collections` | `ArchiveCollectionRecoveryUpload`, `ArchiveRecoveryReview` and `ArchiveRecoveryResults`, Library / Collections / Archive Collection Recovery | Ordered source occurrences, separately admitted notes and placement, retained exact apply and current receiving Collection.                                                                                                          |
| `/library/recover-progress`    | `RecoveryJourney` and `RecoveryReview`, Library / Progress / Archive Progress Recovery                                                       | The selected historical occurrence is compared with its current profile. Confirmation creates one fresh Session and keeps unsupported facts as evidence.                                                                             |
| `/my/footprints`               | `FootprintPage` mounts `LauncherImport`                                                                                                      | Stream a Launcher export, retain the acknowledgement count and retry at the first unsaved entry.                                                                                                                                     |

No comparable selection flow is mounted on a separate acquisition route. The official queue is linked from the
staff workspace. Its correction handoff uses the mounted Subject editor and returns to the exact queue candidate.
On-demand provider acquisition through the CLI and the catalogue Source reader are adjacent workflows.

## Choosing and confirming a private import

The [Goodreads and BookWyrm study](../../../../../docs/research/membership-and-ownership/personal-libraries.md) of 2026-10-28 distinguishes
reading status from personal shelves. The [2026-11-21 comparison](../../../../../docs/research/communities/responsibilities.md)
records BookWyrm per-item retry and OpenRefine candidate judgments. Keep source evidence beside each decision.
A shelf name alone never chooses an Edition or a reading state. Show an unresolved match, a preserved entry and
a saved change as different outcomes.

At file selection, offer other admitted destinations with their formats in one disclosure. Omit the current
provider and hide the disclosure when no alternatives remain. Opening it loads no provider data. Keep it outside
review, confirmation and results. The step indicator shows position, with only the current label visible at phone
width. Review shows the number of choices eligible for confirmation. AniList, Bangumi and Goodreads retain choices across
pages. Whole-file book transfers split one confirmed selection into bounded groups. Page-by-page Goodreads confirms up to eight at once. MyAnimeList confirms the displayed page. Return goes to Library except for VNDB's existing
current Library landmark. Retained addresses and independent score, note and label consent stay with
each provider.

Check the original file size before reading bytes. Missing, oversized or unreadable files stay at intake with an
error on the field. Whole-file matching projects five catalogue cells per row. Page-by-page Goodreads sends the UTF-8 CSV to native preview. A sealed confirmation settles only when
every reviewed ordinal has one outcome for its exact Edition and state. An incomplete or unrelated reply leaves
the same confirmation available for retry. An expired confirmation requires fresh review. A failed return to
review keeps the previous results and retries the same coordinate. A denied visit clears private evidence.

## Shared components

- `ImportFileField` composes the UI Library's `FileDropzone` with its visible source-specific guidance, input label
  and accessible local validation. The provider, archive, Passage Notebook and Launcher routes use the field. JSON readers and the MAL XML reader
  fence a returned local read to the current selection. Goodreads decodes bounded UTF-8 separately. VNDB reports
  its local read failure through its existing review controller. No file or command is sent on a local read failure.
- `ImportReviewHeader` gives all personal review pages a named stage and an announced, focusable window
  summary. The caller retains its count, coordinate and selected effects. `ImportTargetPicker` serves Bangumi,
  AniList and MyAnimeList where manual matching is admitted, including the independent AniList label review. VNDB reads the exact search selection. Goodreads
  offers only Editions from its preview.
- `ImportRetainedUpload` opens a private handle independently of the file preview form. AniList and Bangumi preserve their handle admission. MyAnimeList retains its format check before loading the existing evidence.
- `ImportJourney` and `ImportDetails` show the stage and disclose evidence. [Review page navigation](review-and-retry.md#review-page-navigation)
  uses `importReviewPages` for all five personal providers. `ImportPageNavigation` covers irregular windows.
  `ImportPageReadRecovery` retries the failed read.

- `ImportBatchList` and `ImportBatchItem` present each sealed choice or result together with its provider-owned
  outcome, evidence and recovery controls. Personal import, archive Entry and Collection recovery, and the official queue use the list. The VNDB
  result identity still includes its distinct effect and review ID. The provider results preserve subject concealment.
- `ImportComparison` places each named evidence source in its own section within the official queue's statement
  comparison, the Bangumi/VNDB Person comparison and archive Progress recovery. Source order is preserved when the columns stack.
- `ImportDeparture` owns focus, staying and route blocking while there is import evidence. Library source callers
  supply synchronous discard or VNDB's awaited departure decision. Archive Collection and Progress reuse the dialog
  while keeping archive cancellation separate. `ImportAction` and `ImportCheck` keep the same wrapping and labels
  across the four bounded review journeys and the VNDB Library return.

## Focused acceptance handoff

The Goodreads mounted test covers local read failure, replacing the file, two-page review, exact Edition choice and
retry. The MyAnimeList mounted test covers local read failure and a successful replacement. Follow with the
mounted AniList, Bangumi, MyAnimeList and VNDB suites and the provider review results and Context-choice suites.
Check the Goodreads and MyAnimeList page stories at phone390 and desktop1280 for file drop, review focus and
confirmation and the official Evidence, Partial Results and Person Comparison stories for narrow-screen evidence and
recovery. The integration owner schedules these checks once against the combined source revision.

Before the local memory stop, Goodreads passed 7 tests. A clean baseline at `fb3b7ebcb2989` reproduced the AniList
score-format control fixture failure, Bangumi expired-evidence fixture failure, MyAnimeList missing
`progressMeasures` fixture and VNDB Library-return copy assertion. Local Storybook indexed the Goodreads and
MyAnimeList stories. Browser verification was interrupted before a complete flow. Run the remaining verification
on the shared Storybook and approved Web runner.

## Adjacent owners

- **#01 Shared UI.** The five file fields rely on `@rezics/ui/file-dropzone` sending the same input-change events
  after a drop as the native chooser. Keep the supplied input ref, label, described-by tokens, drop rejection and
  disabled state. The product stories are owned here and require no shared catalogue changes.
- **#07 Library and Collections.** Import target pickers in `personal-{anilist,bangumi,mal,list}-import` use
  `CopyEditionPicker` for authorized bounded subject lookup, currently with copy-specific wording. A generalized
  picker should accept the caller's label and hint while returning the exact selected Subject and clearing it on
  free text edits. Collection selection, copy editing and general shelf bulk actions belong to their Library owner.
- **#11 Catalogue contribution.** `routes/subjects/$id_.$slug_.edit.tsx` consumes the queue's exact candidate return.
  Keep Subject, property, candidate, current Context and the queue return through a correction. Editorial
  field changes and submission stay with the editor. The import queue owns comparison, accept and reject.

The [provider review contract](../../features/import-review/README.md) records official queue custody. The
[Library area](../../../../../docs/areas/library.md) and [Imports area](../../../../../docs/areas/imports.md)
record native and release acceptance.
