# Cover artwork, cards and work shelves

[UI components](../README.md)

Start with [Cover](../src/components/cover.tsx) for one image and the [cover model](../src/components/cover-model.ts)
for size and frame choices. See [CoverCard](../src/components/cover-card.tsx) for a linked work with its own actions.

## Cover

Import `Cover` from `@rezics/ui/cover` for a Subject image. Reserve its frame before the first
response so a missing, slow or withheld image cannot shift adjacent content.

| State                           | Result                                                                                 |
| ------------------------------- | -------------------------------------------------------------------------------------- |
| Image available                 | The image, fitted to the frame, over its placeholder colour while it loads             |
| Loading                         | The placeholder colour or decoded ThumbHash in the frame, no spinner                   |
| No image                        | The typographic placeholder                                                            |
| Load error                      | The typographic placeholder, never a broken-image icon                                 |
| Withheld for suitability        | The image blurred behind a short label and a reveal control, per the viewer's settings |
| Taken down, or no right to show | The typographic placeholder, exactly as if there were no image                         |

### Inline Subject previews

`Cover` accepts `inline` to keep the frame inside phrasing content and `crop` for a particular use's fitting,
position, zoom percentage and rendered pixel width. [Post previews](../../../apps/web/src/threads/subject-boards/README.md)
use `previewArtworkDefaults` on the current structural types. People and characters prefer square portraits,
organizations square logos and albums square covers. Games use covers unless a square frame favors the icon.
Other types start with the normal cover geometry. These choices do not change the catalogue frame.
[Artwork selection](../../../services/kernel/src/semantic/README.md) owns the supplied images.

### Frame ratios

The base portrait frame is **5:7**, including for unknown Types. Both
`coverRatio(types)` and `sharedRatio(subjects)` return this default for empty input too.
For a list, use the parsed `listPresentation` first, then the Type fallback, an explicit valid
composition `ratio` and finally the shared default. A Video work uses a 16:9 catalogue frame.
Only a reader with an active playback grant can request a playback poster. Keep it out of covers,
placeholders and lists.

The Subject page resolves the release's `coverRatio` through structural bases. Preserve valid
alternate ratios supplied by a release or reader configuration. File dimensions alone cannot
replace the configured frame.

Use `ratio="artwork"` when the placement follows the selected artwork. An explicit crop takes precedence
over its file dimensions. The editor uses `ratio="original"` to frame the physical file before selecting a
crop. On a fixed frame, a selected image within 15% of the requested proportions fills the frame. For a
more distant match, the entire selected crop fits inside the frame, preserving its focal point and zoom.
Plain unframed images use their source dimensions. Portraits of characters and people favor the top edge
unless the selected crop specifies its own focus.

### Typographic placeholder

The Subject ID fixes the background color across surfaces and themes. Light text has at least
5.5:1 contrast. Portrait frames use a narrow binding, a subtle line pattern below the title and
centered type. Below 64 px show one centered open book for a Book, or an image icon for other types.
From 64 px show the title in the Work
typeface, even beside a visible title, and the available creator or Type byline in the interface face.
Wrap at word boundaries or between CJK characters. Shrink long words to fit and clamp excess lines.

While loading, paint `placeholder.color` first and the decoded ThumbHash over it. A contained
image keeps just the color behind it. With suitability blur, show the blurred ThumbHash and reveal
control without requesting image bytes until reveal. The site translates `withheld`, `reveal`,
`credit` and `via` via `labels`. Check [cover examples](../tests/cover.test.ts) for these states.

### Sizes and loading

| Size   |    CSS width |
| ------ | -----------: |
| `xs`   |        48 px |
| `sm`   |        96 px |
| `md`   |       160 px |
| `lg`   |       240 px |
| `xl`   |       320 px |
| `fill` | Parent frame |

