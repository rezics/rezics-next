# Which episode did I miss?

[Current contract](../../capabilities/library/episode-progress.md#return-to-an-unmarked-episode)

**Use the checklist for gaps in one viewing session.** Keep a player or
broadcast guide for the question “What can I watch tonight?” A viewer has
marked 1, 3 and a special. A bookmark opens 3 and the progress bar says three
episodes. Weeks later, the useful destination is the catalogue entry for 2,
with a chance to correct the record if the viewer remembers seeing it.

## What survives a gap?

**AniList.** In the published [list entry](https://anilist.gitbook.io/anilist-apiv2-docs/docs/reference/object/medialist),
progress counts episodes or chapters. Repeat counts another pass through the
work. [Media](https://anilist.gitbook.io/anilist-apiv2-docs/docs/reference/object/media)
carries airing information and [titles](https://anilist.gitbook.io/anilist-apiv2-docs/docs/reference/object/mediatitle)
include native, romanized and preferred forms. Changing the preferred language
can change what the viewer recognizes. The same count of three fits both
1–3 and 1, 3, special. The inspected fields alone cannot distinguish them.
Keep a scalar for a quick update and let viewers use explicit marks separately.

**Trakt.** A [Continue Watching report](https://forums.trakt.tv/t/continue-watching-wrong/96729)
describes watching the newest episode while catching up on older ones. The
writer could still find an earlier gap in Up Next after the show disappeared
from Continue Watching. In a [specials discussion](https://forums.trakt.tv/t/aired-shows-not-appearing-in-up-next/93232)
a viewer found a missing holiday episode by including specials in progress.
These are indexed accounts of earlier interfaces. A direct visit led to
[Trakt support](https://support.trakt.tv/). I could not verify today's default
ordering. Preserve the ability to inspect every admitted special and pick
an alternative when the first gap is intentional.

**TV Time.** The indexed [show page](https://www.tvtime.com/show/424536)
for Frieren offered separate actions for adding a show, watching and indicating
past viewing. Its dated episode links included a first episode for each of
seasons one, two and zero. Opening the same address directly now shows a
community thank-you page. The [Android listing](https://play.google.com/store/apps/details?id=com.tozelabs.tvshowtime)
includes a viewer's description of show and episode marks. Neither source
establishes how a private account would handle skipped episodes. Keep the
season visible and separate opening a destination from recording a viewing.

**Taiga.** I inspected [v1.4.1](https://github.com/erengy/taiga/tree/v1.4.1)
([GPL v3](https://github.com/erengy/taiga/blob/v1.4.1/LICENSE)).
[PlayNextEpisode](https://github.com/erengy/taiga/blob/v1.4.1/src/track/play.cpp#L96-L108)
adds one to the last watched number and falls back to the first episode
when the result is invalid. [Recognition](https://github.com/erengy/taiga/blob/v1.4.1/src/track/recognition_validate.cpp#L66-L99)
can redirect a number range to a different anime record. The project's
[relations examples](https://github.com/erengy/anime-relations) explain
continuous numbering across seasons. A local player can benefit from such
a mapping. Applying it to a private completion without confirmation risks
moving a mark to another work. I read the source and public documentation
without running a player or signing into a tracker.

## Return through the season

Open the parent season's progress record, choose the active episode session
and expand **Episode checklist**. In the [fictional Web visit](../../../apps/web/src/stories/subjects/screen-works/anime-showcase.stories.tsx),
**A Window Facing North** precedes the marked third episode. Its title opens
the exact episode separately. **Show in list** focuses its checkbox. Reviewing
and confirming the mark brings forward the first of two similarly labelled
entries. Compare their references through review. A language beside a title
describes the label alone. Leave an intentional gap and use another row's
link without changing the checklist.

On a fully marked page, **Find an unmarked episode** can inspect four more
pages per request from the viewer. With six rows per page and twenty marks
the first result is 21 on page four. A sparse page needs a deliberate Next.
A failed page retains the last page for retry. These are local catalogue
examples. The [screen reader](../../capabilities/catalogue/screen.md#screen-episode-reader-cost)
and the viewer's Library session have different jobs. Neither establishes
streaming rights, an airing time or marks on another season.

**When to change the recommendation.** Suppose 2 is a recap the viewer
deliberately skipped. They have finished 3 and paused halfway through 4.
A player with a verified position for the same cut should lead with resume
on 4 and keep 2 under gaps. A bookmark on 3 supplies neither that position
nor evidence of watching 2. Keep the earlier entry unmarked in both cases.
