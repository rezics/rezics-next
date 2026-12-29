# Can I move one checked task without moving the checklist?

[Current contract](../../capabilities/creation/editor.md#move-one-step-in-a-notebook-page)

**Use a notebook page for local reordering.** In a field journal, the meter has
to be calibrated before reserving the ferry. The checked task owns two steps,
rinsing the probe and recording the temperature. Move the task once, then swap
its steps. The checkbox, the readings and the place where typing resumes all
matter. A successful paste of the task’s first line could lose all three.

## What the comparisons establish

I read public help and source without signing in to an editor. The shortcuts
below come from the guides. They establish neither phone keyboard behavior
nor what a private save would retain.

| Evidence | Consequence for this edit |
| --- | --- |
| [Notion keyboard shortcuts](https://www.notion.com/help/keyboard-shortcuts) describes escaping to block selection, extending a range with Shift-click and moving selected blocks with the primary modifier, Shift and arrows. Slash opens the insertion menu. | Keep a contiguous selection together. REZICS already supports slash insertion and block conversion. Use the current text selection so the writer can still replace a few letters of *meter* after moving the task. |
| [Notion for mobile](https://www.notion.com/help/notion-for-mobile#key-differences-between-mobile-and-desktop) makes controls usually exposed by hovering visible on touch. | A hidden handle is hard to find and a drag competes with scrolling. Put the two movements on the existing docked row, next to block style, without adding a gutter to every line. |
| [Craft keyboard shortcuts](https://support.craft.do/en/introduction/shortcuts) separates moving one step with Command, Option and an arrow on macOS from going to an end or choosing a destination. Indentation has its own commands. The guide covers external keyboards on mobile. | A nearby swap needs no destination search. Retain the distant destination chooser. A phone without a physical keyboard also needs actions reachable while the text is focused. |
| [BlockNote core 0.59.0, MPL-2.0](https://github.com/TypeCellOS/BlockNote/blob/bce63d7e2f71d0e4f31993a3255579a17a0db443/packages/core/package.json) [movement code](https://github.com/TypeCellOS/BlockNote/blob/bce63d7e2f71d0e4f31993a3255579a17a0db443/packages/core/src/api/blockManipulation/commands/moveBlocks/moveBlocks.ts) records separate text endpoints and handles node and cell selections differently. Moving past a sibling can enter its children. Crossing an edge can leave the parent. | Preserve both text endpoints. Keep membership in a checklist stable. Moving the ferry down past calibration must not make booking the ferry a calibration step. Use the explicit indent and outdent actions to change parents. |
| Tiptap [core v3.35.3, MIT](https://github.com/ueberdosis/tiptap/blob/v3.35.3/packages/core/package.json) [cut command](https://github.com/ueberdosis/tiptap/blob/v3.35.3/packages/core/src/commands/cut.ts) maps the destination through a deletion, inserts the slice and sets one text position. | A single position cannot restore a backwards selection. The existing [block transaction](../../../packages/editor/src/components/editor-block-actions.tsx) can shift both endpoints, preserve marks and isolate the move from the next keystroke. It can do this within one list using the same sibling gaps. |

## Try the two orders

In the original Web editor I pasted a three-item bulleted list after
*Check the route*, placed the caret in its second item and ran **Move block
up**. All three items moved above the paragraph. The second item remained
second. This was a problem of scope even on a short page.

Open the local [River survey example](../../../apps/web/src/stories/content/knowledge/knowledge-private.stories.tsx)
and find *Departure*. The checklist is one top-level block, so **Move whole
blocks** still offers destinations for the entire checklist.

1. Put the caret in *Calibrate the meter*. Press Alt+Shift+↑ or use the up
   arrow beside the block picker on the docked phone toolbar. Both child
   steps travel with the checked task. Another upward move stops.
2. Move *Rinse the probe* down. Only the two child steps exchange places.
   Undo just that move, redo it, then type. Undoing the typing should leave
   the new order. Selecting from inside a child to a different parent gives
   no clear list range. Narrow the selection to resume.
3. Save the revision, return to notebook reading and open the same page.
   The example holds the submitted body in memory for that visit. Real
   [revision storage](../../../services/kernel/src/content/knowledge-commands.ts)
   checks the expected head, appends the canonical body and advances the
   head of that document. A lost reply belongs to the [original save](../../../apps/web/src/knowledge/writing.md#preview-and-save-a-working-draft).
   Repeating a move would change the draft again.

**When the choice changes.** Suppose *Departure* has to move above the
second *Crossing*, including the checklist and quotation below it. Moving
the heading up one step leaves both behind. Use [Arrange sections](pagecraft.md)
for that job. If each step needs its own address, permissions or history,
neither operation creates independently managed pages.
