# Interactive Books

A Gamebook is a hosted Book. Authors add [decisions in Studio](../studio/book-structure.md#interactive-chapter-choices)
and select a [starting chapter at publication](../../../../services/kernel/src/content/hosted-publication.md#gamebook-releases).
The [interpreter](../../../../packages/narrata/README.md) runs in the reader. No separate program build,
publication registry, external narrative service or per-book Worker configuration is required.

## Reading and returning

The current or explicitly selected release advertises its own entry. At the root, Contents opens on
**Story route**. Switch to **Chapters** to browse the ordinary book, including unvisited chapters and
later endings. Following a specific chapter, part or continuation opens the native outline at that
position. Opening a chapter never chooses an option or moves the interactive cursor. Choose
**Interactive reading** by the chapter title to return to the story. Both modes share display settings.

Guests can inspect the start and browse disclosed chapters. Sign in to play. The play URL contains
only public reader coordinates. The release selects the program. Chapter, language, catalogue and
work return information restores the original reader destination. **Read full chapter** opens the
currently displayed chapter at its exact native body. The interactive save and the Library chapter
checkpoint are independent.

Each decision shows its applicable options. A disabled option may explain what is missing. Multiple
choices are confirmed together. **Previous step** restores the parent of this visit. **All visits**
lists a bounded page of saved visits in reverse insertion order, including branches left behind.
Returning to an earlier visit and choosing again preserves both paths. The list shows visit numbers,
parents and the selected option when the parent is readable in the same window. Changing the reading
language resolves the same position in the selected translation. The interface language stays unchanged.

If a saved chapter becomes unavailable, the reader can retry or explicitly return to its parent or
the opening. The reader needs current access to the destination and a writable save. Losing access
does not move the cursor, erase visits or reveal the missing chapter's title.

## Route and spoilers

[Local route](route-model.ts) loads up to six recent visits along the current parent chain. The diagram
initially shows three and lets the reader expand earlier visits or additional choices. Unexplored
destinations remain unnamed until the reader switches on spoilers. Opening spoilers requests at most
the first visible pair at the current visit. Deeper branches require an explicit action. A preview
can open the corresponding chapter without changing a save. This is a presentation preference.
Every chapter still needs its own native read. A publication need not fit in a single graph.

## Session and delivery

[Browser sessions](browser-session.tsx) isolate the account, credential lifetime, requested language and
exact edition. The [Website handler](reader.server.ts) requires the matching session subject for private
reads and checks origin and CSRF evidence for writes. Each request reopens the exact publication.
[Chapter delivery](native-content.server.ts) checks occurrence, selected language, native source,
revision, SHA-256 and canonical document. Both manuscript and reused Post chapters use the existing
Book reader addresses. Route windows, prior replies and visit lists request the chapter's decision
program without its prose. The save carries no chapter prose or translated captions.

The [session](session.ts) confirms an admitted destination before writing. The first decision creates
progress. A lost response retains its operation ID and exact payload for retry. The Website uses
the same Kernel client to read the saved page after acknowledgment, including on retry. It returns
the page only if it still matches that receipt. A conflicting update asks the reader to reload.
The [account store](../../../../services/kernel/src/application-data/README.md#gamebook-progress)
retains independent histories for different releases. When the last played release differs, the
reader can reopen it explicitly. Saved IDs never authorize reading its contents.

## Atlas blocks in a passage

The [Atlas disclosure adapter](atlas-choices.tsx) supplies the option IDs on the confirmed parent path
only when an admitted Atlas has a choice hint it can use. History lookup stops when all requested
keys have been found or the reader leaves. An abandoned sibling, a destination preview or an unconfirmed
operation cannot reveal an Atlas choice. Each Atlas checks its own sources and spoiler preferences.
[World atlases](../../../../docs/atlas.md)

## Interactive previews

The Storm Ledger uses real decisions with an in-memory source and save transport. Use it to read a note,
return to the signal desk, choose a course, then return and choose the other ending. The large Harbor
Lights canvases remain design examples for map navigation.

- [Start from Contents](https://storybook.rezics.com/?path=/story/book-reader-interactive-reading--story-contents)
- [Play the story](https://storybook.rezics.com/?path=/story/book-reader-interactive-reading--storm-ledger)
- [Browse an ending without moving the save](https://storybook.rezics.com/?path=/story/book-reader-interactive-reading--independent-reading)
- [Revisit either ending](https://storybook.rezics.com/?path=/story/book-reader-interactive-reading--return-to-ending)
- [Leave a withdrawn chapter](https://storybook.rezics.com/?path=/story/book-reader-interactive-reading--withdrawn-chapter)
- [Recover a lost acknowledgment](https://storybook.rezics.com/?path=/story/book-reader-interactive-reading--lost-confirmation)
- [Reload a changed save](https://storybook.rezics.com/?path=/story/book-reader-interactive-reading--progress-changed)
- [Thousand-chapter map](https://storybook.rezics.com/?path=/story/book-reader-interactive-map-harbor-lights--thousand-chapter-atlas)
