# Which pressing has the track I remember?

[Current contract](../../capabilities/catalogue/music.md#find-and-check-a-track)

Start from the two releases on the album. Use the title to find candidates,
the recording length to decide which one to investigate first, and the
listing's own source to check the disc and printed position. If the only
clue is a small difference in playing time, keep the decision open.

## What a time can establish

The [Discogs tracklisting guide](https://support.discogs.com/hc/en-us/articles/360005055373-Database-Guidelines-12-Tracklisting)
distinguishes printed times, measured times and partial lists in §§12.6.3–5.
A measurement belongs to the particular release. Section 12.17 also shows
why counting rows fails. A hidden piece can share an index with another
piece or precede the first numbered track. Discogs can describe those
arrangements in detail. A blank position here cannot tell us which occurred.

The [MusicBrainz recording page](https://musicbrainz.org/doc/Recording#Length)
describes taking a median across known track lengths for a recording used
on releases. With two middle values it takes the smaller one. That figure
can differ from the duration printed on the specific disc in hand.

I also read [Picard 2.13.3's matching code](https://github.com/metabrainz/picard/blob/release-2.13.3/picard/album.py#L620-L665)
([GPL v2 or later](https://github.com/metabrainz/picard/blob/release-2.13.3/picard/album.py#L24-L37)).
It looks for recording and track identifiers with track and disc numbers,
can relax those constraints, and scores candidates using length. That makes
sense for choosing a likely destination for a file. A collector may need
the second of two identical recordings. Falling back to a lone recording
ID would discard the very distinction they need. These are observations
from public documentation and code. I did not run Picard or use a collection.

## Two decisions on the same fictional album

In [Folio of tides](../../../apps/web/src/stories/subjects/music/track-order.stories.tsx)
check RI-07 and RI-07-D. Both put *The glass kiln* third. The collector
remembers about four minutes forty. Check each occurrence. The recording
on RI-07 has a duration of 3 min 44 sec, the one on RI-07-D has 4 min 41 sec.
The IDs differ. Inspect the reissue's insert first. The [catalogue definition](../../../packages/definitions/catalogue/works.yaml)
places duration on the recording. A track links a recording or composition
and can supply a slot and position. No exact track timing follows from that link.

Now suppose the collector remembers *Salt lens* at about 3 min 22 sec.
All three occurrences point to the same recording. Timing gives no reason
to choose any of them. Find the second disc on RI-07-D, continue through
the interrupted page and retry. Check position 21 against the insert for
disc two, track eleven. Compare it with the first pressing, change the search,
then use **Show in list** to return to the second appearance. The separate
edition link opens the full statement for further investigation. Taking it
ends the temporary comparison.

In **Unnumbered**, search the reissue for *Behind the fold*. The next three
windows lack the title. The fifth has an entry without a position, duration
or citation. Its page and row are navigation aids. Calling it track 22 or
placing it on the preceding disc would turn a gap into a claim. If a purchase
depends on that placement, consult the specific sleeve or a specialist
release listing. None of these checks establishes ownership of a copy.
