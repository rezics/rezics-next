# Content item

`ContentItem` is the shared presentation family for supplied item summaries. Its default root is a semantic `li` and
keeps the existing visual, context, title, metadata, preview, state, action and trailing slots. Use it inside the owning
`ul` or `ol`; the shared row link and control layer keep one primary destination separate from independent links and
buttons. Titles and supplied context wrap at narrow widths. The control rail moves beside the text only when the
row has at least 40 rem of width; its width stays bounded so actions cannot consume the title column.

Rows and tiles stay flat at rest. The owning feed can add dividers between adjacent rows. Hover, keyboard focus and
press feedback follow the stretched primary link. Author links, menus and other controls keep their own feedback.
A cover tile keeps its artwork frame and keyboard focus ring.

## Reading hierarchy

Lead with the item's identity and primary destination. Keep supplied context and distinguishing facts beside that
identity. Put reading progress and personal scores in metadata. Reserve the control rail for actions, their
state and feedback. With `railPlacement="below"` it spans both the visual and the text. Empty metadata and
preview regions leave no space. Long notes, full supplied facts and technical
references belong to deliberate detail selection rather than every compact summary. Preserve essential warnings,
affected identity, confirmation and uncertain outcomes beside the action that owns them.

The [member reading contract](list-presentation.mdx#member-reading) owns occurrence-local detail placement,
selection and focus/return. A destination row does not acquire selected detail automatically: `ContentItem`,
`Cover` and `ListLayout` callers keep their existing navigation unless their owner composes that selection.

## Public API

`@rezics/ui/content-item` exports `ContentItem` and `ContentItemProps`. Props include ordinary `li` attributes
except `title` and `children`; `title` is the supplied heading content, with optional `href` and `titleLang`.
`headingLevel` accepts 2, 3 or 4 and defaults to 2. Optional `visual`, `context`, `metadata`, `preview`, `state`,
`actions` and `trailing` regions retain their distinct order and purpose. A `context` function can place the supplied heading inside a compact
identity row. Render that heading once so its level and the primary destination keep their accessible name.
Use `metadataPlacement="footer"` when the reading order ends with facts beneath a preview.
The metadata uses any remaining height beside a portrait. Empty previews and metadata reserve no space.
`forceOverlay` keeps an explicit selection or story
preview visible without changing the hit area. Use `as="div"` inside an owning list item to keep one row and
its additional context together. Owners supply their surrounding list, current data, action state and destinations.

The primary link uses the visible title as its accessible name by default. A caller may supply `primaryLinkLabel` when
the destination needs additional, noninteractive summary context; a nonblank value becomes the link's exact accessible
name while the visible heading remains unchanged. The supplied name must include the visible title verbatim and must
not add secrets, action labels or fabricated facts. Empty or whitespace-only values use the default title name. Without
`href`, no primary link or hidden announcement is rendered.

For [resource previews](../../../../docs/design/components.md#resource-link-previews), supply
`linkPreview` to `ContentItem`, `ContentItemTitleLink` or `FeedCard`. `CoverCard` uses a supplied cover and
byline automatically. Custom link components forward anchor props and the ref to their final link.
Use `ResourcePreview` from `@rezics/ui/resource-preview` directly around a standalone anchor.

## Independent controls in content slots

`visual`, `context`, `metadata` and `preview` stay in ordinary flow. When they contain a native link, button, disclosure summary or
form control, the shared row raises that control above its stretched primary link and gives it a visible keyboard-focus
outline. A form label is raised with its input so its text remains a usable target. Plain preview text stays under the
primary hit area; do not wrap an entire preview in `ListRowControl` just to raise a disclosure or form field.

```tsx
import { ChoiceField } from '@rezics/ui/choice-field';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';

<ContentItem
  href="/works/stars"
  title="A journey through the city of stars"
  visual={
    <a href="/people/artist" aria-label="Open the artist profile">
      Artist credit
    </a>
  }
  context={
    <>
      <a href="/series/stars">The Stars series</a>
      <button type="button" aria-label="Follow the series">
        Follow
      </button>
    </>
  }
  preview={
    <>
      <p>A short summary of the work.</p>
      <details>
        <NativeDisclosureSummary moreLabel="Read more" lessLabel="Show less" />
        <p>The rest of the supplied note appears here.</p>
        <label>
          <Checkbox name="pinned" /> Pin this note
        </label>
        <ChoiceField
          aria-label="Chapter"
          items={[
            { value: '1', label: 'Chapter 1' },
            { value: '2', label: 'Chapter 2' },
          ]}
        />
        <textarea aria-label="Private note" />
      </details>
    </>
  }
  metadata={<a href="/people/editor">Editor</a>}
  actions={<button type="button">Save</button>}
/>;
```

The row raises each supported control and label individually. An explicit display class on a link or label takes precedence over the slot defaults. For example, a block link can give a fill-sized cover the full width of its parent. The existing
`state`, `actions` and `trailing` slots continue to use `ListRowControl` above the primary link. Keep controls
as siblings of the primary anchor in the supplied slot content, use their native keyboard behavior and accessible
names, and retain visible focus styling for any custom control components.

`ContentItemFrame` supplies positioning and optional `article` semantics. Post and review details leave the frame
static. Use `ContentItemTitleLink` with `stretch={false}` when only the title opens a destination, as on a Book's
review list. A linked tile can use the default stretched title with `ListRowControl` above its target. A nested
tile receives feedback independently of the surrounding reading frame.

`CoverCard` is the compatibility adapter for `CoverGrid` and `CoverRow`. It keeps the existing cover presentation,
ratio and density contexts, title and router-link props, metadata, status and progress, selection, menu, and supplied
essential-credit content. A linked title is a level-three heading containing the original primary link. A missing
destination leaves the title as plain heading text. Essential credits remain opaque caller content with their existing
roles, qualifiers and independent links; the adapter does not reinterpret or hydrate them. Unknown progress keeps its
label and does not render a bar.

Selection remains controlled by the caller. `selectable` makes the tile itself a persistent pressed action, while
`onSelect` can provide an independent selection checkbox. Optional selection and overflow controls keep separate
focus targets and use official shadcn control sizes, including on touch. The adapter does not change caller data, routing,
layout containers or collection semantics.
