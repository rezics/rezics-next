# Files and ownership

Use the [Drive workspace](../../../../../apps/web/src/drive/workspace.tsx) for private files,
project releases, transfers and storage. [Request types](../../../../../packages/operations/src/drive.ts),
[streaming client](../../../../../packages/client/src/drive.ts) and [Bun commands](../../../../../examples/assets/drive.ts)
share the same operations. Every write takes one quoted Idempotency-Key. Keep the same body and key across retries.
Receipts retain an opaque identity. A retry reads the current record under current authority.

## Ownership

| Record | Account or shared scope | When the record counts |
| --- | --- | --- |
| Post | Current author | One available post, even without attachments |
| Book | Current catalogue author | One available opening, including all chapter images |
| Knowledge | Current notebook owner | Claimed images of active documents |
| Avatar, Realm or Zone | Displayed account, Realm or Zone | Native claim |
| Game or visual novel artwork | The display Subject | Each native image selected in Global, once |
| Other Wiki artwork | Platform | Adoption into Global |
| Display video | The display Subject | One approved package for an exact Gallery occurrence |
| Music and ordinary video | Hosting account | Submitted or published music and ready video |
| Game, model or package | Current project owner | One root including every child file and retained version |
| Personal Drive | Current file owner | One file regardless of retained versions |
| Cloud save | Selected account | Verified snapshot |

