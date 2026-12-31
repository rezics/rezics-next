# Overlays and navigation

[UI components](../README.md)

Use [ResponsiveDialog](../src/components/responsive-dialog.tsx) from `@rezics/ui/responsive-dialog`
to keep one interaction open when a resize switches between Dialog and phone BottomSheet.
For a button with both a direct action and additional options, see [secondary actions](../secondary-actions.md).

## Dialogs and sheets

The automatic **Close** button gets its name from the active
[LocaleProvider](../src/components/locale.tsx), including across a portal. Give
separately mounted roots the host's interface locale too. The optional Dialog
footer uses the same label. Use a specific verb on a caller-owned action.

Keep a title directly inside the popup or its header. Use `ui-overlay-heading`
on a direct child that groups a title with a count or other controls. These rows
reserve room for the button, including its [44px touch target](../README.md#control-sizes).
With `showCloseButton={false}`, supply your own way to leave. The automatic
reservation disappears. See the [nested map visit](../../../docs/research/product-visits/dialogreach.md).

When a dialog opens from a sheet, keep the sheet mounted and dim its inactive surface. A child picker
can receive focus through a portal. Moving focus there keeps the parent open. Cancel returns to the
picker trigger, while a choice that navigates out of both surfaces gives focus to its destination.

[ResponsiveDialog](../src/components/responsive-dialog.tsx) keeps one form when
the display switches between dialog and sheet. A wide workspace can pass `inline` to mount
that form in a side panel. The workspace owns the panel heading and dismissal. Attach its portal before
running control layout effects. A radio group needs connected options to
register its first Tab stop. A detached form keeps its local state through
[Activity](https://react.dev/reference/react/Activity). Keep work that must
continue after dismissal in the owner outside the popup. A [ChoiceField](../src/patterns/choice-field.tsx)
inside this form places its options in the same portal. The list stays in the active dialog when
the author reopens it or switches to the sheet.

In a [BottomSheet](../src/components/bottom-sheet.tsx), the title and close action stay
above the scroll area. The description scrolls with the controls. This keeps a wrapped
hint clear of field labels as a reader moves through a long filter form.

`DialogContent` and `AlertDialogContent` keep their centered widths and are bounded by the dynamic viewport with safe-area gutters. Their popup is the vertical scroll container, so long forms, descriptions, the close control and final actions stay in one reachable flow. Long unbroken text wraps within the popup. `SheetContent` keeps its selected edge and width, uses the dynamic viewport between safe insets, and scrolls long content inside the panel; `SheetFooter` does not shrink when the panel is constrained. `AlertDialogAction` remains a plain button: the caller performs the confirmed action and decides whether pending work blocks dismissal.

The shared defaults use `cn`'s caller-last class merging. Explicit `className`, `style`, refs and primitive props remain
forwarded, so existing `max-h-*`, `overflow-*` and width utilities keep their caller override behavior. A popup with a
nested scroll owner can keep that contract by supplying its existing explicit overflow class (as `CommandDialog` does);
avoid adding a second unconstrained scroller inside custom content. The shared scroll bounds do not replace caller-owned
pending, confirmation or close behavior.

## Menu

Choose [Menu](../src/components/menu.tsx) for a list of commands, such as the Library shelf’s status submenu.
[ContentActionMenu](../src/components/content-actions.tsx) gives custom commands and links a compact More
button, as in [thread activity](../../../apps/web/src/threads/thread-activity/view.tsx).
[ContentActions](../src/components/content-actions.tsx) adds the standard content commands and their dialogs.
In Web, use [ResourceMoreActions](../../../apps/web/src/report/content-actions.tsx) for a resource with a
canonical destination and reader permissions. See [Home](../../../apps/web/src/features/feed/home-feed-actions.tsx).

For repeated More buttons, pass the row’s visible title as `contentTitle`. The localized action and target name
the button and its anchored menu. A phone sheet covers the row, so its short action heading has a separate
target description. Leave the title out when the row discloses no identity. Never infer it from a URL or share payload.

Use `Menu` from `@rezics/ui/menu` for package menus. It takes one ordered entry list for items, links, radio groups,
submenu pages, separators and destructive actions. Below the `md` breakpoint, or with a coarse primary pointer, the
menu defaults to a bottom sheet with a title and rows at least 44 px high. Sidebar navigation uses
`sheetSide="left"` for a full-height drawer with horizontal dismissal. On wider fine-pointer screens it opens as
a dropdown anchored to its trigger. [Immediate sort choices](lists.md#order-and-view) use `anchored`
to keep that dropdown on phones too, with touch targets at least 44 px high.
Both triggers are available on first render. Keyboard focus or pointer down starts loading the
corresponding panel, including gesture controls for a sheet. Menu labels, including the title and Back control, come from the caller's native
locale messages. A submenu becomes a sheet page. Browser Back returns to the previous page and then closes the sheet.
Closing a nested sheet leaves the outer drawer and its draft open. If a command removes or disables its own
trigger, the caller moves focus to the result, as in [sidebar customization](../../../apps/web/src/shell/sidebar-customizer.tsx).
An enabled choice closes the sheet even during its opening animation, unless the item requests `keepOpen`.
Selecting a radio value closes the menu once. Escape closes either form, and focus returns to the trigger.

A navigation Menu can register a phone opener through `navigationOpener`. Its current button owns focus return
when the user dismisses the sheet, including an immediate Escape during opening. A route change or successful
selection cancels this return. A second trigger never creates another sheet or history entry.

Current item and link entries retain `aria-current="page"` and show a decorative location-pin marker at
the end of their row in both forms, including submenus. The marker adds no accessible-name text and is distinct
from radio selection. Entry labels (items, links, submenus and radio options) wrap, including unbroken words,
within viewport-bounded dropdown panels and the sheet width. Markers and submenu arrows keep their space;
multiline rows grow with wrapped labels above that minimum height. This treatment belongs to entry rows, not custom content.

Disabled link entries expose `aria-disabled="true"`, have no native destination or keyboard stop, and
never select or close either menu form. Their labels and current markers remain visible; enabled neighbors retain
native navigation. The `DisabledCurrentLink` story covers both presentations with fixture destinations.
Custom menu content with client-side links can set `closeOnNavigation` to dismiss the menu when a destination is
selected. Selecting the exact current address dismisses the menu and returns focus to its opener. The full URL
comparison includes query and fragment. Pass the router's public address as `navigationAddress` when the menu
belongs to a routed visit, including memory-router previews. A different destination in a custom sheet must
handle the click before the sheet unmounts. Verify this in a browser by editing a memo, opening Products
and choosing All products. Stay in the localized prompt, then confirm the draft remains.

Accepted contextual document choices call `dismissMenuForNavigation(physicalHost)`; `closeOnNavigation`
admits that event and primary same-window anchors through the physical DOM, including route-owned portals. Call
only after admitting a choice or its existing dirty-switch review. Destination wrappers with
`data-menu-navigation-selection` take responsibility for admitting both their anchors and buttons through this
seam. Expansion, More, Retry and refused or pending selections do not signal selection. Modified links, downloads
and new-window links retain native behavior. Ordinary dismissal restores the opener. A different address or an
admitted contextual choice leaves focus to its destination or review and retires queued opener restoration. Reopening, caller replacement and
unmount also cancel that restoration. Hosts pass a `navigationScope` identity so retiring a route or reader also
cancels pending focus after its panel has closed. The shell guide lists the installed consumer coverage.

For a custom list, place `ui-menu-list` on the outer element passed as content and `ui-menu-row` on its links,
disclosure summaries and action buttons. This opts into a 4 px desktop inset and aligned 36 px rows with
room for longer labels. Keep identity blocks, forms and explanatory text outside the row treatment.
Leave the ordinary 16 px inset on custom form panels.

Caller-supplied content remains a form or link panel; `Menu` does not convert it to menu entries. On desktop, the
panel uses the shared anchored Popover, sizes to its content between a 16rem minimum and 32rem maximum, and clamps
both limits to the available viewport width. It flips or shifts around its trigger and bounds its height to the
available space. The Popover owns vertical scrolling and repositions when its trigger, viewport or content changes.
Inputs, choice fields and textareas remain keyboard reachable. Initial focus moves to the first tabbable control.
Escape restores focus to the trigger. An outside press closes the panel while leaving focus on the clicked control,
and a primary-navigation link remains exempt from outside dismissal. On phone, custom
content stays in the BottomSheet and its body owns scrolling. Avoid adding a second viewport-height scroller inside
custom content.

Build command menus with `Menu` or a component using it. Rendering uses the caller’s loaded
data and takes constant work per entry. For a floating toolbar over selected text see
[Editor selection](../../editor/src/components/editor-selection-menu.tsx).

## Bottom sheets

Callers use `Menu` or `BottomSheet` and never import the shadcn drawer. Every bottom sheet shows a grab handle, title
and Done control, and keeps safe-area padding below its scrollable body.

## Navigation, selection and working context

Navigation, disclosure and command selection are separate interactions. A document row opens its destination or
current canvas through an ordinary link or button; the active row communicates location. A separate chevron expands
children without opening or selecting them. Use nested lists and labelled disclosure buttons for ordinary navigation,
not menu or tree roles without their complete keyboard contract. Contextual actions belong to a separate ellipsis
button. Do not use radio buttons or checkboxes to navigate.

Checkboxes select explicit command operands, such as publication inclusion or a batch operation. Radio groups choose
one form value. Neither changes because a person opens a document. Preserve each domain's existing selection,
permission and confirmation owner. Reuse ContentItem/ListRow, Menu and disclosure controls; do not create a parallel
row implementation merely to change spacing.

Present current identity, available primary work and its result before optional provenance or technical detail.
Secondary disclosure must not hide unsaved work, actionable failure, uncertain command recovery, availability,
required consent or a currently applied scope. Moving presentation never authorizes more data or changes a command.
Keep a single editor/form owner mounted when switching supporting views. Phone layouts preserve the same task and
controls, with wrapping content and actions available without hover.

Close or cancel returns to the current connected, visible opener or an appropriate current heading. Accepted
navigation follows its destination's focus owner instead of bouncing to the old opener. Delayed work cannot focus a
retired view or override a person's subsequent focus. [Shell](../../../apps/web/src/shell/README.md#current-workspace-navigation)
owns navigation placement and phone dismissal; [Studio](../../../apps/web/src/studio/workbench.md#writing-workbench) owns
its retained canvases and publication selection.

Compare [Menu](../src/components/menu.tsx) with its [keyboard and dismissal checks](../tests/menu.test.ts)
and the [disclosure navigation pattern](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/examples/disclosure-navigation/).
