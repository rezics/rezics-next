# Which release can I play in the next half hour?

[Current contract](../../capabilities/catalogue/games.md#plan-the-next-session)

**Use the private play log when the player knows which device is available and wants
to compare two tracked releases.** Keep a device library for automatically finding
installed games. Even an exact catalogue release with a matching platform, an owned
copy and a current session leaves today's access unanswered.

## Three different ways to narrow a collection

| Product and public evidence | Action and result | Consequence for this visit |
| --- | --- | --- |
| [Backloggd](https://backloggd.com/) and its [change log](https://backloggd.com/changelog/) | The public overview describes tracking past, present and intended play. In 1.18.0 a profile's Library can group entries by platform, ownership or storefront and search within Library. Version 1.18.2 records a fix for edition-specific platform choices. The log also describes optional synchronization of session time with a total. | The player can organize what they have independently of their play record. Keep released editions distinct through the final choice. An aggregate would hide the session to revisit. |
| [Playnite 10.34](https://github.com/JosefNemec/Playnite/tree/10.34), [MIT](https://github.com/JosefNemec/Playnite/blob/10.34/LICENSE.md) | The SDK's [filter preset](https://github.com/JosefNemec/Playnite/blob/10.34/source/PlayniteSDK/Models/FilterPreset.cs) exposes separate installation flags, platform, completion statuses, last activity and time played. In [Game.cs](https://github.com/JosefNemec/Playnite/blob/10.34/source/PlayniteSDK/Models/Game.cs), installation status derives from the installed flag. The playtime category derives from the game's accumulated playtime. | Reuse the distinction between status, availability and past activity. A duration category cannot tell me whether my intended next activity takes 20 minutes or an hour. |
| Valve's [Steam Library overview and client notes](https://store.steampowered.com/libraryupdate/?l=english) | Recent includes purchases and played games. A dynamic collection uses store tags and filters to organize games automatically. A custom shelf can display and sort a collection. The notes describe a separate platform filter for Linux and macOS. | A recurring query and a decision for this evening have different lifetimes. Keep supported shelf filters and the existing rule editor. Today's available machine and spare time belong to this visit. |

I read the public pages and tagged source. I did not operate a signed-in collection,
time a real session, run either desktop client or test installation detection. The
last column records product decisions. None of these sources establishes what a particular
REZICS user owns or can run.

## A choice that changes when the device changes

The original Windows release is paused at 185 minutes. A Windows reissue on the next
shelf page has an active 12-minute record and a separate completed 320-minute record.
A work-level session happens to name a version too. Combining the three measurements
or assigning a work record to that version would erase the distinction a player needs.

1. Start from **Tracked releases** in [Play log](playlog.md). Use State or title before
   selecting. Shortlist the original and the reissue on separate pages. A shelf change
   can invalidate the earlier selection. Verify both source pages again before showing
   the comparison.
2. Check the exact catalogue record and, where available, the player's [Copies](../../capabilities/library/copies.md).
   A storefront on a Copy and a supported operating system on a release answer different
   questions. Neither establishes that a device is present. Leave that answer open.
3. With 30 minutes free, the player can use the reissue and plans 25 minutes. The original
   needs only 20 but its device is elsewhere. The reissue fits. Open its active occurrence
   in Progress. An estimate cannot replace the 12 minutes already measured. The full
   subject history still has the earlier finish and any unmeasured sessions.
4. Switch to a borrowed machine. Retire both access answers. If the original now works
   and the reissue is unavailable, the choice reverses without a single shelf or time edit.

The [Web example](../../../apps/web/src/stories/library/shelf/game-playlog.stories.tsx)
uses invented metadata and simulated private reads. A failed history check on the second
release leaves the first usable. Retry the same selection or discard it. The
[review reader](../../../apps/web/src/library/game-backlog/review.ts) bounds work by
the selected releases, independent of collection size.

## Where the recommendation stops

Suppose the player wants every locally installed, unfinished game across 5,000 entries,
including entries with no play history and no platform in their titles. Shortlisting two
releases by hand cannot answer that request. Prefer an installation-aware client with
platform and completion filters. A platform search over one visible page would miss the
first match on the next page. Reconsider when a permitted, paginated inventory can
relate installation evidence to exact releases and distinguish missing evidence from
a negative result.
