# Installed application releases

[REZICS releases](https://github.com/rezics/releases) owns the public downloads. The
[Cloudflare catalogue](https://updates.rezics.com/v1/catalog.json) lists signed indexes by application
and channel. Each index is independent. Always select a product and channel explicitly. A repository-wide
latest release can belong to a different product.

## Client behavior

Browser checks at startup and every six hours while running. It shows updates in a visible Workspace
tab. Standalone Vault checks in the unlocked manager. The website, browser extension and embedded Vault
use their host's distribution path. Neither application opens a window over third-party content or
interrupts a form, a menu or another dialog. Foreground checks share cached results and a reminder
reservation across windows. Failure is silent with a 15-minute retry delay on active surfaces.

Stable is the default. Choose another channel or check manually in **About & updates** under the
Browser workspace menu or Vault settings. The Browser command bar also offers **Check for updates**.
Checks send an anonymous GET for a fixed product and channel, without cookies, referrer, browsing data,
device identifiers or Vault content. Platform and version matching happen locally.

* Dismiss, Escape and **Remind me tomorrow** suppress this version for 24 hours.
* **Skip this version** persists on the device for this product and channel. The next newer applicable
  version can prompt immediately. Manual checks still show skipped versions.
* **View update** opens the exact product tag on GitHub for release notes and a user-selected installer.
  The app never downloads or runs a binary automatically. Validate the installer signature and SHA-256
  against the signed manifest before installation.

## Prepare and qualify

Use a trusted operator checkout with the source commit available locally, pinned Bun, GitHub CLI with
read access to the source and distribution repositories, and the
[product qualification procedure](../../docs/development/release.md). Keep immutable releases enabled.
Use a new three-part numeric version in the application's package.json for every distinct set of files.
Keep Vault's Tauri version in sync. Browser records the Chromium pin separately. Nightly and beta
builds share the product tag namespace, so reserve distinct versions or reuse identical files.

For Browser, [the app version](../../apps/browser/package.json) identifies the product in About,
Workspace and the update channel. [The Chromium pin](../../browser/chromium.pin) identifies the engine.
Record both with a release. An engine roll does not select a product version. The Workspace extension
keeps its own install revision and displays the product version through `version_name`.
[The Fedora package](../../browser/docs/fedora.md) follows its own RPM ordering rules.

```sh
bun run release status browser
bun run release build browser
bun run release build vault
```

Build runs the local native build for the host. A local archive alone has no release approval.
Collect the final platform-signed, qualified files in a clean directory with public `notes.md` and
`candidate.json`. Record the exact source commit, byte count and lower-case SHA-256 of each final
file. Keep private evidence separate. Set `qualified` only after completing qualification. This example
uses placeholders and omits installers for other platforms.

```json
{
  "product": "browser",
  "qualified": false,
  "release": {
    "version": "0.1.1",
    "source": "<40 lowercase hex characters>",
    "chromium": "159.0.8154.113",
    "summary": "A short, public description of the improvements in this version.",
    "assets": [
      {
        "name": "rezics-browser-linux-x64.tar.gz",
        "platform": "linux-x64",
        "bytes": 123456789,
        "sha256": "<64 lowercase hex characters>"
      }
    ]
  }
}
```

Omit `chromium` for Vault. The optional plain-text summary appears in the update prompt and has a
240-character limit. Pair `windows`, `linux`, `macos` or `android` with `x64` or `arm64`. Use `support`
for auxiliary files. Clients require a matching installer. Only named regular files are uploaded.

## Qualify the candidate

```sh
bun run release plan browser .temp/preview/browser --channel beta --preview
bun run release plan browser .temp/qualified/browser --channel beta
```

Previews require `qualified: false`. Test with a separate profile and synthetic data.
Use [ops](https://github.com/rezics/ops/blob/main/docs/applications.md) for signing, publishing, promotion, renewal and withdrawal.
