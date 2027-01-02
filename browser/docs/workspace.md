# Workspace

REZICS Workspace is the bundled Manifest V3 new tab page. A workspace brings together [live tabs](tabs.md),
saved resources, [layouts](layouts.md), [research notes](notes.md) and reader workflows. It works offline
without an account or model. The switcher creates, renames, selects and removes workspaces across this profile.
Switching keeps open tabs in place and remembers the section last visited for each workspace in this page.
A workspace shares the profile’s cookies and grants. Use a separate browser profile for a separate identity.

## Link a REZICS account

Choose **Sign in → Use REZICS account** in a regular window to bring [saved research notes](notes.md#use-your-notes-in-another-browser)
and [site sets](layouts.md#keep-a-site-set-in-your-account) to another linked browser.
Use the same button to check sync, pause or disconnect. Local workspaces stay separate.
Choose **This workspace** in Notes for local writing, file imports and notes saved only here.

## Start a project

1. Create a workspace from the header. Pin a site, choose a local file or save a server. On Home,
   choose **New folder** beside **Saved resources**. Its menu creates subfolders, renames or moves a
   folder, or moves its contents up one level when removing it. Use **Move to folder** in a link menu
   or drag the link onto a folder. Drag to the heading to return it to the top level. These actions
   organize saved links. They never move files on disk.
2. Use **Split tabs** or choose **Split with…** from a tab menu. Place a local research note beside a source.
   Create a named layout to reopen a selection after a restart. Review it before opening. File links wait
   for a read action and servers wait for a connection. Unsaved live tab assignments expire on restart.
3. Return to **Notes** to find the note by text or reference. In the
   [side panel](agents.md#ask-about-open-pages), choose **Tabs & links** to switch workspaces,
   select account or workspace notes, filter destinations or return to an open tab alongside a site.
4. Removing a workspace deletes its local notes, layouts, links, folders, workflows and followed lists.
   Its open tabs remain accessible in the first remaining workspace. Files on disk stay intact.

## Using the workspace

- Select **Find in workspace** or press `/` with focus in the page. Search covers commands, workspace names and the selected workspace’s tabs in this window, links, folder paths and layouts, plus notes from the library selected in Notes. Match a site by title, host or path. **Switch to tab** activates an existing tab. **Open new tab** reopens the saved site, even if a matching tab is open. Use the arrow keys and Enter to choose a result or Escape to dismiss. To leave the workspace, explicitly select **Open address** or **Search the web**. Type `>` to hide both options.
- On Home, select **Ask REZICS** to draft a question about open tabs. To use the keyboard, type `>ask What changed between these reports?` in workspace search and press Enter. This opens the [reader](agents.md#ask-about-open-pages) without searching the web or calling a model. Choose your source tabs and review the text before sending.
- Pin a site from Home or star an open tab. The form omits query strings and fragments when prefilling from a tab. Save only public links. The Tabs view lists this workspace’s tabs in the current window. Use **Bring a tab here** to move one from another workspace. Pinning a browser tab and saving a site are separate operations. **Close tab** leaves saved links intact. **Remove link** leaves open tabs intact.
- With several tabs open, choose **Save tabs** beside **Open tabs**. Review the addresses before saving them in the current workspace. The list is fixed until you close the dialog. Only public HTTP or HTTPS links belong here. Workspace omits tab titles, query strings, fragments, sign-in details and internal pages. It combines matching addresses and skips existing pins. No tab closes.
- In a workspace with several pinned sites, choose **Open sites**. Select up to 16 unopened links per batch. Each opens in a background tab in this window. An open address must match exactly. Use individual pins for links with a query or fragment. After a partial failure, retry only the remaining sites. This never opens local files or starts server connections.
- If another tab changes or removes a site or server during editing, **Save a copy** keeps your draft as a separate link. Cancel to keep only the other tab’s change. A changed link or workspace needs a fresh removal review. File and folder links keep their original handle, so reopen a stale rename instead of copying it.
- Choose a file or directory to open a read-only tab. The profile keeps a handle in IndexedDB. Chromium may require another access grant after a restart. The viewer renders text and common raster images, with text limited to the first MiB. HTML and scripts stay inert. From a root viewer choose **Edit saved link**, or edit it in Files. Choose a replacement of the same kind and review the selection before **Replace link**. This keeps the display name unless edited. It creates a new local identifier in the same list position. The old address stops resolving and other open tabs stay on the original selection. A concurrent rename pauses replacement. **Use updated name** keeps the selected location for review. Removal or replacement elsewhere invalidates the draft. No files are moved or written. Platforms without the File System Access pickers can preview individual files for the life of the tab.
- Under Servers, choose a [remote protocol](remote.md) and save its destination. Opening a link shows the connection form on supported systems or the saved address on other devices. A person must confirm the session or system client handoff there.
- Use Agents to ask about open pages. On desktop, connect to the local bridge, review task requests, stop a task or take over its tab. Browser site grants persist independently of a task. Review or revoke them in [Site access](agents.md) beside Ask about your tabs.
- **Passwords**, **Authenticator** and **Vault account** open separate destinations in Vault. Find **Vault account** in the workspace switcher or search. Each shortcut returns to the matching tab in this window when available.
- In **Find in workspace**, search for **password manager** or **verification codes**. Search also works when the header is too narrow for the Authenticator button. Unlock Vault to see codes. Vault keeps its codes, credentials and account tokens separate from Workspace.

## Optional Vault snapshots

Open the workspace switcher in a regular browser window. **Save snapshot to Vault** lists the exact destinations eligible for sharing. Select up to 64, choose **Continue in Vault**, unlock Vault and select the destination vault before requesting review. Check the destinations and profiles with access, enter a title and choose **Save as new encrypted note**.

Vault handles [encryption, device pairing, sync and access](../../docs/capabilities/vault.md). A local vault works offline. To use another device, pair and sync that Vault profile through the existing REZICS Account flow. To distribute a snapshot to a team, save in an existing shared vault or use the owner’s access controls to grant a recipient access to just that note. No sharing grant is created by saving a snapshot.

### Publish a revision

Choose **Update snapshot in Vault** and select the complete list to share. In Vault select **Find writable snapshots**. Select the original note, check its title, readers, additions, removals and final list. **Update this encrypted note** appends a revision to the same item with its existing grants and history. Only the note title and the reviewed snapshot go into that revision. A note with extra fields cannot be updated here. A concurrent revision, conflict or change to the displayed audience requires fresh review. Sync Vault to share changes with other devices.

### Bring changes into a profile

Choose **Import snapshot from Vault** in the workspace switcher. Select a vault and choose **Find snapshots in this vault**. Choose one readable snapshot and review its destinations before sending. Return to the original workspace tab for a second review. No site or connection opens. Enter the username locally when connecting to a server that requires one.

- **New workspace** creates a local collection with fresh identifiers. Enter an unused name.
- **Add missing links** shows only additions to the selected workspace. Sites match by eligible HTTPS origin. Servers match by protocol, host and port. Local usernames, file handles and links stay intact, even if the sender removed a destination. Remove unwanted links locally.

### Follow a shared snapshot

Choose **Follow a Vault snapshot**, enter a name for this device and continue in Vault. This requires a paired REZICS Account. Choose **Find snapshots in this vault** to sync first. Review the selected note's destinations and the profile IDs with current write access. The list includes editors of the whole vault and of this note. Editors can change later. For a one-time copy, cancel and choose **Import snapshot from Vault**. Choose **Follow current and future destinations** only if you trust its writers. Their changes will replace the list on Home. Following is one-way and local to this profile. To publish your own changes, use the separate revision flow.

Keep the unlocked Vault manager visible through a successful sync to receive updates. The manager checks the account, device, profile and local subscription before reading a changed note. It sends only the approved list's random handle and validated destinations to Workspace. A conflict, extra fields or invalid snapshot pauses updates and clears the list until resolved. Deletion or loss of access to the note removes the list on a successful refresh. Open each shared destination explicitly and check the address before continuing.

The last delivered addresses remain in plain text in Workspace while Vault is locked, disconnected or offline. Disconnecting the device or forgetting its profile removes the local approvals in Vault. To remove a cached list and reject further updates, use **Stop following** on Home. This leaves local links, open tabs and the Vault note intact.

### What travels

- A snapshot contains distinct HTTPS origins and SSH, SFTP, RDP or VNC hosts and ports. Web paths are discarded. Links with queries, fragments or embedded credentials and REZICS account and Vault hosts are excluded. Check the displayed addresses for sensitive host names. Snapshots exclude titles, folder structure, layouts, research notes, usernames, credentials, file information, browser tabs, account data and agent permissions.
- Imports persist in the browser profile after a note is deleted, access is revoked or Vault locks. Local collection changes stay on the device until you publish a snapshot or revision. The current, readable, conflict-free revision of a valid snapshot note is eligible for import. Editing its structured body by hand may make it ineligible.
- The requesting tab accepts a new exchange for five minutes from the specific top-level bundled Vault tab it opened. Keep the request dialog open during handoff. Start again if it expires, the tab closes or the target vault changes. The unlocked Vault page initiates the exchange on a user gesture. Only explicitly followed notes can update later. No background process reads Vault notes for Workspace. Both components use the [same strict snapshot format](../../packages/browser-contract/src/workspace.ts). The fixed route contains no snapshot data.

## Packaging and boundaries

[Build the Browser interface](../../apps/browser/README.md) in the monorepo.

Deploy the entire generated `apps/browser/dist/` directory as a Chromium component. The manifest key fixes the workspace ID to `ahdcelmknnjdmlmajacngngdgonjggde`. The build includes the [reader](agents.md) in `assistant.html`, the remote tab from `apps/browser/src/remote/RemoteTab.tsx`, local assets and `apps/browser/src/agent/worker.js` as `agent.js`. The extension exposes no resources, content scripts or messaging entry points to websites. Resource routes contain opaque identifiers resolved against trusted local storage. External parameters cannot supply connection settings.

The component needs Chromium extension support for new tab overrides, storage, tabs, search and agent messaging. Platform integrations supply the native services. Workspace sections run across the page below the header. This leaves space for Chromium’s vertical tabs on desktop and bottom controls on phones. Tab group controls and local folder pickers depend on the corresponding platform APIs.
