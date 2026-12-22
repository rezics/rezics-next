# Workspace

REZICS Workspace is the bundled Manifest V3 new tab page. It works without an account. The workspace switcher creates, renames, selects and removes collections of sites, files and servers. Changes apply across the current profile. Removing a collection leaves open tabs and files on disk intact.

## Using the workspace

- With focus in the page, press `/` to focus search. Enter a web address or submit a search through the configured browser provider. Type `>` to restrict results to local commands, links and tabs. Use the arrow keys and Enter to choose a result or Escape to dismiss.
- Pin a site from Home or star an open tab. The form omits query strings and fragments when prefilling from a tab. Save only public links. The Tabs view controls the current Chromium window, including other workspaces' tabs. Pinning a browser tab and saving a site are separate operations.
- Choose a file or directory to open a read-only tab. The profile keeps a handle in IndexedDB. Chromium may require another access grant after a restart. The viewer renders text and common raster images, with text limited to the first MiB. HTML and scripts stay inert. Platforms without the File System Access pickers can preview individual files for the life of the tab.
- Under Servers, choose an available [remote protocol](remote.md) and save its destination. Opening a link shows the connection form in a separate tab. A person must confirm the session or system client handoff there.
- Use Agents to connect to the local bridge, review task requests, stop a task or take over its tab. Browser site grants persist independently of a task. Revoke them under Granted sites.
- Vault and REZICS Account open the separate Vault component. The workspace stores no account tokens or connection credentials.

## Packaging and boundaries

Run from the integrated repository with both the remote component and agent worker present.

```sh
cd browser/ui/workspace
bun install --frozen-lockfile
bun run build
```

Deploy the entire generated `dist/` directory as a Chromium component. The manifest key fixes the workspace ID to `ahdcelmknnjdmlmajacngngdgonjggde`. The build includes the remote tab from `browser/ui/remote/RemoteTab.tsx`, local assets and `browser/ui/agent/worker.js` as `agent.js`. The extension exposes no resources, content scripts or messaging entry points to websites. Resource routes contain opaque identifiers resolved against trusted local storage. External parameters cannot supply connection settings.

The component needs Chromium extension support for new tab overrides, storage, tabs, search and agent messaging. Platform integrations supply the native services. Responsive layouts use a bottom navigation bar on narrow screens. Tab group controls and local folder pickers depend on the corresponding platform APIs.
