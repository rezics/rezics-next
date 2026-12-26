# REZICS Browser

REZICS Browser builds Chromium with a local [workspace](docs/workspace.md),
[REZICS Account and Vault](../apps/vault/development.md#rezics-browser), [remote tabs](docs/remote.md)
and a [page assistant and local agent bridge](docs/agents.md). The [product contract](../docs/areas/rezics-browser.md)
distinguishes development builds from a qualified distribution. Existing [Connect and Scripts](../docs/browser.md)
installations remain independent clients.

The [Browser interface](../apps/browser/README.md) shares Web’s header and navigation and uses the same
controls as Vault. Keep platform integration and Chromium changes here.

Organize [live tabs](docs/tabs.md) and mixed folders in a workspace. Reopen a [saved layout](docs/layouts.md)
to compare a site with a file, server or [research note](docs/notes.md). The
[Browser Storybook](../apps/browser-extension/README.md#storybook) provides a fictional profile for these actions.

Open **About & updates** in the workspace picker to check manually or change channels.
In a regular desktop profile, **REZICS Browser updates** on Settings → About opens the same view.
Visit `chrome://version` to copy both the installed Browser release and its Chromium engine version.
The [application release service](../tools/release/applications.md) delivers signed version information
for installed browsers. The [Chromium update workflow](docs/updates.md) tracks the engine source pin.

## Work from a site

The toolbar starts with Vault (key) and Workspace (sparkles) pinned in a regular profile unless a managed
preference says otherwise. Unpin either through Extensions to keep it in the menu.
Select Workspace to open the [reader](docs/agents.md#ask-about-open-pages) alongside
the current page on desktop or in another tab on Android. **Tabs & links** lets you switch workspaces
and find a page, note or resource from that same panel. On a loaded
HTTPS page, select Vault to [add, edit or fill a login](../apps/vault/AUTOFILL.md).
Use [Blocked sites](../apps/vault/AUTOFILL.md#block-logins-for-a-site) in Vault settings to manage local login exceptions.
Vault is the only bundled client that requests temporary access to the active page.
The profile menu opens REZICS Account and REZICS Vault separately. Use Passwords and
autofill for the remaining browser settings, including payment methods and addresses.
Opening Vault from Settings, the profile menu or Workspace grants no page access.
On desktop, returning to Passwords keeps the matching manager document in that window.
A separate Account or Authenticator tab stays open. Open [Website passkeys](../apps/vault/PROVIDERS.md) in Vault Settings to opt in to the desktop credential provider.
The Android browser can use the separately installed Vault app through Credential Manager.
Tabs identify Authenticator, sync and workspace transfers by task. Vault keeps item, account and site names out of tab titles.
Open **Extensions** on a regular website to control access for that site. Turning
off **Allow extensions** blocks Vault from inspecting or filling a login and
Workspace from reading the document. The managers remain available. Reload if
prompted. Turning access back on does not select a login or approve a disclosure.
The [menu](patches/011-extension-site-controls.patch) treats the bundled actions as
subject to site controls even though they cannot be uninstalled. Administrator
restrictions and privileged pages keep their Chromium rules.

For release checks, try a blocked site, revoke an optional Workspace grant and confirm
the results after a restart. Check that Incognito shows neither bundled action nor page.

## Build a development browser

Use a dedicated local build volume with ample room for the Chromium source, dependencies and outputs.
If your Git client watches ignored directories, point `REZICS_BROWSER_WORK` at
a private build directory outside the repository **before syncing**. Recursive
watchers can exhaust the desktop user's file watch limit across Chromium trees.
Follow Chromium's platform prerequisites for
[Linux](https://chromium.googlesource.com/chromium/src/+/main/docs/linux/build_instructions.md),
[Windows](https://chromium.googlesource.com/chromium/src/+/main/docs/windows_build_instructions.md),
[macOS](https://chromium.googlesource.com/chromium/src/+/main/docs/mac_build_instructions.md)
or [Android on Linux](https://chromium.googlesource.com/chromium/src/+/main/docs/android_build_instructions.md).
Use Git, Python 3.10+, a current Node.js LTS, the root Bun version, a current Rust toolchain
and a local native compiler. Install the workspace dependencies before syncing.
Run from the monorepo root.

```sh
bun install --frozen-lockfile --filter @rezics/vault-app --filter @rezics/browser-workspace
rustup target add wasm32-unknown-unknown
python3 browser/tools/browser.py sync
python3 browser/tools/browser.py build --jobs 12
```

Use [Android instructions](docs/android.md) for an ARM64 APK. The desktop browser is built in
`.temp/browser/chromium/src/out/Rezics`. On Linux start `chrome` in this directory, on Windows
`chrome.exe` and on macOS the application bundle. Keep the entire build tree together for development.
Start with a disposable `--user-data-dir` outside any existing Chrome or Chromium profile.
Use a fresh test vault and fictional data until the platform is qualified.

The browser builds from [one Chromium tag](chromium.pin). [depot_tools](depot_tools.pin)
and all intermediate checkouts live under `.temp/browser`. Set `REZICS_BROWSER_WORK` to change that
private working directory. A workspace may reuse it across checkouts. Only one command may change a
given target tree at once. Synchronization fetches source and runs upstream hooks. Source and build
directories stay separate for desktop and Android.

## Keep a local development artifact

Add `--archive` to either build command to write a time-stamped directory under
`.temp/browser/artifacts` after compilation. It contains a Linux or macOS tarball, Windows zip or
Android debug APK, the project and Chromium licenses and Chromium's generated
`CHROMIUM-CREDITS.html`. The `build.json` receipt records the target, source revision,
applied patch digests and SHA-256 of the artifact and notices. Check `chrome://credits`
in the running browser. A dirty checkout or a change of revision
during compilation marks the record as modified. A checksum alone cannot authenticate an update.

Keep these artifacts on the development machine. Desktop packaging includes the two native helpers
and uses Chromium's runtime file lists or the complete macOS app bundle. The sandbox must work
on the host. No release signing, notarization, installer registration or upload occurs. A public
distribution also needs a review of dependency notices, including the additional REZICS
components, corresponding source and release qualification.

Before reusing a development profile, run the [offline profile upgrade](docs/updates.md#desktop-profile-upgrades)
against the previous and current desktop archives. Keep a backup of any data you need.

### Install a Fedora preview

Use the [Fedora preview guide](docs/fedora.md) to turn a trusted Linux receipt into an
RPM and sign a local DNF snapshot. The package includes the browser, both native hosts,
a desktop launcher and notices. The Fedora preview has no public DNF repository.

### Register an unpacked Linux build

Keep the unpacked `rezics-browser/` directory in a stable location. Run
`python3 desktop.py install` inside it as the desktop user. The optional launcher follows
the [desktop entry format](https://specifications.freedesktop.org/desktop-entry/latest/exec-variables.html)
under the user's [XDG data directory](https://specifications.freedesktop.org/basedir/latest/).
It advertises support for web links and leaves default browser selection to the desktop.
Run `python3 desktop.py remove` from the same directory before moving or removing it.
This only removes the matching launcher. To change builds, close the old browser, remove
its launcher and register the new directory. Keep profile data separate for development.

### Register an unpacked Windows build

Extract the full archive to a stable directory. Run `chrome.exe` there to start the browser.
For an optional launcher, open PowerShell in the extracted `rezics-browser` directory and
run `.\desktop.ps1 install` as the desktop user. This adds **REZICS Browser (Development)**
to the current user's [Start menu Programs folder](https://learn.microsoft.com/en-us/windows/win32/shell/knownfolderid)
using a [Windows shortcut](https://learn.microsoft.com/en-us/troubleshoot/windows-client/admin-development/create-desktop-shortcut-with-wsh).
It leaves the default browser and file associations unchanged. Where script execution
is restricted, launch the executable directly.

To switch builds, close the old browser and run `.\desktop.ps1 remove` in its original
directory before registering the replacement. Removal preserves browser and profile files
and refuses to delete a shortcut with a different target or launch settings.

## Product version and artwork

The [Browser package](../apps/browser/package.json) owns the three-part release version.
The [Chromium pin](chromium.pin) selects the engine. Keep both in archive names and
`build.json` as `version` and `chromium.tag`. About and `--version` display both.
DevTools, the user agent, `--product-version`, profile compatibility and the Stable source
workflow use the engine version. Changing the release leaves those values alone.

During sync, patch and build, the [native renderer](tools/brand.mjs) reads the
[Browser vector](../packages/ui/brand/browser.svg) and pinned Git objects. It uses the
[shared renderer](../scripts/brand-icons.mjs) for PNG, ICO and ICNS. Native paths and
Android drawables use the same geometry. Review the converter when the SVG path
grammar changes. Preserve the dimensions of each Chromium resource and the contrast
of monochrome notification and dark theme assets. Site icons keep their own identity.

The [patch installer](tools/branding.py) stamps [native labels](patches/012-browser-release.patch)
and records the generated `900-product-resources.patch` beside the other applied patches
in the private build directory. Keep those outputs out of Git. Unpatch reverses the stored
bytes even if the vector or release has changed. The small-runner preflight checks static
patches only. A native build exercises the renderer against the selected engine revision.

When qualifying a release, compare the installed launcher, running application, profile
shortcuts and notification source. Check the default-browser prompt, Settings, About and
`chrome://version` in a translated locale. Preserve Chromium's copyright and project links.
Check both versions after a profile upgrade. The desktop upgrade launcher checks the
candidate's version page separately from DevTools.

### Desktop identity

The [product](patches/001-product.patch) and [platform](patches/007-platform-identity.patch)
patches separate browser paths and launch identifiers from Chromium. Linux uses the
`org.rezics.browser` desktop ID. The Linux Secret Service, KWallet and macOS Keychain
use product-specific names for browser data. These names are independent of Vault unlock.
Use a fresh disposable profile for builds predating this change. Older development profiles
can lose access to existing site data if the operating system storage name changes.

The macOS app and alert helper load the packaged ICNS directly. Clean a stale stock
`Assets.car` from the build by rebuilding the app bundle. The outer app reports the
Browser release in `CFBundleShortVersionString`. `ChromiumVersion` records the engine
for app lookup. The numeric build and framework version retain their upstream values.

The macOS bundle places native host executables in `Contents/MacOS` and both JSON
registrations in `Contents/Resources/NativeMessagingHosts`. The archiver checks the
application ID, executable and allowed workspace origin. Start with a clean app
bundle if a previous build put metadata in the executable directory. For public
distribution, [sign nested code before the enclosing application](https://developer.apple.com/library/archive/technotes/tn2206/_index.html)
after packaging the helpers and finalizing the resource files.

Windows reports the Browser release in the executable and installer `ProductVersion`.
Their `FileVersion` stays aligned with Chromium for repair and upgrade checks.
Keep the Windows association prefixes within Chromium's 11-character limit and preserve
the product's activation IDs across versions. The Windows archive omits setup and service
installation. System-level installation still needs an independent review of COM type
library registration and uninstall behavior alongside Chromium. Upstream Linux packages
and their installer metadata are outside this archive flow.

## Change the product

- `python3 browser/tools/browser.py components` builds the two internal clients without a Chromium checkout.
  `components/workspace` and `components/vault` in the working directory can also be loaded unpacked in an
  isolated development profile for UI diagnosis. Unpacked clients do not install the native integrations.
- `python3 browser/tools/browser.py hosts` builds the desktop native messaging hosts and their manifests.
  The packaged browser resolves these executables relative to its own binary. Neither host accepts
  requests from websites.
- `python3 browser/tools/browser.py patch` refreshes the installed patch set after a sync.
  `unpatch` restores the prior upstream base. Both refuse to discard edits. Export intentional edits before
  updating. On the same upstream revision, a refresh replays changed patches and later patches that
  touch their files, including indirect overlaps. Independent patches keep their timestamps.
  The generated directory `chrome/browser/resources/rezics` belongs to the component packager.
- `python3 browser/tools/updates/check.py` discovers [Stable updates](docs/updates.md).
  The [workflow](../.github/workflows/chromium-stable.yml) proposes new pins and tracks blocked upgrades.
  It does not publish binaries or install updates on users' machines.

Native changes are ordered patches against the pinned source. Keep each change focused on one integration
point. The preflight reads the existing upstream files named by each patch. Keep new code and resources
in this repository and generate the resource pack during the build. UI changes should normally require
only a component build. The fixed [component identities](components.json) derive from public keys.
Changing one changes its storage origin and can strand an offline Vault installation.

REZICS code uses the repository [license](../LICENSE). Chromium patch context retains the
[Chromium license](CHROMIUM-LICENSE). Include upstream notices and bundled dependency licenses in distributions.
