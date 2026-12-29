# What happens when the next pressing is on another page?

[Current contract](../../capabilities/catalogue/music.md#compare-two-track-lists)

**Keep the pressing you chose while you browse the album.** The first and
twenty-first listings can both be called Option 1. Compare their track lists
only after checking each release and its exact relationship to this album.

## Reading a discography

The [Discogs mobile instructions](https://support.discogs.com/hc/en-us/articles/360014045654-Add-To-Wantlist-Use-The-Wantlist-Feature)
take a reader from a master to its versions, then offer actions for an
individual release. The useful distinction here is the moment a reader moves
from an album to one version. A collector who is still deciding between two
pressings needs neither a public want nor a new collection entry.

[MusicBrainz describes a release](https://musicbrainz.org/doc/Release) by
clues such as date, country, label and packaging. Its open-source
[release group table](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/root/release_group/ReleaseGroupIndex.js)
groups releases by status. Each row has its own release ID and can display
format, track count, catalogue numbers and barcode. The selection form queues
releases for merging. This is a reading of MusicBrainz Server at 21ea628
([GPL v2 or later](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/COPYING.md))
and the two products' documentation. I did not submit a merge or use an account.

REZICS receives a page of album links. Fetching all those extra columns
would require opening unchosen editions. Keep the number from the chosen
edition check beside its title and page. The existing [package comparison](../../../apps/web/src/features/catalogue/game-reader/reading/packages.tsx)
keeps a choice separate from the list cursor, checks its statement and
excludes another row for the same holder. Use that separation here. Keep the
album choices in this visit alone, including when opening [track evidence](trackback.md).

## The second disc decides

In the fictional [Edition Pages](../../../apps/web/src/stories/subjects/music/track-order.stories.tsx)
album, expand Editions. Option 20 is RI-07. Choose **Compare track lists**,
then **Next page**. Previously RI-07-D could only start a new comparison.
Now the first choice stays above the list. Check the next page's first
option and compare with RI-07.

Find *lens*, continue on B and check A position 1 and B position 21. The
same recording also appears at B position 2. Open the citation at 21.
Only this occurrence points to the folded insert's second disc, track 11.
If that is the clue on the copy in hand, inspect RI-07-D further. A matching
recording by itself leaves both contenders open.

Return from the source. Use **Show in list** beside RI-07 to reopen the
twentieth option. The track comparison remains available. The album page
and option numbers help the reader navigate. A reordered page must still
supply the same release and membership statement.

## When to stop

In **Repeated Edition** the first listing on page two also points to RI-07,
through a different membership. It cannot fill B. Check the following row
for RI-07-D. In **Revised Edition** turning the page changes RI-07. Even a
matching catalogue number leaves the old choice unconfirmed. Return to the
first page and check the revised release before comparing again. A missing
membership cannot be replaced by the new occupant of the same row.
