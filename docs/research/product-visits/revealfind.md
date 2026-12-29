# Which occurrence will Replace change?

[Current contract](../../capabilities/creation/editor.md#complete-authoring)

Suppose two surveyors put the same *beacon* on opposite banks. One report
needs a correction. An author needs to see the sentence around each
occurrence before changing one of them. A reader needs to compare the same
passages without the editing commands.

## When the counter was right and the page was wrong

In a 65-paragraph draft in the Knowledge private editor, the counter moved to
the second occurrence. Its highlight began 1,863 CSS pixels from the top of a
900-pixel viewport. The first occurrence was still visible. In Studio at
390 × 844, moving backwards from the first occurrence left the fourth at
y = 5,702. Reopening Find on that fourth selection reported the first
occurrence while a single replacement changed the fourth.

The measurements come from the mounted Web stories with synthetic text in
Chromium. They expose two independent failures. A valid document selection
can remain outside the viewport, and the panel can track a different occurrence
from the one the editor has selected.

## What makes a match usable

- [Google Docs Editors Help](https://support.google.com/docs/answer/62754?hl=en)
  describes inspecting occurrences in both directions, then replacing the
  highlighted word or all occurrences. That makes the visible target a useful
  check on a single edit. The guide does not specify scroll positioning.
- CodeMirror Search [6.5.11](https://registry.npmjs.org/@codemirror/search/6.5.11)
  ([MIT](https://github.com/codemirror/search/blob/a221fa38e95d56519e2002c6a3f9abfc7992ad12/LICENSE))
  dispatches both a selection and a scroll effect for
  [forward and backward movement](https://github.com/codemirror/search/blob/a221fa38e95d56519e2002c6a3f9abfc7992ad12/src/search.ts#L411-L442).
  Its [single replacement](https://github.com/codemirror/search/blob/a221fa38e95d56519e2002c6a3f9abfc7992ad12/src/search.ts#L474-L504)
  can first select a match, then advance on an edit. It also announces the
  result. REZICS keeps its existing single-action replacement and localized
  status. It finds the next occurrence after the inserted text in the updated
  draft, since the replacement itself can contain the query.
- In [ProseMirror View 1.45.0](https://unpkg.com/prosemirror-view@1.45.0/src/index.ts),
  [MIT release f71cca6](https://registry.npmjs.org/prosemirror-view/1.45.0),
  selection scrolling skips an inactive DOM selection. Focusing the editor
  instead would take the next keystroke away from Find. Reveal the active
  inline highlight directly. Centering the whole paragraph can still leave a
  match offscreen in a long paragraph.
- The [W3C discussion of obscured focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)
  distinguishes the focused control from surrounding content. Here the field
  keeps focus. The highlighted sentence is a separate requirement for reading.
  At the top of a phone-sized page there may be no room to scroll upwards.
  Moving Find just below the line keeps both in view. Moving it all the way to
  the bottom made the controls travel the height of the screen between taps.

## Compare the survey reports

Use the [two survey examples](../../../packages/editor/README.md#find-in-the-open-draft).
Compare *eastern edge* with *western bank*, then visit the second landmark.
On an editable copy, change the middle occurrence to *brass beacon*. The third
occurrence should be next. Undo the edit and verify the original account.

The observations cover a mounted RichTextEditor, including its read-only preset.
They do not establish physical keyboard or virtual keyboard behavior on a phone,
screen reader announcements, or search in static reading views.
