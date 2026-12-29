# Find and share Launcher extensions

Open **Extensions** to browse signed REZICS listings, try an included example, review a public GitHub
release or open a local `.rezext` file. Each route uses the same [permission review](extension-trust.md)
and requires separate install confirmation. Discovery and installation work without a REZICS account.

## Browse on this device

In **Game support**, each collection lists optional examples that declare its game target. Opening
support from a game puts its collections first. Try **Minecraft field kit** for a local Mods layout
or **Visual novel checkpoints** for a read-only Saves view. Review the selected package and its permissions,
then confirm installation for this Launcher profile. Use **Check game support** to open the game panel
and select a layout for that instance. Built-in support stays available independently.

An installed ID leads to its actual local record, even if a different source supplied it. **Manage**
opens the existing controls for disabled, paused or blocked extensions too. **Enable** and **Disable**
apply to all compatible game installations in this Launcher profile. Each installation keeps its own
view choices. Disabling a provider shows the default view wherever its layout was selected. Enabling
it again restores those choices once the provider is active. To clear just the current panel's choice,
use **Restore default**. Removing a package removes its settings and contributions while keeping game files and saves.

Type a name, extension ID, publisher, executable, file suffix, command or target in **Search extensions**.
Words can match different fields. The filters apply to included examples and installed extensions.
Search for `JavaScript`, `WebAssembly` or `wasm` to find scripted commands and loaders by runtime.
Search also includes declared dependency IDs, version ranges and GitHub hints. For Minecraft ZIP
resource providers, use **Resources** and search by mod ID, folder or format. Select **Favorites** to
find starred items or **Clear filters** to return to the full list.
An installed ID appears under **Installed on this device** until removed. Disabled extensions stay
searchable. Missing favorites have a separate list.

**Show all examples** expands the [included catalogue](../../../examples/launcher/extensions).
The desktop bundles the reviewed source examples with the application.

