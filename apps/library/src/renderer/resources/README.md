# Resources on the desktop

[Library](../../../../../docs/products/applications/library.md) starts with a resource name,
a [Library reference](../../../../../docs/architecture/library.md) or a file on this device.
[Launcher](../../../../../docs/products/applications/launcher.md) owns installed copies and execution.

## Find a destination

- Search names, descriptions, tags and target names, or narrow by type. **All libraries** searches
  this device, the connected account and the team you chose. Each source has its own pages and
  retry. **Back** returns to the list. In a component, **View repository** has its own return to
  the component.
- Select **Team** and use **Browse my teams** to request membership pages. Check the handle
  and role for similarly named teams. You can also enter an organization ID directly without
  giving the device access to your membership list. Members can read. Owners can save changes.
  The service checks current access on each request.
- In **Find by**, choose **Library link** to visit a resource or a particular target.
  **Copy target link** can follow future edits or require the current revision. A missing
  revision or target stops the visit. Choose **View current resource** to leave that reference.
  Device links are local to the profile. Personal links use the receiving account.
- Choose **Folder** or **File** under **Find by** to see existing associations. Continue past
  empty pages when offered. **Browse to link** keeps the location available while you choose
  a target. **New resource** starts a definition with a matching target. Review the offered
  location separately before saving its device link.

## Create and share

**New resource** uses the current destination, defaulting to this device in the combined view.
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
add separate instance and world targets. Select the installation before its world. A linked game,
tool, Minecraft instance or world opens in Launcher for inspection. Opening the resource does
not start a process.

## Renderer entry and review

[ResourceLibrary](index.tsx) takes a stable [desktop API](../../../../../packages/library-contract/src/desktop-api.ts)
for the current account. The shell owns the selected reference, workspace actions and inspection
handoff. Clear the selection on identity changes. The visit drops drafts, page history and
pending device choices when the account changes.

Each source requests 12 definitions at a time. [PageList](shared.tsx) retains one result window
and the latest 24 cursor positions with a route to the start. Directory scans move forward
through an open directory. Use **Restart search** to see earlier candidates. A reverse lookup resolves the
distinct resources on one authorized page in groups of four. A second page can contain the
only eligible worktree, world or team. No result count or first-page match proves uniqueness.

Open [Library / Resources](resources.stories.tsx) in the [desktop catalogue](../../../README.md#storybook).
**Studio** supports the full editor. **Choose Worktree** has an additional checkout on page two.
**Repair File**, **Team Access Ended** and **Pinned Revision Changed** exercise recovery.
**Manual Team Access** demonstrates fallback when membership discovery is unavailable.
The [fixture](resources.fixture.ts) simulates local pickers, online data, opening and the Launcher
handoff. Host authorization and execution require separate native acceptance.
