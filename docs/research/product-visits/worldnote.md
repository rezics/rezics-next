# Finding an unfinished note at the right Old Town

[Current contract](../../../apps/web/src/atlas/progress.md#resume-a-map-note)

**Keep the edit with the open map reader. Save it to the playthrough only when the
reader asks.** A larger map lets someone check the platform while writing the note.
Opening it should have no effect on what the reader has written or agreed to save.

## Where the words disappeared

In [Find the transfer](../../../apps/web/src/stories/community/authoring/world-atlas.stories.tsx)
I opened the Old Town stop leading to Platform 6 and typed a reminder about the ledger.
**Expand map** kept the stop selected and showed an empty field. Typing again and pressing
Escape also returned an empty field. Searching for Old Town and choosing the same stop lost
a third attempt. On the [Post map](../../../apps/web/src/stories/community/authoring/interactive-map.stories.tsx)
I could lose a West Hill note just by hiding visited places.

The [map frame](../../../apps/web/src/threads/subject-boards/map-reader.tsx) swaps between
inline content and a dialog. Search drops the selection. A filter can remove the selected
marker from the results. In every case the detail editor goes away. It was the only place
holding the unfinished text. Saving on blur would turn a trip to the search field into a
journal change. With sync enabled, those words could reach another device.

## Which place owns the edit?

[Google Maps private labels](https://support.google.com/maps/answer/6257830?hl=en)
provide a way back to a saved place through a labeled list. The documentation also
describes labels appearing in suggestions and Photos. The useful part for a reader
checking a mystery is the direct return. Suggesting a hidden place or indexing its
unfinished clue would spoil the search.

[Hypothesis's open annotation client](https://github.com/hypothesis/client/blob/main/src/sidebar/store/modules/drafts.ts#L1-L60)
holds temporary changes separately and matches an annotation by ID or local tag. Its
[guide to saving a private draft](https://web.hypothes.is/help/saving-draft-annotations-before-sharing-with-your-group/)
describes a separate choice to keep an annotation for later. These observations come
from the source and help pages. In Worlds the analogous distinction is between what
one reader is typing in this visit and a deliberately saved playthrough note.

Two Old Town stops on the city map have the same label and layer. Only one leads to
Platform 6. The other is a tram stop much farther down the list. The first version of
the return menu showed numbers and names. It still required knowing which stop was
number 21. The revised list includes the disclosed destination or the author's marker
description. It never uses the private draft as the hint.

There is a counterexample to using the saved place as the edit's sole identity.
The city stop and the entrance on the station plan deliberately share progress.
The notebook should follow the reader there **after Save**. Returning text typed at
a concealed entrance through another visible pin could give away a clue. Each unfinished
edit therefore also belongs to the original sheet and marker.

## A useful return

1. Start a note at the city stop. Expand, revise, press Escape and search for a phrase
   unique to the draft. No marker matches it. **Resume note** takes keyboard focus
   to the editor. Searching after Save finds the stop.
2. Start different edits at both Old Town stops. Search for Glasshouse, open **Resume
   note** and choose the station. Save this note, then return to the tram and cancel.
   The city note survives. The tram has no new record.
3. Leave an edit open at the city stop. Follow its portal and save a different note
   at Main entrance. Go Back. The city draft still exists, but Save is blocked.
   Review the newer saved copy. Cancel brings that copy into the editor.
4. In **Two departures**, try West Hill on each drawing of one Post. The two occurrences
   have identical marker keys. Saving one must leave the other edit alone. On the
   original Post map, write on the final chapter layer and switch it off. The return
   shortcut must disappear with the marker. Reveal the layer yourself to continue.

## Limits

The [reader's draft list](../../../apps/web/src/atlas/progress-drafts.ts) holds eight
edits across trips, each with a 500-character field and its original saved value.
The ninth field waits for a free slot. Resuming inspects the enabled markers of one
drawing, at most 200, against those eight entries. It never fetches another drawing,
reads a hidden Subject, or enumerates other readers' notes. Changing the viewer or
leaving the reader ends the visit. Longer-term work needs an explicit Save. The
[journal](../../../apps/web/src/atlas/progress-store.ts) still checks for a newer
local copy and applies its existing quota before accepting the change.
