# Return to a research layout with today's tabs still open

[Current contract](../../../browser/docs/layouts.md#review-what-to-open)

A researcher left a count unfinished in a note. Yesterday's layout also
includes two names for one bird guide. Opening every saved item gives the
researcher a second editor showing the last save and two copies of the guide.
Replacing the window risks losing today's other work. Start by showing which
destinations are present and let the researcher choose the next action.

## What a saved group brings back

These are public desktop instructions and a source reading. They establish
the documented operations, without measuring another browser or inferring how
an undocumented duplicate case behaves.

- [Chrome tab groups](https://support.google.com/chrome/answer/2391819?co=GENIE.Platform%3DDesktop&hl=en)
  distinguish closing a group, reopening it by name, and deleting it. Tab
  search can activate a live page. Keep the name as a stable way back and put
  the live tab choice next to the relevant saved item.
- [Firefox tab groups](https://support.mozilla.org/en-US/kb/tab-groups)
  offer a deliberate save-and-close operation and a return through the tab
  list. The researcher may still be using the editor. Saving a REZICS layout
  leaves that editor in place.
- [Vivaldi Saved Sessions](https://help.vivaldi.com/desktop/tabs/session-management/)
  can start with a selection. Its [Sessions Panel](https://help.vivaldi.com/desktop/panels/sessions-panel/)
  exposes window and workspace scope when saving, plus explicit rearrangement,
  renaming and removal when editing. Keep those edits separate from a one-time
  choice to skip an unavailable source.
- Tab Session Manager at
  [113b272, MPL 2.0](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/LICENSE)
  gives [three menu choices](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/src/popup/components/OpenMenuItems.js#L7-L38).
  Trace the distinction between [adding to the current window](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/src/background/open.js#L72-L96)
  and [opening in it](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/src/background/open.js#L15-L20).
  The latter calls a [cleanup routine](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/src/background/open.js#L107-L123)
  that removes tabs and other windows. Both choices can sound like staying
  where you are. State exactly what stays open and count what will be added.

## Same title, different edition

The local Browser fixture held 105 synthetic tabs. Two belonged to another
workspace. Home showed five recent tabs. The old seven-item review offered
seven fresh tabs. In another layout an unavailable second item sent the
researcher straight to editing. Neither path could return to the live note.

| Saved position | What the researcher can tell before opening |
| --- | --- |
| 1. Coastal survey atlas | Two tabs have the exact address. Choose tab 1 or 103. |
| 2. Bird guide | Today's guide has a query. The saved address is missing. |
| 3. Winter counts | The saved excerpt identifies the note. Tab 102 holds the live editor. |
| 4. Species index | The same address as item 2 has its own label. One new tab covers both by default. |
| 5. Sound map | Another note needs its own editor. |
| 6. Coastal survey atlas | A different path ends in `/2026`. A copy in another workspace stays there. |
| 7. Field journal | A new file review still requires a separate decision to read it. |

In the [mounted review](../../../apps/browser/src/workspace/Layouts.tsx), the
default offered four new tabs. Choosing 6 then 4 instead opened 4 then 6 and
activated 4. Selecting the second atlas copy with no items checked issued just
one activation, for tab 103. Choosing 3 and 4 around an unavailable item 2
opened two separate tabs. Replacing 2 in the editor changed the saved order
only on confirmation.

In a second [workspace visit](../../../apps/browser-extension/src/stories/workspace.stories.tsx),
the atlas was already present. Opening only the missing note let us enter
a new count and leave it unsaved. After a round trip through another
workspace, the review still showed the saved excerpt. Switching to tab 5
returned to the unsaved count and its two references on desktop and phone.

An injected failure after the first creation left one of four open. A new
review offered the remaining three. Closing an existing match during review
stopped the operation before any creation. These observations come from
[synthetic window events](../../../apps/browser-extension/src/stories/window-fixture.ts).
They establish the requested operations. They cannot establish successful
page loads, restored native splits or the survival of drafts after a crash.

## When to choose a different default

Imagine two copies of one map with different unsaved layers. A label says
*High tide* and the other says *Low tide*, but the address never changes.
One new tab cannot reproduce the comparison. **Select all** can open two
copies while the original tabs survive. Even those new copies start with the
site's initial state. If the product needs to recreate those layers, require
a way for the map to supply two distinct restorable destinations before
recommending this workflow. A title match or an automatic session snapshot
would give the researcher unwarranted confidence.
