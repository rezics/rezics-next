# Publish and install Launcher extensions on GitHub

A public GitHub Release can distribute a complete Launcher extension independently of REZICS sign-in,
catalogue curation or hosting. The same `.rezext` file also works locally. GitHub hosts the release bytes.
The Launcher profile retains the installed extension across offline starts. A repository or branch by
itself supplies no executable code to Launcher.

## Publish from your repository

1. Start with a [sample extension](../../examples/launcher/extensions/starlight/manifest.json). Put
   `manifest.json` in the root of **your extension repository** and choose a unique ID. One public
   repository per extension makes the latest release unambiguous. Keep saves, local paths, credentials,
   game binaries and unrelated files out of the manifest. Follow the [extension SDK](extension-sdk.md).
2. Validate the exact manifest with the [Launcher host](../../apps/launcher/README.md#headless-launcher-host)
   and try it in a separate local profile. `validate-extension` takes the path to the manifest.
   `pack-extension` takes a JSON file such as
   `{"manifest":"manifest.json","file":"example.starlight.rezext"}`. The distributable file is one UTF-8
   JSON document up to 256 KiB. It carries the extension, including any scripts.
3. Publish the file as a GitHub Release asset. Use a stable tag matching the version, such as `v1.0.0`.
   Set up [immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases)
   and protect version tags against unexpected changes. Attach every asset before publishing the release.
4. Share the asset URL and its SHA-256. A digest from an independently trusted channel lets a player pin
   exactly what they reviewed. A GitHub digest verifies file integrity. It makes no statement about the
   author's identity or the extension's behavior.

### Using GitHub Actions

Copy [publish-extension.yml](../../examples/launcher/github/publish-extension.yml) to
`.github/workflows/publish-extension.yml` in the extension repository. Review the workflow before enabling it.
Pushing a matching version tag **publishes a release**. Only trusted publishers should be able to push these
tags or edit the workflow. The job needs [contents write access](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions)
to that repository. It uses the job's built-in token.

The job checks the tag commit and reads [the exact manifest bytes](https://docs.github.com/en/rest/repos/contents#get-repository-content).
It checks the envelope, ID, size and version, uses the same compact JSON encoding as `pack-extension`,
then publishes `<id>.rezext` with its digest and download link. The job never runs the extension. Run the host validator and exercise the
extension before tagging to check all contributions. A source archive or a workflow artifact alone cannot
be installed using the GitHub release URL.

### Using GitHub CLI

As an alternative to the workflow, [create the release with GitHub CLI](https://cli.github.com/manual/gh_release_create)
after pushing the reviewed tag and packing the matching file. Substitute your repository and extension.
This command publishes immediately.

```sh
gh release create v1.0.0 example.starlight.rezext --repo owner/starlight --verify-tag --title v1.0.0 --generate-notes
```

## Install or update

Use the GitHub source in Extensions or pass a JSON file to `preview-extension`.

```json
{
  "source": {
    "kind": "github",
    "url": "https://github.com/owner/starlight/releases/download/v1.0.0/example.starlight.rezext"
  }
}
```

Replace the example URL. Add the optional 64 hexadecimal digits in `source.sha256` to require a known
digest. Inspect the returned version, contributions, repository, asset and digest. To proceed, pass the
same input plus the reviewed top-level `revision` to `install-extension`. If the source changed, preview it
again. To share without a network connection, send the file itself and use
`{"source":{"kind":"file","file":"example.starlight.rezext"}}` in a fresh profile.

| Input after `https://github.com/owner/starlight`     | Result                                       |
| ---------------------------------------------------- | -------------------------------------------- |
| Empty, `/releases` or `/releases/latest`             | GitHub's latest stable release               |
| `/releases/tag/v1.0.0`                               | The exact stable release                     |
| `/releases/download/v1.0.0/example.starlight.rezext` | The named asset in the exact release         |
| `/releases/latest/download/example.starlight.rezext` | The named asset in the latest stable release |

Select an asset explicitly when a release contains multiple `.rezext` files. Asset names start with an
ASCII letter or digit and use letters, digits, dots, dashes and underscores. Tags accept `X.Y.Z` or
`vX.Y.Z`. Private repositories, prereleases, drafts, query strings, arbitrary redirects and inline
credentials are unsupported.

### GitHub request limits

GitHub assigns [separate quotas](https://docs.github.com/en/rest/rate-limit/rate-limit) to repository
search and release requests. A successful search can still lead to a rate limit during release review.
Launcher identifies the affected operation on HTTP 429 or HTTP 403 with zero requests remaining.
Other HTTP 403 responses indicate denied access. For HTTP 404, check the public repository, release
tag and filename. If a published release has no Launcher asset, ask the author for the `.rezext` file.

For a rate limit, wait until the displayed UTC time before trying again. Launcher uses
[GitHub's timing headers](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#exceeding-the-rate-limit)
when they specify a retry time within the next 24 hours. Otherwise it suggests trying later.
Launcher makes no automatic retry. You can still review a trusted local `.rezext` file offline.

### What Launcher verifies

The [provider](../../packages/launcher-core/src/extensions/github.ts) resolves
[release metadata](https://docs.github.com/en/rest/releases/releases#get-the-latest-release) and the
public repository identity without credentials. It downloads the [asset by ID](https://docs.github.com/en/rest/releases/assets#get-a-release-asset),
accepting a direct stream or one redirect to GitHub's release storage. It checks the exact size, SHA-256,
manifest and version before returning the preview. If GitHub has no asset digest, the caller must supply
a trusted SHA-256. The receipt stores repository, release and asset IDs with the exact download URL and
digest. Temporary signed download URLs stay out of the receipt.

## Updating installed extensions

Publish a new tag and keep the extension ID and repository. If a release contains several extensions,
keep each asset name stable across versions. **Check for update** selects the installed filename from the
latest stable release. With only one `.rezext` in that release, the filename can change, for example to
include a version number. If several assets remain and none matches the installed name, review the new
asset's exact download URL. An explicit asset URL always requires that exact name.

The host accepts the installed extension ID as `source.updateId` for the same checks. Use the following
request for `preview-extension` and add the returned `revision` for `install-extension`.

```json
{
  "source": {
    "kind": "github",
    "url": "https://github.com/owner/starlight",
    "updateId": "example.starlight"
  }
}
```

The host reads the pinned repository and asset from the local profile before querying GitHub. An update
requires the installed GitHub extension, the same repository identity and the same manifest ID.
Replacing an installed tag's asset or recreating the repository under the same name fails the origin check.
A missing upstream release prevents new downloads. The installed copy remains local.
