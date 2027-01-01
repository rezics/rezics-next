# Multiple locations for one file

The [portable reader](src/artifacts.ts) is shared by Catalogue consumers and curated Launcher downloads.
An artifact has a positive integer byte count and the SHA-256 digest of those exact bytes. The first
`url` is the publisher's preferred source. The optional `mirrors` array names one to four other
locations in the order to try them. Keep different encodings, builds and versions separate.
Import the `PublishedArtifact` type from `@rezics/distribution/published-artifact` to describe a file
without depending on transfer code.

```ts
import { githubReleaseUrl, groupArtifacts, downloadVerifiedBytes } from '@rezics/distribution/artifacts';

const github = githubReleaseUrl({owner:'harbour', repo:'lights', tag:'v2.0', file:'lantern.glb'});
const [artifact] = groupArtifacts([
  {url:github, size, sha256},
  {url:'https://files.example.org/lighting/lantern.glb', size, sha256},
]);
if (artifact) {
  const {bytes,source} = await downloadVerifiedBytes(artifact, {signal});
  // Offer the verified bytes to a local viewer and credit the selected source.
}
```

Supply the size and checksum from a source you trust. Catalogue records can have multiple files,
URLs without a digest and disputed values. Use [catalogueFileSources](src/catalogue-files.ts) on one
disclosed Subject and keep only complete, unambiguous observations for verified transfer.
`groupArtifacts` preserves first-seen source order, deduplicates equivalent URL spellings and rejects
conflicting sizes for one digest, conflicting digests for one URL, or too many mirrors. Restrict the
input to the file and origins you intend to use. Changing host does not change licence or access.

## Locations

`classifyArtifactSource` inspects a URL without making a request. A GitHub Release source embeds the
owner, repository, tag and filename in an exact `github.com/…/releases/download/…` URL. Use
`githubReleaseUrl` for escaping. Repository pages and latest-release links cannot identify that file.
Other public HTTPS file hosts can serve a primary copy or mirror, including a project's own CDN.
Published URLs have at most 2,048 characters. A Catalogue property may have a narrower bound.
Credentials, fragments, local hostnames and IP literals are refused. Keep temporary access links
and secrets out of public records.

## Transfer and verification

The reader downloads only on an explicit client operation. It sends no cookies, authorization or
referrer. Each HTTPS source may redirect within the same origin. A GitHub Release may redirect to
`release-assets.githubusercontent.com` or `objects.githubusercontent.com` on standard HTTPS.
The client follows up to five redirects. Only the original approved source is returned. The request
never exposes a signed redirect URL in its result or errors.

### Resumable files

Use `resumeArtifact` for [native game builds](../../docs/capabilities/launcher/distribution.md#open-source-games).
`fillArtifactGap` can fetch an interior range before the next [reusable block](../../docs/capabilities/launcher/game-builds.md).
The range must begin at the current file length and end before or at the requested exclusive boundary.
The result is `filled` at the requested boundary. An ignored range or an invalid range response can
return `unsupported` for a whole-file fallback. If a stream breaks and no other source fills the gap,
`interrupted` tells a repair to preserve the rest of the file for another attempt.
Always finish with `resumeArtifact` to check the complete artifact even when every block was local.
The caller owns an exclusive unpublished file and supplies its current length, positional writer,
reset and whole-file verifier. The length must fit a positive safe integer byte count. A complete
local candidate goes straight to verification. Requests for remaining bytes use identity encoding
and a single [HTTP range](https://www.rfc-editor.org/rfc/rfc9110.html#section-14.2). The wait for
a response or for more data expires after 30 seconds of inactivity. Progressing transfers have no
overall deadline. Cancellation and local storage failures stop the transfer.

A partial response must start at the requested byte and report the reviewed total. The next
request can continue a shorter range. A full response starts at zero. An unsatisfied or invalid
range allows a fresh request from zero. A second source may pick up a prefix from the first.
All such bytes remain provisional until the full file matches the reviewed size and SHA-256.
A digest mismatch discards those bytes. A mixed file gets one clean attempt from the finishing
source before moving on. Never persist redirect destinations or use one origin's validators for another.

### Bounded add-ons and memory buffers

The shared deadline for `consumeArtifact` is five minutes. When several sources are available, a 30-second wait for a
response or the next chunk lets the next source proceed. A failed request, invalid redirect, size
mismatch or failed digest check discards the attempt. Each retry starts at byte zero.
Cancellation or a local write failure stops the operation. All sources share one reviewed digest.
`downloadVerifiedBytes` admits 32 MiB by default and a caller can set a memory budget up to 256 MiB.
The [Launcher add-on writer](../launcher-core/src/artifact.ts) uses `consumeArtifact` and hashes
the stream incrementally. Each callback must consume the whole file, verify its digest and reject
content failures with `ArtifactVerificationError`. Keep unverified attempts out of the final destination.

Use the transfer functions on the user's device with explicitly reviewed sources. URL parsing cannot
establish trust, rights, DNS resolution or server network policy. The Kernel stores metadata only.
A browser's origin policy may also prevent a direct read or hide a manual redirect. The public URL
can still be opened in the browser or selected by an authorized local client.
