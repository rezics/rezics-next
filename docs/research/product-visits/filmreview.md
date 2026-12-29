# Which screenings still need a decision?

[Current contract](../../capabilities/library/consumption-diary.md#transfer-a-letterboxd-diary-row)

Someone moving ten years of viewing history can spend an evening just identifying films.
**Prepare several screenings and save one at a time.** Download private progress before
leaving. On return, compare the export with that file and check the sessions you care
about. Keep the source archive. This transfer will leave out ratings, tags and prose.

The [first visit](screenmove.md) established what the eight columns can support. In the earlier
History dialog I could recover a lost reply, open the saved session and move to another row.
Clearing and reopening the same CSV offered the very first row for matching again. Even if the
native receipt could protect me against another start, the page had lost my place, my date
corrections and every comparison I had made.

## What counts as progress?

| Evidence | Decision it changes |
| --- | --- |
| [Letterboxd’s yearly totals](https://support.letterboxd.com/hc/en-us/articles/15178803712527-Why-does-my-films-total-differ-from-my-diary-entries-total) count a film once and a diary entry for each screening. A [watched flag](https://support.letterboxd.com/hc/en-us/articles/15178778774543-What-s-the-difference-between-marking-a-film-watched-and-logging-it) can exist without any date. | Count rows. Cross-reference similar screenings and let the viewer revisit a skip. Reusing a film leaves the version and viewing date up to each screening. |
| [Trakt’s importer announcement](https://forums.trakt.tv/t/import-from-imdb-letterboxd-tv-time-csv-or-json-files/32483) describes taking history and watchlists from other services with repeat imports. People in the thread ask about duplicates. One [date report](https://forums.trakt.tv/t/issue-with-letterboxd-import/41685) describes a day moving during import. | Make a second pass useful without automatically resending earlier writes. Retain just the reported calendar precision. Preserve an unknown day even when a precise log timestamp exists. |
| [TMDB’s lookup guide](https://developer.themoviedb.org/docs/finding-data) distinguishes title search across names from lookup using supported external identifiers. Its [detail flow](https://developer.themoviedb.org/docs/search-and-query-for-details) follows a selected result. [Regional release rules](https://developer.themoviedb.org/reference/discover-movie) can yield different dates. | A plausible title and year can still describe two releases or cuts. Keep the indexed work and optional version visible at confirmation. A year disagreement may exclude a real match. Leave that case to manual resolution. Treat the diary link as opaque and never send it to a lookup service. |

I read public Letterboxd help and TMDB documentation. Trakt’s forum redirected to support
during the visit. The indexed announcement and user reports establish a design concern,
without establishing today’s importer behavior. I did not import into any external account.

I also read the [MIT-licensed](https://github.com/osteotek/obsidian-letterboxd-sync/blob/ca7028688e4c3544bd442dea2fa30aa342a94883/LICENSE)
Obsidian Letterboxd Sync [importer](https://github.com/osteotek/obsidian-letterboxd-sync/blob/ca7028688e4c3544bd442dea2fa30aa342a94883/src/importer.ts#L39-L67).
Checking for an existing note before doing work saves time for a film notebook.
The [loop](https://github.com/osteotek/obsidian-letterboxd-sync/blob/ca7028688e4c3544bd442dea2fa30aa342a94883/src/importer.ts#L86-L117)
checks for cancellation between items and reports progress after each outcome. Keep that
stopping point here. Skipping an entire film because a note exists would erase the distinction
between its first showing and a later rewatch. A private journal needs the exact session.

## Try to break the shortcut

Suppose the same person watched two cuts of Brazil on the same day. Two rows have the same
title, year, rewatch mark and viewing date. A third repeats the first link. Deduplicating by
title and date loses a screening. Accepting every row adds one. Suppress the repeated link
and show the other two separately. If the repeated link gives a different viewing date,
hold both rows for source repair. If two distinct links actually describe the same event,
only the viewer can decide to skip one after checking earlier viewings.

Now save the first cut, lose the reply and correct the export before returning. A saved row
number may point to another film. The viewer, opaque entry and screening details survive sorting. Keep a possible prior write visible for inspection even if the source changed.
A changed unsaved choice needs fresh review. A saved draft can propose the month again but
cannot select a catalogue item. Even a fully matching reference needs a fresh owner read.
A match establishes what exists now. It cannot prove which command caused it.

For a one-click migration I would need durable per-viewer source receipts with an explicit
policy for corrected entries, supported historical dates and a way to resolve uncertain
commands after losing the visit. Here an interrupted save can leave an active session or
a completed one without a date. Use the original retry while it exists. After that, check
the session and correct it through the existing editor. The local JSON is editable and
may be stale. The account comparison helps catch mistakes. Keep that file private.

## Returning to the queue

I used the [History fixture](../../../apps/web/src/stories/library/private-data/film-transfer.stories.tsx)
in Chromium at 1280 × 900 with a keyboard and at 390 × 844 with touch. The visits used
synthetic records and the normal Web import dialog. They establish browser behavior with
constructed responses. They cannot establish production receipt retention or delivery.

1. Prepare Brazil (1985), Director’s cut, on 2020-02-29. Keep a draft. On a fictional
   namesake from 2021, choosing the first film shows the year disagreement. Select the
   second work. February 31 blocks review. Keep just 2023-02 and continue. The repeated
   link has no action. Skip a distinct possible repeat for later.
2. Save the first draft. The fixture loses the journal reply. Download progress, dismiss,
   reopen and retry. The same session ends in 3026 and reads back the original date.
   Reusing its work on another row leaves both cuts available.
3. Import the changed CSV and compare progress. With one log date changed, one viewing
   date corrected and the skipped row removed, the dialog reports two changed and one
   missing. The first reference still leads to inspection. A conflicting year on a repeated
   link prevents the first copy from being used as an arbitrary winner.
4. Reorder the original export and load the file from the uncertain save. The first cut
   moves to row two and can only be checked. Its current session matches. The draft now in
   row one offers February again and requires a new film choice. Save and read session
   3027. On page two choose Love Conquers All for a different rewatch and leave the date
   blank. Session 3028 opens as completed with that version in the private film journal.

A separate visit with 5,000 rows reached row 5,000 directly on page 625 and narrowed the list
to drafts. One extra row rejected the entire file. A progress file repeating a link and a file
for a different account were refused. In a fresh fixture without the saved session, the read
reported unavailable and did not offer to create a replacement. In a supplemental visit I
withdrew the progress grant through the fixture’s page context after losing a reply.
The retry and import controls disappeared. Restoring the grant returned to a blank picker.
With progress downloaded before withdrawal, I could reopen the reordered CSV and check
the first session without retrying the write. I then saved the other screening. The new
progress file contained two session references and the original skip.
