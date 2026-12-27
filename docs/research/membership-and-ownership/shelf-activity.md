# How activity changes the order of a shelf

[Current contract](../../../services/kernel/src/library/shelf-contract.md)

An explicit edit, a reading event and a newly available release change different things. Compare the signal each shelf uses.

## Observed implementations

### Jellyfin: resume list plus embedded per-user state

**Ordering and activity.** [`Jellyfin.Api/Controllers/ItemsController.cs`, `GetResumeItems`][j-items] constructs a resumable-items query ordered by `DatePlayed DESC`, accepts `startIndex`/`limit`, and returns item DTOs with configurable user-data inclusion. It excludes virtual items and applies the requesting user's library preferences. An optional switch excludes currently playing items; that is a playback-device concept, not a REZICS reading-session state.

[`Emby.Server.Implementations/Session/SessionManager.cs`][j-session] updates `LastPlayedDate` on playback start with a rewatch qualification, and on progress/stop when playback reaches completion or a resumable position. Failed stops do not update it. Thus media recency is driven by accepted playback activity rather than catalogue metadata edits. These thresholds and automatic completion are Jellyfin behavior, not requirements for REZICS.

**Selection and field shape.** [`MediaBrowser.Model/Dto/UserItemDataDto.cs`][j-dto] exposes `PlaybackPositionTicks`, `PlayedPercentage`, `PlayCount`, `Played`, `LastPlayedDate` and related user fields. [`Emby.Server.Implementations/Library/UserDataManager.cs`][j-user] resolves current per-user/item data keys and can overlay the most recently played eligible alternate version's resume data. [`MediaBrowser.Controller/Library/VersionPlaybackSelector.cs`][j-selector] selects by greatest last-played time, keeping the first encountered candidate on ties. This is evidence for an explicit winner rule, but it is not a history of rereads with distinct durable reading-session IDs.

**Batching, indexes and privacy.** `GetUserDataBatch` in `UserDataManager.cs` gathers missing item IDs and fetches their rows in one user-filtered query. The DTO endpoint delivers the page and user data together. [`src/Jellyfin.Database/Jellyfin.Database.Implementations/ModelConfiguration/UserDataConfiguration.cs`][j-index] defines a compound key including item, user and custom key, plus user/item/date and other predicate indexes. Those indexes support its own query shapes; they do not establish a bounded account-wide REZICS activity seek. [`Jellyfin.Api/Helpers/RequestHelpers.cs`, `GetUserId`][j-auth] defaults to the authenticated user and requires administrator status to request another user's data. REZICS should retain its own owner authorization rather than adopt that administrator exception.

**Disappearance and recreation.** [`Jellyfin.Server.Implementations/Item/ItemPersistenceService.cs`][j-persistence] detaches user data to a placeholder when deleting items, preserves a retention date, and can reattach matching user-data keys when an item returns. Reconciliation chooses recent user state rather than blindly duplicating it. [`Emby.Server.Implementations/ScheduledTasks/Tasks/CleanupUserDataTask.cs`][j-cleanup] can purge detached rows older than 90 days when that task runs. This demonstrates that media membership and private progress have separate lifecycles; its metadata-key reconciliation and retention period are not REZICS requirements.

### Audiobookshelf: current progress separated from listening history

**Ordering and activity.** [`server/utils/queries/libraryFilters.js`, `getMediaItemsInProgress`][a-filters] builds Continue Listening/Reading shelves from unfinished progress, ordered by progress descending. [`server/utils/queries/libraryItemsBookFilters.js`][a-book-filters] maps that sort to `mediaProgresses.updatedAt`, joins progress for `user.id`, filters positive audio time or ebook progression, and honors `hideFromContinueListening` on home shelves. Book permissions are also applied. This is a current-state timestamp used as a sort key, separate from item creation/update ordering.

[`server/models/MediaProgress.js`][a-progress] stores `currentTime`, `duration`, `isFinished`, `ebookLocation`, `ebookProgress`, `finishedAt`, `hideFromContinueListening` and timestamps. Its legacy JSON exposes update/start times as epoch milliseconds. `applyProgressUpdate` saves changed state, supports resetting completion and clears the hidden flag when audio position changes. Local-sync payloads can explicitly restore `updatedAt`; consequently client/offline time can affect its order. REZICS already has authoritative command time and should not inherit that override.

**Sessions and batching limits.** [`server/models/User.js`][a-user] finds current progress for a media item and updates it, creating a row if absent. Rereading can reset that current state rather than creating REZICS-style session identities. Listening history is exposed separately by [`server/controllers/MeController.js`][a-me]. The implementation is not evidence that concurrent active reading sessions should be forbidden or that an arbitrary first session is a suitable winner.

