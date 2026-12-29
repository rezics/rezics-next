# Books Zone structure

## Reference findings

The [dated observations](reference-structure.md) distinguish the live mobile pages, indexed desktop documents,
and the separately supplied [desktop measurements](dot-observed-desktop-shapes.json). The mobile KadoKado home
puts compact topic links near the feature and separates a work link from a lead-chapter link. WebNovel uses
cover-led cards for discovery, then denser rows in Urban for comparing titles, authors, tags and chapter counts.
The inspected Urban controls separate filtering from sorting. The review opened those controls and did not
establish submission, paging, login or return behavior. Desktop verification challenges limited the live sample.

These references support clear early browse choices, richer rows when a reader is comparing works, and independent
work and chapter destinations. Promotional overlays, commercial rankings and account prompts offer no evidence
for an equivalent REZICS capability. The shared [Games](../games/rezics-structure.md) and
[Software](../software/rezics-structure.md) studies consider their own catalogue and release grain.

## Reader journey and ownership

The [Books discovery model](../../../docs/capabilities/catalogue/book-discovery.md) maps the editorial home to native
sources, separates tags from genres and defines the missing ranking and publication evidence.
Use its [capability inventory](../../../docs/capabilities/catalogue/book-discovery.md#capability-inventory) for implementation.

| Destination | Purpose and data boundary |
| --- | --- |
| Books home | Introduce the Zone and link to real configured destinations. Use bounded previews and title links only for sections with a disclosed destination. |
| Works catalogue | Browse published works and use the selected scope and ordering. Keep the exact localized Zone route and continuation until an explicit selection changes. |
| Tags and genres | Open the scoped works list with the exact classification selected. |
| Reading lists | Open an admitted Collection or an authored guide with the curator's order and notes. |
| Scoped Subject | Open the currently admitted work under its Zone path. The ordinary Subject renderer owns the work facts and the canonical Global metadata. Return to the same admitted Zone list window. |
| Editions | The configured `editions` page follows normal Zone navigation. The catalogue distinguishes a work from its published editions and translations. Use existing disclosed Subject relationships for those records. |

The [configured Books starter](../../../packages/definitions/presentation/book/zone.json) supplies the starter's
current pages and released scopes. It is input data for a user-created Zone. The
[Zone contract](../../../docs/capabilities/zones/README.md) governs installed routes and access, and the
[composed sections contract](../../../docs/capabilities/zones/zone-sections.md) governs configured sections.

## Discovery structure to review

The shared preview can compare compact classification links, a feature with its rationale, a themed selection,
recently collected works, updates, short or complete reads, a first-read guide, creators, reader-curated lists and
an editorial next suggestion. These are independent jobs. Admission and data determine whether a Zone can fill
any of them. A work newly added to the catalogue differs from a previously listed work with a newly published
chapter. Time-to-read, popularity and completion need their own supported evidence.

Use real anchors for browse destinations, and use form controls for filters. On a phone, keep classification links keyboard
reachable in their scroll container and put the selected scope and useful result fields before long descriptions.
On a wide screen, additional columns can help compare facts without changing the reading order. Published lists
use the owner-approved [filter and continuation contract](../../../docs/capabilities/search/filtered-lists.md). Preparing, unavailable,
admitted empty and withheld results remain distinct. A missing Zone source never substitutes Global rows.

## Coverage

| Evidence | Scope |
| --- | --- |
| [Shared Books preview](../../../apps/web/src/zones/previews/books.tsx) | Fictional discovery, scoped lists, and catalogue destinations inside the Web shell. |
| [Configured Books journey](../../../apps/web/tests/native/books-zone-catalogue.host.test.ts) | Native Zone admission, the scoped work destination, Global canonical identity, the unchanged list on return, and an out-of-scope Subject denial. |
| [Mounted same-list return](../../../apps/web/tests/native/zone-single-list-return.host.test.ts) | Preserves the original admitted list window across the work visit. |

A preview with fictional update and ranking data establishes the presentation only. The source owners must
qualify live ranking, exact sort/filter continuation, and sparse or withdrawn sources on their normal entry points.
