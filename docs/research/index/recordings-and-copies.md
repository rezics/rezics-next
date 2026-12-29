# Recording, track, pressing and copy

[Current contract](../../capabilities/catalogue/music.md)

A track has a position on a medium. The same recording can fill two positions, and a listener can own two copies of that medium. [Catalogue rules](../../capabilities/catalogue/music.md) and [copy records](../../capabilities/library/copies.md) answer different questions.

## MusicBrainz

Primary inventory: [API](https://musicbrainz.org/doc/MusicBrainz_API) and
[database downloads](https://musicbrainz.org/doc/MusicBrainz_Database/Download).
Its thirteen core resources are area, artist, event, genre, instrument, label, place,
recording, release, release-group, series, work and URL. Track/medium structure, credits,
identifiers, relationships, collections, tags and ratings matter beyond an album title.

Compare the credit on a particular track with the recording it uses. A new pressing can change the medium order without creating a new recording.

## Discogs

Primary evidence: [master/release guidelines](https://support.discogs.com/hc/en-us/articles/360005055493-Database-Guidelines-16-Master-Release)
and [collection help](https://support.discogs.com/hc/en-us/articles/360007331534-How-Does-The-Collection-Feature-Work).
The [developer documentation](https://www.discogs.com/developers) and dump host returned
access errors; current bulk/API availability was not verified. The comparison concerns
the documented product distinctions, not permission to collect its database.

Keep a master grouping, a particular release and the copy in a listener’s collection separate. A scratched disc and a worn sleeve describe one copy. They cannot establish the condition of every copy of a release.

## From an episode to a pressing

Which performance did you hear and which edition carries it? These are separate lookups.
The [music reader](../../capabilities/catalogue/music.md#trace-a-scene-to-an-edition) follows the two statements.

| Public evidence | Observed operation | Decision for REZICS |
| --- | --- | --- |
| [Tunefind episode](https://www.tunefind.com/show/mobland/season-2/276400) | Season and episode lead to ordered tracks with artist, description, confirmation and editing. Two entries have nearly identical titles and different artists. A description questions the piece named on another row. | Keep time, cut, credit and citation with the individual scene. Never promote the first title match or a listener vote to a recording. |
| [MusicBrainz recording](https://musicbrainz.org/doc/Recording) and [release](https://musicbrainz.org/doc/Release) | Several tracks can use one recording. A different mix may have a separate identity. A release has media with ordered tracks. | Follow an explicitly identified recording to each listed occurrence. A composition alone leaves the performance unresolved. Keep disc and side unknown where our definitions lack a medium. |
| [MusicBrainz Server Track.pm](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/lib/MusicBrainz/Server/Data/Track.pm) | The data model separates the track ID, recording, number and position. The loader orders by medium and position and includes a paged variant. | Preserve the exact listing statement across reading windows. REZICS follows opaque cursors. A position cannot supply an offset. |
| [Discogs Collection help](https://support.discogs.com/hc/en-us/articles/360007331534-How-Does-The-Collection-Feature-Work) | A collector checks identifiers on the individual release before adding it. Copy condition and notes come later. | Let the listener compare formats, label, date and catalogue number before opening a release. Keep personal holdings and notes in Library. |

The observations come from public pages and source, read on 27 December 2026. The server
[licence](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/COPYING.md)
is GPL v2 or later. No code or catalogue data was imported. The decisions are our interpretation.
This review did not exercise votes, collection writes or playback on those services.
