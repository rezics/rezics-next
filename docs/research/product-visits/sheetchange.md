# What would a new station drawing reveal?

[Current contract](../../../apps/web/src/atlas/studio.md#change-a-drawing)

**Show the consequences while the author can still decline the new drawing.**
The important change can be a line in the reader's timeline, even when the
map looks fine.

## The spare key

In the [Reveal comparison example](../../../apps/web/src/stories/community/authoring/atlas-editor.stories.tsx)
both events called *The spare key* occur at −5 on the Ferry route. The city
clock and station locker share a place called Old Town. Only the station
marker requires chapter five. In ordinary Preview a reader with no reveals
sees one result for *spare key*.

I replaced the station plan with the city drawing from the first sheet.
Previously, choosing the drawing immediately removed the marker settings
and detached the events. The station kept its title and floor. Its event
kept the porter's note. A second search at the same date now listed both
events, including the station clue. No publication was necessary to see
the problem in the draft.

The [timeline](../../../apps/web/src/atlas/reader-model.ts) checks a marker
only when the event points to it. The editor had discarded the only copy
of that condition. A warning about losing links would still leave the
author to find every affected event and reconstruct its rules.

## Two different kinds of replacement

[World Anvil's map guide](https://www.worldanvil.com/learn/map-making/maps)
tells authors how to update a primary image, gives the expected size and
warns about marker placement when the dimensions change. That is a useful
check when redrawing the same geography. Here both images are 1280 × 800.
Keeping a point in the same position could move a station locker into the
wrong district. Even matching the name Old Town would give several answers.

In the open source map editor Tiled 1.11.2,
[the tileset dock](https://github.com/mapeditor/tiled/blob/v1.11.2/src/tiled/tilesetdock.cpp#L645-L743)
submits replacement to the undo stack and groups removal separately.
[ReplaceTileset](https://github.com/mapeditor/tiled/blob/v1.11.2/src/tiled/replacetileset.h#L36-L40)
uses the same swap for undo and redo and
[keeps the displaced tileset](https://github.com/mapeditor/tiled/blob/v1.11.2/src/tiled/replacetileset.cpp#L38-L41).
That model fits a correction to artwork with a known correspondence.
A new Post occurrence carries independent marker identities. Worlds can
reverse the author's operation without asserting that correspondence or
retaining an old source image. These comparisons come from documentation
and source inspection.

## Check the reader again

1. In **Sheet settings** choose **Replace map**. For the example, paste
   `/en/posts/0193f000-0000-7000-8000-000000000020/revisions/0193f000-0000-7000-8000-000000000021`.
   Choose **Find maps** and **Review changes**. Inspect six attached events,
   four marker settings and one related sheet. Search for *spare key*.
   Event 3 on Platform 6 shows the porter, its marker rule and the proposed
   sheet-wide event. Escape returns to the exact drawing choice.
2. Confirm. Search the ordinary timeline at −5 again. Only the city clue
   appears. **Author review** now attributes the station restriction to
   the event. [Compare reader views](worldcompare.md) at −5 with no chapter
   and with chapter five to distinguish an early reveal from a missing clue.
3. Change the atlas title and choose **Undo**. The title stays. The station
   marker, its chapter condition and shared history return. Changing the
   event's chapter instead would make that restoration unsafe.
4. Try **Remove sheet**. The same events would be deleted. Cancel to keep
   them. In the **Two choices** example the driver requires staying aboard
   while the passenger also requires keeping the ticket. A detached event
   has only one choice field. Keep the existing drawing if both are needed.

## Cost and limits

The [editor](../../../apps/web/src/atlas/studio-sheet-change.ts) plans one
change in memory. It scans at most 64 sheets with 200 bindings each and
256 events. Sorting for review costs O(n log n) for n events. Eight rows
render at a time. Only the admitted active drawing supplies marker labels.
Other references use authored keys and sheet names. Reviewing the effects
needs no additional source, book, journal or reader requests.

One old and one proposed definition share unchanged records. The editor
can restore the old relationships alongside later prose. It refuses
structural conflicts, even some unrelated reorderings. A successful save
or leaving the editor ends recovery. A full history would be more useful
for a long series of coordinated replacements.

Chapter and choice rules govern ordinary display. Where two prompts used
to apply, an explicit reveal can now be a single action. Published text
remains inspectable. Neither the review nor Undo changes Post access,
releases or readers' private records.