- Review **Fabric mod guide** for an offline [WebAssembly command](extension-sdk.md#webassembly-providers).
  Expand **Code · WebAssembly** to check the target and command ID before installing.
- Try **Local shelves** to add layouts to Library without writing scripts.
- Select **Servers** and search by server name, address, game, region or version. Try
  [**Sunday servers**](extension-sdk.md#contribute-a-server-list) to review two example addresses
  and find the list under **Servers** → **Extensions**. These example addresses do not host games.
- Search for `.pak` to compare two loader implementations. **Starlight** supplies the
  `example.starlight/game` target for **Starlight Loader** and **Starlight folders**.
  **Starlight Loader** also declares a required package version. The fictional game requires a
  matching local instance to use its features.
- Filter by **Surfaces** to inspect the replaceable views for visual novels, Minecraft Java and
  Starlight. **Starlight travel kit** also declares a detachable collection. Its target has its
  own extension ID, separate from the Starlight example.

Selecting **Review** stages only the chosen example by ID in a temporary file and uses the existing
local file reviewer. The desktop checks the reviewed bytes against the bundled manifest. Confirmation
reopens the source and checks the reviewed revision. An installed copy lives in the local profile and
survives a restart without the temporary file. Opening this page, filtering, reconnecting and reviewing
an example make no network request.

## Resolve a blocked extension

A game target controls individual contributions. A required package dependency controls the whole
extension. For example, **Starlight Loader** requires `example.starlight ^1.0.0`. You can install the
loader first. It keeps your enabled preference and waits for a compatible, active provider. Optional
dependencies never block activation. See the [dependency contract](extension-dependencies.md) for
version ranges and how Launcher resolves the graph.

Review lists each package ID, accepted versions, current status and installed version when available.
A changed requirement appears as a removed entry and a new entry. The review also lists active extensions
that would stop working after replacement. Check the dependency summary next to **Review rollback**
when restoring an earlier version. Disabling or removing a provider requires confirmation when other
active extensions depend on it. The warning includes indirect dependents.

Use the **Blocked** filter to find enabled extensions waiting for required packages. Follow the
dependency chain from the current extension towards the problem.

- **Missing** or **Incompatible version** — Review a matching included example or use **Choose matching
  file** to select a trusted `.rezext`. For an installed GitHub provider use **Check for compatible
  release** to review the latest stable release from its original repository.
- **Use GitHub hint** fills the release form with the author's suggested repository. This clears any
  previous digest in the form. Verify the source independently and add a trusted digest if available.
  No request is sent until you choose **Review GitHub release**. The hint can be cleared at any time
  outside a review. The recovery flow checks the requested ID and version before offering installation.
  A matching name or version alone cannot establish who published the extension.
- **Disabled** — Choose **Inspect** to reveal the installed provider and decide whether to enable it.
  **Waiting on another dependency** means the provider has its own unmet requirement. Inspect it to
  continue along the chain. A repeated ID closes a cycle. Choose a release that breaks the cycle.
- **Safe mode** pauses all installed extensions independently of package versions. Exit safe mode
  separately when ready.

Installing one package never downloads, enables or approves a second package. Each has its own review
and permissions. Once all required providers are compatible and active, Launcher resumes the waiting
extension if you left it enabled.

## Search GitHub

Choose **Search GitHub** to submit the words in the search box. Leave it blank to browse by most
recently updated repository. Launcher sends the keywords and page request to GitHub's public
[repository search API](https://docs.github.com/en/rest/search/search#search-repositories) with the
[topic](https://docs.github.com/en/search-github/searching-on-github/searching-for-repositories#search-by-topic)
`rezics-launcher-extension`. Local filters, installed extension IDs, file paths, favorites and credentials
stay on the device. Changing the keywords clears earlier matches. Each page is explicit. Offline, a
visible page can still supply a link. New searches and GitHub installs require connectivity.
If GitHub [limits a search or a release request](github-releases.md#github-request-limits), wait until
the suggested retry time if shown. You can keep browsing installed extensions and included examples.

Authors can add the topic themselves. Treat every listing as **unverified**. A repository may have no
release, an incompatible manifest or multiple assets. **Copy repository link** copies the public
project URL. **Review latest** requests a stable release through the
[GitHub release provider](github-releases.md). Launcher checks the repository ID and name against
the selected result. Read the actual manifest ID, publisher claim, release, asset, digest, game
targets and requested permissions before installing. Review a specific asset using its download URL
when a release has multiple extensions.

For a digest supplied through a trusted channel, paste the URL in **GitHub repository or release URL**,
open **Add an expected SHA-256**, and enter all 64 hexadecimal digits. Choose **Review GitHub release**.
This pin applies to that form. A digest confirms the expected bytes. The publisher's identity still
needs independent verification. After installation, **Check for update** uses the original repository
identity and installed extension ID. An unsuccessful search, missing asset or failed update leaves the
local installation available.

## Share a release

1. Follow the [author workflow](agent-sdk.md) to validate, test and prepare the file. Publish the exact
   asset as a [stable GitHub Release](github-releases.md#publish-from-your-repository).
2. To opt into discovery, add `rezics-launcher-extension` to the public repository's topics. Include
   the game, target ID and supported capabilities in the description. Direct URL review works without
   a topic or any listing.
3. From review or **Source and permissions**, choose **Copy release link** to share the version-specific
   `.rezext` URL. Send **Copy SHA-256** through a trusted channel. The clipboard actions never publish
   anything. For a local extension, transfer the exact original file separately or have the recipient
   select the same included example and compare digests.

## REZICS catalogue boundary

Choose **Search REZICS** to send a title prefix or leave the box empty to browse. Use **REZICS
releases** to see published versions for one extension. These reads are anonymous. Typing, opening
Extensions and loading an installed profile never send a query. The [Kernel catalogue](../../../services/kernel/src/launcher/README.md)
owns publisher admission, publishing, reports and moderation for `workbench-extension` listings.
The package ID is the manifest ID. Each release points to one GitHub asset.

1. Read the publisher name, repository, tag, asset, targets and SHA-256. Choose **Review** on a specific
   version. Launcher requests its current status and publisher from REZICS and the exact asset from
   GitHub. **Publisher and signature** shows the account, Ed25519 public key, signature and asset URL.
   Compare them with information from the author. A signed release can still request unwanted access.
2. Launcher verifies the signature over the release and reconstructs the signed content locally from
   the downloaded bytes. This binds the repository, release and asset IDs, URL, byte count, digest,
   manifest ID, version, targets, dependencies and permissions. Review the effects and any dependency
   blockers, then install or cancel. Confirmation repeats verification and checks publication again
   after downloading. An unavailable, withdrawn, revoked or changed listing stops a new installation.
3. For a listed installation, open **REZICS releases** again to review a replacement. Check changes
   to the publisher, permissions and affected extensions. **Check GitHub directly** becomes **Look for
   a replacement on GitHub** when the installed file is revoked. A direct update has no REZICS proof.
   Each saved copy retains its own source and proof in the local profile.
   [Review rollback](extension-trust.md#updating-and-rolling-back) works offline.

Use **Check installed** or **Check saved** to check the indicated release on REZICS. Each sends only
the selected package ID and tag. Neither check restores a file or changes the enabled preference.
To replace the installed version and its settings, choose **Review rollback** beside the saved copy
and confirm **Roll back**. A revoked copy cannot be restored.

Withdrawal removes the listing from discovery and leaves installed copies usable. A verified
revocation blocks the matching file in this profile, including copies from GitHub or disk. The installed
card shows the reason when available. [Recover from a revocation](extension-trust.md#revoked-files)
by reviewing a different release or a usable backup. Offline profiles keep the decisions they have
already received. Launcher never polls for new decisions in the background.

Choose **Report release** in the version list or **Report** beside the installed or saved copy.
Describe the problem on one line and choose **Send report**. Reporting requires a connected REZICS
account with `launcher:report`. Only submission uses the device credential. REZICS receives the account,
exact release reference and message. Keep private information out of the report. A successful submission
returns a report ID. Changing accounts discards an open draft. No report is queued in offline mode.

## Acceptance

1. Start an empty profile without a network connection. Search for `.pak` and review **Starlight Loader**.
   Check its missing target and `Mods/loader.json` access. Cancel and confirm that it remains uninstalled.
2. Review the loader again and install it. Open **Blocked**, choose **Review included Starlight** and
   inspect the requested version. Install the provider and confirm the loader resumes. Try disabling
   Starlight, check that the warning names the loader and cancel. No network access is needed.
3. Clear filters, review and install **Local shelves**, then restart offline. Verify a contributed Library
   layout and the installed source and digest. Disable it, confirm the default layout works and re-enable it.
4. With a known public topic-tagged test repository, search by name. Confirm typing alone makes no request.
   Check that the repository link and exact release link differ. In another profile, paste the release link,
   reject a deliberately wrong digest, then review with the correct digest and confirm installation.
   A repository without a compatible release should stop at review. No publishing is needed for this check.
5. With a signed fixture, search by title prefix and open a specific release. Change the repository ID
   or a signed permission and confirm review fails. Revoke the release during confirmation and verify
   the installed copy survives. Install a different signed update and restore its predecessor offline.
6. Check a withdrawn release and run its installed command. Revoke that release, check again and read
   the reason. Restart offline and confirm the command and its required dependents remain blocked.
   Remove it and confirm opening the same file locally fails. Check a revoked backup separately and
   confirm the clean current release stays available without a rollback action.
7. Submit a fixture report with an approved account. Confirm a switched account cannot submit the
   first account's draft.
8. Offline, select **Servers** and search for `lantern.example Europe`. Review **Sunday servers**
   and confirm both destinations are visible. Install the list and filter **Servers** → **Extensions**
   by `example.sunday`. Disable the extension and confirm the source disappears.

For deterministic checks from the repository root, run

```sh
bun test ./apps/launcher/src/main/extension-catalogue.test.ts ./packages/launcher-core/test/marketplace.test.ts ./apps/launcher/src/main/marketplace.test.ts ./apps/launcher/src/renderer/marketplace.test.tsx ./apps/launcher/src/renderer/marketplace-dependencies.test.tsx ./apps/launcher/src/renderer/workbench.test.tsx
```

The tests use synthetic registry and GitHub responses and a disposable profile. They do not require a live listing.

## Cost

### Browse signed extensions

One search or version page reads at most 25 items. Each catalogue response is limited to 5 MiB and
20 seconds. Review and installation read one package and one status each, plus a final status check
on installation. The [GitHub limits](github-releases.md#github-request-limits) apply independently.
A report checks the exact release before one authenticated write. No action scans every installation
over the network.

### Search public repositories

- Touches: One anonymous request to the GitHub repository search endpoint. No asset request until review.
- Bound: At most 80 input characters, 20 items per page, 50 pages, 1 MiB per response and 15 seconds per request.
- Growth check: The search tests exercise malformed and oversized responses, the final page and excess items.
  More repositories do not expand a single result page.

### Browse and review offline

- Touches: In-memory contributions from the included examples and local registry. One staged file per selected
  example in the current window. The host releases the staged files when abandoning renderer requests.
- Bound: Eight bundled examples and the registry's 48 installed extension slots. Each manifest is at most 256 KiB.
- Growth check: The offline probe reviews the entire bundled set without a network request, modifies staged bytes
  to force re-review, then installs a different example and reopens the profile.
