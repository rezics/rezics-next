# Hosted Book reader

Start from the [localized route](route.tsx). A chapter link selects a publication,
an occurrence within it and the exact body revision. A saved position can point to
an earlier publication. Opening a Book leaves Library and Progress unchanged.

| Reader’s task | Guide | Start in code |
| --- | --- | --- |
| Find a publication or chapter, choose a language or open an interactive book | [Contents and languages](contents.md) | [Chapter discovery](chapter-discovery.ts), [Contents](catalogue-contents.tsx) |
| Follow a deep link, return to the listing or report a chapter | [Addresses and admission](links.md) | [Address parser](address.ts), [visit](native-visit.ts) |
| Read across a chapter break, change display or export | [Reading and presentation](reading.md) | [Reader surface](book-reader-surface.tsx), [EPUB](epub-offer.ts), [print](chapter-print-offer.ts) |
| Ask about selected words and keep a cited memo | [Ask about a passage](reading.md#ask-about-a-passage) | [Selection](reader-selection.ts), [review](reader-review.tsx) |
| Compare an earlier and current chapter at a saved place | [Review changes](progress.md#review-changes-at-a-saved-place) | [Boundary](chapter-change.ts), [publication checks](chapter-change-read.ts) |
| Save a passage or resume on the right block | [Progress and bookmarks](progress.md) | [Checkpoint](checkpoint.tsx), [block position](checkpoint-position.ts) |
| Retain an eligible chapter or reconcile a device copy | [Offline reading](offline.md) | [Offline offer](offline-offer.server.ts), [local source](offline-source.ts) |
| Check bounded requests, return behavior or section coverage | [Verification](verification.md) | [Hosted reader tests](../../../tests/hosted-book-reader.test.tsx) |

## Ownership

Web owns `HostedBookReader` and the shared [Book and Column Studio](../../studio/README.md). Content owns hosted structures, manuscript and
Post revisions, publication and disclosure. See the [Web scope](../../../../../docs/areas/web.md#scope).

The production route mounts the native adapter and `PostReadingBody`, which owns readable measure, outline,
spoilers, references and admitted media.
Semantic Work, Series and Edition bibliography stays with the [literary catalogue reader](../../features/catalogue/literary-reader/README.md).

The transport-independent state and source interfaces live in [`@rezics/reader`](../../../../../packages/reader/README.md).
The Web host composes the native source, route, document view and Library checkpoint around that package.
