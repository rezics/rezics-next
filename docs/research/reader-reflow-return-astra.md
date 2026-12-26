# Returning to a focused passage after horizontal reflow

December 2, 2026. In a published Book chapter, focus a visible prose link, use Sections to jump to a later
heading, narrow the reading area, then choose Return to previous position. Does the same live link own keyboard
focus with at least one of its line fragments inside the reading area? Restoring the old scroll offset can pass
the focus assertion while the whole link remains offscreen. At an unchanged width the original offsets should survive.

## Two reading journeys

In Soranoha's horizontal Japanese edition of Akutagawa's *The Spider's Thread*, Tab reached an annotated glyph
and Enter opened its note. After a 1280-to-320 CSS pixel resize and Back, the source paragraph was still 56 px
from the top. Its height grew from 274 to 678 px and document scroll changed from 740 to 1063. The page fit the
viewport. Focus rested on the body until the next Tab reached the link. The reader generates paragraph fragments
from byte intervals in that edition and renders ruby with native elements.
[Public passage](https://soranoha.org/works/000092_000879/read#source-1820-2974) ·
[Paragraph anchors](https://github.com/borh/soranoha/blob/a14db35a69b81c3cefa088ecc4967be056f6dfd2/soranoha/src/soranoha/za/reading.clj#L218-L244) ·
[Ruby renderer](https://github.com/borh/soranoha/blob/a14db35a69b81c3cefa088ecc4967be056f6dfd2/soranoha/za/reading.clj#L340-L350)

Koodo Reader's contents list reads the current book's recorded location before jumping to the chapter by index,
href and label. This source trace establishes that the jump and its origin can be kept separately. Keyboard focus
after returning was unmeasured. Readium similarly distinguishes a resource and its fragments from progression.
[Koodo contents action](https://github.com/koodo-reader/koodo-reader/blob/67fe89bdd6bdaef77389f27d5c709132fb5c4663/src/containers/lists/contentList/component.tsx#L243-L254) ·
[Readium locator](https://readium.org/architecture/models/locators/#the-location-object)

320 CSS pixels provides a reproducible horizontal reflow condition. Ruby can affect line breaks and a wrapped
link can occupy several disjoint rectangles. The space between those rectangles can intersect a scrollport
even when every text fragment falls outside it. Measure the fragments and keyboard focus independently.
[WCAG reflow](https://www.w3.org/TR/WCAG22/#reflow) · [CSS Ruby line breaks](https://www.w3.org/TR/css-ruby-1/#line-breaks) ·
[CSS scrollport](https://www.w3.org/TR/css-overflow-3/#scrollport)

## Where the decision applies

The localized Book route admits a publication, occurrence and chapter body. The hosted reader passes that exact
document, language, direction and visit guard to the same post reading body as published posts and immutable
revisions. Sections and References share its one-visit return. The static Editor reader supplies the link, ruby
and authored order. The transport-independent Book core owns the admitted chapter. Electron and Capacitor use the
Web reader, with host-specific session and offline transport. Passage return needs only the mounted document and its
scrollports. Library's saved chapter position and native Back remain separate operations.
[Book route](../../apps/web/src/routes/books_.$id.read.tsx) · [Hosted chapter](../../apps/web/src/books/reader/hosted-book-reader.tsx) ·
[Editor](../../packages/editor/README.md) · [Book core](../../packages/reader/README.md) ·
[Desktop](../../apps/desktop/README.md) · [Mobile](../../apps/mobile/README.md)

The adopted rule checks geometry when opening the launcher and when returning to the still-current visit.
It uses the live element, so repeated link labels or identical paragraphs cannot redirect the return to another
occurrence. A link left offscreen by deliberate reading scroll supplies focus alone. A link that remained partly
visible retains the original scroll position. The controller reads the target's ancestors and line boxes only.
[Shared return contract](../../apps/web/src/threads/reading.md#published-post-sections)

## Evidence and acceptance

On baseline `757b0a88dd440`, a nested Chromium scrollport returned to 837 px after shrinking from 1280 to 320 CSS
pixels. The same link had keyboard focus, but its three fragments lay at y=1937–2010, outside the reading area at
y=93–563. With the shared controller change, the scrollport returned to 2521 px, the outer window stayed at zero,
and all three fragments were inside the reading area at y=253–326. Doubling the font and line height at a fixed
1280 px moved both link fragments offscreen on the baseline. The candidate brought both back at y=253–345.
With the original width and type size, both versions retained 837 px.
This isolated browser witness used the production controller, a horizontal multilingual passage with ruby,
keyboard-operated controls and actual layout. The focused regressions also cover a reduced visual viewport,
disjoint inline fragments, partial visibility and a previously offscreen link. With the same mounted test
harness, the baseline failed the two clipping cases. All eight outline cases passed on the candidate,
including the published reader's actual modal and visit retirement. The existing mounted References return also passed.
[Position controller](../../apps/web/src/threads/post-reading-position.ts) · [Regression cases](../../apps/web/tests/post-reading-outline.test.tsx)

The 03A and 03B source receipts cover horizontal layout and keyboard outline navigation. Their original closeouts
left browser acceptance open. Retained Chromium evidence covers mixed-script editing at 1280 px and ordinary
Book touch interaction in portrait and landscape. The Editor's Japanese reading story supplies an existing
horizontal sample. No retained WebKit run located for this review covered this exact Book return after reflow.
[Mixed-script stories](../../packages/editor/src/components/document-mixed-script.stories.tsx) ·
[Native Book touch journey](../../apps/web/tests/native/hosted-book-mobile-tools.host.test.ts) ·
[Sections stories](../../apps/web/src/stories/community/posts/post-sections.stories.tsx)

For ordinary-route browser acceptance, open a pinned chapter with a visible inline link in a ruby passage.
Focus it, operate Sections with the keyboard, choose a later heading, narrow the viewport, then activate Return.
Observe the same chapter URL, the same active link, a visible link fragment clear of the controls and the next
Tab target in authored order. Repeat at unchanged width for exact offsets. Record physical zoom, assistive
technology and WebKit separately when those environments run. The conditional 03D vertical-layout proposal
has its own adoption and engine-sample prerequisites.
