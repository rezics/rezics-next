# Which four finishes are missing?

[Current contract](../../capabilities/library/reported-year-summary.md#coverage-installation-and-lifecycle)
· [Private diary windows](../../capabilities/library/consumption-diary.md#web-window-navigation)
· [History and correction](../../../apps/web/src/library/activity/private-diary/README.md#reviewing-missing-finish-dates)

A reader sees four missing finish dates while checking a yearly goal. Opening that year will
never find them. The year view requires an explicit year. Even the row below December
already has a year. Those four completions may belong to four different years.

## What a log can tell us

[Letterboxd’s guide to watching and logging](https://support.letterboxd.com/hc/en-us/articles/15178778774543-What-s-the-difference-between-marking-a-film-watched-and-logging-it)
distinguishes marking a film watched from adding a dated viewing to the diary.
Acknowledging an old viewing without committing to a day is useful. A reader with the
same uncertainty should be able to leave a finish blank. In REZICS, a completed session
already exists and can later receive a date without creating another completion.

In [Jellyfin 10.10.7’s user item data](https://github.com/jellyfin/jellyfin/blob/v10.10.7/MediaBrowser.Controller/Entities/UserItemData.cs#L50-L71)
the play count, played flag and nullable last play date are separate. Its
[mark-played action](https://github.com/jellyfin/jellyfin/blob/v10.10.7/Jellyfin.Api/Controllers/PlaystateController.cs#L63-L98)
accepts an optional date ([GPL v2](https://github.com/jellyfin/jellyfin/blob/v10.10.7/LICENSE)).
For deciding whether to play a film again, that compact state can answer the question on
the item itself. Given two viewings and one last date, it cannot tell us which earlier
viewing the reader wants to correct. That limitation concerns these fields alone.

[BookWyrm 0.7.5’s reading handler](https://github.com/bookwyrm-social/bookwyrm/blob/v0.7.5/bookwyrm/views/reading.py#L117-L147)
distinguishes the edition from the individual readthrough and parses dates in the user’s
time zone. Its [source license](https://github.com/bookwyrm-social/bookwyrm/blob/v0.7.5/LICENSE.md)
is the Anti-Capitalist Software License. The useful detail is the readthrough identity.
Keep that distinction, even for two readings of the same edition. Our journal stores
Gregorian components directly. A remembered month needs no clock or time zone.

These comparisons come from public help and versioned source. I did not change a remote
account or exercise those products’ private histories.

## A correction with a known month

In a constructed private Web visit, 2026 starts at one finish toward a target of eight.
The first page contains an active reading, an abandoned reading, a year-only 2026 finish
and a June 2025 finish recorded in December 2026. None belongs in the review.
Dropping Next would make the four missing entries on the second page unreachable.

Two readings there share the title and the November 13 recording day. One started at
08:20 UTC. The 18:30 reading names the 2024 paperback. The reader remembers finishing
the paperback in November but cannot recall the day. Save `2026-11` on that session alone.

| Report value | Before | After |
| --- | ---: | ---: |
| Missing finish dates across all years | 4 | 3 |
| Completed in 2026 | 1 | 2 |
| November 2026 | 0 | 1 |
| 2026 with no known month | 1 | 1 |
| Distinct works completed in 2026 | 1 | 1 |

In a separate visit from Reading Insights, entering only 2026 raised the year-only row
to two and left November at zero. A guessed day would misstate precision even when the month
total happened to be right. A date in 2025 would reduce the missing count while leaving
the 2026 target unchanged. Return to the original report and read its totals again.

## Reviewing another entry

Insights and Goals put the all-years count and review link before the months. History
also offers the review directly. On a wide screen the scope sits beside the timeline.
On a phone it precedes the results. Next stays available on an empty page when the diary
supplies a continuation. Returning from an unchanged reading focuses that same reading.
When it leaves the results, the heading and page status orient the reader without
selecting the next occurrence of the same title.

The count is an owner-wide observation. Each review page is a fresh, bounded diary read.
It cannot certify that a previous report is still current or identify every match in one
request. Unsupported populated dates remain separate, and unavailable date data cannot
establish an empty result. For a large archive with one distant undated reading this
approach can require many visits. A direct indexed native filter would help in that
case. The current route does no background traversal and keeps no private index.
