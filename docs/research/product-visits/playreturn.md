# Which plays belong in October?

[Current contract](../../capabilities/catalogue/games.md#review-time-played)

A player returns to a card after trying the Windows port. They enter several October plays on
November 3, including two ten-minute plays on the same day. One older session needs another ten
minutes. A shelf that links only to current progress drops the earlier plays. Grouping everything
by title instead puts time on the wrong release.

**Start with one tracked release and review its private Footprints.** The activity subject can
span many progress sessions and include plays without a session. A platform is an additional
constraint the player can choose. Inferring it from the card's name would silently assign a
platform to a report that never specified one.

## What the other products know

[Playnite 10.34](https://github.com/JosefNemec/Playnite/blob/10.34/source/PlayniteSDK/Models/Game.cs)
([MIT](https://github.com/JosefNemec/Playnite/blob/10.34/LICENSE.md)) records game ID, source,
a list of platform IDs, last activity, play count and playtime. One last activity and one total
cannot answer how much of a month's play happened on a particular platform.

The separate [GameActivity extension](https://github.com/Lacro59/playnite-gameactivity-plugin/tree/2c4f57ca6ea447f5182c99dc1a2648289a0907c3)
([MIT](https://github.com/Lacro59/playnite-gameactivity-plugin/blob/2c4f57ca6ea447f5182c99dc1a2648289a0907c3/LICENSE))
adds evidence that can change the answer.

- [An activity](https://github.com/Lacro59/playnite-gameactivity-plugin/blob/2c4f57ca6ea447f5182c99dc1a2648289a0907c3/source/Models/Activity.cs#L30-L66)
  carries a session date, elapsed seconds, source and platform IDs.
  [GameActivities](https://github.com/Lacro59/playnite-gameactivity-plugin/blob/2c4f57ca6ea447f5182c99dc1a2648289a0907c3/source/Models/GameActivities.cs#L36-L73)
  sums sessions and computes a difference from game playtime. An unexplained difference is
  worth inspecting. It supplies no dates for the missing time.
- [Manual editing](https://github.com/Lacro59/playnite-gameactivity-plugin/blob/2c4f57ca6ea447f5182c99dc1a2648289a0907c3/source/ViewModels/GameActivityAddTimeViewModel.cs#L197-L227)
  derives seconds from endpoints. [Merging sessions](https://github.com/Lacro59/playnite-gameactivity-plugin/blob/2c4f57ca6ea447f5182c99dc1a2648289a0907c3/source/ViewModels/GameActivityMergeTimeViewModel.cs#L246-L270)
  adds elapsed seconds to the selected activity and removes the other. That makes sense
  for two fragments of one play. It would double the time for a duplicate entry.

[Backloggd's change log](https://backloggd.com/changelog/) describes a separate total playtime
tab and optional session summation in 1.14.0, platforms from editions in 1.16.4 and a default of
disabled session syncing in 1.17.0. The 1.12.1 deletion confirmation matters when two entries
look alike. Give the player control over which record changes and how a total is derived.

These observations come from public source and release notes. I did not run the extensions,
open a private journal or test another product's handling of conflicting writes.

## Reconcile one release in Web

The [release shelf](../../../apps/web/src/library/playlog-links.tsx) sends only the exact
activity subject into the [private timeline](../../capabilities/library/footprint.md). Entering through
a progress session still limits that visit to the session. A work with a version stays a work.
The monthly view uses the [same indexed reads](../../../apps/web/src/footprint/server.ts)
as the ordinary timeline, including the native date and role predicates. It requests a single
page, a separate aggregate and the target's independent provider observations. It never sums
the first twenty rows or searches loaded pages for matches.

The [synthetic history](../../../apps/web/src/kernel/fixtures/game-time.ts) exposes four
different answers before correction.

| Scope | Known time | Why |
| --- | --- | --- |
| Switch card, all time | 3 h 49 m 20 s | Includes September and an undated two minutes. |
| Switch card, October | 3 h 32 m 20 s | Includes seven minutes without an explicit platform. The November entry date changes neither total. |
| Same card and explicit Nintendo Switch, October | 3 h 25 m 20 s | 21 of 22 records have durations. One is explicitly zero. The older two records are on page two. |
| Windows port or the work | 45 m or 5 m | Each has its own target, even when the work names the same platform. |

On the second page change October 1 from 15 m 20 s to 25 m 20 s. Keep the seconds. After a
lost reply, retry the original request. The selected total becomes **3 h 35 m 20 s** once.
A fresh first page can omit the corrected play. Follow Next again to find it. The two October 21
reports with equal times remain distinct. Inspect their private references before choosing
Delete. When the player cannot distinguish them, leave both records alone. The card's progress
still reads 25 minutes. A platform-reported lifetime value and process time stay separate too.

## When to choose another tool

For a Windows player with automatically captured fragments and a game-level mismatch,
GameActivity has the stronger evidence and the explicit merge operation. A day-only report
cannot recover those start times or decide whether a break belongs in the duration. A player
who wants every platform grouped across a whole collection should also consider Backloggd's
[Library grouping](playlog.md#what-the-references-establish). This visit starts with one
known subject. A blank history can mean a different target or missing reports. It proves
neither zero play nor lack of ownership.
