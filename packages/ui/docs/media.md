# Documents, spoilers and media

[UI components](../README.md) · [Storybook media and external sources](../../../fixtures/storybook/README.md)

## Editor and document body

The editor, static reader, schema bridge and prose styles are owned by `@rezics/editor`. See the
[editor product contract](../../../docs/capabilities/creation/editor.md) and [package integration guide](../../editor/README.md).
UI supplies their generic primitives and does not import or re-export the editor.

## Spoilers

Wrap a complete, admitted row in `SpoilerBlur` from `@rezics/ui/spoiler-blur` to leave its shape visible while
blurring its contents. Supply localized `label` and `hideLabel` for the disclosure button's accessible name
and native hover tooltip. The blurred row has no visible icon or caption. A pointer cursor and a keyboard
focus ring indicate the target.
Click anywhere on the row or use Enter or Space to reveal it. Focus moves to the revealed content.
The button disappears and Tab reaches the links and actions. Selecting text and following links leave the
content visible. Disclosure belongs to this reading only. Reloading the page starts again with the reader's
normal spoiler threshold. Never save local reveals in the account, URL or browser storage.

Block rows default to one-way disclosure. Set `allowRehide` for a compact crossed-out eye next to the revealed row.

Keep headings and controls that disclose the spoiler inside the wrapper. Key the wrapper by content and
occurrence. Changing `ReadingDisclosureScope` or `resetKey` clears a previous reveal. Keep the same wrapper
with `gated={false}` when a settings change admits a visible child whose state should survive.

Only supply content the reader is allowed to receive. The normal blurred children remain in the DOM.
Nested `Cover` and `MediaImage` frames defer their image URLs until disclosure. For other media, portals,
focus effects or evidence that should mount only on request, use `defer`. Supply a passive
`placeholder` matching the row with an admitted excerpt or a cover frame. The fallback has two blurred lines
and can change height on reveal. Re-hiding unmounts deferred children. `canReveal` checks a retained interaction
at activation time. Use `onOpenChange` to retire any related panel mounted outside the wrapper.

Use `InlineSpoilerBlur` from `@rezics/ui/inline-spoiler-blur` inside a paragraph. Its localized button is
the entire concealed presentation, including before styles load. Mount the passage and move focus to it
on activation so Tab can reach its links. Web readers enable `allowRehide` for a visible trailing hide button.
That button and Escape within the passage or its controls restore focus to the same reveal button, including
after scrolling to the end of a long passage. Editable draft decorations belong to the editor.

## Media image

`MediaImage` draws an image inside a document or a gallery that is not a subject cover. Import it from `@rezics/ui/media-image`. It takes the same image summary as `Cover` (`media`, `width`, `height`, `placeholder`, `variants`), a `src` builder from the site that turns `{ media, format, width }` into a URL, the `alt` text and a `sizes` string.

- The frame reserves the image's own ratio before any byte arrives and stops at the image's own width, so the page does not shift and a small image is never enlarged. `frame` sets one ratio for gallery tiles that must align; the image is then cropped to it.
- The stored placeholder colour is painted behind the image while it loads. A summary without a safe colour falls back to the surface tone.
- `<picture>` offers AVIF before WebP, each with `srcset` from the variants the summary lists and the `sizes` prop. Images load lazily; `priority` loads one eagerly with high fetch priority.
- A failed image, or a summary with no variants, becomes a quiet frame of the same size holding the alt text. The browser's broken-image icon never appears. An empty `alt` marks the image decorative and leaves the frame blank.

The variant and placeholder code lives in `media-image-sources.ts`, so `Cover` can import the same summary types and `srcset` writer.

The content-owned `NativeDocumentImage` keeps its wrapper where derivative failure must stay bound to the native `id` plus digest identity and hide source credit when no derivative remains available. A changed `id` or digest clears that failure and remounts the admitted image so stale errors cannot suppress or reuse it.

## Gallery

Use `Gallery` from `@rezics/ui/gallery` for explicitly selected images and independently identified works.
The caller provides the permitted entries, localized labels, image renderer and `renderWork`. A labeled
[ChoiceField](controls.md#fixed-choices) and Previous/Next buttons move within the permitted entries.
Only the current entry mounts its reader. Single entries and mixed video sequences use the full content width.
Multi-image selectors can sit beside the media on wide screens. Review `Media/Gallery` in Storybook.

For a mixed preview, set `navigation="filmstrip"` and supply `renderThumbnail`. Numbered tiles stand in for withheld
or failed images. Video tiles use a play symbol and make no provider request. The strip keeps a draggable horizontal
scrollbar visible while it overflows. Arrow keys, Home and End select media and bring the active tile into view.
An optional `captionAction` links to the complete gallery. Renderers that handle image inspection can supply
`closeInspector`, use the shared `DialogTrigger` and portal the current image, credit or recovery
controls into `inspection.panel` when mounted. The dialog and the filmstrip follow the same mixed sequence.
Closing returns focus to the opener or the current thumbnail if the selection changed.

Use `MediaStage` and `MediaViewerDialog` from `@rezics/ui/media-viewer` for inline and expanded media.
[Yet Another React Lightbox](https://yet-another-react-lightbox.com/) supplies inline navigation, gestures,
image zoom and HTML video playback. A caller can supply an admitted image or video slide, or render its own
reader or provider frame as the current slide. Other positions carry no addresses. The host owns disclosure,
attribution, failure recovery and selection. Use transparent `MediaButton` targets for media actions. Expanded
images use a black canvas, edge arrows and an upper toolbar. Keep image information and credits near the lower edge.
Set `finite` on the stage and dialog to stop at the first and last item, as in
[post photo previews](../../../apps/web/src/threads/reading.md#post-photo-previews).

The caller owns [source selection and consent](../../../apps/web/src/features/catalogue/subject-gallery/README.md#choose-a-source).
With `closeInspector`, the third argument to `renderWork` provides `onExpand` and `expanded` on video entries.
Bind the active player's theater control to that callback. A provider frame can place its trigger in the caption.
Fullscreen belongs to the video. The gallery moves the existing reader into the expanded
panel so the same element and track selection follow the reader. Browsers with state-preserving DOM moves
also keep an embedded browsing context connected. Selection changes retire the previous reader.

Mount `YouTubePlayer` only after the user explicitly selects the verified provider action. The
[YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference) binds to
the privacy-enhanced frame without autoplay. Keep the provider's controls, including captions,
available if the optional API cannot load. A refusal or startup timeout returns control to the caller.
Use the [shared resolver](../../../apps/web/src/video/resolve.ts) for the server-disclosed watch
statements and hosted releases. A fresh check of the selected statement precedes loading the
provider or showing an outbound link. For a timed YouTube passage the outbound link carries the
cited whole-second start. Tell the reader that the provider page continues beyond the clip.
Private playback positions stay out of outbound links.

Automatic recovery is limited to an authorized equivalent stream. Match the live audio and caption
choices by language, label and caption kind, including an explicit Off choice. Package-local indices
can change. Ambiguous or missing tracks leave the viewer in control of the next source.

## Check changed behavior

Check [SpoilerBlur](../src/patterns/spoiler-blur.tsx), [image callback lifetime](../tests/media-image-callback-lifetime.test.tsx)
and [video behavior](../tests/gallery-video.test.ts) when changing [Gallery](../src/components/gallery.tsx).
