# When three paragraphs become two, which page should turn?

[Current contract](../../../apps/web/src/library/continue/parallel-reading.md)

**Use Library for close reading of two accessible editions on one browser.**
Choose two passages yourself. Move through each chapter independently, keep both
places together and reopen either in Reader. Keep a language course for vocabulary
review, audio practice or help producing a translation.

## What moves when a reader goes forward?

These are observations from public product documentation and versioned source. I
did not use a paid lesson or run KOReader on a device.

- LingQ's [Reader guide](https://forum.lingq.com/t/using-the-reader/2622089/1)
  distinguishes page, scrolling and sentence views within a lesson. The
  [Sentence Mode guide](https://forum.lingq.com/t/sentence-mode-in-the-reader/2622092)
  puts arrows around a single sentence on Web. Phones can use swipes or taps at
  the edges. Translation can be requested once or displayed throughout. Audio can
  advance the sentence, and leaving it can update the status of words. The final
  sentence offers a separate lesson completion action.
- In [KOReader v2025.10](https://github.com/koreader/koreader/blob/v2025.10/COPYING)
  (AGPL v3), [picking a bookmark](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerbookmark.lua#L740-L762)
  passes its location and marker to a [jump by page or XPointer](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerbookmark.lua#L489-L499).
  In a reflowable book [the jump changes the current pointer](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerrolling.lua#L771-L785).
  The rolling reader [saves that pointer](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerrolling.lua#L337-L342)
  and [restores it on open](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerrolling.lua#L201-L216).
  This separates the location someone marked from where they subsequently stopped.

I would reuse LingQ's small reading unit and KOReader's distinction between a
bookmark and a current position. Here B is another publication with its own
source and permissions. A sentence translation service cannot recover its
editorial choices. Moving A promises nothing about B or what someone learned.
A single [checkpoint](../../../apps/web/src/books/reader/progress.md) for the work
cannot represent both places. Two percentages would change the question to how
far through each book the reader had gone.

## Try the door scene

The [Web example](../../../apps/web/src/kernel/fake/library-passage-directory.ts)
is original fixture material. Open Account bookmarks in Library and turn to the
second page. Two entries called *The key* have the same current book title.
Inspect the chapter before choosing Compare. Put *The last boat* on A and *La clé*
from *Le dernier bateau* on B. The release references distinguish the sources even
when book titles repeat. No common Subject or equivalence is inferred.

| Reading decision | English A | French B |
| --- | --- | --- |
| Check where the key was found | Passage 3 specifies a numbered step | Passage 3 says the last step |
| Read the tag | Move to 4 for the surviving street name | Move to 4 for the tag and the door |
| Compare what lies beyond the door | Move again to 5 | Stay at 4, the last visible passage |
| Follow the next clue | Move to 6 for the timetable | Stay at 4 or deliberately replace B |

A synchronized turn would run out of French before the reader saw the English
door. Even at 5 and 4 the wet shoes support a comparison, while the missing
street name still deserves a separate observation. Save 4 with 4 and 5 with 4
as different pairs. On a narrow screen read A above B and use the arrows in
the relevant section. Swap changes the order of the comparison.

[Saved pairs](../../../apps/web/src/library/continue/parallel-reading.md#keep-an-observation)
reopen by reference or a personal note after a reload. The two original
bookmarks stay fixed. Open the selected passage in Reader to see what the
preview omitted. Back restores both positions. A withdrawn translation leaves A
usable and a retry for B. An account refusal removes both from view. A later
printing, another chapter or a translated guess cannot stand in for either side.

## Limits that change the decision

Each step repeats admission and decodes one bounded chapter on the Web server.
Only one short preview per side is visible. This is useful for a few difficult
paragraphs. A long uninterrupted read costs a request per step, omits concealed
or unsupported material and truncates long blocks. Use Reader for the full chapter.

Suppose the French editor combines two chapters, and the door scene is now in
the next one. No amount of stepping within the first will reach it. Find that
chapter in Reader and save another account bookmark before replacing B. If a class
needs each student to open the teacher's exact correspondence across that break,
keep an authorized parallel edition with published alignment. Reconsider when a
publisher can supply a verified correspondence across both exact releases, each
reader can open both sides and the pairing can travel without copying the text.
