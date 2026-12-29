# Did the reissue keep the same recordings?

[Current contract](../../capabilities/catalogue/music.md#compare-two-track-lists)

**Use the album comparison for two indexed editions with recording links.**
Choose the earlier list first. Read the differences, then check the reissue in
its own order. A different title can conceal the same take. The same title
can conceal a replacement. Keep the original release documentation for any
decision about which physical disc carries a track.

## What other catalogues can establish

On the public [MusicBrainz release](https://musicbrainz.org/release/f205627f-b70a-409d-adbe-66289b614e80)
I saw two separately headed CD tables. The first track in each linked to a
different recording. The [recording guidelines](https://musicbrainz.org/doc/Style/Recording)
allow several track names to contribute to a recording title. Separate
performances get separate identities, and even two sources of one performance
can warrant distinct recordings. A different ID alone cannot prove a new
performance. Compare the credited track names and follow both links.

The [Discogs tracklisting rules](https://support.discogs.com/hc/en-us/articles/360005055373-Database-Guidelines-12-Tracklisting)
cover short bonus tracks in §12.4.2. In §12.13 an index track groups parts of a
piece, while headings and medium positions have other jobs. Counting displayed
lines would mistake a heading for an extra track. I could read the guidance.
The [linked release example](https://www.discogs.com/release/47224-16B-Trail-Of-Dreams)
stopped at browser verification, so I could not verify its rendered layout.

## A file matcher solves another problem

I read two implementations without running imports.

* [Picard 2.13.3](https://github.com/metabrainz/picard/blob/release-2.13.3/picard/album.py#L620-L672)
  (GPL v2 or later, file header) considers track and recording identifiers,
  including combinations with track and disc numbers. It can fall back to
  metadata similarity. Keep the distinction between the recording and its
  location. A similarity score cannot authorize a catalogue equivalence.
* [beets 2.3.1](https://github.com/beetbox/beets/blob/v2.3.1/beets/autotag/match.py#L108-L142)
  ([MIT](https://github.com/beetbox/beets/blob/v2.3.1/LICENSE)) assigns items
  against a distance matrix and returns extras on both sides. Two same-sized
  lists can still differ by a removal and an addition. Leave both visible even
  when every position has a plausible counterpart.

The [single-recording visit](pressings.md) answers whether another pressing
lists one particular take. For a whole reissue, group by disclosed recording
ID across both lists. Retain each statement and its own evidence. A repeated
ID identifies the recording, but gives no reason to pair its second occurrence
with the first occurrence elsewhere.

## A decision that changes on the next page

In the fictional [Folio of tides example](../../../apps/web/src/stories/subjects/music/track-order.stories.tsx),
RI-07 and RI-07-D first show twenty tracks apiece. The track named *Jetty at noon*
moves from second to first under *Noon at the jetty*. Its recording ID survives.
Both lists say *The glass kiln* in third place, with different IDs. Check the
two statements separately. *Mist parcel* and *Last ferry east* also need a
decision. *Sketch for a fen* identifies a composition on both lists. There is
no confirmed recording match for it.

A collector looking for **two** appearances of *Salt lens* would miss the
second one by stopping here. Continue RI-07-D and retry the interrupted read.
Open track 21 and check the folded insert for disc two, track eleven. The
earlier occurrence stays visible in the comparison. The edition reader owns
source review and any admitted correction. Return to the album for another
pair. RI-07-P has no visible tracks, which cannot establish a physical omission.

If the insert instead lists two movements inside one indexed track, neither
the number of recording IDs nor the number of slots settles the question.
Use a specialist listing with movement and medium evidence until the catalogue
can represent those distinctions. No inventory access or playback is involved.
