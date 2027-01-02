# Private save snapshots

Launcher can store a reviewed [imported game save](../../../../docs/capabilities/launcher/saves.md#imported-local-games),
VN backup or single Minecraft world under the acting account. The
[Launcher transfer](../../../../docs/capabilities/launcher/cloud-sync.md) owns local selection, profile binding,
archive validation and restore. Kernel treats the archive as opaque bytes. Only portable profile and
world IDs belong in metadata. A Subject, local installation, filename or device path cannot select a
remote save. Clearing portable settings leaves the player's backups available.

## Access and retention

All requests use a nondelegated account bearer. Its acting account must match the path, hold the direct
`gate:private_files` grant on Global Context and pass the native own-account action. This group cannot
open platform-wide. Inventory and download require `private_file:read`. Upload, completion and deletion
require `private_file:write`. A write can return the selected snapshot's progress. Launcher requests
both permissions to review a change. Every response is private and uncached. Each chunk passes through
Kernel and no public object, sharing token or download URL exists.

Each archive contains 1 byte to 2 GiB. The default `save` policy enforces 128 snapshots and 8 GiB
per account across all profiles. An account override can observe, warn or enforce different limits.
The [storage policy](../content/files/README.md#measurement-and-policy) determines how many bytes of each
completed snapshot count toward the limit. A new upload reserves one slot and its full declared size.
After seven days from creation, maintenance reclaims unfinished active uploads. The player chooses which
completed saves to remove. Each reservation creates a new account-wide generation. A snapshot ID is a random lowercase UUID
within the account. Multiple children may point to a completed parent in the identical profile, game
family and world. A null parent starts an independent branch. Deleting a parent leaves the children and
their original parent references intact. Each snapshot stores its own complete bytes.

## Transfer

Use the [typed client](../../../../packages/client/src/private-files.ts) with a fresh account-bound session
and an abort signal. All paths below are relative to `/v1/accounts/{accountId}/private-files`. Every
mutation requires a structured `Idempotency-Key`. Repeating a wire command with its original key requires
the identical path and body. The helpers use fresh keys for independent attempts, with snapshot identity
and chunk position enforcing convergence after an unknown outcome.

| Client operation | Method and suffix | Effect |
| --- | --- | --- |
| `listPrivateFilePage` | GET collection with optional `before` | Read up to 128 snapshots in descending generation order. Pass `next` as the inclusive next generation until null. |
| `listPrivateFiles` | GET collection pages | Read all pages for cross-profile review. Filter locally by profile, kind and world. Refresh when the account inventory changes during review. |
| `beginPrivateFile` | POST collection | Reserve the immutable input below or return current progress for identical input. Persist the UUID for retries. |
| `uploadPrivateFileChunk` | PUT `/{snapshotId}/chunks/{index}` | Send canonical base64 and lowercase hex SHA-256 for exactly one 512 KiB chunk or the remaining tail. Only the next contiguous zero-based index or an identical retry is accepted. |
| `completePrivateFile` | POST `/{snapshotId}:complete` with `{}` | Make the fully verified snapshot readable. Repetition returns the same completed snapshot. |
| `downloadPrivateFileChunk` | GET `/{snapshotId}/chunks/{index}` | Read any completed chunk by index. Kernel and the helper both verify its SHA-256. |
| `deletePrivateFile` | POST `/{snapshotId}:retire` with `{}` | Move a complete or partial snapshot to Trash in one command. |

Begin accepts exactly `snapshotId`, `profileId`, `kind`, `worldId`, `parentId`, `savedAt`, `sourceDevice`, `nativeScope`, `gameVersion`, `bytes` and `sha256` (lowercase
hex of the entire archive). Profile and world IDs have 1 to 128 ASCII letters, digits, hyphens or
underscores. Both `vn-save` and `local-save` require a null world ID and have independent ancestry,
even under the same profile ID. A `minecraft-world` requires a world ID. Inventory and
successful begin and completion responses add `generation`, `createdAt`, `state` and `nextChunk`.
The client reports snapshot creation in UTC with milliseconds as `savedAt`. The server assigns
`createdAt` when it reserves the upload. Neither timestamp measures progress. `sourceDevice` is an
opaque 12-digit hexadecimal identifier scoped to the account and Library data directory.
A managed `local-save` has a `nativeScope` digest binding package, release and publisher save format.
Other backups set it to null. An upload and its parent must share this scope. Never send hostnames
or local paths. `gameVersion` is the build recorded by the client, or null when unknown.

Every inventory page reports account-wide totals. A fresh upload needs one available slot under
`quotaFiles` after counting `usedFiles` and `reservedFiles`. Null means no enforced slot limit.
The full inventory helper separates retained `trashFiles` and `trashBytes` from pending uploads
by subtracting active reservations across all pages. `usedBytes` equals the sum of all available completed
archive sizes across pages. `chargedBytes` is the portion that counts toward the quota, between zero
and `usedBytes`. `reservedBytes` includes pending transfers and retained snapshots in Trash. A new
upload fits the byte budget if `chargedBytes + reservedBytes + bytes` stays within `quotaBytes`.
Resuming the same upload needs no extra reservation. A null `quotaBytes` means there is no enforced
byte limit. A reduced limit may be lower than existing usage. Refresh if any total changes between pages.

Resume an `uploading` file at `nextChunk`. The final append verifies the full archive digest before
committing. Resume a download at the first missing local chunk and verify the assembled file against
the reviewed size and digest before importing. A retired snapshot disappears from inventory and all chunk reads immediately.
Its owner can restore it from account Trash for 30 days unless cleared earlier. A partial
transfer resumes at the same checkpoint with a fresh seven-day upload window after restoration. Clearing and expiry only close
self-service access. Cloud changes never affect local game files or restore history.

On 401 or 403 obtain fresh authorization for the same account before continuing. On 409 re-read the
inventory and review changed identity, ancestry or position. On 413 review the quota or size limits.
A 422 indicates integrity failure or conflicting wire key reuse. Preserve local data. Each append spends one `save_part` unit.
Other commands spend one ordinary write unit. After throttling (429), interruption or an uncertain response, refresh inventory
before resuming. The client rejects redirects and returns only status in private service errors.

## Storage and erasure

Access stores private metadata on the account's PostgreSQL home. A unique account generation
index serializes competing reservations. Inventory seeks at most 129 records on the routed account
prefix and reads one aggregate. Quota enforcement and usage projection share the metadata transaction.
The [private object store](../../docs/content.md#private-file-objects) holds the payload. Each append
checks the grant, position and digest before staging a part. The command checks again, locks one
snapshot, claims the object and advances a 32-byte SHA-256 checkpoint in the same transaction. All non-final
chunks end on compression block boundaries. A restart needs only the eight words and committed length.
The checkpoint format depends on the pinned SHA-256 implementation. Verify resumed digests against an
independent implementation when updating it.

Retirement registers the Trash item and removes a snapshot from active inventory in one transaction.
Both retention stages preserve the identity, metadata, checkpoint and all claimed objects. The storage ledger
reserves the slot and full declared size, even for a previously discounted save. A lower limit cannot
prevent retirement. Recovery rechecks the private file gate and current write authority and
restores the same snapshot. Only incomplete, active uploads older than seven days enter the expiration worker.
The first expiry page removes the transfer from inventory and releases its entire logical reservation
and slot in the same transaction. Remaining parts stay unreadable and count toward physical usage.
Each pass retires up to 64 parts, records their provider deletion obligations and saves the remaining
chunk count. A spent identity prevents delayed retries from reusing the ID. Command
receipts store a keyed request digest and a boolean acknowledgement. Events carry an empty payload.
Replaying begin or complete rechecks current authorization and reads live progress, so historical
receipts cannot return deleted metadata.

The account fence denies further access. The native erasure worker consumes the chunk, metadata and
identity inventories in that order in indexed pages of at most 100 keys. This includes partial uploads,
both retention stages, interrupted transfer cleanup and spent IDs. Each chunk deletion queues its own provider removal.
The [delivery proof](../content/video/erasure-proof.sql) waits for all outstanding objects, including
failed uploads. Shared History records the
owner for each command receipt and change event. Its account barrier and event dispatch requirements
apply independently to these acknowledgements.

[Kernel behavior tests](../../test/private-files/snapshots.test.ts) exercise the client through the
mounted router with native Access and PostgreSQL. [Client fixtures](../../../../packages/client/tests/private-files.test.ts)
cover response validation and private transport.
