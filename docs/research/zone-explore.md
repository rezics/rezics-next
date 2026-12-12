# Explore as a Zone

The [scope decision](../scope.md#zone-and-realm-directories) retains Explore as a historical prototype.
The [review story](../../apps/web/src/stories/zones/reference/zones-explore.stories.tsx) uses the source-free
[configuration](../../apps/web/src/zones/examples/explore.ts). The current public browse destinations are the
independent Zone and Realm directories.

[Reddit Explore Communities](https://www.reddit.com/explore/) places topic navigation above grouped
community cards. The observed public page had a recommendation section, topical groups, and a regional
block with more entries behind a control. [Reddit's discovery guide](https://support.reddithelp.com/hc/en-us/articles/17881389378196-How-do-I-browse-and-find-communities-on-the-Reddit-app)
also describes curated and activity-based discovery. The transferable pattern is to start with an
interest, show a short labelled group, and give readers a way to continue. Do not infer visitor
metrics or personalization from the anonymous markup, and do not copy Reddit's categories or ranking.

The Explore home offers paths into the book, comic, game and screen catalogues and the Realm directory.
The work and community pages share the same Zone ID. The works page also links to the creator catalogue.
Search stays in the shared app header.

The configuration is valid input to the normal Zone owner create and configure commands with empty mounts.
The preview uses a development-only ID, the ordinary routed reader and the shared theme. The catalogue and
Realm links open their platform destinations. Any search scope follows the
[existing search authority and request-only constraints](../search-conditions.md).

## Shared components and optional JavaScript

The shared UI library and the configurable page palette have different jobs. Explore's existing
`LinkGrid` already uses the shared shadcn Button variants. The UI library also ships
`@rezics/ui/shadcn/carousel` with keyboard and host stories; the composition registry does not expose
it as a document block. Do not import arbitrary component names from authored data or copy the UI
library into the page editor. For a future curated shelf, register one typed block with bounded,
validated content, current destination checks where needed, no autoplay, and a server-rendered list
or scroll-snap rail. Keep categories visible without scrolling a carousel.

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
