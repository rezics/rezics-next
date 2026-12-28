# Which chapter should I open in the other edition?

[Current contract](../../../apps/web/src/features/catalogue/README.md#comparing-edition-contents)

Use Compare when a reading group has different editions and needs to keep a few candidate
chapters together while checking the catalogue. For a citation to a printed page, follow the
scan of that edition. For a passage in a copy already open in calibre, keep the viewer’s
location. A catalogue comparison cannot establish that the two passages say the same thing.

## A page that belongs to two articles

In the [June 1884 contents of Popular Science Monthly](https://en.wikisource.org/wiki/Popular_Science_Monthly/Volume_25)
I found *Modes of Reproduction in Plants* at 159. On Wikisource I opened
[scan 169](https://en.wikisource.org/wiki/Page:Popular_Science_Monthly_Volume_25.djvu/169).
The printed number is 159. The previous article ends on that page and the new one starts
below it. [Help on transclusion](https://en.wikisource.org/wiki/Help:Transclusion)
uses this very boundary. One range ends on scan 169 at section E169. Another starts there
at B169. Both ranges need the scan identity and the section on the page.

Even if we knew the ten-page offset throughout that volume, subtracting ten could not tell
the student which article to open. A split chapter creates the inverse problem. One reading
assignment can span two entries in a different edition. Let the reader select both and change
one side while holding the other fixed. An enduring link between records would require
separate evidence and review.

## How the reader gets back

The calibre 9.21.0 [viewer manual](https://manual.calibre-ebook.com/viewer.html#table-of-contents)
describes jumping through an existing contents list. Its
[location controls](https://manual.calibre-ebook.com/viewer.html#navigating-by-location)
also offer a link to the current position when a book belongs to a calibre library.
That destination depends on the reader’s copy. I read the manual and inspected the
[GPLv3 source at v8.5.0](https://github.com/kovidgoyal/calibre/blob/v8.5.0/LICENSE)
separately. I did not run the desktop viewer.

In that version, [clicking a contents entry and following a search result](https://github.com/kovidgoyal/calibre/blob/v8.5.0/src/calibre/gui2/viewer/ui.py#L385-L398)
both send the chosen node ID to the viewer. In the opposite direction,
[the contents tree](https://github.com/kovidgoyal/calibre/blob/v8.5.0/src/calibre/gui2/viewer/toc.py#L82-L86)
scrolls to the current node. Keep this two-way navigation in Compare. A REZICS Chapter
can occur twice within one edition, so the Chapter ID alone cannot identify the return row.
The edition and the statement placing the chapter in it matter too.

## A choice that reverses the recommendation

Try the synthetic [Lantern Ships editions](../../../apps/web/src/stories/catalogue/work-relationships/subject-comparison.stories.tsx).
A student has entry 2 in Jon Reed’s selection and is told to read entry 3 in Elena Park’s
expanded edition. The [ordinary alignment](toccompare.md) finds the same Chapter record at
3. That is a good first destination for *The last ferry from the western lighthouse*.
But the assignment asks about a letter. A second entry printed as 3 is *Interlude · A
letter from the harbour*. Following only the aligned record misses that candidate.

1. In **Chapters**, choose **Select chapters**. Pick 2 on the left and both occurrences
   of 3 on the right. **Show more** also reveals printed 8, outside the first eight entries.
2. **Review** keeps the two editions in their original roles. Switch between the two 3s.
   The first pair shares one record. The second allows **Compare chapter records**.
   Both show Mira Vale and Memory. Only the ferry shows Sol Reed and Voyages. Browser Back
   keeps the letter active with the original group available.
3. Choose **Open entry** to check whether that placement offers text. An unlinked chapter
   can still have an informative record. Go Back to continue with the same group.

Choosing both entries records a question for this visit. It supplies no evidence that the
interlude was cut from Reed’s edition. A source showing where the letter starts, or access
to the texts, could change the answer again. Keep the selection out of public comparison
links, Library progress and the catalogue itself.

## One record with three different reading outcomes

In the same example, pick *Harbour lanterns* at 4 in the selection and at both 1 and 6
in the expanded edition. All three point to one Chapter. Comparing it with itself would
conceal the difference the student cares about.

| Placement | What the Chapter offers |
| --- | --- |
| Expanded 1, extra | No linked text |
| Expanded 6, main text | *Les lanternes du port* in French, a later revision |
| Selected 4, main text | The same French title on the earlier revision |

The English language shown for each edition does not predict the language of its linked
reading. Use **Open entry** at 6 and follow **Read online**. The
[Reader](../../../apps/web/src/books/reader/contents.md) checks the selected publication
and opens its text. In my guest visit, browser Back returned first to 6 and then to the
same choice of 4 against 6.

For a question about when the lanterns burn, even the identical French titles can mislead.
The text at 6 says they burn only at high tide. In a signed-in visit I held 6 fixed,
switched the left side to 4 and opened the earlier publication. There they burned all
night. Back returned to 4 against 6. The reader needs the exact publication to answer
that question. A group can hold up to four entries per edition. Review a longer split
in parts.
