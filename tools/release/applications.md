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
read access to the source and release write access to the distribution repository, and the
[product qualification procedure](../../docs/operations/release.md). Keep immutable releases enabled.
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

Build runs the local native build for the host. Complete the [Browser sync](../../browser/README.md#build-a-development-browser)
first. Native builds have no default deadline. Set an explicit budget such as
`bun run release build browser --timeout-seconds 14400` when needed. The CLI reports elapsed
time, the current stage and last completed output every minute. A timeout stops the build tree.
Build status omits private compiler output. Inspect local toolchain diagnostics on the builder.
Find the [Browser receipt](../../browser/README.md#keep-a-local-development-artifact) alongside the archive
or the Vault bundle in the Tauri build output. A local archive alone has no release approval.
Signing, installer publication and channel delivery report their own stages.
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

## Publish a testing preview

For an explicitly approved development test, keep `qualified` false and use `--preview` on both commands.
Publish only to beta or nightly. Describe the supported machines, signing status, untested platforms and
known limitations in the public notes. Use a distinct test profile and synthetic data.

```sh
bun run release plan browser .temp/preview/browser --channel beta --preview
bun run release publish browser .temp/preview/browser --channel beta --preview --approve
```

The release tool signs the preview designation into both the artifact manifest and the channel,
labels the GitHub prerelease and blocks promotion to stable. Reserve a new version for a qualified build.
Keep platform signing keys outside Git and reuse the preview certificate for subsequent Android test builds.

## Publish and recover

```sh
bun run release plan browser .temp/qualified/browser --channel beta
bun run release publish browser .temp/qualified/browser --channel beta --approve
bun run release promote browser --channel stable --approve
bun run release withdraw browser --channel stable --approve
bun run release renew browser --channel beta --approve
```

Plan checks the local bytes, version, source ancestry on dev and the live channel head. Publication
requires approval even for nightly. It creates a draft with the installers and a signed `manifest.json`,
compares GitHub sizes and digests, publishes an immutable prerelease, checks the published assets again,
then commits the signed channel to the distribution repository with a file revision precondition.
The workflow delivers the signed file to Cloudflare. The CLI waits for a matching public response.
Promote the current beta to stable only after the source reaches main. Promotion reuses every byte and
removes the GitHub prerelease flag. Withdrawal publishes an empty index and retains the version floor.
It leaves immutable downloads and installed copies intact. Ship any repair with a higher version.

If the draft is incomplete, inspect the draft and complete the exact assets before retrying. A matching
published release can be reused. If the channel commit succeeded but delivery failed, rerun the
[distribution workflow](https://github.com/rezics/releases/actions/workflows/publish.yml) and check status
before advancing that channel again. A repeated identical signed payload is safe. A conflicting revision,
downgrade or expired document is rejected. Renew the signed head before expiry, including empty channels.
Active nightly offers expire after seven days. All other indexes expire after 90 days. The weekly
workflow flags expiring long-lived channels. Renew signs the same release at a new revision.

## Signing and service ownership

Use one Ed25519 key per application. The operator reads owner-only PKCS#8 PEM files named
`<product>.pem` from `REZICS_SIGNING_HOME`, defaulting to `application-signing/` in the
[production operator directory](README.md#production-operator). Sign only from a trusted operator
checkout. Channel changes share the production release lock. Never put the private keys in Git, GitHub Actions, the
Worker or the app. The pinned public SPKI keys live in [the shared package](../../packages/updater/src/keys.json).
Signatures cover the exact UTF-8 payload string. The immutable manifest uses schema `rezics.release.v1`.
Indexes use numeric schema 1 and also bind product, channel, revision, timestamps, version floor and assets.

[The update Worker](../../services/updates/src/index.ts) stores one signed document per product and channel
in a Durable Object. Routine index delivery uses signed documents. Keep the signing keys and
Cloudflare deployment credentials outside the delivery workflow.

For another product add its public key, version and platform adapter, source
checks and build command, then use `issue(product, channel, null, null)` from
[app-sign.ts](app-sign.ts) to initialize the three signed empty files in the same distribution change.
Validate all three live indexes before shipping the client.

## Update Worker

Build the reviewed source using locked dependencies and `node node_modules/vite/bin/vite.js build`
from `services/updates` on the builder. Verify the source and transfer the unchanged
`.cloudflare/output/v1` directory to the operator. Set OUTPUT to that directory and run from the
repository root. Set DIGEST to the complete sha256 value from the approved plan.

```sh
bun run release plan updates "$OUTPUT" --env production
bun run release deploy updates "$OUTPUT" "$DIGEST" --env production
```

The CLI stages only the three expected build files, matches Worker settings to the reviewed config,
checks the digest and dry-runs the prebuilt deployment. To restore a compatible version, use
`bun run release rollback updates "$VERSION_ID" --env production` with the exact known-good
Worker version. Deployment and rollback verify all live signed channels and preserve their state.
