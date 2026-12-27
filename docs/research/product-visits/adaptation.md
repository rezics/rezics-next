# Which chapter should I open after an episode?

[Current contract](../../../apps/web/src/features/catalogue/manga-reader/README.md#after-the-anime)

**Offer several cited starting points and let the reader inspect the publication.**
An episode can use a scene from much later in a serial. A useful result lets a viewer
check the overlap, open the chapter in their own volume and keep an earlier detour.
Leave progress to the reader. Keep an editorial guide for questions about *how much*
of a chapter the episode omitted.

## Follow one viewer

On the public [Anime2Manga converter](https://anime2manga.net/attack-on-titan/) I
selected Attack on Titan, entered episode 3 and then changed the same field to 5.
The first result listed chapters 15 and 16 in volume 4. The chapter input displayed
16. The second listed chapters 3 and 4 in volume 1. The result included the volume's
chapter interval, episode and arc titles, publisher and retail links. The guide names
its numbering convention, including an episodic cut of the finale. I did not follow
the purchase or correction links. I did not compare those results against the
original animation or print.

The [open timeline](https://github.com/zohnannor/anime-timeline/blob/d6ac9cdce106003dacaf9518c322ccf77d7822ca/LICENSE)
(MIT, d6ac9cd) describes [episodes and volumes](https://github.com/zohnannor/anime-timeline/blob/d6ac9cdce106003dacaf9518c322ccf77d7822ca/src/timelines/types.ts#L38-L70)
separately. I read two examples in source.

- The [Attack on Titan timeline](https://github.com/zohnannor/anime-timeline/blob/d6ac9cdce106003dacaf9518c322ccf77d7822ca/src/timelines/aot.ts#L1230-L1314)
  puts 15–16 and 17–18 before a return to chapter 4. Its fifth range differs
  from the converter's by chapter 3. A shared ordinal cannot resolve the discrepancy.
- In the [Frieren timeline](https://github.com/zohnannor/anime-timeline/blob/d6ac9cdce106003dacaf9518c322ccf77d7822ca/src/timelines/frieren.ts#L1133-L1168),
  the first two intervals share chapter 2 and two later ones share chapter 8.
  Advancing past the upper endpoint assumes the entire chapter appeared.

Keep the converter's short path from an episode to alternative chapters. Show a
publication's own positions before opening one. Keep titles behind a choice and
citations available for inspection. A range display alone loses disjoint excerpts,
different translations and repeated appearances of the same chapter.

## What can a tracker establish?

[AniList's relation definitions](https://docs.anilist.co/reference/enum/mediarelation)
give direction to source and adaptation. Its [list entry](https://docs.anilist.co/reference/object/medialist)
counts consumption for one media ID with a separate volume count. The inspected
fields supply neither the particular split chapter nor a printing.

Bangumi's [v0 episode schema](https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#L2596-L2633)
distinguishes an episode ID, order within a type and main-story numbering.
A special and an ordinary installment can both sort first. [Collection counts](https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#L4023-L4031)
do not identify which one was watched. I inspected the published specification at
65d29cf and found no licence file in its repository root. Neither API study involved
a personal list or a write.

## What can REZICS replace?

Start at a manga Overview and open **After the anime**. The existing screen link
only identifies a related work. Choose a season and an episode by its own membership.
The [Web reader](../../../apps/web/src/features/catalogue/manga-reader/adaptation-read.ts)
checks explicit, referenced uses of chapters as adaptations. Selecting one looks up
its publications, including those beyond the visible volume shelf. Choosing a
publication checks its languages and exact contents entry. A reader can select an
earlier entry for catch-up, put another first or keep a single direct link. Opening
the chapter leaves the plan available and Contents returns to that occurrence.

For example, the [invented catalogue](../../../apps/web/src/kernel/fake/a-narrative-showcase.ts)
places a single chapter at 13 in the serial, 1 in the second volume and 7 in a
bilingual printing. Selecting 13 in every edition would miss both books. The
serial-only extra at 2.5 is available for review. Its absence from one episode's
references says nothing about earlier episodes. If the episode has no cited use,
the viewer can still use a guide and pick chapters manually. A failed read can
be retried without discarding the plan.

**When to change this recommendation.** Suppose a publisher cites a particular cut
through the final page of chapter 13, records earlier omissions, and explicitly
identifies the next placement in the reader's edition. In that case, lead with the
publisher's direct link and show detours underneath. The present adaptation role
establishes use only. It cannot justify that shortcut, a filler label or a claim
that any selected edition has hosted text.
