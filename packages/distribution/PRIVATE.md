# Retrieve a file through a local account

Use [the private reader](src/private.ts) when the owner has approved a specific source and the
host already has a way to ask that provider for the file. A purchase, package lock, or published
location cannot establish access to an external account. The host chooses the provider account
on the device and keeps the private review, approval and response local. Nothing here posts a
Catalogue draft, signs in, changes a grant, installs a file or adds a source to the solver lock.

## Try it offline

The [example](../../examples/assets/private.ts) has an invented release, two copies in source
control and a store endpoint for the same small text file. It uses no network or credentials.
A successful command prints a byte count and SHA-256. Use `--output` to create a new file
exclusively after verification. The final command simulates denied access and exits with an error.

```sh
bun examples/assets/private.ts --source github-release
bun examples/assets/private.ts --source github-file
bun examples/assets/private.ts --source gitlab-file
bun examples/assets/private.ts --source https --output lantern.txt
bun examples/assets/private.ts --source https --fallback
bun examples/assets/private.ts --source https --fallback --deny
```

## Read a real file from the command line

The [live CLI](../../examples/assets/private-source.ts) contacts the approved provider. Run it on
a trusted device from the workspace root. Have the local account provider inject these two
environment values together for this process only.

- `REZICS_PRIVATE_ASSET_SCOPE` is one independently approved JSON object matching the selected source.
  The examples below use invented names. Update the approval through the operator before changing
  the target. Never derive approval from the command, a manifest or a publisher response.
- `REZICS_PRIVATE_ASSET_BEARER` is a short-lived read-only bearer for that provider and scope.
  Use a private credential store. Keep any local development credentials in the primary checkout's
  `.temp/.vault/`. Keep secrets out of arguments, URLs, paths, shell history, logs and tracked files.
  Run with TLS verification enabled and verbose network logging disabled.

For a private GitHub release, an example scope is
`{"kind":"github-release","repository":"north-quay/harbour-lights","tag":"v1.2.0","name":"lantern.glb"}`.
Read the exact uploaded file's metadata without fetching bytes.

```sh
bun examples/assets/private-source.ts --review --source github-release \
  --repo north-quay/harbour-lights --tag v1.2.0 --file lantern.glb
```

Check the returned `repositoryId`, `releaseId`, `assetId`, byte count and digest against your trusted
release record. A missing digest appears as `null`. Supply the three approved IDs, exact positive byte
count and expected SHA-256 explicitly. Use `--allow-github-cdn` only when you approve an anonymous
follow-up to a GitHub asset host. Without that option the asset API must return bytes directly.

```sh
bun examples/assets/private-source.ts --source github-release \
  --repo north-quay/harbour-lights --tag v1.2.0 --file lantern.glb \
  --repository-id "$REPOSITORY_ID" --release-id "$RELEASE_ID" --asset-id "$ASSET_ID" \
  --size "$SIZE" --sha256 "$SHA256" --allow-github-cdn --output lantern.glb
```

For a repository file or direct download, the scope has the exact fields in the table below
plus `kind`. For example, use `{"kind":"https","url":"https://files.example/lighting/lantern.glb"}`
for the final command. The repository commands require a full commit SHA. GitLab uses a numeric
project ID and a bearer-capable account. Choose one command and its matching approval.

```sh
bun examples/assets/private-source.ts --source github-file --repo north-quay/harbour-lights \
  --commit "$COMMIT" --path models/lantern.glb --size "$SIZE" --sha256 "$SHA256" --output lantern.glb
bun examples/assets/private-source.ts --source gitlab-file --project 17 \
  --commit "$COMMIT" --path models/lantern.glb --size "$SIZE" --sha256 "$SHA256" --output lantern.glb
bun examples/assets/private-source.ts --source https --url https://files.example/lighting/lantern.glb \
  --size "$SIZE" --sha256 "$SHA256" --output lantern.glb
```

The account transport checks each exact HTTPS request before adding authorization. This CLI has
no public fallback. It verifies up to 256 MiB before creating a new local file with owner-only
permissions, never overwrites an existing destination and never executes the result. Success
prints the saved status, byte count and SHA-256. Errors omit provider responses and private URLs.

## Approve one source

Supply a trusted `access` binding independently of the file descriptor. Never construct it from a
publisher's unreviewed URL, a manifest or a link. For example, a store may serve bytes only when
the current account still has a grant. Select that store's previously approved file endpoint and
check the exact identity expected from the purchase.

