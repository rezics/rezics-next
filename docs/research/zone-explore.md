# Explore as a Zone

[Reddit Explore Communities](https://www.reddit.com/explore/) places topic navigation above grouped
community cards. The observed public page had a recommendation section, topical groups, and a regional
block with more entries behind a control. [Reddit's discovery guide](https://support.reddithelp.com/hc/en-us/articles/17881389378196-How-do-I-browse-and-find-communities-on-the-Reddit-app)
also describes curated and activity-based discovery. The transferable pattern is to start with an
interest, show a short labelled group, and give readers a way to continue. Do not infer visitor
metrics or personalization from the anonymous markup, and do not copy Reddit's categories or ranking.

Explore helps readers find a work or a community. Its configuration uses the released `book/all`
scope and one `schema:Book` TypeList per work surface. Home requests four books by title. The
works page requests twelve in the same scope and order. Both render shared cover
cards, open the selected Zone Subject and follow the Zone owner's cursor for another window. The
existing platform catalogue links also cover comics, games, screen works and creators.
[Explore configuration](../../apps/web/src/zones/examples/explore.ts)

The Explore Storybook entry uses a development-only Zone ID and labels its Books catalogue fixture
in the canvas. The list and destination pages share eight fictional book identities and the available
cover artwork. Native installations use their assigned Zone ID and the current admitted catalogue.
The ordinary Zone read requires source admission for home, works and direct Subjects.
[Storybook entry](../../apps/web/src/stories/zones-explore.stories.tsx) · [Zone exposure](../zones.md#public-exposure-boundary)

The communities page links to the localized, query-free Search route. Its Realm discovery reader
asks the community owner for Realms discoverable by an anonymous visitor. Selecting a Realm opens
its boards and published works. The Zone palette has no Realm discovery read. Search owns the
directory and its visibility checks, and the shared app header owns search input.
[Realm discovery reader](../../apps/web/src/search/realm-discovery-loader.ts) · [Composed sections](../zone-sections.md) · [Search conditions](../search-conditions.md)

## Shared components and optional JavaScript

The shared UI library and the configurable page palette have different jobs. Explore's existing
`LinkGrid` already uses the shared shadcn Button variants. The UI library also ships
`@rezics/ui/shadcn/carousel` with keyboard and host stories; the composition registry does not expose
it as a document block. Do not import arbitrary component names from authored data or copy the UI
library into the page editor. The book shelf uses the registered TypeList and the shared CoverList's
responsive grid and phone row. Keep categories visible without scrolling a carousel.

The [shadcn Carousel](https://ui.shadcn.com/docs/components/base/carousel) uses Embla. An isolated
browser-ESM Bun build of the repository's actual Carousel behind a literal `import()` emitted a
23,151-byte interaction chunk (9,146 gzip, 8,261 Brotli), separate from the entry. The installed
Embla React hook and its Embla dependencies alone emitted 20,114 bytes (8,123 gzip, 7,346 Brotli).
Both probes were minified and externalized existing React, Button, icon and class-merge dependencies.
These are isolated module measurements, not an estimate of the production entry or a promise about
Vite chunking and preloads. If richer controls are warranted, load the approved enhancement only
on documents that use it, with a stable no-JS fallback. Before enabling it, verify the production
manifest and network trace on both a page with the shelf and another without it; the latter must
not fetch Embla or the editor's component catalogue.
