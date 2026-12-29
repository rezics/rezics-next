# Which pressing has the second appearance of a recording?

[Current contract](../../capabilities/catalogue/music.md#compare-a-recording-across-pressings)

**Use the album comparison when the sleeve and track evidence distinguish two
indexed editions. Keep a specialist catalogue at hand for physical identification.**
If the only difference is a pressing plant code in the runout, an identical list
of recordings cannot decide which copy to add.

## A real collision

On the public [MusicBrainz release group](https://musicbrainz.org/release-group/6169f5bc-b5ff-3348-b806-1b0f2a414217)
for *Aerial*, two entries share barcode 094634396028, catalogue number
0946 3 43960 2 8, two CDs and a split of seven and nine tracks. The
[German and British release events](https://musicbrainz.org/release/f205627f-b70a-409d-adbe-66289b614e80)
have day precision. The [Canadian row](https://musicbrainz.org/release/3ecfe38d-0bbf-4772-a70f-3a9d9ae5ca69)
in the group gives only 2005. Opening the first release revealed two numbered,
individually named CD sections. These are public page observations. They give
no basis for merging the two releases or assigning a Canadian copy the British date.

MusicBrainz documents a [track](https://musicbrainz.org/doc/Track) as a use of
a recording on a particular [medium](https://musicbrainz.org/doc/Medium). The
medium has its own position in the release. A vinyl side can belong to a disc
without being a separate medium. In the inspected MusicBrainz Server
[Track.pm at 21ea628](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/lib/MusicBrainz/Server/Data/Track.pm)
([GPL v2 or later](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/COPYING.md)),
the track has separate identifiers for its recording and medium. Its number
and position are distinct columns. The multi-medium loader orders by medium
and position. We take the identity distinction from this design. REZICS has
a listing statement and an opaque continuation, so converting a printed track
number into an offset would lose evidence.

## Checking the object in hand

Discogs documents three separate operations. We read the public guidance
without opening a private collection or testing any write.

| Discogs operation | Implication for the collector here |
| --- | --- |
| Expand the versions of a [master release](https://support.discogs.com/hc/en-us/articles/360005055493-Database-Guidelines-16-Master-Release). Track lists within it can vary substantially. | Start from the album and check each edition’s own identifiers. A work-level track list cannot fill a blank release. |
| Check [track positions](https://support.discogs.com/hc/en-us/articles/360005055373-Database-Guidelines-12-Tracklisting#Position). The auto-coupled double LP example pairs A with D and B with C. | Preserve printed placement evidence. Assigning A and B to disc one by sequence would select the wrong disc. A REZICS slot label is a clue. Check the cited sleeve before relying on it. |
| Open the individual release before [adding to Collection](https://support.discogs.com/hc/en-us/articles/360007331534-How-Does-The-Collection-Feature-Work). Check identifiers, then record sleeve and media condition. | Enter [Copies](../../capabilities/library/copies.md) with the exact edition selected. A second worn copy can have its own condition and notes. Public metadata never indicates whether this reader owns one. |

## Try the decision twice

In the fictional [Delta example](../../../apps/web/src/stories/subjects/music/album-pressings.stories.tsx),
check SL-41 and SL-41-R. Choose the opening recording on SL-41. On a wide
screen compare the aligned catalogue numbers and dates. On a phone follow
the matching positions under each number. Both start with the same recording.
The first window on the reissue also ends after twenty tracks. Continue on
that edition and retry the interrupted read. Its twenty-first entry uses the
opening recording again. Open the entry and check the sleeve citation for
disc two, track eleven. The edition links back to the album. The comparison
is temporary and a new visit reads the current records again.

Now check SL-41-X. Its first track has the same title and a different recording
identity. Change the selection to that recording and the earlier match goes
away. A blank page alone proves nothing about hidden or later entries.

For a signed-in collector the existing SL-41 copy belongs in its own inventory.
Follow **Your copies of this edition** on SL-41-R to add that version separately.
Only Library can authorize or confirm the save. The public comparison needs
no copy data. If the sleeve cannot be checked, keep the identification open.
A verified medium relation, complete pressing identifiers and evidence for
both physical variants would change that recommendation.
