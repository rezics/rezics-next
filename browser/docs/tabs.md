# Live tabs

Open **Tabs** in [Workspace](workspace.md) to see the selected workspace’s tabs in this window. Switch workspaces to change the list. Select a row to return to that live tab, including a file or server review already open. **Last active** marks the most recently used tab when Chromium provides a timestamp. Switching alone never activates a tab, starts a connection or loads a page.

- Choose **More → Move to workspace** on a tab, then choose a destination. Use **Switch** to see it there or **Undo** to put it back. Both sides of a native split move together.
- From the destination, choose **Bring a tab here** to see tabs in other workspaces in this window. Check the name, address and source workspace before moving a tab.
- Opening a workspace link or navigating from the new tab page keeps the new page in the selected workspace. Links opened in another tab with an identified opener inherit its assignment. Other tabs, including tabs of a removed workspace, appear in the first workspace.
- Choose **More → Sleep tab** to free memory. Save changes before confirming. The row shows **Sleeping** until you select the tab to reload it. This option requires a supported browser and a loaded, inactive HTTP or HTTPS tab. Pinned, audible, split and protected tabs stay awake.
- Chromium’s tab strip, pins and groups remain available. A workspace move preserves the existing tab id, history, group and position. Only **Close tab** asks Chromium to close a tab. Closing a tab leaves saved links alone.

## Lifetime and privacy

Workspace membership follows the live tab when it moves between windows. Chrome session storage holds a map of tab ids to workspace ids. Closing a tab retires its assignment. The map expires when the browser session ends or the extension reloads. Restored tabs with new ids start in the first workspace. Pinned sites and saved layouts stay in the profile.

The map contains no titles, addresses, credentials or file handles. Workspace never matches live tabs by address, so two tabs on the same site can stay in separate workspaces. Tab organization does not isolate cookies or browser permissions.
