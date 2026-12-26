# Review public GitHub Release files

Use the [GitHub reader](src/github.ts) to inspect release metadata and prepare a separate
`schema:MediaObject` draft for each uploaded asset. A maintainer can compare the proposed
file identity with existing Catalogue entries before deciding which records to use.

## From the command line

Run the [example](../../examples/assets/github.ts) at the workspace root. Replace the illustrative
repository and asset names. Choose an exact tag or request the latest release. Use `--file` for one
case-sensitive filename. An exact GitHub Release download URL supplies all three choices.

```sh
bun examples/assets/github.ts --repo north-quay/harbour-lights --latest
bun examples/assets/github.ts --repo north-quay/harbour-lights --tag v1.2.0 --file lantern.glb
bun examples/assets/github.ts --url https://github.com/north-quay/harbour-lights/releases/download/v1.2.0/lantern.glb
```

The CLI checks every draft against the bundled release and prints one JSON review with the definition
digest in `release`. No upload, file download, execution or Catalogue write takes place. Inspect
`assets[].item`, check the claims against the publisher, review the label language and verify the
destination's active definitions before using the usual creation workflow. A selected file that is
absent raises an error. An unfiltered release can return an empty list.

## From a client

```ts
import { readGitHubRelease } from '@rezics/distribution/github';

const review = await readGitHubRelease({ repository: 'north-quay/harbour-lights', latest: true });
const pinned = await readGitHubRelease({ repository: review.repository, tag: review.tag, file: 'lantern.glb' });
```

The result captures the repository ID, release ID, exact tag and asset IDs for later comparison.
GitHub selects the [latest published release](https://docs.github.com/en/rest/releases/releases#get-the-latest-release).
An [explicit tag](https://docs.github.com/en/rest/releases/releases#get-a-release-by-tag-name)
can identify a published prerelease. Drafts are excluded. A tag alone cannot prove unchanged bytes.
Compare the IDs and SHA-256 with prior observations before reusing a location.

The public review keeps a usable [publisher label](https://docs.github.com/en/rest/releases/assets#update-a-release-asset)
in `assets[].publisherLabel`. Check it beside the actual filename. For example, two ZIP files may carry
different architecture or source-package notes. A distinct label of up to 250 characters also appears in
`item.descriptions.und`. The provider supplies no language tag. A longer description stays in the review
in full so the reviewer can preserve qualifications when writing a shorter description. Empty or malformed
labels are omitted. The file name, distribution location and technical statements keep their own values.
Publisher wording alone cannot establish compatibility, permission to use the file or a release channel.

Each item cites the exact release page and the [asset metadata](https://docs.github.com/en/rest/releases/assets#get-a-release-asset).
It records the GitHub location, positive byte count, reported MIME type when supported and the
published SHA-256 when present. Without that checksum the [file source](src/catalogue-files.ts) stays
partial. A digest records a publisher claim. Authorship, licence, ownership and installation remain
separate decisions. Review the source before linking a file from an asset or package.

The reader accepts a public [repository](https://docs.github.com/en/rest/repos/repos#get-a-repository)
and queries only the repository and release JSON endpoints at `api.github.com`. It supplies no
credentials, refuses redirects, caps each response at 1 MiB, reads up to 1,024 embedded asset records
and uses a shared 30-second deadline. Oversized responses, malformed digests, duplicate filename or ID,
and a URL that disagrees with the repository, tag or filename fail the review. The caller may pass
`{ signal }` to cancel, or a compatible `fetcher` to supply a transport.
