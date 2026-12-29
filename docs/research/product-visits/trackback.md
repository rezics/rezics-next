# Can I check the second disc without losing my comparison?

[Current contract](../../capabilities/catalogue/music.md#check-a-track-source-and-return)

**Open the track title inside the comparison to read its evidence.** A collector
who wants to verify one line of a folded insert should still have both pressings
in front of them when they finish. Use the full edition for a different job,
such as proposing a correction or following a recording to its own page.

## Where an exact link stops helping

In the fictional [Folio of tides comparison](../../../apps/web/src/stories/subjects/music/track-order.stories.tsx),
check RI-07 against RI-07-D. Search for *lens*, continue on the reissue and retry
the interrupted read. Select **Differences only** and check A position 1 and B
position 21. The reissue also lists this recording at position 2. All three
entries have the same recording ID and duration.

The [previous comparison](disctrack.md) could find the precise statement on
the second page. Its edition link even opened the right evidence. Yet returning
to the album showed three collapsed options with the same title. The relationship
between the two choices, the filter and the later page belonged to the album visit.
A link back to the album alone could recover none of them.

## How other readers keep the distinction

[MusicBrainz documents a track](https://musicbrainz.org/doc/Track) as a use
of a recording on a medium. In the open-source MusicBrainz Server
[medium row](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/root/static/scripts/release/components/MediumTrackRow.js)
the number links to the track, while the name links to the recording. The
[track controller](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/lib/MusicBrainz/Server/Controller/Track.pm)
can resolve the release and medium and redirect to the track's fragment.
The [credits view](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/root/static/scripts/release/components/TracklistAndCredits.js)
also tracks which media have more rows to load. These observations come from
the public documentation and source at 21ea628
([GPL v2 or later](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/COPYING.md)).
They establish how to address a track. Restoring another reader’s comparison
is a separate decision.

For REZICS the direct address is an edition window and a statement. A printed
disc label cannot supply that window. [Edition fit](editionfit.md) can rebuild
a small pair by checking the exact packages and language statement. Rebuilding
two accumulated track lists would require revisiting unrelated earlier pages.
[Moving a credit](creditmove.md) shows another risk. Substituting a surviving
use of the same recording could silently point to the wrong disc. Keep the
comparison mounted and reread only the exact window requested.

## Try the conflicting position

Open B position 21. The insert says disc two, track eleven. Return and open
B position 2 directly in the results. Its first-disc listing has its own
reference. Return again. Position 21 must still be the selected reissue track.
The second inspection tested an alternative without replacing either choice.

In **Evidence Retry**, the first two reads of the later window succeed. The
next read fails. Retry that evidence or return to the comparison. For *Behind
the fold*, a successful read supplies no citation. Neither result supports using
the preceding track's sleeve reference. If the edition itself has changed,
start again with a current edition check. Close the album and the temporary
comparison ends. No search text or saved comparison travels in the edition link.
