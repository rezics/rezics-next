# Launcher distribution

The [desktop owner contract](../../../../docs/launcher.md) describes how the Launcher uses this catalogue.

The Launcher catalogue owns curated, versioned download metadata. It exposes four anonymous reads under
`/v1/launcher/packages`.

| Read                                                         | Result                                                                                                                                                                                                                |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/launcher/packages?kind=overlay-panel&q=guide`       | One page of public packages. The required kind is `overlay-panel`, `minecraft-mod` or `native-game`. Omit `q` to browse by package ID or use a normalized title prefix.                                               |
| `GET /v1/launcher/packages/{packageId}`                      | The package and its optional currently visible Subject link.                                                                                                                                                          |
| `GET /v1/launcher/packages/{packageId}/releases`             | The newest published releases first.                                                                                                                                                                                  |
| `GET /v1/launcher/packages/{packageId}/releases/{releaseId}` | The exact version, kind-specific compatibility and required release IDs. Each artifact has an HTTPS URL, byte size and SHA-256. Native game releases include source provenance and a platform-specific artifact list. |

Pages return at most 25 items with an optional next cursor. Continue with the same kind and query or the same
package ID. Reads use current state and the client verifies the artifact against the exact release metadata.
Withdrawing the last published release removes a package from discovery. Existing local installations remain
under the Launcher's control. A missing required release prevents a fresh install that depends on it.

A curator with `launcher:publish` on the Global Context can POST `{ package, release }` to the package's release
collection. The package ID is namespaced and must agree with both request records. Compatibility declares
a Launcher version range for Overlay panels or an exact Minecraft game version and Fabric loader for mods.
A release may require one already published release each from up to 16 other packages of the same kind. Minecraft dependencies
must target the same game version and loader. Both the release ID and display version are unique within the
package. A later release can add a new artifact without changing the older one.

A `native-game` release has `compatibility: { kind: 'native-game' }` and an empty `requires` list.
The publisher supplies `provenance` with a public GitHub repository URL, the exact full lowercase Git commit SHA,
and a supported SPDX license identifier. The first lane accepts Apache-2.0, BSD-2-Clause, BSD-3-Clause,
GPL-3.0-only, GPL-3.0-or-later, ISC, MIT and MPL-2.0. The release records the curator's declaration.
A player can inspect the named source commit and independently verify the downloaded binary's declared digest.
The release supplies one to four `artifacts`, with at most one artifact per pair of Linux or Windows
(`linux` or `win32`) and x64 or arm64. Each describes one standalone executable.

A curator with `launcher:withdraw` can POST to the release path with the `:withdraw` suffix. Publication and
withdrawal use the ordinary `launcher_distribution` exposure gate, native command authorization, structured
`Idempotency-Key`, receipt, event and session token. Release metadata is immutable after publication. The
withdrawal state retains the identity, so another publish cannot assign new bytes to it. The kernel records
where to download an artifact of up to 2 GiB, with a 16 KiB limit for an Overlay panel. The external host serves
the bytes directly.

## Web release handoff

`POST /v1/launcher/packages/{packageId}/releases/{releaseId}/handoff` accepts `{ subjectId, version }` from an
account with the `launcher:read` credential scope and a direct `gate:launcher_release_handoff` grant on the Global
Context. The group always requires its own account grant. Minting requires the currently visible Subject linked
to the package and the exact published native-game release and display version.

The response is `{ ticket }`. The ticket authenticates only the Subject, package, release, version and each
build's platform, architecture, size and SHA-256 for five minutes. The installed Launcher sends
`{ subjectId, packageId, releaseId, ticket }` to the anonymous
`POST /v1/launcher/handoff/resolve` endpoint and receives the verified `{ version, artifacts }`. Both responses
are private and uncached. An invalid, expired or mismatched proof resolves as unavailable. The Launcher uses
these identities to match a local receipt or to re-read a still-published release before installing. A ticket
issued before withdrawal can still identify the local receipt during its lifetime.

## Native bounds

The catalogue lives on the Global partition. A package is visible while its active release count is positive.
Publishing and withdrawal change this count and the release row inside one authorized transaction. Publication
does up to 16 exact dependency lookups, one package upsert and one release insert in addition to the fixed
command work. Withdrawal changes at most one release and its one package. No reverse-dependency scan occurs.

The package browse and prefix search use separate partial B-tree indexes over visible packages. The release
list uses a partial index keyed by package, publish time and ID. A page seeks once, reads at most 26 candidates
and probes at most 25 unique Subject keys through Semantic. Exact release lookup uses the composite primary
key. Work depends on index depth, page size and required releases. Withdrawn releases and unrelated packages
add no page work beyond index depth.

Handoff minting checks the package, exact release and one public Subject after the shared direct-grant
admission. Resolution validates one proof of at most 4,096 characters and up to four build identities in
memory.
