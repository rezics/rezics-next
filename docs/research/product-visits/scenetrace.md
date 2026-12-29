# Can a recording lead back to a second scene?

[Current contract](../../capabilities/catalogue/music.md#find-another-scene)

**Use REZICS for a credited take when the catalogue has the placement.** A listener can
check the source of a second use, even when both uses appear in one episode. Keep a
song discovery service in the research process when the only clues are an artist and a
title. Finding a likely song and verifying a particular performance require different evidence.

## One song, two episode credits

I followed public links on Tunefind on 27 December 2026. The
[MobLand episode](https://www.tunefind.com/show/mobland/season-2/276400) offered
a season and episode selector, track order, names and artists. A song link opened
[a Sivert Høyem page](https://www.tunefind.com/song/sivert-hoyem/gods-gonna-cut-you-down).
It placed the artist and duration above **Credits**. Two entries named different shows,
seasons, episodes and dates. The second supplied a scene description. The first had
no comparable description in the list. Each offered a yes or no response.

The [first credit](https://www.tunefind.com/show/mobland/season-2/276400#487633)
and [second credit](https://www.tunefind.com/show/jo-nesbos-harry-hole/season-1/272101#487633)
had different episode paths with the same fragment. I opened the second and found
the description and a link back to the same song. The pairing of a work with a scene
lets a reader check a lead in context. The shared fragment alone cannot distinguish
those two uses. This visit did not establish how Tunefind separates mixes or repeats
within one episode. I did not use listening, confirmation or contribution controls.

## Which identity can answer?

[MusicBrainz’s recording documentation](https://musicbrainz.org/doc/Recording)
allows multiple tracks to reference one recording. Copying or mastering alone leaves
that recording identity intact. Editing and mixing can matter. In MusicBrainz Server
[Track.pm at 21ea6288](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/lib/MusicBrainz/Server/Data/Track.pm)
([GPL v2 or later](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/COPYING.md)),
I read the track columns and the start of `find_by_recording`. It takes a recording
ID, limit and offset, and distinguishes tracks and media in the result. A track has
its own position and recording reference.

The following choices are ours. The useful parallel is a reverse lookup by exact identity
that preserves individual uses. A track listing can substantiate a release position.
To name a scene we also need a statement from the work using the recording. Combining
rows on a normalized title, inferring a take from a track length or treating votes
as citations would erase this distinction.

| Listener’s decision | REZICS operation | Where the answer stops |
| --- | --- | --- |
| Which take did the scene credit? | Follow the episode’s **Music used** link for that time and cut. Check the target type and performers. | A composition credit leaves the take unresolved. |
| Where else was it used? | On the Recording overview read **Where this recording is used**. Expand the current list, then continue through the recording’s incoming links. | Only visible placements in this Context qualify. A missing time stays unknown. |
| Is the evidence about this use? | Open **Citations** beside the scene and compare the cue sheet and page. Follow the title to the work’s own list. | A booklet can confirm a performer without confirming an episode. |
| Did I open the right scene? | Look for **Selected cue**. Continue when it is farther down. The work supplies the current assertion and recording. | A changed or unavailable placement cannot be substituted by another row with the same name. |
| Can I keep comparing? | Return to the recording’s page and focused use. Retry an interrupted page or restart a changed reading. | A return address carries a position. The current reader still determines access. |

## A case that changes the recommendation

In the [fictional Web example](../../../apps/web/src/stories/subjects/music/music-showcase.stories.tsx),
the festival cut of *The last crossing* uses the live *Low Water* at 04:12 and again
at 42:18. The broadcast credit at 04:12 names only the composition. In *A light on shore*
two cuts name *Low Water* at 08:05. The broadcast version uses a separate studio take.
Following the live recording should lead to the theatrical cut and preserve both uses
in the first episode. A title match would also collect the studio take. Deduplicating
by episode would lose the closing credits.

Now remove the theatrical credit and leave only a track title on an album with the
same performer. A researcher looking for leads should prefer broader song discovery.
A listener checking the live take should see no theatrical placement until someone
can [propose a sourced correction](../../capabilities/catalogue/relationships.md#add-an-artist-or-correct-a-credit).
This example tests the distinction with invented metadata. It gives no estimate of
catalogue coverage or accuracy on either service.
