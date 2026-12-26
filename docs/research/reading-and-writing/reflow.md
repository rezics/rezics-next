# Returning to a focused passage after horizontal reflow

[Current contract](../../../apps/web/src/threads/reading.md#published-post-sections)

In a published Book chapter, focus a visible prose link, use Sections to jump to a later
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
