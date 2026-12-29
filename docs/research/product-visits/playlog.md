# Can a player return to the right edition after changing platforms?

[Current contract](../../capabilities/catalogue/games.md#return-to-a-game)

**Use Library for a deliberate record of play on each release.** A player sets aside a Windows
edition after 185 minutes. Months later they start the Switch edition and record 25 minutes.
They want to find the Switch session, correct a reading and see what they left on Windows.
A title match would give both rows the same destination. Even a correct total of 210 minutes
would obscure which session needs correcting.

## What the references establish

**Backloggd.** The public [collection overview](https://backloggd.com/) separates played,
current and future games and advertises time tracking, platform ownership and daily records.
The [change log](https://backloggd.com/changelog/) describes two different decisions.

- In 1.16.4 an edition can supply platform choices. A platform selected earlier survives a
  change of edition and gets a warning if invalid. A player can see what needs correcting.
- In 1.18.0 a profile's Library gets its own view with grid and list layouts. A player can
  group entries by platform, ownership or storefront. The desktop sidebar shows group statistics.

These are public descriptions. I did not sign in, submit a log or observe how the service
resolves a conflicting edit. My takeaway is to expose the edition at the point of correction.
A storefront or a platform mentioned somewhere on the work would be weak evidence for the
edition actually played.

**Playnite.** In [10.34](https://github.com/JosefNemec/Playnite/tree/10.34)
([MIT](https://github.com/JosefNemec/Playnite/blob/10.34/LICENSE.md)), the SDK
[game model](https://github.com/JosefNemec/Playnite/blob/10.34/source/PlayniteSDK/Models/Game.cs)
has a platform ID list, a version string, a completion status ID, last activity, play count and
playtime. It categorizes playtime in seconds. A
[completion status](https://github.com/JosefNemec/Playnite/blob/10.34/source/PlayniteSDK/Models/CompletionStatus.cs)
is a named database object. The
[filter preset](https://github.com/JosefNemec/Playnite/blob/10.34/source/PlayniteSDK/Models/FilterPreset.cs)
can select platform and completion separately and order by activity or time played.
I read the tagged source. These fields alone cannot tell me how much of one game's time
belongs to each listed platform. I did not run the desktop client.

## Replaying the decision in Web

| Decision | Entry and result | Limit |
| --- | --- | --- |
| Find something put aside | Choose video game or game release under **Type** in [Tracked entries](../../capabilities/library/visits.md#tracked-entries-and-continue). State, title search and page navigation address the selected shelf. Switch between games and releases with the same explicit filters. | A work and its releases can have independent states. A filter can legitimately return an empty page. |
| Choose the other platform | Use **Choose release** on the work. Inspect the [release directory](../../capabilities/catalogue/games.md#read-a-game-work-and-its-editions), then open the exact record to check platform, version and language. Track that release separately. | Directory filters describe the returned release window. Follow its continuation. A second platform in a work description supplies no release identity. |
| Resume or correct | Open **Current session** beside the release. Verify the title, change the recorded minutes and use the original request on an uncertain response. Return with Back. Change the shelf state independently. | An entry can remain paused with an active session. A value of zero is a measurement. Completing a session and marking an entry Played are separate choices. |
| Remember a finish | **Play log** opens the selected title's history when there is no direct session. Open **All release sessions** for [profile discovery](../../capabilities/library/progress-discovery.md), including sessions without a tracked row. | Profile history starts a separate query. It retains neither shelf filters nor an assumption that every played entry has measured time. |

The [shelf adapter](../../../apps/web/src/library/shelf/entries-read.ts) consumes the
[existing response](../../../services/kernel/src/library/personal-routes.ts) and the
[game profiles](../../../packages/definitions/catalogue/game.yaml). A session recorded on the
work with a chosen version still belongs to the work. The release shelf will not adopt it.
An unseen or unlabelled version needs inspection in Progress. Keep missing amounts unknown.
A public release description cannot establish ownership, private state or compatibility.

## What would change the recommendation

Suppose two editions share a title, the catalogue gives both the same description and the player
wants every Windows copy across 2,000 entries, including purchases with no play record. A page
of 20 titles and a release history cannot answer that question. Even identifying every row by
ID leaves the platform unknown. Prefer a collection tool with platform grouping for that job.
Reconsider when an admitted holding or edition query can page through that platform across the
whole collection and explain unknown matches. Inferring Windows from a title, downloading every
release to the browser or automatically moving minutes to a new edition all fail this example.

The [Web examples](../../../apps/web/src/stories/library/shelf/game-playlog.stories.tsx) use
fictional records and simulated responses. They say nothing about provider sync, installations,
automatic time capture or the live libraries of either comparison product.