[`server/controllers/LibraryController.js`, `getUserPersonalizedShelves`][a-library] returns multiple shelf groups in one request. However, its in-progress item JSON is not equivalent to a full session embedded in every card. `User.toOldJSONForBrowser` can deliver the user's entire progress array separately, and `getAllLibraryItemsInProgress` in `MeController.js` filters cached user progress, loads matching items, then sorts/slices in memory. That latter path explicitly leaves query-level sort/limit as future work. It skips missing items rather than manufacturing cards. These are useful API-shape comparisons, not bounded-read designs to copy.

**Maintenance.** `MediaProgress.js` defines an `updatedAt` index and a compound `(userId, mediaItemId, isFinished, currentTime)` index. Updates persist the current row and user-cache maintenance accompanies writes/removals. It demonstrates stored recency and current-state reuse, but does not prove a bounded query for an account shelf ordered by the maximum of entry and progress activity. The [official API reference](https://api.audiobookshelf.org/#get-a-library-39-s-personalized-view) documents personalized shelves; the pinned source above is the authority for the observed SQL and serialization behavior.

### Komga: card progress and maintained per-user aggregates

**Ordering and field shape.** [`komga-webui/src/views/DashboardView.vue`, `setupLoaders`][k-dashboard] requests Keep Reading books with in-progress status and `readProgress.readDate,desc`; Recently Read uses completed status with the same sort. Catalogue-created and release-date shelves are separate. [`komga/.../infrastructure/jooq/main/BookDtoDao.kt`][k-book-dao] maps both read-date and last-modified sorts and left-joins progress by book and user while assembling book DTOs. [`komga/.../interfaces/api/rest/dto/BookDto.kt`][k-dto] embeds nullable `readProgress` containing page, completed, read date, creation/modification times and device identifiers; book media supplies page count. No client request per card is required. The [official progress guide](https://komga.org/docs/guides/read-progress/) confirms user-separated progress and card indicators.

**Selection, rereads and writes.** [`komga/.../domain/model/ReadProgress.kt`][k-model] represents one current book/user progress. [`komga/.../infrastructure/jooq/main/ReadProgressDao.kt`][k-progress] upserts that pair, replacing page/completion/read date and setting modification time. [`komga/.../domain/service/BookLifecycle.kt`][k-lifecycle] records a page or completion and deletes progress when marking unread. Its progression import path rejects an incoming read date older than the saved one. There is no winner among multiple durable reread sessions in this model. [`komga/.../interfaces/api/rest/BookController.kt`][k-controller] uses the principal's user and content restrictions for progress commands; book queries likewise scope embedded state by the principal.

**Materialization and its limits.** `ReadProgressDao.kt` transactionally maintains `READ_PROGRESS_SERIES` on saves and deletes, including read/in-progress counts and maximum read date. Its current maintenance deletes/rebuilds affected aggregate rows from books/progress; that work can grow with the series and is unsuitable as a constant-row REZICS write recipe. [`komga/.../infrastructure/jooq/main/BookCommonDao.kt`, `getBooksOnDeckQuery`][k-common] consumes that summary to find the first unread book in a partly read series with no book in progress, ordering by series recency. On Deck is a different surface from Keep Reading.

`BookDtoDao.findAllOnDeck` uses page-size/offset and a count query. [`V20210914111439__read_progress_read_date.sql`][k-migration] establishes the book/user primary key and backfills read date from last modification. [`V20220715213721__perf_indices.sql`][k-index] adds an index on progress modification time; [`V20261002174155__missing_indices.sql`][k-user-index] adds user indexes. These are concrete indexing and backfill patterns, not evidence that offset/count or unbounded aggregate rebuilding meets REZICS's cost model.

## Shared patterns and database evidence

The implementations share four useful patterns: per-user current progress stored separately from catalogue metadata; a stored reading/playback timestamp; a single response or batch path for card state; and explicit maintenance of indexes, caches or derived summaries on progress writes. They differ on progress eligibility, completion thresholds, offline timestamps and rereads. None of these three sources supplies REZICS's exact maximum-of-entry-and-progress rule or its multiple-active-session contract.

PostgreSQL's official documentation supplies the relevant database constraints:

- [Multicolumn indexes](https://www.postgresql.org/docs/18/indexes-multicolumn.html): leading equality keys and then the range key determine a B-tree's useful scan bounds. Put route/account, and status for filtered pages, before shelf activity.
- [Indexes and ordering](https://www.postgresql.org/docs/18/indexes-ordering.html): an index matching order plus limit can fetch the leading rows without sorting the whole relation. Mixed ascending/descending order needs a matching index definition. An index on entry time alone cannot order a maximum involving another table's progress time.
- [Limit and offset](https://www.postgresql.org/docs/18/queries-limit.html): ordering must be unique for predictable pages; skipped offset rows still require computation. A stable subject-ID tiebreaker and keyset seek fit a growing shelf better than offset plus total count.
- [Date/time types](https://www.postgresql.org/docs/18/datatype-datetime.html): `timestamptz` has microsecond resolution. Passing a cursor key through JavaScript `Date` can discard precision present in the stored key.
- [Transaction isolation](https://www.postgresql.org/docs/18/transaction-iso.html): repeatable read supplies a consistent transaction snapshot. It does not preserve that snapshot across independent HTTP requests.

[a-book-filters]: https://github.com/advplyr/audiobookshelf/blob/edb1f7efc92ecacdef51aafb4d9d5054ce10604f/server/utils/queries/libraryItemsBookFilters.js
[a-filters]: https://github.com/advplyr/audiobookshelf/blob/edb1f7efc92ecacdef51aafb4d9d5054ce10604f/server/utils/queries/libraryFilters.js
[a-library]: https://github.com/advplyr/audiobookshelf/blob/edb1f7efc92ecacdef51aafb4d9d5054ce10604f/server/controllers/LibraryController.js
[a-me]: https://github.com/advplyr/audiobookshelf/blob/edb1f7efc92ecacdef51aafb4d9d5054ce10604f/server/controllers/MeController.js
[a-progress]: https://github.com/advplyr/audiobookshelf/blob/edb1f7efc92ecacdef51aafb4d9d5054ce10604f/server/models/MediaProgress.js
[a-user]: https://github.com/advplyr/audiobookshelf/blob/edb1f7efc92ecacdef51aafb4d9d5054ce10604f/server/models/User.js
[j-auth]: https://github.com/jellyfin/jellyfin/blob/02c2951eb72d7282ff9e1c7610489edb924898c3/Jellyfin.Api/Helpers/RequestHelpers.cs
[j-cleanup]: https://github.com/jellyfin/jellyfin/blob/02c2951eb72d7282ff9e1c7610489edb924898c3/Emby.Server.Implementations/ScheduledTasks/Tasks/CleanupUserDataTask.cs
[j-dto]: https://github.com/jellyfin/jellyfin/blob/02c2951eb72d7282ff9e1c7610489edb924898c3/MediaBrowser.Model/Dto/UserItemDataDto.cs
[j-index]: https://github.com/jellyfin/jellyfin/blob/02c2951eb72d7282ff9e1c7610489edb924898c3/src/Jellyfin.Database/Jellyfin.Database.Implementations/ModelConfiguration/UserDataConfiguration.cs
[j-items]: https://github.com/jellyfin/jellyfin/blob/02c2951eb72d7282ff9e1c7610489edb924898c3/Jellyfin.Api/Controllers/ItemsController.cs
[j-persistence]: https://github.com/jellyfin/jellyfin/blob/02c2951eb72d7282ff9e1c7610489edb924898c3/Jellyfin.Server.Implementations/Item/ItemPersistenceService.cs
[j-selector]: https://github.com/jellyfin/jellyfin/blob/02c2951eb72d7282ff9e1c7610489edb924898c3/MediaBrowser.Controller/Library/VersionPlaybackSelector.cs
[j-session]: https://github.com/jellyfin/jellyfin/blob/02c2951eb72d7282ff9e1c7610489edb924898c3/Emby.Server.Implementations/Session/SessionManager.cs
[j-user]: https://github.com/jellyfin/jellyfin/blob/02c2951eb72d7282ff9e1c7610489edb924898c3/Emby.Server.Implementations/Library/UserDataManager.cs
[k-book-dao]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/main/kotlin/org/gotson/komga/infrastructure/jooq/main/BookDtoDao.kt
[k-common]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/main/kotlin/org/gotson/komga/infrastructure/jooq/main/BookCommonDao.kt
[k-controller]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/main/kotlin/org/gotson/komga/interfaces/api/rest/BookController.kt
[k-dashboard]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga-webui/src/views/DashboardView.vue
[k-dto]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/main/kotlin/org/gotson/komga/interfaces/api/rest/dto/BookDto.kt
[k-index]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/flyway/resources/db/migration/sqlite/V20220715213721__perf_indices.sql
[k-lifecycle]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/main/kotlin/org/gotson/komga/domain/service/BookLifecycle.kt
[k-migration]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/flyway/resources/db/migration/sqlite/V20210914111439__read_progress_read_date.sql
[k-model]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/main/kotlin/org/gotson/komga/domain/model/ReadProgress.kt
[k-progress]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/main/kotlin/org/gotson/komga/infrastructure/jooq/main/ReadProgressDao.kt
[k-user-index]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/flyway/resources/db/migration/sqlite/V20261002174155__missing_indices.sql
