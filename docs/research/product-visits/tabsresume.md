# Find one chart without leaving a draft

[Current contract](../../../apps/browser/README.md#find-saved-tabs)

A new count is still unsaved. Which of two tabs called **Tidal chart** was
the west pier reading, and which survey note mentioned a gannet? The
researcher remembers different clues for each. Both tabs should wait in
the background until the count is finished.

The [single-layout review](savedtabs.md) works once the researcher knows
the group. On the Browser note tab, returning to Notes asks for a save or
discard. **Add links** shows both paths but would edit references. In the
local Home fixture, `>Tidal chart` offered individual open actions while
`>North Pier Tidal chart` found no command. None of these actions keeps a
choice from one layout while looking for a second one in another.

## What the search result identifies

- [Chrome tab groups and tab search](https://support.google.com/chrome/answer/2391819?co=GENIE.Platform%3DDesktop&hl=en)
  give a saved group a name to reopen and make a live tab accessible from
  search. Reopening by name is shorter when the whole group is wanted.
  Keep that entry here. For one chart, show its position within the group
  and whether the address already has a tab.
- [Vivaldi Workspaces](https://help.vivaldi.com/desktop/tabs/workspaces/)
  keep distinct sets in one window. Its [Quick Commands](https://help.vivaldi.com/desktop/shortcuts/quick-commands/)
  use `workspace:` to find a workspace and `tab:` for open or closed tabs.
  That reach helps when the page was never saved. Borrow the focused
  search and keyboard navigation. In this task Enter moves to a choice,
  because opening the top result could contact the wrong site.
- Tab Session Manager at [113b272, MPL 2.0](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/LICENSE)
  reads [session windows](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/src/background/search.js#L5-L8),
  [joins tab titles](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/src/common/makeSearchInfo.js#L1-L6)
  and [checks the search words](https://github.com/sienori/Tab-Session-Manager/blob/113b272d6b5a2159f50181d1771163c20381ad6c/src/popup/components/PopupPage.js#L368-L382).
  This is useful when two titles together identify a session. A session
  with **Tidal chart** and **West ferry** can match both `tidal` and
  `west` even when the chart is for the east pier. Presenting that chart
  alone as a west result would be misleading.

These comparisons use published instructions and a source reading. They
do not measure other products' performance or behavior on this fixture.

## Follow the saved position

The local Browser visit used 22 layouts with 48 positions. Search considers
each layout name together with one title and its address, resource label
or saved note text. It can reuse the same item across layouts without
combining evidence from separate pages. Results follow the library order
and page after 16 positions. A missing source retains its position.
Only selected, distinct destinations go to review.

| Clue or change | What the researcher can decide |
| --- | --- |
| `North Pier tidal chart` | Compare slot 2 ending in `/east` with slot 4 ending in `/west`. The open `/east?year=2024` is a different edition. |
| `South harbour levels` | This different title points to the selected west address. See the earlier choice in North Pier and avoid a second copy. |
| `South Gannet` | Keep the matching line from the saved survey note through confirmation. The text lies beyond its usual preview. |
| `New count 46` | The unsaved words stay in the editor. The finder has no hit. |
| `station map` from Home | The second page exposes positions 17 and 18 of the filtered results. Choose Survey 17 by its path. |

The note shortcut opens the same control as Home. At desktop width it is
a dialog. On a phone the field and review actions share a sheet with a
scrolling list. Escape leaves the editor untouched. Confirmation creates
separate inactive tabs and leaves the original layout, references and
unrelated tabs alone. A saved split still belongs to the group review.

## Recover only the missing creation

In the fixture, opening the chart succeeded and creating the note failed.
A later check showed the chart tab had changed address. Searching the
original URLs again could open the chart twice. Instead, the result keeps
the identity of the created tab for this visit and reports the change
without displaying the redirect. Only the uncreated note returned to
review. It took another explicit confirmation to open it. The editor
retained the unsaved count and caret. Changing a pin before confirmation
also stopped the opening and left the changed destination unchecked.

The fixture mounted the Browser routes and simulated the extension APIs.
A creation count cannot certify that a page loaded, restored a form or
kept a particular map layer. Two live maps can have the same address and
different working state. Inspect those tabs directly. If the job depends
on finding an unsaved page from another window or distinguishing map
layers by their contents, this finder cannot answer it. It searches only
the active workspace's saved layouts and compares tabs in the current
regular window. It reads no history, private windows or live page bodies.