A reservation, abandoned draft or unadopted cover contributes no owned work. The
[image lifecycle](../media-contract.md#storage-attribution) keeps unassigned object costs under staging.
Ownership is a storage responsibility. Catalogue attribution, a contribution and a publication
license convey no ability to retrieve private bytes. An account acting for a group uses the represented
account's inventory. The operator's contributions are separate.

Native mutations and their projections commit together. The projection compares the previous measured state
of a source to its replacement under lock. Each binding points to one resource. Moving a resource transfers
its totals between owners without reading each file. The owning account has one counter per category.
Platform and staging counters use 128 route stripes. The account inventory counts authored works even
when they have no files. Resource pages list the works with file usage. Contributor totals are visible
only to the contributor. An administrator sees usage across scopes. The platform scope uses the all-zero UUID.

## Measurement and policy

Read [storage responsibility and calculation](capacity.md) for Subject eligibility, shared limits,
approval, public sponsorship and versioned calculation rules. See the [release measurements](releases.md)
and [review and recovery workflow](repricing.md) before changing the payer on existing resources.

- Used bytes include every available version of a file. Reusing the same digest on that file reselects
  the available version. Separate files have independent ownership and retention.
- Reserved bytes and file slots cover outstanding uploads. Available capacity
  subtracts charged bytes and reservations. `usedBytes` preserves the original logical amount. Adding a version reserves its full size with no additional file slot.
  Image variants and generated playlists contribute to physical bytes only.
- Physical bytes reflect the objects tracked by retained content. Retired chunks can still be waiting for a
  provider delete. The private object table records that separate obligation. Daily UTC traffic records
  storage changes and admitted downloads. A video request records the full admitted object size.
  Use provider data for billing and actual network egress.
- `observe` measures, `warn` adds a warning at the limit and `enforce` rejects growth above the limit.
  Byte and file ceilings are independently nullable. Changing a mode preserves measurement history and existing
  data. Settlement, withdrawal and disposal remain possible after reducing a limit.
- Post, book, knowledge and avatar images start in observe mode and support warnings.
  Realm, Zone and platform usage is observational. Subject display allowances have their own
  limits. Music starts at 128 submissions, video at 512 GiB,
  saves at 8 GiB and 128 snapshots, personal files at 20 GiB, games at 100 GiB and models and packages at
  50 GiB each. These apply per account and category. A rule with null accountId is the default.
  An account rule replaces the entire default. Choose observe with null limits for unlimited storage.
  Request size, per-file format limits, upload rate and admission are independent controls.
- `usage` returns category totals, policies and contributions. `resources` pages one category and
  `traffic` reads one day. Use `quotaRule` to read the effective and inherited ceilings. Send `policy`
  with the same account and category, the two observed revisions as `expectedRevision` and
  `expectedDefaultRevision`, and `settings` containing mode, limitBytes and limitFiles. For one account,
  null settings restores inheritance. Review new values after a 409. An administrator can preview a
  limit with warn mode before switching to enforce.

## Operations and recovery

Use `POST /v1/drive/{operation}`. Obtain the signed-in account's current actions with `capabilities`.
[Grant each operation](../../access/gates/README.md#drive) to the intended audience. No deployment opens Drive.

1. Use `list`, `get` and `folder` for navigation. Set project on a root folder for a game, model or package.
   Prefix search and trash operate inside the selected workspace. A project has a separate workspace.
   Names are NFC with no edge whitespace, separators or control characters. Folder depth is bounded at 64.
   A folder accepts `sort` of `name` (default), `modified` or `size` and `direction` of `asc` (default)
   or `desc`. Size uses the current version. Search supports name order and trash supports deletion time
   through `modified`. Changing order starts a new cursor chain. IDs break ties in both directions.
   Each page has at most 24 results. Follow next even for an empty filtered page. Tokens expire in 15 minutes.
2. Use `begin` with a destination, size and full SHA-256. A replacement also supplies the current revision.
   A session expires after 24 hours. A file holds 1 byte through 128 GiB. Send sequential 1 MiB parts to
   `append`, except for the final remainder. Supply canonical base64 and the part SHA-256 for local bytes.
   To [copy a version](../../../../../packages/client/src/drive.ts), supply `sourceVersionId` with the upload
   ID and index. Each part requires both upload and read authority. The source must still be owned, ready,
   outside trash and match the reservation's byte count and digest. Kernel rechecks the source after provider
   I/O and claims a new object. The destination's ordinary quota and retention rules apply.
   Up to 32 simultaneous uploads can be staged per account. Use `uploads` and `status` after interruption.
   The incremental hash checkpoint and part claim commit together. `complete` requires the verified final
   part and rechecks the destination. Use `cancel` to retire unfinished work.
3. Use `edit` with the current revision for a rename or move within one project. Move children before
   moving a folder to another parent. Use `versions` and `removeVersion` for historical files. Move the active
   children out of a folder before trashing it. Use `restore` for an eligible node or the account Trash
   operation for a historical version.
4. `share` addresses one account and one immutable version, optionally expiring within 366 days.
   `publish` proposes a release with a label, license, credit, rights declaration and up to 32 approved
   dependency release IDs. For anonymous delivery use `publishAnonymous` and set anonymous to true.
   The SDK selects the route. A second account reviews the exact digest with `review`.
   Reviewers should inspect the file and verify rights and dependencies before approving it.
   Files are opaque bytes. A review is no guarantee that a file is safe to execute.
5. `links` pages sent, received, review and published queues. `resolve` returns an admitted link.
   `read` returns one authorized part. Guest clients use `public/resolve` and `public/read`
   with a reviewed guest release ID. Recheck the digest before committing the output. `revoke` stops
   an outgoing link. Removal of the issuing account's direct gate also closes delivery.
6. `transfer` freezes one settled personal file or project. Inspect its sender, file count and bytes.
   Use `decide` to accept or decline. Acceptance rechecks the receiving policy, moves the aggregate,
   invalidates previous links and advances both change feeds. A rejected quota check leaves the offer pending.
7. Save the sequence from `capabilities` before the initial walk. Process `changes` in sequence, call
   `get` for updates and discard removed entries. Persist the returned sequence after applying the page.
   Restart with a fresh walk on reset or stale cursor. The last 4,096 changes are retained per account.

### Withdrawal and restore

`trash` withdraws a node and `removeVersion` withdraws one historical version.
Each creates an independent account Trash ticket. The original owner can inspect the
item for 720 hours or until they clear it. Clearing or reaching the deadline ends
owner access. The private row, parts and provider objects stay intact. Staff can
return an episode to Trash under the shared recovery policy. Drive folder pages
filter by the same ticket and retain raw page boundaries. File downloads, sent links,
version history, prefix search, current file reads and delivery decisions enforce
native live state. Renewed delivery requires a fresh explicit share or release.

Restoration checks direct Drive grants, current ownership and project, revision,
destination, file name and quota. It consumes the exact ticket atomically with the
native change and feed update. Restore a parent first. Restoring an older version
preserves the current head. A duplicate digest already available on that file blocks
the restore. Withdrawal detaches physical storage from a transferable project and
releases active byte and file quotas. Original private custody stays with the
withdrawing account if ownership later changes. A recipient cannot inspect a previous
owner's withdrawn version. The old owner cannot restore it onto a transferred file.

### Provider cleanup

Private storage uses the configured [content provider](../work-config.ts) with opaque object keys.
The server records a temporary intent before writing any bytes. Only a successful claim can serve them.
An interrupted provider call leaves the intent to expire. The [worker](object-worker.ts) retires expired
uploads and abandoned writes in bounded passes. Only staging and discarded upload
scratch have due timestamps. Complete retained versions have no disposal deadline.
Each terminal account disposal page removes up to 64 links or parts. Provider failures keep the deletion obligation open. Account erasure waits for delivery
cleanup and scrubs remaining transfer, contributor and reviewer roles. Rerun the same maintenance page after
interruption. No public bucket or direct storage URL is needed.

## Agent workflow

Set REZICS_ORIGIN to the bare Kernel origin and REZICS_ACCESS_TOKEN to the selected account's token
in the process environment. Keep both under the host's control. The public command omits credentials.
Supply a unique stable key for a write, reusing it only for the identical request.

```sh
bun examples/assets/drive.ts call capabilities
bun examples/assets/drive.ts call usage
bun examples/assets/drive.ts call folder '{"name":"North","parentId":null,"project":"game"}' "$CREATE_KEY"
bun examples/assets/drive.ts upload North.pack "$PROJECT_ID" "$UPLOAD_KEY"
bun examples/assets/drive.ts resume North.pack "$UPLOAD_ID"
bun examples/assets/drive.ts call changes '{"since":"0"}'
bun examples/assets/drive.ts download "$FILE_ID" North-backup.pack
bun examples/assets/drive.ts public "$RELEASE_ID" North-release.pack
```

The download commands create a private sibling file, verify the entire stream and link it to the requested
destination without overwriting an existing path. Use `shared` for a recipient link or signed-in release.
Use `replace PATH FILE_ID KEY` to upload a revision.
