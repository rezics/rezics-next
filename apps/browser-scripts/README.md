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
- For the [manager search](../../docs/products/applications/scripts.md#find-a-script), group the bounded
  local releases by package and index installations once. Even two releases can give a false site match
  if a candidate adds a host the installed version lacks. Installed matches only the pin and its saved
  site choices. Catalogue takes the newest release matching all terms within one version. Both include
  name, namespace, author, description and version. Sort by name then namespace. This replaces repeated
  full-list lookups with one grouping pass and at most two numeric selections per group. No source scan,
  network read or paging. Render one source and limit line diff work. Beyond that budget show both files.
  Editing a draft changes no installed source. Removing a local release requires uninstalling it first.
- The [draft](../../docs/products/applications/scripts.md#keep-or-discard-a-draft) belongs to the manager tab.
  Compare against the text the author opened, including the local changes made by **Make a copy**.
  Keep the release key and original source together so a changed file cannot silently replace a draft.
  See [when to ask before switching files](../../docs/research/product-visits/draftreset.md).
- For a [rejected draft save](../../docs/products/applications/scripts.md#correct-a-rejected-save),
  read the proposed header with the existing parser and compare it with the exact local release.
  A stale revision can fail before the worker checks the file. Reload only on request and leave
  the next save to the author. The [recovery study](../../docs/research/product-visits/savetrouble.md)
  and the [two editor stories](src/stories/manager.stories.tsx) cover both paths.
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

## Review a release from a trusted host

Pass the exact source strings to the [read-only review](src/release-review.ts). Omit
`installedSource` for a first install. Each file uses the manager's 64 KiB parser limit.

```ts
import { reviewRelease } from '@rezics/browser-scripts/review';

const result = reviewRelease({ source: candidateText, installedSource: installedText });
if (!result.ok) throw new Error(result.reason);
const { packageId, installedVersion, version, change, siteRequests, grantRequests } = result;
```

`change` is `install`, `current`, `update` or `downgrade`. Both request lists report `added`,
`unchanged` and `removed` declarations. Invalid files, different packages and changed code under
the same version return a reason without source text. Review reads no local state, runs no
script and grants no access. Inspect the source and choose sites in the manager before installing.

## Finding an installation and reviewing a change

The first choice is the package. The second is whether to replace its installed version. Keep the
namespace in the list and confirmation, distinguish updates from downgrades and show what happens
to saved values and pending requests before the diff. Compare current site selections with the proposed
selection again at the action. A site absent from the new release and a site left unchecked both mean
lost access for this installation. The manager has no inventory of stored values.

Try [two scripts named Reading time](https://storybook.rezics.dev/browser/?path=/story/scripts-manager--same-name).
In **Installed**, search for `journals.example` to find the saved sites for the disabled
archive.example 1.9.0. In **Catalogue**, search for `reviews.example` to see what 1.10.0 requests.
Searching for `1.9.0 reviews.example` gives no match. Review 1.10.0 with only books.example
selected. Check which site would lose access, cancel and return to the filtered installation.

These decisions draw on public documentation and UI source. No peer extension was installed.

- Violentmonkey's [metadata guide](https://violentmonkey.github.io/api/metadata-block/#namespace)
  pairs name with namespace. Its [dashboard row](https://github.com/violentmonkey/violentmonkey/blob/master/src/options/views/tab-installed/script-item.vue)
  exposes version and enabled state. Its [search](https://github.com/violentmonkey/violentmonkey/blob/master/src/options/views/tab-installed/search.js)
  supports scoped rules, including code. Use multiple terms here, but keep search limited to metadata
  and sites so unrelated strings inside a file cannot stand in for access.
- Violentmonkey's [confirmation view](https://github.com/violentmonkey/violentmonkey/blob/master/src/confirm/views/app.vue)
  distinguishes a reinstall and presents the candidate name, version and requested capabilities.
  Here, a single reinstall label would hide the direction of the change and loss of installation data.
- Greasemonkey's [menu](https://github.com/greasemonkey/greasemonkey/blob/master/src/browser/monkey-menu.html)
  separates scripts for the tab from other scripts and exposes a selected script's version. Use site
  context from saved choices here. The manager has no reason to inspect an active tab.
- Tampermonkey's [dashboard guide](https://www.tampermonkey.net/faq.php?locale=en&q=Q102) describes a saved
  script appearing in Installed. Its [version examples](https://www.tampermonkey.net/documentation.php?locale=en#meta:version)
  include nonnumeric labels. Preserve the local save and install distinction and the existing numeric
  solver. In the [same-name story](src/stories/manager.stories.tsx), compare archive.example 1.9.0
  with 1.10.0 and check that cancel preserves both saved sites.

## Install and try it

Run `bun run build` from this workspace after installing the repository dependencies. In Chrome
138 or newer, open `chrome://extensions`, enable developer mode to load an unpacked extension,
choose this workspace's `dist/` folder and enable **Allow User Scripts** in extension Details.
Returning to the manager checks availability without starting a script. Reload the extension if user scripts remain unavailable.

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

6. In **Community**, search by Package Release title or paste its REZICS link or exact ID. Use
   **Next releases** and **Previous releases** to compare results, eight at a time. **Back to results**
   returns to the release you reviewed. Use **Next locations** to see later sources. Follow the
   publisher link to obtain the file. Select the downloaded file on that row. Scripts rechecks the
   same page of public evidence, verifies the length, SHA-256 and version, and adds the source for local review.
   A match establishes byte identity. Inspect the source before installation. Community sends the
   query or exact ID and any page position to `https://rezics.com` without cookies. A standalone release needs a
   numeric three-part version, one Package parent, no required dependencies and a complete HTTPS
   `.user.js` location up to 64 KiB on the release or a linked MediaObject. An absent or changed
   record requires a fresh selection.

Community submits a filtered public Search with `page=1` and follows its cursor even after an empty page.
The anonymous [evidence reader](../web/src/features/pages/script-release.server.ts) accepts a release
`id` and optional `offset` on `GET /api/connect/script-release`. Each response contains at most 12 eligible
locations and the next offset or `null`. The reader rechecks the release and applies the same filters before
paging. It refuses incomplete sets and out-of-range offsets. The release and up to 12 linked files each
admit up to 32 locations. Neither search nor inspection requests publisher files.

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
