# Close the right layer

[Current contract](../../../packages/ui/docs/overlays.md#dialogs-and-sheets)

A visitor using Traditional Chinese taps Follow on a public shelf. The
sign-in prompt has a small X. A screen reader announces “Close” in English.
Another visitor opens Share inside an expanded map. Dismissing Share should
let them carry on at the same point on that map.

## What belongs to a close button?

The [ARIA dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
recommends a visible control in the tab sequence, Escape and a return to
the invoking control in the usual case. [Base UI](https://base-ui.com/react/components/dialog)
already connects a trigger and a popup. Its
[1.10.0 Close implementation](https://github.com/mui/base-ui/blob/v1.10.0/packages/react/src/dialog/close/DialogClose.tsx#L37-L40)
requests dismissal on that dialog's store. Keep that relationship even for
a second dialog opened from inside a sheet. An app-wide Escape listener
would have to reconstruct which layer to dismiss and where to return.

[WCAG's enhanced target guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)
uses 44 CSS pixels on each axis with specific exceptions. We use this
dimension for the actual button on narrow layouts and coarse pointers.
It is a useful check on the space taken from a wrapping title or a field
next to the button. A bigger transparent hit area over the title would
hide that conflict.

## Follow, share and try again

1. At 320 pixels, open a guest collection and choose 追蹤. Find 關閉 by name.
   The original 32-pixel square started 16 pixels from each edge. The
   44-pixel square begins 10 pixels in. The glyph stays put. Dismiss near
   the edge and check keyboard focus returns to 追蹤.
2. In the component gallery compare the dialog with an optional footer and
   the bottom filter sheet. Both dialog exits use the selected language.
   A sheet with its own action can still omit the automatic button.
3. Expand the public map, open Share and close it. Share receives focus
   inside the still-expanded map. Press Escape and continue at Expand map.
   In Launcher open the command palette, type a query and dismiss it.
   The input and the close button have separate targets.

The shared label follows the interface locale even when the content is in
another language. The hosted Web shell, separate device sign-in root and
Launcher supply that context. Apps still own the choice to offer dismissal,
handle unfinished work and name task-specific actions such as Discard.
