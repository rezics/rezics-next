# Private Application Data

Players can keep selected settings, reading journals and release choices on more than one computer. Each
device decides which installation corresponds to a portable profile. See [Launcher cloud sync](../../../../docs/launcher/cloud-sync.md)
for the player journey and [the client](../../../../packages/client/README.md) for the installed API.

## Authority and ownership

This module owns small private records, revisions, cursors and storage limits. A product installs its own
namespace with [closed key and value validators](contract.ts), static routes and a trusted client policy.
The server selects the namespace. A payload, path parameter, OAuth client name or extension cannot create one.
The namespace participates in the database key, command identity and cursor signature. A separate product
must supply its own admission policy and typed contract before it can use the [store](store.ts).

[Atlas exploration](atlas.ts) installs the `atlas` namespace. Only the account's direct `rezics-website`
session with the same Global gate and respective read or write scope can use
`/v1/accounts/{accountId}/application-data/atlas/exploration`. GET returns the full
[journal](../../../../packages/document/src/atlas.ts) or null, its generation and revision, and write
advice. PUT replaces the journal against both counters and returns the new counters. A null replacement
clears this singleton namespace against the reviewed version under the same namespace lock. The new
generation invalidates old clients even when a new record later reaches the old revision. Launcher
tokens, Atlas editors and Realm roles have no access to someone else's progress. Neither namespace's
clear operation affects the other. See [World atlases](../../../../docs/atlas.md) for consent and recovery.

Launcher serves the authenticated owner under `/v1/accounts/{accountId}/application-data/launcher`. Every
operation requires a direct Global identity grant for `gate:application_data`, an active, nondelegated
`rezics-launcher` credential for that exact account, and the mounted own-account action. Reads need
`app_data:read`. Writes need `app_data:write`. The two scopes are independent. Read advice reports
`writable` for the current credential and never grants permission. Current authority is checked on replay.
All responses use private, no-store caching. Error responses omit stored values.

Account Preferences owns reading, notifications, shelf and editor choices independently. Application Data
does not transfer executable settings, local bindings, installation paths, credentials, extension grants,
logs, binaries, saves or play history. A player can intentionally include private free text in a journal.
Review notes before transfer. A Subject reference identifies a work and confers no access to its contents.

## Portable records

| Kind | ID | Value |
| --- | --- | --- |
| `settings` | `default` | Optional Overlay enabled state and shortcut, plus up to 100 distinct ordered extension favorites. A favorite is a hint only. |
| `sources` | `default` | Up to 32 distinct ordered shelf or collection references. Source results and access remain with Library. |
| `profile` | Portable profile UUID | A label, game kind, optional Subject, edition and patch. Each edition may have a separate UUID. |
| `collection` | Portable collection UUID | A title and up to 2,048 distinct profile UUIDs, or a closed dynamic Library filter. |
| `journal` | Portable profile UUID | Reading status, whole rating or null, up to 100 distinct named routes and optional private notes of up to 16,000 characters. |
| `mods` | Portable profile UUID | Game, loader, versions and an ordered list of up to 512 artifacts with exact digests, origin, selection and up to 64 dependencies per artifact. |

An artifact selection describes desired state for a local review. Missing dependencies can be represented.
Only the device can approve an installation, launch, change to a game file or activation of an extension.

## Read, edit and recover

1. GET `/{kind}/{id}` returns the key with `value`, `revision`, `generation` and `writable`. A missing
   record has revision zero and null value. A positive revision with null value is a deletion marker.
   A damaged stored value fails the read and cannot be replaced using a fabricated default.
2. PUT the same path with `{ generation, expectedRevision, value }` and a structured string
   `Idempotency-Key` containing a UUID. The complete reviewed replacement must match the requested record
   kind. Use null to delete. Each new accepted command advances that record by one, including a deletion
   of a previously empty key. Other records retain their revisions. A stale base returns 409.
3. A lost response leaves the outcome unknown. Retry the same body, target and UUID. A matching receipt
   acknowledges the original revision even after later edits or a full clear. A changed command using that
   UUID returns 422. Read current state before treating a receipt as a fresh copy. Receipts keep the input
   digest, normal principal metadata and counters. The event payload is empty. Neither copies the value.
4. GET the namespace with an optional `cursor` and `limit` of 1 through 50 (default 20). Apply each page's
   `items` before saving the returned cursor. Continue while `hasMore` is true. Keep the last cursor for
   subsequent incremental reads. Multiple changes to a key coalesce at its newest position. A key edited
   during paging can reappear at its later revision. An invalid or foreign cursor returns 400.
5. GET `/export` pages the same records and deletion markers. Use its own cursors. An intervening write
   returns 409 on continuation. Discard the partial export and begin again.
6. POST `/clear` with a fresh command UUID and `{ cursor }` from the end of the reviewed list or export.
   An incomplete review or an intervening write returns 409. Success removes this namespace's records
   and tombstones, releases its quota and advances its generation even when empty. An older cursor or
   queued write now conflicts, including a queued creation with revision zero. Refresh and review before
   uploading again. Cloud deletion leaves local data untouched.

## Transaction and cost

The account's route selects its partition. A serializable command takes the account share lock and orders
the namespace counter and quota update with the record, outbox and receipt. The [account tombstone barrier](../access/lifecycle-fence.sql)
deletes all its namespace rows and cascades to their records in the same transaction. A temporary account
fence preserves the data. Ordinary command attribution and request digests remain under Kernel retention.

A namespace admits 4,096 keys including tombstones, 8 MiB of live compact UTF-8 JSON and 192 KiB per
record. Larger inputs fail validation or the body limit. Exceeding storage capacity returns 413. A deletion
frees value bytes. Full clear releases key slots. A point operation seeks one namespace and one record.
Listing seeks by namespace and change number with at most one lookahead row. Read work is logarithmic
in stored keys plus the returned page. A full clear or erasure visits at most the namespace cap per
installed product. There is no per-device history table or unbounded append-only copy of values.

[Native scenarios](../../test/application-data/native.test.ts) cover authorization, concurrent writes,
independent editions, replay, cursor stability, quota and deletion. [Contract scenarios](../../test/application-data/contract.test.ts)
cover the portable shapes. [Client scenarios](../../../../packages/client/tests/application-data.test.ts)
cover transport, retry boundaries and malformed responses.
