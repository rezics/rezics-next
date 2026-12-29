# Can I get back to the second use of a recording?

[Current contract](../../capabilities/catalogue/music.md#keep-a-cue-sheet)

A viewer checking a festival cut wants to return to the closing credits after
looking up the release. Saving the recording alone loses which scene mattered.
Keeping the episode and time alone can point at a different cut. Keep the individual
credit and revisit the recording and the production from that credit.

## What survives a return?

- **A lead.** In the [earlier Tunefind visit](scenetrace.md#one-song-two-episode-credits),
  two credits on [one song page](https://www.tunefind.com/song/sivert-hoyem/gods-gonna-cut-you-down)
  led to different episodes. The same fragment appeared in both URLs. Only one entry
  included a scene description. Episode navigation is useful when the viewer knows
  the show but has no recording identifier. This public view could not establish
  whether two cuts in one episode used the same recording.
- **An entry in a list.** [ListenBrainz’s playlist API](https://listenbrainz.readthedocs.io/en/latest/users/api/playlist.html)
  accepts recording identifiers when creating a playlist. Moving or removing
  entries uses the recording identifier and the position of the entry. Two entries
  can refer to one recording. A viewer can also keep two occurrences of a recording,
  but catalogue positions can move between reads. Keep the statement and its holder
  even when their displayed position changes.
- **A release position.** In MusicBrainz Server
  [Track.pm at 21ea6288](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/lib/MusicBrainz/Server/Data/Track.pm)
  ([GPL v2 or later](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/COPYING.md)),
  `find_by_recording` uses the recording reference to find tracks, with the
  medium and position available separately. Two track positions can both be valid.
  Check the specific edition and position after choosing the recording.
- **A production credit.** [BMI’s cue sheet fields](https://www.bmi.com/creators/what_is_a_cue_sheet)
  include episode, cue, usage, duration, composer and publisher.
  [PRS for Music](https://help.prsformusic.com/s/article/how-do-you-calculate-royalties-from-tv-and-film)
  describes production companies supplying cue sheets. Duration does not tell us
  where the cue starts. The listed fields alone may leave the performing take open.
  Preserve the citation and distinguish a supplied timestamp from an unknown one.

The source and API comparisons cover public documentation and code. No catalogue
data was imported. A REZICS sheet is a viewer's temporary selection. Production
reporting, lasting playlists and royalty calculations are outside this operation.

## The misleading shortcut

In the [fictional episode](../../../apps/web/src/kernel/fake/music-showcase.ts),
the broadcast cut credits the composition *Low Water* at 04:12. The festival cut
identifies the live recording at 04:12 and again at 42:18. Grouping by title and
time would assign the live recording to the broadcast cut and erase the uncertainty.
Grouping by recording would merge two festival scenes. A single return link works
for the last one visited, then leaves the viewer to rediscover the other.

Keep the broadcast credit alongside the festival credit. Read **Recording not
identified** on the first. Follow the second to its recording and keep the ending
from **Where this recording is used**. The sheet can identify which two entries
share a recording. Look under **Albums and releases** for the digital download.
A track position on that download cannot resolve the broadcast credit.
If a source later supplies the broadcast recording, the new statement must be
checked on the episode before relying on the match.

A compact review with just the two titles and time produced identical entries
at 04:12. Showing the cut, credited type and evidence beside the links resolved the
choice at desktop and phone widths. The reverse trap occurs at 08:05 in *A light
on shore*. Both links name recordings titled *Low Water*. The sheet flags
different recording IDs. The broadcast link leads to the studio take. Returning
selects that credit even though the theatrical one is adjacent.

## When an item disappears

The [repeat visit](../../../apps/web/src/stories/subjects/music/music-showcase.stories.tsx)
narrows the saved page to its first use for one read. The surviving credit still
matches its identifiers, but the page changed. Let the viewer accept the current
reading. For the second, keep its place with retry and removal. Showing the first
matching title or retaining a cached scene description would give an answer the
new page cannot support. A wider page on retry can establish both uses again.
A missing row alone cannot tell us whether a credit moved, was withdrawn or became
inaccessible. When a production has no visible placement, keep researching the
production credits or an episode index before attributing a take.
