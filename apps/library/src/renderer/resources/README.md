# Resources on the desktop

[Library](../../../../../docs/products/applications/library.md) starts with a resource name,
a [Library reference](../../../../../docs/architecture/library.md) or a file on this device.
[Launcher](../../../../../docs/products/applications/launcher.md) owns installed copies and execution.

## Find a destination

- Use the workspace search on the [Library shelf](../../../../../docs/capabilities/launcher/library.md)
  to match names, descriptions, tags and targets. Narrow by source or type in the sidebar.
  **All libraries** includes this device, your connected account and the team you chose.
  [Workspace](../../../../../docs/capabilities/launcher/workspaces.md) selections can include
  individual items from other teams. Each source looks past empty pages and items hidden
  by the workspace. Use its page controls to continue when more results remain.
  A retry affects only that source.
- Open a card or row for details. **Back** returns to that item on the same shelf. In a
  component, **View repository** has its own return to the component.
- Select **Team** and use **Browse my teams** to request membership pages. Check the handle
  and role for similarly named teams. You can also enter an organization ID directly without
  giving the device access to your membership list. Members can read. Owners can save changes.
  The service checks current access on each request.
- In **Find by**, choose **Library link** to visit a resource or a particular target.
  **Copy target link** can follow future edits or require the current revision. A missing
  revision or target stops the visit. Choose **View current resource** to leave that reference.
  Device links are local to the profile. Personal links use the receiving account.
- Choose **Folder** or **File** under **Find by** to see existing associations.
  **Browse to link** keeps the location available while you choose
  a target. **New resource** starts a definition with a matching target. Review the offered
  location separately before saving its device link.

## Create and share

Choose **Add to library → New resource**. Creation starts in the current source, or on this
device in the combined view and when the chosen team is read-only.
Check the destination in the editor. Local paths, instance choices and checkout evidence belong
in the device review. Descriptions and tags go to everyone with access to the definition.

For a project component, create a repository in the same library. Edit its checkout target to
add an optional public HTTPS address. In the project, add a folder or file target, choose
**Use a repository**, select that repository and enter a relative path such as `apps/web`.
The checkout and a directly linked component can be managed separately. A checkout shared by
several projects is managed on the repository itself.

In a repository, choose **See where used** to find projects and other resources with
components in this checkout. Select a component to inspect its current revision. **Back**
returns to the repository. A project with three components appears once with three choices.
Review all pages and detach or move those components before deleting the repository.

Use **Resource actions** to edit, copy or delete the definition. A copy requires a different
destination. Choose a repository in that destination for each component or detach it.
Saving from this device to your personal library keeps the resource and target IDs. Other
copies receive new IDs. A copy cannot overwrite an existing or retired ID.
Edits and deletions use the revision that opened the editor. Removing a link leaves files intact.

## Review this device

**View in Catalogue** opens a linked public Subject. **View repository online** opens the
source address on a checkout target. Both work without a local copy. Review the displayed
address before opening it. **Show in folder** reveals a file without running it.

**Search folder** looks inside a folder you pick. Select an existing link or review a
new candidate. If the original folder moved, choose **Review move** to see both paths.
**Review replacement** means another object now occupies the saved path. Cancel to
keep the current link. Choosing an available repository component selects its checkout.
When several copies match, select the intended worktree. **Manage copies** lets you replace,
prefer or unlink a direct association. A missing or replaced copy needs review. Retrying the same
review uses the same plan. A stale plan needs a fresh selection.

A Roblox target opens its official page. Joining happens in Roblox. For a custom Minecraft game,
add separate instance and world targets. Select the installation before its world. Use **View game** or
**View tool** to review the exact copy before starting it. **View world** opens that
installation’s Saves with the linked world selected. **Back to Library** restores the target.

## Renderer entry and review

[useResourceVisit](index.tsx) takes the account-bound [desktop API](../../../../../packages/library-contract/src/desktop-api.ts),
workspace, shared query, selected reference and mutation version. It provides the shelf with
rows, filters, **Find by**, page controls, a location offer, creation and detail. The shell
owns search, layout, installation and tool rows, and the selected reference. Keep the visit
mounted with `active: false` during inspection. Keep the initiating button’s ID stable so
**Back** can restore focus. Account changes discard private windows, pending folder choices and the selection while leaving the game workspace mounted.

[Page reads](browse.tsx) request 12 definitions per source and page. On a shelf, in reverse lookup
or within the chosen folder, [continue an empty page](read-window.ts) while visible and online.
Check up to four pages per request. Start no further steps after ten seconds. Stop on any match,
incomplete scan, failure, change of scope or transition to another team. A folder search consumes
each continuation once. A retry starts again in the chosen root.
Explicit workspace inclusions use bounded ID reads. Reverse lookup in other teams intersects
each page with explicit membership before loading definitions. It keeps the target for each match and reads each
distinct definition once per page in groups of four. [Page controls](shared.tsx) keep the latest
24 cursor positions with a route to the start. A mutation refreshes the current window.
An incomplete window, failed read or continuation rules out a total count or global empty state.

Review [Library / Resource actions](resources.stories.tsx) in the [desktop catalogue](../../../README.md#storybook).
**Choose Worktree** includes a checkout on page two. **Filtered Device Page** keeps a project
from another team visible during a personal source failure and a local page of excluded games.
**Team Access Ended** and **Pinned Revision Changed** cover unavailable targets. **Manual Team
Access** allows an organization ID when membership discovery fails. The [fixture](resources.fixture.ts)
simulates locations, account data and inspection. Native acceptance covers authorization and execution.
