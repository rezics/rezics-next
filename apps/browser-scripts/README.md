# REZICS Scripts

A separate, local extension for people who want to change one site. Install a reviewed release from
the bundled catalogue or exchange a single UTF-8 `.user.js` file. The toolbar opens the manager.
Local use needs no account. **Community** can search public REZICS releases on request.
Scripts never downloads or upgrades script code automatically.

Review the manager, permission changes and in-page SDK controls in the shared
[REZICS Browser Storybook](../browser-extension/README.md#storybook). The
[stories](src/stories/) model installation in memory and keep script source inert.

## Scope and cost

- The catalogue contains the bundled examples and up to 48 saved releases. A file is at most 64 KiB,
  with at most 16 exact HTTPS host patterns. The immutable release key is the pair of package ID
  (namespace and name) and version. A different source needs a new version. The
  [package solver](../../packages/distribution/SOLVER.md) finds the latest numeric release per package.
  Each package has at most one installed release. All releases remain inspectable and exportable.
- The manager loads one bounded local catalogue, filters in memory by name, author, namespace, description
  or host and sorts by name. It renders one source and limits line diff work. Beyond that budget it
  shows both files. Editing a draft changes no installed source. Removing a local release requires
  uninstalling it first.
- One durable entry per installation under the catalogue binds its exact release, selected hosts and
  enabled state. Permissions are shared only at Chrome's host boundary. Revocation removes the site's
  registration for that script and releases the Chrome grant after the last installation lets it go.
  Losing access outside the manager removes the affected selections. Disabling retains them for later.
- Registration runs a small manager check on top-level loads. The worker checks the live grant before
  executing the pinned source in the script's own user world. A new grant decision invalidates previous
  message channels. Already running page code and DOM edits can last until reload.
- SDK storage is local to an installation, capped at 16 KiB serialized, shared by that release's selected
  sites and cleared on uninstall or replacement. The review queue holds at most 20 session requests,
  five per installation. Changes discard that installation's pending requests. The extension never
  forwards a browser session or returns private REZICS data to a script.

## Install and try it

Run `bun run build` from this workspace after installing the repository dependencies. In Chrome
138 or newer, open `chrome://extensions`, enable developer mode to load an unpacked extension,
choose this workspace's `dist/` folder and enable **Allow User Scripts** in extension Details.
Choose **Check again** in the manager after changing the toggle. Reload the extension if user scripts remain unavailable.

1. Open **Reading time** in Catalogue. Select version 1.0.0 and read the source. Choose
   en.wikipedia.org, install it and open an article. Reload an existing article to see the estimate.
   On narrow screens, use **Back to Catalogue** to return to the filtered results.
2. Follow **Review update**. Compare the lines, the additional site and the storage and menu permissions.
   **Cancel** returns to the installed version without applying your choices.
   Choose the sites for 1.1.0 explicitly. Changing version clears the previous release's values.
3. **Installed** opens the pinned release. **Enable this script** shows the saved preference.
   **Ready on selected sites** means Chrome registered the script for matching page loads.
   If it could not start, check **Site access** or choose **Retry start**. A retry checks all installed
   scripts using saved access. Follow any remaining failure to its own installed version.
   Disable the script, revoke some or all sites, or uninstall.
   Reload previously open pages to stop existing code and remove any UI it added.
4. Use **New script** or **Make a copy** to start writing. Save under your own namespace, then download
   the version. Saved releases, site grants and script storage remain independent. Drafts live in the
   editor tab. **Import** adds the selected file to the catalogue for review without running it.
5. **Share through the REZICS Catalogue** shows file length and SHA-256 for the exported UTF-8 source.
   Share the file at an authorized location. Search for the [Package](../../packages/definitions/docs/software.md#creative-assets-and-packages)
   on Web and create a Package Release linked to it with version and file evidence. These links open
   Web's existing contribution flow. No source upload, sign-in or publication happens in Scripts.
   A local digest helps compare files. Check publisher identity and licensing independently.

6. In **Community**, search by Package Release title or paste its REZICS link or exact ID. Review its evidence and follow the
   publisher link to obtain the file. Select the downloaded file on that row. Scripts rechecks the
   public release, verifies the length, SHA-256 and version, and adds the source for local review.
   A match establishes byte identity. Inspect the source before installation. Community sends a
   query or exact ID only to `https://rezics.com`, without cookies. A standalone release needs a
   numeric three-part version, one Package parent, no required dependencies and a complete HTTPS
   `.user.js` location up to 64 KiB on the release or a linked MediaObject. An absent or changed
   record requires a fresh selection.

Use **SDK** for offline help or the [SDK reference](../../packages/browser-sdk/README.md).
The extension badge counts pending downloads, searches, Library lookups and note transfers. Open
**Requests** to review or dismiss each one. Finishing a Library save or note belongs to Web.

## Execution and trust

The extension requests Chrome's [userScripts API](https://developer.chrome.com/docs/extensions/reference/api/userScripts)
and storage. The manifest allows [optional HTTPS host requests](https://developer.chrome.com/docs/extensions/reference/api/permissions).
Only a manager click can request one or more literal approved hosts. Chrome permissions cover whole hosts.
The runner accepts only the standard HTTPS port and rejects REZICS hosts. It never requests cookies,
all-tab access, arbitrary cross-site requests, external messaging or a connection to Connect or Vault.

The worker serializes writes and rejects stale catalogue revisions. It saves the updated decision before
synchronizing registrations. A stale loader cannot launch code. Lost site access or a superseded release
invalidates both the launch key and the SDK channel. Settings can be saved even when registration fails.
Refresh, browser startup and extension update reconcile exact installed registrations.
A denied Chrome prompt leaves the previous installation intact.

Each registration contains only a manager loader. The dedicated user-script message handler checks the
extension, top frame, document, origin, registration and live host access. The loader may request only
that pinned script on its sending document. The worker injects the bundled SDK and approved source
through `userScripts.execute` into a private `USER_SCRIPT` world. SDK calls have a separate channel and
must match a declared grant. Extension management uses a different message handler that admits only
the manager page. There is no remote script loader or page-to-extension DOM bridge.

A user world still shares the site's DOM. A script can read private page contents and cause actions on
a granted site. The SDK's grant list governs helper availability and worker calls. It cannot make arbitrary
JavaScript safe. Review source before trusting a file or any new version.

## Acceptance

The [focused cases](tests/scripts.test.ts) cover immutable imports, numeric updates, stale channels, host
loss, shared grants, metadata rejection and handoff destinations. The browser journey above also needs
a Chrome profile with permission prompts. Decline one prompt and verify the previous installed version.
Remove a grant in Chrome, restore host access and verify the old script does not resume without a new
choice. Disable Allow User Scripts during an active session and confirm the manager still supports
offline reading, local authoring and revocation. Verify the manager and page controls with a keyboard,
a narrow window and both system themes.
