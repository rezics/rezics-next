# Subject pages

A Subject identifies a work, edition, person, character, place, recipe or any other released Type.
Its page brings the reader to that exact identity, the evidence for it and what people can do there.
A book can have chapters and a recording can have credits before REZICS has the text or audio.

A listener sees two artists on a recording. Which source names each one? Open
[Credits](catalogue/credits.md#credits-directory), then
[Sources → Coverage](catalogue/sources.md#citation-coverage). Inspect the statement attached to the
booklet, return to the comparison and open the credit with no visible citation. Follow the
[relationship](catalogue/connections.md) to the artist or [propose a correction](catalogue/relationships.md#relation-contributions).
The selected recording and the role on that statement determine what the reader can claim.

## Choose a reading

| Reader task | Where to start |
| --- | --- |
| Open an identity or a particular view | [Canonical address, views and failures](catalogue/reading.md) · [People and accounts](catalogue/reading.md#agents) |
| Place a title, artwork, synopsis, actions and facts | [Overview and Details](catalogue/overview.md) · [Artwork, platforms and galleries](catalogue/media.md) |
| Compare titles, aliases or passages | [Names in each language](catalogue/names.md) · [Introductions and quotations](catalogue/text.md) · [Supplied synopsis](catalogue/sources.md#choose-a-supplied-work-synopsis) |
| Check evidence for the selection | [Citations and gaps](catalogue/sources.md) · [Provider observations](catalogue/imports.md) · [Changes and decisions](catalogue/changes.md) |
| Follow a relationship or compare credits | [Connections and graph limits](catalogue/connections.md) · [Cast and credits](catalogue/credits.md) |
| Interpret ratings or disputed classifications | [Scores and assessments](catalogue/scores.md) · [Editorial Context and Realm](catalogue/context.md) |
| Read a review, ask a question or return to discussion | [Reviews and discussion](catalogue/community.md) |

## Choose a kind of Subject

- **Books and series** — [Read and compare editions](catalogue/books.md), [follow a story arc](catalogue/book-editing.md#read-a-story-arc) or [add a chapter](catalogue/relationships.md#work-parts).
- **Music** — [Distinguish albums, pressings, recordings and performances](catalogue/music.md).
- **Film, television and animation** — [Follow a series, season or episode](catalogue/screen.md).
- **Games and software** — [Compare game releases and add-ons](catalogue/games.md) or [inspect a particular release or file](catalogue/releases.md).
- **People, characters and organizations** — [Read a profile or an organization’s history](catalogue/people.md) and [check a performance](catalogue/credits.md).
- **Reference entries** — [Read a recipe](catalogue/recipes.md), [inspect a quotation](catalogue/text.md#read-an-admitted-quotation) or [explore a concept](catalogue/connections.md#explore-the-bounded-catalogue-graph).

[Catalogue editing](catalogue-editing.md) covers creation, proposals and review.
[Catalogue guide](catalogue/README.md) connects the two journeys.

## Principles

- **Readers first.** Lead with the title, people, artwork, scores, discussion and available
  actions. Put Context, revisions, identifiers and attribution in Details or with the evidence.
- **Names and identifiers.** Lead with a readable name or label. If two names match, a short
  reference can help distinguish them. Offer the [exact public identifier](development/design/components.md#comparing-identifiers)
  where a reader needs to compare or copy it. Keep internal media and document locators out of the
  reading. Omit an unrenderable value from the preview and keep its admitted detail accessible.
- **Traversable lists.** A preview links to the complete view. Use an exact total or a lower bound
  only when supplied. Unknown totals remain unknown. Page with the native continuation.
- **One Type system.** The template and admitted data determine available views and sections.
  Each family arranges the relevant facts for its reader.
- **Direct reading.** Public views have server-rendered addresses. Personal controls load after
  the viewer is known.
- **Honest states.** Distinguish a failed read from an empty one. Keep retry beside the failed
  section and preserve the rest of the page. Show unresolved facts with their competing claims.

## Works and their parts

Apply the [work check](overview.md#a-simple-check-for-every-work). A table of contents, track list or
playlist lets a person open a Subject inside REZICS even if no file is available. Keep play and read
actions separate from the title. Opening the title preserves the origin and the exact entry where
known. Keep external access choices and sources out of the internal path. Check the actual destination
before using an external-link indicator.

Readers can contribute a missing chapter or track from the parent. Search existing Subjects first.
A new identity needs a Type and a name in its own language. Choose a composition when the work is
known and a recording when a particular performance is identified. Confirm the relationship to the
parent separately. Preserve the supplied order and repeated placements. A book's table of contents
can differ by edition. Never create a hosted manuscript or grant playback by adding a catalogue part.

Open a chapter, composition or recording to discuss it, collect it and add a quotation with a source.
A quotation from a printed edition can identify a page without a digital passage. An audio timestamp
belongs to the identified recording. Later delivery and withdrawal preserve existing Subject links.

### Follow a work in either direction

Use the [released catalogue relations](../packages/definitions/docs/works.md#catalogue-parts). The
**Works and parts** section offers the relevant outgoing and incoming lists.
Prefer the work's contents, its versions or an identified use of a recording. The dedicated book,
screen, gallery, game and music readers keep their own primary lists. A missing list entry can be
added from the holder. An inverse release list can start a child draft with the parent selected.

On a book, open **Relations** to browse the full **Related works** directory, twelve works at
a time. Follow a reason or use **Browse by relationship** to inspect the original directed list.
Keep those lists and the **Works and parts** selector and contributions available when the combined
read fails. Keep navigation through sparse pages, recovery and explicit returns. Books without a
directory keep their native previews and a path to the full selector.

Keep the title as a same-tab internal destination. A second appearance keeps its own order, source,
role, time and spoiler gate. A hidden placement reveals no destination until the reader chooses to
show it. A return to `#work-parts?` restores the stream and bounded page history through the existing
connection window, then rechecks the reading and exact holder and statement before focusing the row.
Changed evidence requires a fresh window. The URL carries no private choice to reveal anything.

A soundtrack album and the recording used in one scene can both be known. List each at the grain
supported by the credits. A concert programme can lead to a session, the performance, its ordered
songs and a recording. A release can lead to a plug-in, its manual or its change notes. From a file,
show the associated edition or asset independently of any delivery address. A recipe can name a
separately discussed step before it has a published method.

## Page ownership

Use the [Subject story matrix](development/detail-page-story-acceptance.md) to distinguish
installed pages, withheld states and illustrative sections. Check the actual route before
using a story as evidence of a supported action.

The configured page owns profile selection, slot assembly and visit orchestration through
[the page contract](../apps/web/src/features/pages/semantic-render-port.ts) and
[the page application](../apps/web/src/features/pages/subject-page-application.tsx).
The Web route installs [the catalogue binding](../apps/web/src/features/catalogue/page-render-binding.tsx).
The page application owns disclosure, continuation, receipts and the work budget of the installed operation.

Use these guides for the visible page. The underlying contracts belong to
[composition](../packages/composition/profiles.md#subject-views),
[shared covers](../packages/ui/docs/covers.md#cover), [Content covers](../services/kernel/src/content/media-contract.md#covers),
[Semantic relations](../services/kernel/src/semantic/docs/relations.md) and
[ratings](../services/kernel/src/rating/README.md).
