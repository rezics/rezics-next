# Split view and saved layouts

In [Workspace](workspace.md), choose **Split tabs** under **Layouts**. Select a left tab, then a right tab.
You can pair two open tabs, two saved items or one of each. For example, open a [research note](notes.md) beside a chart
or open an SFTP server beside a saved folder. Review the two destinations and choose **Open side by side**.

You can also start from **Split with…** in an open tab’s menu. Chromium moves the right tab next to the
left one when needed. Both tabs must be in this workspace and window, have the same group and pin status,
and be outside other split views. Choose **Separate tabs** on either side to keep both tabs open independently.

## Keep a site set in your account

Link your REZICS account on the new tab page. Under **Account site sets**, choose **New set**
and name the group. Select 2–16 pinned public HTTPS sites in opening order. Check the complete
addresses, especially when names repeat. Clear and reselect a site to move it to the end.
Choose whether the first two should split on supported desktops and select **Save to account**.

On another linked browser, choose the set on Home. Review the order and name a local copy.
**Save local layout** reuses matching pins and adds missing ones to this workspace. Anyone
using this profile can see the copy even after you disconnect. No page opens during the copy.
Select the resulting layout under **Layouts** to [review the tabs](#review-what-to-open).

Edit or remove a set from **Account site sets**. These changes sync independently of local layouts.
Only the chosen names, public addresses, order and split preference travel. Open tabs, local files,
servers, notes and site permissions stay out of a set.

## Open the same set again

1. Choose **New layout → From saved items** and enter a unique name for this workspace.
2. Select 2–16 links or research notes in opening order. Clear and reselect an item to move it to the end.
   On supported desktops, choose whether the first two tabs open side by side.
3. Choose **Save layout**. Saving and switching workspaces leave open tabs alone.

Each note can appear only once in a layout or split.
You can also [save open tabs](../../docs/products/applications/browser.md#save-open-tabs-for-later).

## Review what to open

Select a layout on Home or find it by name in **Find in workspace**. The review
compares the saved destinations with tabs in this workspace and window, including
tabs beyond the five shown on Home. Everything already open stays in place.

- **Switch to tab** returns to that tab without opening any checked items. When
  several copies match, pick the tab number first. **Wake tab** can reload a
  sleeping page. Wait for pending navigation to finish and reopen the review.
- **Missing** selects the first occurrence of each available destination with
  no match. Compare the complete addresses. Two labels can share one address.
  A different path or a query can point to another edition.
- **Clear** starts an individual selection. **Select all** includes fresh copies
  of open tabs and repeated addresses. A new note tab shows the saved text.
  Switch to the existing editor to continue a draft. References stay closed.
- Confirm the count to open the checked items in saved order. The first new tab
  becomes active. A saved split needs both items 1 and 2 checked and desktop
  support. Skipping 2 leaves 1 and 3 separate. **Cancel** leaves the layout
  and today's tabs alone.

Sites open with the current browser profile and its sign-ins. Each file or folder waits for **Open file** or
**Open folder** before checking read access, even if you previously granted it. A [server](remote.md)
opens its connection form. Confirm the connection or system client handoff there.

The profile stores the layout name, ordered link and note identifiers and split preference. It does not copy
note text, references, live tab addresses or titles, file handles, server details, credentials or browser sessions into the layout.
Layouts use the [eligible HTTPS addresses](../../apps/browser/src/agent/page.ts)
without queries, fragments or sign-in details. Followed lists are outside the layout.

## Replace a missing tab

An unavailable item keeps its number in the review. You can open the remaining items without
changing the layout. To change future visits, choose **Edit layout**. The editor shows the proposed
**Opening order** and lists the original missing positions below. Saving without replacing tab 2
moves tab 3 up. It can then open beside tab 1 on supported desktops.

- **Add to end** puts a new selection after the remaining tabs. **Skip gaps and save** keeps the order shown.
- Under **Next selection**, choose **Replace saved tab 2**. Check a link or note to put it between the original tabs 1 and 3.
  Review the new order before saving. Clear the replacement to choose again.
- **Cancel** keeps the original layout. Saving leaves open tabs alone. Select the saved layout to review it
  before opening new tabs.

If the tabs or saved items change during review, close it and select the layout again. After a partial
open, check the tab strip first. A tab can have opened even if its workspace assignment failed.
Removing a layout leaves notes, links and tabs intact.
