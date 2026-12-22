# REZICS Browser

REZICS Browser builds Chromium with a local [workspace](docs/workspace.md),
[REZICS Account and Vault](../apps/vault/README.md#rezics-browser), [remote tabs](docs/remote.md)
and a [page assistant and local agent bridge](docs/agents.md). The [product contract](../docs/goals/rezics-browser.md)
distinguishes development builds from a qualified distribution. Existing [Connect and Scripts](../docs/browser.md)
installations remain independent clients.

## Use Vault on a site

The toolbar starts with the Vault action pinned in a regular profile unless a managed
preference says otherwise. Unpin it through Extensions to keep it in the menu. On a loaded
HTTPS page, invoke the action to [add or fill a login](../apps/vault/AUTOFILL.md).
Vault is the only bundled client that requests temporary access to the active page.
Opening Vault from Settings, the profile menu or Workspace grants no page access.
For release checks, try a blocked site, revoke an optional Workspace grant and confirm
the results after a restart. Check that Incognito shows neither bundled action nor page.

## Build a development browser

Use a dedicated local build volume with ample room for the Chromium source, dependencies and outputs.
Follow Chromium's platform prerequisites for
[Linux](https://chromium.googlesource.com/chromium/src/+/main/docs/linux/build_instructions.md),
[Windows](https://chromium.googlesource.com/chromium/src/+/main/docs/windows_build_instructions.md),
[macOS](https://chromium.googlesource.com/chromium/src/+/main/docs/mac_build_instructions.md)
or [Android on Linux](https://chromium.googlesource.com/chromium/src/+/main/docs/android_build_instructions.md).
Use Git, Python 3.10+, the root Bun version, a current Rust toolchain and a local native compiler.
Run from the monorepo root.

```sh
bun install --frozen-lockfile --filter @rezics/vault-app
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
Android debug APK, the project and Chromium licenses and a `build.json` with the target, source
revision, applied patch digests and artifact SHA-256. A dirty checkout or a change of revision
during compilation marks the record as modified. A checksum alone cannot authenticate an update.

Keep these artifacts on the development machine. Desktop packaging includes the two native helpers
and uses Chromium's runtime file lists or the complete macOS app bundle. The sandbox must work
on the host. No release signing, notarization, installer registration or upload occurs. A public
distribution also needs the applicable dependency notices, source and release qualification.

## Change the product

- `python3 browser/tools/browser.py components` builds the two internal clients without a Chromium checkout.
  `components/workspace` and `components/vault` in the working directory can also be loaded unpacked in an
  isolated development profile for UI diagnosis. Unpacked clients do not install the native integrations.
- `python3 browser/tools/browser.py hosts` builds the desktop native messaging hosts and their manifests.
  The packaged browser resolves these executables relative to its own binary. Neither host accepts
  requests from websites.
- `python3 browser/tools/browser.py patch` refreshes the installed patch set after a sync.
  `unpatch` restores the prior upstream base. Both refuse to discard edits. Export intentional edits before
  updating. The generated directory `chrome/browser/resources/rezics` belongs to the component packager.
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
