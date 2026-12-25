# Split view and saved layouts

In [Workspace](workspace.md), choose **Split tabs** under **Layouts**. Select a left tab, then a right tab.
You can pair two open tabs, two saved items or one of each. For example, open a [research note](notes.md) beside a chart
or open an SFTP server beside a saved folder. Review the two destinations and choose **Open side by side**.

You can also start from **Split with…** in an open tab’s menu. Chromium moves the right tab next to the
left one when needed. Both tabs must be in this workspace and window, have the same group and pin status,
and be outside other split views. Choose **Separate tabs** on either side to keep both tabs open independently.

## Open the same set again

1. Choose **New layout** and enter a unique name for this workspace.
2. Select 2–16 links or research notes in opening order. Clear and reselect an item to move it to the end.
   On supported desktops, choose whether the first two tabs open side by side.
3. Choose **Save layout**. Saving and switching workspaces leave open tabs alone.
4. Select the layout to review the current destinations. Confirm the number of new tabs to open.
   When split view is unavailable, the review offers separate tabs.

A research note opens in its editor. Its references stay closed. Choose the open tab to keep working on a
draft, or select the saved note to open its last saved version. Each note can appear only once in a layout or split.

Sites open with the current browser profile and its sign-ins. Each file or folder waits for **Open file** or
**Open folder** before checking read access, even if you previously granted it. A [server](remote.md)
opens its connection form. Confirm the connection or system client handoff there.

The profile stores the layout name, ordered link and note identifiers and split preference. It does not copy
note text, references, live tab addresses or titles, file handles, server details, credentials or browser sessions into the layout.
Save an open site as a workspace link first. Layouts use the [eligible HTTPS addresses](../../apps/browser/src/agent/page.ts)
without queries, fragments or sign-in details. Followed lists are outside the layout.

If a note or link is removed, replaced or becomes ineligible, open the marked layout to edit its selection.
A change during review can interrupt opening. Already opened tabs stay in place. Check them before opening
the layout again. Removing a layout leaves notes, links and tabs intact.