`Cover` derives intrinsic dimensions from the frame and builds `srcset` from the admitted variants.
It offers AVIF before WebP through `<picture>`. The caller supplies `src(media, format, width)`.
A crop width can override the named size for `sizes`. Use `priority` for the page’s own cover to load
eagerly at high priority. Other covers load lazily. Actions and reveal stay outside clipped artwork
at the matching [control size](../README.md#control-sizes).

### One summary everywhere

Pass the Kernel summary returned with the Subject to keep crop, placeholder and credit consistent
in Search, Zones, thread attachments and detail views. Supply `cover={null}` when the viewer
has no admitted summary. The frame still renders.

### Credit and text alternative

The Subject title supplies the text alternative. Set `decorative` for a repeated cover beside
its visible title. Use `loadedCredit` to mount host attribution only when an image with supplied credit loads.
An optional `action` on a usable image opens the caller's viewer with the original, supplied
rights holder, linked source and licence. Keep collected sources and credits in the page's Sources
section. Verify that a failed image or replacement cannot retain the previous credit.

## Cover cards

Import `CoverCard`, `CoverGrid` and `CoverRow` from `@rezics/ui/cover-card`.

Any surface that shows a subject as a card (shelves, Continue, home rows, collections, search results in grid
mode, relation, edition and character tiles) follows one pattern:

- The cover sits centered at the tile's top, followed by the caption on the page background. The tile has no
  background, outline, border or shadow, including on hover. Keyboard focus shows a visible ring around the whole
  tile. `Cover` owns the one cover radius. The cover frame in a tile, each `CoverRow` or `CoverGrid` item and a
  standalone `Cover` use that radius; the `CoverRow` rail uses it too, while `CoverCard` sets no radius of its own.
  At 1280 px about eight tiles fit per row with an 8 px gap; the title is centered and wraps to remain readable.
- Below the cover: the wrapping title, then supplied secondary text (creator, year, relation label or active
  sort context), then the item's state (progress, status or score). Full details belong on
  the subject page. The last row wraps when needed, with state or progress first and the menu at the end, aligned with the tile’s right edge. It sits at the bottom of the full-height tile so tiles in a grid row line up. A menu alone stays at the end; with neither state, progress nor menu, no last row is rendered.
- Every card defaults to the shared portrait frame and honors its actual member Type's configured list aspect. Its title and metadata remain attached beneath that image;
  a grid's composition ratio is only the fallback when the member has no known list presentation.
- Density bounds only the image frame, never the whole card or its text and controls. Medium is the default:
  its maximum block size is the shared 160 px wide, 5:7 portrait geometry (224 px high). Small uses the compact
  96 px scale (134.4 px high); large explicitly opts into the 240 px scale (336 px high). Cards inherit density
  from `CoverGrid` or `CoverRow` and can override it. The effective portrait, landscape or square ratio determines
  the bounded width; narrow tracks shrink both axes, while wider tracks leave space around the cover. The
  three-member Collection preview uses small.
- The title link stretches across plain card areas to the subject; a site passes its client-side router link as
  `link`. Supplied secondary/meta and state content can keep independent links, disclosures and form controls above
  that target. Each native control is raised and receives a visible focus outline; plain slot content stays under the
  title target. Item actions such as changing status, removing or adding to a Collection belong in the card's ⋯ menu.
- Grid columns follow the container width (two on a phone, more on wider screens), with the same gap between
  cards in both directions.

Use `essentialCredit` for a credit row with a subject link and independently linked qualifiers. At small
density, the image uses a 48 px track beside the wrapping name and details. Even a name with no additional
details keeps this row layout. For a credited person or organization, pass `creditAvatar` to show a
32 px portrait or company mark with shared initials when no image is supplied. Subject covers keep
their supplied ratio. Both treatments honor the same suitability rules.

A tile with progress takes `progress={{ value, label }}` and renders `ProgressRow` in its state line. A known fraction
shows the bar and percentage on one line; unknown progress shows its position label without a bar. Pages do not build
their own progress row inside a cover tile.

A tile can take `status={{ label, href? }}`. The caller passes the status label already localized for the subject
profile. The quiet, neutral chip sits in the caption after the title and byline and before progress; its ink uses the
foreground or muted-foreground token. A long label wraps within the tile. When `href` is present, the chip is a separate link above the stretched subject link at the compact caption size, with a matching icon, so pointer
and keyboard users can reach it; keyboard order is subject, status, then the menu.

### Work shelves

`CoverRow` presents the currently loaded cards as a named, horizontally snapping shelf. While the row itself has
keyboard focus and overflows, Home and End jump to the first and last loaded edges in the current reading direction.
Native scrolling and the card links and actions retain their own keyboard behavior. Supply cards in product order.
Keep pagination, recovery, follow-up focus and return addresses beside the feature's data source.
The narrow `CoverPreview` shares Home and End travel. Its wider presentation is a grid.

For a finite set, pass `layout="container"` for responsive tracks and `navigation={{ previous, next }}` for
localized scroll controls. Set `placement: 'before'` when controls precede the shelf. The controls advance to
adjacent covers in reading order and reflect the current scroll range when the shelf resizes or its items change.
The default density layout also accepts navigation. Use the existing row without navigation when a feature owns
its own scrolling controls. A loaded window may still have a separate product continuation action.

For a cover-led choice among works, pass `layout="discovery"` with a linked `heading` and localized
`navigation`. Put each `CoverCard` in a list item and give the row `role="list"`. Provide a short
distinguishing cue in `secondary`. The controls sit beside the heading only while the row overflows.
The arrow keys move between title links in reading order. Home and End focus the first and last
loaded titles. Focusing a title on return reveals its card. One work fits beside its caption.

`CoverCarousel` presents a finite set of portrait cover cards with page controls. It sets a responsive
cover width and centers the arrows on the artwork. Pass large-density cards with compact captions.
The renderer receives the visibility of each slide so it can defer supporting reads.
Key the carousel by the collection identity so navigation starts at the beginning of each new collection.

`SectionCarousel` combines `ContentSection` with a carousel that requests another page at the trailing scroll edge.
The caller supplies the collection destination, cursor loader, card renderer and localized labels. The component
retains up to 50 distinct cards and presents a link to the full collection when continuation ends. Its Work Shelf
Carousel story exercises a fixture producer. Choose it only when a product calls for automatic append and a
full-collection destination.

### Web examples

| Reader task                                                                                | Web owner                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resume from [Library or Continue](../../../apps/web/src/library/continue/continue.tsx)              | `ContinueRow` combines `CoverRow`, `CoverCard`, progress, resume links and independent menus. The row browses the loaded window. `WindowNavigation` and the route handle cursor changes.                   |
| Browse [Realm publications](../../../apps/web/src/community/realm-page.tsx)                | `RealmShelf` presents publications in a `CoverGrid` inside `RealmShelfSection`. The feature owns continuation, retry, focus on the first added work and return addresses.                                  |
| Browse the [Books Zone](../../../apps/web/src/zones/previews/books.tsx)                    | [`BookTopicCarousel`](../../../apps/web/src/zones/previews/books-home-sections.tsx) composes the shadcn carousel. Verify responsive widths, previous and next controls, topic links and the return target. |
| Discover [related works and volumes](../../../apps/web/src/features/pages/work-shelf.tsx)  | `WorkShelf` uses `CoverRow` for a bounded set. The feature owns title links, descriptions, qualifiers and the full destination.                                                                            |
| Scan [configured lists and relations](../../../apps/web/src/features/pages/cover-list.tsx) | Use `CoverGrid` or `CoverPreview` for general lists. Keep continuation and navigation with the feature.                                                                                                    |

Keep rotating destinations in the [Zone hero](../../../apps/web/src/zones/previews/discovery-home.tsx)
and image inspection in the [post gallery](../../../apps/web/src/threads/post-image-gallery.tsx).
For linked text summaries use [content items](../src/components/content-item.md).

The shared UI owner maintains these contracts and the common Storybook catalogue. Web feature owners maintain their
feature adapters, routes and connected stories. The [Storybook Overview](../../../apps/web/src/stories/overview.mdx)
links shared examples to the pages that use them.
