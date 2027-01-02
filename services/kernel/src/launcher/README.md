# Launcher distribution

The [desktop owner contract](../../../../docs/capabilities/launcher/README.md) describes how the Launcher uses this catalogue.

The Launcher catalogue owns curated, versioned download metadata. It exposes anonymous reads under
`/v1/launcher/packages`.

| Read                                                         | Result                                                                                                                                                                                                                |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/launcher/packages?kind=overlay-panel&q=guide`       | One page of public packages. The required kind is `overlay-panel`, `minecraft-mod`, `native-game` or `workbench-extension`. Omit `q` to browse by package ID or use a normalized title prefix.                        |
| `GET /v1/launcher/packages/{packageId}`                      | The package and its optional currently visible Subject link.                                                                                                                                                          |
| `GET /v1/launcher/packages/{packageId}/releases`             | The newest published releases first.                                                                                                                                                                                  |
| `GET /v1/launcher/packages/{packageId}/releases/{releaseId}` | The exact version, kind-specific compatibility and required release IDs. Each artifact has a preferred HTTPS URL, optional mirrors, byte size and SHA-256. Native game releases include source provenance and a platform-specific artifact list. |

Use `GET /v1/launcher/packages?kind=native-game&subjectId={uuid}` for a game's or edition's public
download page. The exact binding is the only lookup key. A hidden or unknown Subject returns an empty page.
Keep the Subject and kind when continuing, and omit the title filter. A package can link to a game work or
a release. Players select a package, platform and release ID before requesting an optional handoff.

Pages return at most 25 items with an optional next cursor. Continue with the same kind and query or the same
package ID. Reads use current state and the client verifies the artifact against the exact release metadata.
Withdrawing the last published release removes a package from discovery. Existing local installations remain
under the Launcher's control. A missing required release prevents a fresh install that depends on it.

For games, mods and panels, a curator with `launcher:publish` on the Global Context can POST `{ package, release }` to the package's release
collection. The package ID is namespaced and must agree with both request records. Compatibility declares
a Launcher version range for Overlay panels or an exact Minecraft game version and Fabric loader for mods.
Fabric publishers can place `workshop: { license, changes }` inside `compatibility`. Both
fields are single-line declarations. Provide up to 128 characters for the licence and 2,048
for the changes. Library’s [publication draft](../../../../docs/capabilities/launcher/minecraft-mods.md#prepare-a-release)
prepares a request from an installed local JAR. Publication still requires the curator grant.
The subscription and pinned installation stay on the player’s device.
A release may require one already published release each from up to 16 other packages of the same kind. Minecraft dependencies
must target the same game version and loader. The release ID is unique within the package.
Native games can reuse a display version for different build IDs. Other kinds require distinct versions. A later release can add a new artifact without changing the older one.

A `native-game` release has `compatibility: { kind: 'native-game' }` and an empty `requires` list.
The publisher supplies `provenance` with a public GitHub repository URL, the exact full lowercase Git commit SHA,
and a supported SPDX license identifier. The first lane accepts Apache-2.0, BSD-2-Clause, BSD-3-Clause,
GPL-3.0-only, GPL-3.0-or-later, ISC, MIT and MPL-2.0. The release records the curator's declaration.
A player can inspect the named source commit and independently verify the downloaded binary's declared digest.
The release supplies one to four `artifacts`, with at most one artifact per pair of Linux or Windows
(`linux` or `win32`) and x64 or arm64. Each describes a standalone executable or a
[stored ZIP](../../../../docs/capabilities/launcher/game-builds.md) with a `payload` index.
The index is another published file with its own URL, optional mirrors, byte count and SHA-256.
Supply the executable or ZIP's exact byte
size as a positive safe integer. Publication, catalogue reads and handoff tickets preserve that value
even for builds larger than 4 GiB.

A curator with `launcher:withdraw` can POST to the release path with the `:withdraw` suffix. Publication and
withdrawal use the ordinary `launcher_distribution` exposure gate, native command authorization, structured
`Idempotency-Key`, receipt, event and session token. Release metadata is immutable after publication. The
withdrawal state retains the identity, so another publish cannot assign new bytes to it. The Kernel records
the download locations and the external host serves the bytes directly. Minecraft mods retain a 2 GiB
limit and Overlay panels a 16 KiB limit.

### Publish the same file at several locations

For an Overlay panel or a Minecraft mod, set `release.artifact.url` to the preferred public file
location. Add `release.artifact.mirrors` for one to four ordered alternative URLs. For a native game,
choose locations independently on each item of `release.artifacts`. Every URL for one artifact shares
its exact byte size and SHA-256 digest. A different build needs its own identity. The Kernel validates
all URLs and rejects duplicate locations, including the preferred URL repeated as a mirror.

The [artifact contract](../../../../packages/distribution/ARTIFACTS.md) describes the GitHub Release and
HTTPS forms. Each source URL is bounded to 2,048 characters. A native release can list up to 20 build
URLs and 20 index URLs across four platform targets. The proposal supports 128 KiB of JSON metadata.
Publication reserves a further 1 KiB for approval. These limits apply only to metadata. Order and
identity are immutable and replay preserves the submitted choices.
Exact and browse reads expose the same metadata. Handoff tickets bind just the platform build identity.
The client reviews actual origins before installing. Kernel makes no requests to the file hosts.
Signed workbench extensions retain their separate GitHub identity and signature protocol.

## Studio submissions and binding review

Run `bun run studio help` from `packages/launcher-core`. Set `REZICS_API_ORIGIN` to the trusted API
origin and `REZICS_TOKEN` for authenticated commands. Use a fresh UUID in `REZICS_COMMAND_KEY`
for each write. Keep the body and key for uncertain retries. These operations use the existing
`launcher_distribution` gate.

1. A Global curator with `launcher:publish` inspects the public game work or edition, verifies the studio
   and runs `member MEMBER_JSON`. The file contains `accountId`, `subjectId`, exact `publisher` and
   `role`. A `submitter` can propose builds, an `analyst` can review aggregates and a `producer` has both
   capabilities. Use `remove` to revoke the role, including when the Subject is no longer public.
2. Prepare a native `{ package, release }` with that exact publisher and Subject ID. For multi-file builds
   use [the game packer](../../../../packages/launcher-core/package.json) and include its output as a platform
   artifact. `inspect SUBMISSION_JSON` displays the exact card, build ID, provenance, targets, source locations,
   byte counts and checksums without submitting. `submit SUBMISSION_JSON` uses the member's own
   `launcher:submit` access. A submission reserves no name and makes no download public.
3. A different curator reviews the identical file and runs `approve SUBMISSION_JSON ACCOUNT_ID`.
   This supplies `submittedBy` to the normal publication endpoint. Approval rechecks the role,
   publisher, Subject visibility and current proposal digest in the publication transaction. Only
   the last proposal per account and package is eligible for seven days. `audit PACKAGE_ID RELEASE_ID [CURSOR]`
   lists private approval and binding decisions. Direct curated publications are marked separately.
4. Find an existing package with `find TITLE_PREFIX [CURSOR]` and inspect `review PACKAGE_ID RELEASE_ID`.
   To recover an unbound package or correct a mistake, a curator runs `bind BINDING_JSON` with
   `packageId`, a reviewed `releaseId`, the intended `subjectId` and `previousSubjectId` (null for unbound).
   The change applies to the whole package. A stale expected binding fails. Metadata and installed bytes
   remain immutable. Re-read the package and the old and new Subject lists before issuing a new handoff.

## Staged releases

An immutable native release can declare its original `channel` (`stable`, `preview` or `test`) and up to
2,048 characters of `changes`. An omitted original channel means stable. Curators can later recommend
the same exact build on several channels. Public metadata is visible to all catalogue readers.
Test and preview are voluntary update groups, unsuitable for confidential builds.

Read `bun run studio channel PACKAGE_ID test` or `GET /v1/launcher/packages/{packageId}/channels/test`.
A missing pointer returns 404. Before promotion inspect the exact build, note save and mod compatibility
and check the current revision. With the Global publication grant run `bun run studio change CHANNEL_JSON`
to POST to `/v1/launcher/studio/channels`. For example, after a good release at revision 1, stage 10%:

```json
{"packageId":"studio.game","channel":"test","action":"promote","expectedRevision":1,"releaseId":"build-27","rollout":10,"compatibilityNotes":"Back up saves. Update mods for map format 2."}
```

Start an unconfigured lane at revision 0. A percentage is an integer from 1 through 100. Clients compare
a stable installation bucket against that percentage within the chosen lane. A failed rollout can be
paused with `{"packageId":"studio.game","channel":"test","action":"pause","expectedRevision":2}`.
Use `rollback` at revision 3 to restore the previous live build and its notes. Increasing the percentage
for the same target and pausing both preserve that fallback. A retired current release reads as paused.
When a previous build is still public, use its `previousCompatibilityNotes` with `previousReleaseId`
for installations outside the rollout. The current compatibility notes apply only to the promoted build.
Each change appends one revision, and a stale edit fails. Lookup seeks one revision and at most two
exact releases. Rollback leaves the failed build available for inspection and never changes another
lane or removes a local installation. Withdraw a broken download separately.

## Build insights

Run `bun run studio insights FIRST_JSON SECOND_JSON` to compare two exact builds, or supply one file
for a single report. Each JSON file specifies `packageId`, `releaseId`, `platform`, `arch` and a UTC
`day` such as `2027-01-01`. The CLI reads `GET /v1/launcher/studio/insights`. A signed-in account
needs its own `launcher:submit` scope and an analyst or producer role on the current public Subject
with the exact publisher. Binding changes isolate prior Subject totals. A withdrawn build can still
be investigated. No player list or personal history is available to the studio.

The unit is a consenting account per UTC day, platform, architecture and build. `participants`
counts the accounts contributing any stage. Compare `downloaded`, `verified`, `first-launch` and
errors against `download` as separate daily counts. A returning player can launch without downloading
on the same day. These figures describe observed stages, not a conversion probability. Every cell
below five accounts, including zero, returns null. Reporting is voluntary and may be incomplete.

[Library](../../../../apps/library/packages.md#optional-game-diagnostics) reports opted-in observations.
Other first-party clients can send the same exact target plus `consent: true` and a nonempty `stages`
array to `POST /v1/launcher/studio/observations` with their own `launcher:observe` authorization or
`bun run studio observe CONSENTED_STAGES_JSON`. Use only a person's explicit selection and only
the actual build in that action. Extension reporting has its own independent `launcher:report` action.
Only an observing client can initiate the command. It has [no displayed target](../../../../docs/capabilities/catalogue/viewer-actions.md#actions-and-operations)
on an account page.
A store can report `wishlist` when a player chooses that exact build.
Never infer a build from a game's general wishlist totals. The other stages are `impression`,
`download`, `downloaded`, `verified`, `first-launch`, `retry`, `download-error`, `verification-error`,
`launch-error`, `update-error` and `recovered`. Only the current UTC day is accepted.

Retry markers are keyed digests scoped to one day, build and stage. A command inserts at most 13
markers and increments the corresponding counters once. Each accepted change reclaims up to 16
markers older than the previous UTC day. The report reads up to 13 stages across 32 counter shards
each. Marker derivation is independent of cursor and handoff key rotation.

## Publish a workbench extension

An author and a curator use the [registry CLI](../../../../packages/launcher-core/src/registry-cli.ts).
Run `bun run registry help` in `packages/launcher-core`. Use absolute paths for local files. Set
`REZICS_API_ORIGIN` to the trusted HTTPS API origin without a path. Private commands use a provisioned
bearer in `REZICS_TOKEN`. Give each command that changes server state a fresh UUID in
`REZICS_COMMAND_KEY`. Reuse the exact key and body if delivery is uncertain. Writes and the moderator
queue use the existing `launcher_distribution` gate. No new grants are implicit.

1. Follow [GitHub release preparation](../../../../docs/capabilities/launcher/github-releases.md). Use the SHA-256 of
   your reviewed local file and the exact stable asset URL. Create a small immutable package card, for example
   `{"id":"studio.guide","kind":"workbench-extension","title":"Guide","publisher":"Studio","summary":"In-game guide"}`.
   An optional `subjectId` follows normal public visibility rules.
2. Use `bun run registry keygen PRIVATE_KEY_FILE` once. Set `REZICS_SIGNING_KEY` to the protected PEM
   path. Keep the key private and backed up. Development keys belong in the primary checkout's
   `.temp/.vault/`. Run `bun run registry sign CARD_JSON ACCOUNT_ID ASSET_URL SHA256 SUBMISSION_JSON`.
   The command fetches the GitHub asset without credentials, validates the file and signs the release.
   Review the public key, account and permissions. Never give the curator a private key or bearer.
3. Run `bun run registry submit SUBMISSION_JSON` with `launcher:submit` on your own account.
   `POST /v1/launcher/submissions` verifies that the signing account matches the caller. Only the latest
   submission digest per author and package can be approved, for seven days. Submitting reserves no name.
   Give the curator the same submission JSON, which includes the public manifest bytes.
4. The curator runs `bun run registry inspect SUBMISSION_JSON`. Confirm the account and key through a
   trusted channel, review namespace ownership, read the scripts, check game targets and permissions
   and test the package separately. Use `bun run registry publish SUBMISSION_JSON` with the Global
   `launcher:publish` grant. Inspection and publication each re-fetch the exact GitHub repository,
   release and asset and compare IDs, bytes and signature. A transferred repository or replaced asset
   stops the command.
5. `POST /v1/launcher/packages/{packageId}/releases:publishExtension` accepts the identical submission.
   Kernel verifies the file, signature and current authenticated digest again. GitHub availability
   and repository ownership checks belong to the curator. Kernel makes no outbound requests.
   The first approval binds the extension namespace before the dot to the account, publisher name and key.
   Later versions also require the original repository name and numeric ID for that package.
   Withdrawal retains custody. Key replacement and namespace transfer have no automatic path.

The [shared contract](../../../../packages/launcher-contract/src/registry.ts) defines the JSON packet
`{ package, artifact, provenance, content }`. The artifact pins GitHub owner/repository, repository ID,
stable version tag, release ID, asset filename and ID, HTTPS URL, size and SHA-256. The tag is the
catalogue release ID. The UTF-8 manifest bytes use unpadded base64url. The release includes schema version,
sorted game targets, host-derived permissions and the manifest's required and optional dependency ranges.
Local dependency resolution remains independent of the catalogue. The exact-release `requires` array stays
empty. The signature covers the UTF-8 result of `extensionSigningPayload`, including the account, public key,
release identity, artifact and derived fields. Keys and signatures use raw Ed25519 bytes in unpadded
base64url. The authenticated submission digest also binds the package card. The publisher proof attests to
the signing account and key. Players still review the behavior and decide whether to install.

## Report and retire an extension

Use `bun run registry status PACKAGE_ID TAG` or `history PACKAGE_ID [CURSOR]` without credentials.
`GET /v1/launcher/packages/{packageId}/releases/{releaseId}/status` returns the immutable signed
release, `state` and a public `reason` for a revocation. `GET /v1/launcher/packages/{packageId}/history`
adds publication, withdrawal and revocation times for each version, newest publication first. Use these
audit reads for existing receipts. Fresh installs require an exact published release from ordinary reads.

- A signed-in player with `launcher:report` can run `report PACKAGE_ID TAG PRIVATE_REASON`.
  POST to the exact release's `/reports` collection with `{ reason }`. Use a single line of up to
  1,000 characters and omit credentials and local paths. One report per account and version returns
  `{ reportId }`. Reports can cover an already withdrawn release.
- With Global `launcher:moderate`, use `reports [CURSOR]` for `GET /v1/launcher/reports`. The private
  queue omits reporter identities. Inspect the release and its history before deciding.
- Use `withdraw PACKAGE_ID TAG` with `launcher:withdraw` to delist. For an unsafe release use
  `revoke PACKAGE_ID TAG PUBLIC_REASON` with the separate Global `launcher:revoke` grant.
  The exact release's `:revoke` method accepts `{ reason }`. It can also mark a withdrawn release
  unsafe, preserving its withdrawal time. The first revocation is final. The public reason must be
  suitable for players. Private reports never populate this field.
- Run `resolve REPORT_ID dismissed|withdrawn|revoked` with `launcher:moderate` to close an open case.
  `POST /v1/launcher/reports/{reportId}:resolve` accepts `{ decision }` and checks that any claimed
  withdrawal or revocation actually occurred.

Closing a report clears its private reason. Account erasure removes the account's reports and pending
submissions. The registry removes its link to a publisher account while retaining the public signing key
and reserved namespace for verification of published releases. A new account cannot claim that namespace.
Each submission also removes up to 16 expired submissions using the expiration index. Approval always
checks the seven-day deadline, even when there have been no new submissions.

Both retirement decisions remove that release from ordinary discovery. They leave installed files,
independent GitHub and file distribution, entitlement and commerce decisions under their existing owners.
Neither publication nor a successful report installs, removes or executes code.

## Web release handoff

`POST /v1/launcher/packages/{packageId}/releases/{releaseId}/handoff` accepts `{ subjectId, version }` from an
account with the `launcher:read` credential scope and a direct `gate:launcher_release_handoff` grant on the Global
Context. The group always requires its own account grant. Minting requires the currently visible Subject linked
to the package and the exact published native-game release and display version.

The response is `{ ticket }`. The ticket authenticates only the Subject, package, release, version and each
build's platform, architecture, size and SHA-256, including the size and digest of any file index,
for five minutes. REZICS Library sends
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

Extension submission and publication accept up to 360 KiB on the wire, including up to 256 KiB of
manifest bytes. The signing payload is bounded at 64 KiB. Approval consumes one pending digest and checks
one namespace in the publication transaction. History and the open report queue seek their own indexes
for at most 26 candidates. Resolving a report or revoking a release touches one exact release and at
most one associated report or package row. Revoking an already withdrawn version leaves the count unchanged.

Handoff minting checks the package, exact release and one public Subject after the shared direct-grant
admission. Resolution validates one proof of at most 4,096 characters and up to four build identities in
memory.
