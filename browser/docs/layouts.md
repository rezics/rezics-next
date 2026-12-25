# Split view and saved layouts

In [Workspace](workspace.md), choose **Split tabs** under **Layouts**. Select a left tab, then a right tab.
You can pair two open tabs, two saved links or one of each. For example, keep a note open beside a chart
or open an SFTP server beside a saved folder. Review the two destinations and choose **Open side by side**.

You can also start from **Split with…** in an open tab’s menu. Chromium moves the right tab next to the
left one when needed. Both tabs must be in this workspace and window, have the same group and pin status,
and be outside other split views. Choose **Separate tabs** on either side to keep both tabs open independently.

## Open the same set again

1. Choose **New layout** and enter a unique name for this workspace.
2. Select 2–16 saved links in the order you want to open them. Clear and reselect a link to move it to the end.
   On supported desktops, choose whether the first two tabs open side by side.
3. Choose **Save layout**. Saving and switching workspaces leave open tabs alone.
4. Select the layout to review the current destinations. Confirm the number of new tabs to open.
   When split view is unavailable, the review offers separate tabs.

Sites open with the current browser profile and its sign-ins. Each file or folder waits for **Open file** or
**Open folder** before checking read access, even if you previously granted it. A [server](remote.md)
opens its connection form. Confirm the connection or system client handoff there.

The profile stores the layout name, ordered workspace link identifiers and split preference. It does not copy
live tab addresses or titles, file handles, server details, credentials or browser sessions into the layout.
Save an open site as a workspace link first. Layouts use the [eligible HTTPS addresses](../../apps/browser/src/agent/page.ts)
without queries, fragments or sign-in details. Followed lists are outside the layout.

If a link is removed, replaced or becomes ineligible, open the marked layout to edit its selection.
A change during review can interrupt opening. Already opened tabs stay in place. Check them before opening
the layout again. Removing a layout leaves its links and tabs intact.