```ts
import { downloadPrivateBytes } from '@rezics/distribution/private';

const access = { kind: 'https', url: approvedStoreFile, fetcher: storeAccountFetch } as const;
const { bytes } = await downloadPrivateBytes(
  { kind: 'https', url: order.fileUrl, size: order.size, sha256: order.sha256 },
  { access, signal, maxBytes: 64 * 1024 ** 2 },
);
```

The transport has the signature `(url: string, init: RequestInit) => Promise<Response>`. It must
preserve the supplied method, manual redirects, cancellation, no-store and no-referrer options.
Attach account authorization inside the scoped transport only. Omit ambient credentials and restrict
each transport to its own provider and approval. Keep secrets, temporary links and raw transport
errors out of logs, arguments, public metadata and saved plans. Avoid server-side retrieval of
user-selected locations. The host owns network policy and account isolation.

| Source           | Fields in both the reviewed file and the local approval                                      |
| ---------------- | -------------------------------------------------------------------------------------------- |
| `https`          | Exact canonical `url` of a direct HTTPS endpoint without user information, query or fragment |
| `github-file`    | GitHub.com `repository` as `owner/repo`, full 40-hex `commit`, relative `path`               |
| `gitlab-file`    | GitLab.com numeric `projectId`, full 40-hex `commit`, relative `path`                        |
| `github-release` | GitHub.com `repository` as `owner/repo` for private release review and transfer              |

Each approval also includes `kind` and `fetcher`. Each file includes `kind`, positive `size` and
`sha256`. Repository files use the [GitHub contents API](https://docs.github.com/en/rest/repos/contents#get-repository-content)
or [GitLab raw file API](https://docs.gitlab.com/api/repository_files/#retrieve-a-raw-file-from-a-repository).
Pass an unescaped path such as `models/signal lamp.glb`. Branches, traversal and redirects are
refused. Check the identity of the actual bytes served, including any Git LFS pointer.

## Select a private GitHub release asset

```ts
import { readPrivateGitHubRelease, downloadPrivateBytes } from '@rezics/distribution/private';

const access = { kind: 'github-release', repository: approvedRepo, fetcher: githubAccountFetch } as const;
const review = await readPrivateGitHubRelease(
  { repository: approvedRepo, tag: 'v1.2.0', file: 'lantern.glb' },
  { access, signal },
);
const asset = review.assets[0];
if (!asset || (asset.sha256 && asset.sha256 !== expectedSha256)) throw new Error('Check the asset.');
const { bytes } = await downloadPrivateBytes(
  { ...asset, sha256: expectedSha256 },
  { access, signal, anonymousFetcher: fetch },
);
```

Review a published release by exact tag. Omit `file` to list uploaded assets. The reader checks
the private repository and applies the [GitHub metadata limits](GITHUB.md). The local review
contains the repository ID, release ID, tag, asset IDs, names, sizes and available digests. If
GitHub has no digest, get a trusted SHA-256 independently before downloading. Transfer re-reads
the selection and compares IDs, name, size and any reported digest before requesting the
[asset API](https://docs.github.com/en/rest/releases/assets#get-a-release-asset) by ID.

GitHub can stream the file directly or return a 302. Supply a separate `anonymousFetcher` to
allow the [approved GitHub CDN redirects](ARTIFACTS.md#transfer-and-verification). This transport
must have no account headers or cookies. A hidden browser redirect or a missing anonymous
transport stops the request. Other sources require a direct 200 response.

The shared transfer reader checks the exact length and SHA-256, with a five-minute deadline
and a default memory budget of 32 MiB adjustable up to 256 MiB. The result contains verified
`bytes` and `via`, either `private` or `public`. Review current access and pins before retrying.

## Permit an independent public copy

No public copy is tried by default. When the owner also permits a reviewed public copy of these
exact bytes, supply `publicFallback` as a separate [published artifact](ARTIFACTS.md) and an
`anonymousFetcher`. Every location must be distinct from the private source and free of queries.
The reader checks the size and SHA-256 against the selected file before any transfer. The public
transport receives only public requests without account headers.

The offline `--fallback` example simulates a temporary service error. Recovery applies only to
HTTP 502, 503 or 504 on the file request, or to an accepted body that fails transfer or verification.
Access denial, a failed metadata recheck, a changed pin, an invalid redirect or cancellation stops
the operation. Both attempts share the deadline.
