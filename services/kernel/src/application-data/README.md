# Private Application Data

Players can keep selected [Launcher records](../../../../docs/capabilities/launcher/cloud-sync.md) on more than one
computer. They can also save progress for an [enrolled browser game](../../../../docs/capabilities/launcher/player-services.md#games-that-request-saves).
The [installed client](../../../../packages/client/README.md) provides separate operations for each.

## Authority and ownership

This module owns small private records, revisions, cursors and storage limits. A product installs its own
namespace with closed key and value validators, static routes and a [trusted client policy](access.ts).
The server selects the namespace. A payload, path parameter, OAuth client name or extension cannot create one.
The namespace participates in the database key, command identity and cursor signature. A separate product
must supply its own admission policy and typed contract before it can use the [store](store.ts).

Every operation under `/v1/accounts/{accountId}/application-data` requires a direct Global identity grant
for `gate:application_data`, an active nondelegated credential for that exact account and the mounted
own-account action. Discovery checks the same product client and scope. Reads and writes have independent
scopes. Read advice reports `writable` for the current credential and never grants permission. Replay
checks current authority. All responses use private, no-store caching. Error responses omit stored values.

| Namespace | Path | Exact client | Read | Write |
| --- | --- | --- | --- | --- |
| `launcher` | `/launcher` | `rezics-library` | `app_data:read` | `app_data:write` |
| `atlas` | `/atlas/exploration` | `rezics-website` | `app_data:read` | `app_data:write` |
| `sync_*` | `/sync/{area}` | `rezics-website` | `app_data:read` | `app_data:write` |
| `game_saves` | `/game-saves/{gameKey}` | `rezics-website` | `game_save:read` | `game_save:write` |

## Selected Website data

[Sync across devices](../../../../docs/capabilities/accounts/device-sync.md) uses
[own-account operations](sync.ts) with a closed [area list](../../../../packages/operations/src/account-sync.ts).
The [store](sync-store.ts) maps each literal to a separate namespace by replacing hyphens
with underscores and adding the `sync_` prefix. No client-supplied namespace or owner
inside a document has authority. Each value is a private, nonempty JSON object carried
as a string. A feature decodes its own shape before local use. A received reference
does not authorize content access, creation or publication.

GET `/sync-heads` returns generation and decimal change sequence for each existing
Website category in one [bounded query](sync-heads.sql). An empty or cleared
namespace can still have a generation. Only the Website list participates in
this summary. The two extension areas use the per-area routes through the
[Website companion endpoint](../../../../apps/web/src/account-sync/companion.server.ts).

GET `/sync/{area}` reads up to 32 physical records in one read transaction. A continuation can
contain only pieces. Follow `hasMore` until false even on an empty page. Return
only complete entries and explicit deleted entries. The signed continuation and
generation are specific to the account and area. Both scopes are needed for
automatic sync. An inaccessible read must never stand for an empty account.

PUT accepts one UUID idempotency key, a generation and up to 16 distinct ID,
expected-revision and value changes. A null value removes one entry. The combined
document budget per batch is 1 MiB of UTF-8 before transport escaping. Each entry
uses one head and up to seven additional 128 KiB pieces encoded as base64. All
pieces, including retired tails, count against the namespace's key quota. Live
encoded values count toward the byte quota. Check the head revision and write
all changes in one transaction. A competing write rolls the batch back. A clear
requires a fully read, still-current cursor and advances the generation, so a
returning browser cannot silently restore a cleared set.

Deleting a document moves its original head and all pieces into one private Trash item.
Every replacement tombstone carries the same deletion ID, so even a matching revision
after a category reset cannot restore stale data. Clearing a category retains its complete
generation. Recovery checks quota, ownership and the original product permissions.
Field edits within a live document, such as switching off the Study grade log while
keeping cards and schedules, do not create a separate recoverable document.

### Private video positions

The Website uses `application_data.sync_read` and `application_data.sync_write`
with area `video-positions`. Use [videoPositionId and encodeVideoPosition](../../../../packages/operations/src/video-position.ts)
from `@rezics/operations/account-sync`. The entry key binds the authenticated
account, video Subject and timeline. A re-encode keeps the timeline. Moving to
a different edit requires a separate entry. The value holds a private title,
optional Realm, saved time and duration in integer milliseconds, and device
save time in Unix milliseconds. The position starts at zero and excludes the end.

Both directions validate the exact encoding and key. The title and device clock
help find a save. They grant no playback access and cannot settle competing edits.
Use the observed revision for a replacement or a null deletion. The active view
shows only the opaque key and revision after deletion. Trash holds the private position
until restoration. Clearing or expiring Trash leaves it in platform custody. The
account [erasure path](../access/lifecycle-fence.sql) covers the namespace. [Continue watching](../../../../docs/products/personal/progress.md#continue-watching-a-video)
describes the separate decisions to seek, save or clear.

## Gamebook progress

The [native Book reader](../../../../apps/web/src/narrata/README.md) uses an isolated `gamebook`
namespace at `/v1/accounts/{accountId}/gamebooks/{catalogueId}/saves/{releaseId}`. This is a Book
progress operation under `gate:reading_progress`. It requires the matching nondelegated Website
account with `progress_session:read` for GET or `progress_session:update` for PUT. The reader's
Website session separately checks chapter disclosure. A visit grants no Content access.

GET returns a [private window](../../../../packages/narrata/src/save.ts) at the saved cursor, or
at the supplied `step`. The opening is synthesized from the published entry and writes nothing.
A head records the total visits, cursor, language, up to 128 bookmarks and the 128 most recent
ending references. Older visits remain in history.
Pages contain up to eight visits. The newest surviving head for the catalogue identifies the last
edition. `GET /v1/accounts/{accountId}/gamebooks` returns eight summaries at a time, newest change
first, with a `before` continuation and namespace usage. The summaries omit names, text and choices.
The Website checks the current and exact editions separately before adding titles and links.

PUT appends a visit to the reviewed cursor, returns to an existing step, changes a marker, imports
a tab trial or moves this edition to Trash. The [store](gamebook.ts) checks the generation and head revision.
It commits the head and affected pages in one transaction. Import offsets all nonzero references,
including return frames and fork positions. The trial and the previous paths share the opening.
A quota failure rolls back the entire import. The UUID idempotency key covers the account, publication
and exact change. A retry can acknowledge a past revision, so the caller reads the current head
before continuing.

The head retains one character per step through the cursor to identify current ancestors. A new choice
extends that string and rewinding truncates it. The quota accounts for a full prefix through the last
saved visit, the largest possible cursor for this history and the longest supported language tag.
Returning to a saved branch in any reading language therefore works at full quota.
Switching to an abandoned branch reconstructs the
path from stored parent numbers. `GET …/saves/{releaseId}/hints` checks the generation and revision,
then [filters indexed candidate pages](gamebook-choice-hints.sql) by that active path. A lookup accepts
up to 24 option keys, optionally scoped to the exact occurrence. It never returns visit details.

[Moving an edition to Trash](gamebook-trash.sql) takes `change.kind = "trash"`. It retains
the head and all visit pages together, releases their active quota and advances the namespace
generation. Other editions keep their original generation. A stale device cannot recreate the
save with an old write. The owner can still move private progress to Trash after losing access
to the source Book. Restore refuses to replace a new save and issues a fresh edition generation.

## Atlas exploration

The [Atlas journal](atlas.ts) stores a single private [exploration record](../../../../packages/document/src/atlas.ts).
A read returns the journal or null, its generation and revision, and current write advice. A write replaces
the journal against both counters. A null replacement clears the singleton namespace under the same lock.
The new generation invalidates old clients even if a later record reaches the previous revision. Launcher
credentials, Atlas editors and Realm roles cannot grant access to a player's journal. Clearing a namespace
preserves the others. See [World atlases](../../../../docs/capabilities/places/atlas.md) for consent and recovery.

## Browser game saves

The trusted Website resolves the registered game identity and exact HTTPS origin to a lowercase UUID.
It checks the live player session and connection consent before relaying a game request. The game never
receives an account credential. A signed-in owner can also inspect the selected game's saves or move them to Trash
directly. Kernel validates the key's shape and enforces account access. The Website owns the registry,
origin check and per-connection decision. There is no game listing, namespace export or bulk clear route.

GET returns `{ generation, revision, value, writable }`. The [value](game-saves.ts) is
`{ slots: [{ name, data }] }`. Each of 1–16 distinct, case-sensitive names matches
`^[a-zA-Z0-9_-]{1,48}$`. Data is opaque canonical RFC 4648 base64 with required padding and zero pad
bits. Empty data is valid. The decoded total across slots may reach 96 KiB. Kernel checks lengths and
padding in one bounded pass without decoding the contents. A missing record has revision zero and
null value. A deletion has a positive revision and null value.

PUT replaces all slots atomically with `{ generation, expectedRevision, value }` and a structured string
`Idempotency-Key` containing a UUID. Use null to move that game’s saves to Trash. Success returns only
`{ generation, revision }`. A stale generation or revision returns 409. Keep the local attempt and read
again before resolving the conflict. After uncertain delivery, retry the same game, input and UUID.
Reusing that UUID for another game or input returns 422. A successful replay acknowledges the original
write even after deletion. The receipt contains counters and the event payload is empty.

## Launcher records

Each device decides which installation corresponds to a [portable profile](contract.ts).

Account Preferences owns reading, notifications, shelf, editor and sidebar choices independently. The Launcher namespace
does not transfer executable settings, local bindings, installation paths, credentials, extension grants,
logs, binaries, saves or play history. A player can intentionally include private free text in a journal.
Review notes before transfer. A Subject reference identifies a work and confers no access to its contents.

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

### Read, edit and recover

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
   The Library outbox persists the later of its local backoff and a valid `Retry-After` deadline.
   Reopening the queue or asking to send early spends no further attempt. A conflict still requires review.
4. GET the namespace with an optional `cursor` and `limit` of 1 through 50 (default 20). Apply each page's
   `items` before saving the returned cursor. Continue while `hasMore` is true. Keep the last cursor for
   subsequent incremental reads. Multiple changes to a key coalesce at its newest position. A key edited
   during paging can reappear at its later revision. An invalid or foreign cursor returns 400.
5. GET `/export` pages the same records and deletion markers. Use its own cursors. An intervening write
   returns 409 on continuation. Discard the partial export and begin again.
6. POST `/clear` with a fresh command UUID and `{ cursor }` from the end of the reviewed list or export.
   An incomplete review or an intervening write returns 409. Success moves any existing records
   and tombstones into one Trash item and releases their active quota. Even an empty clear
   advances the generation. An older cursor or
   queued write now conflicts, including a queued creation with revision zero. Refresh and review before
   uploading again. Cloud deletion leaves local data untouched.

## Trash and recovery

The [shared recovery API](trash.ts) checks the direct owner, product gate and action.
Native client restrictions apply. A named Launcher device cannot request `account:update`.
The signed-in owner can restore a Launcher snapshot through Website Trash with
`account:update` and `app_data:write`. The Website preview needs `app_data:read` and
shows only “Launcher”. Only a Launcher client can read its keys, metadata and values. A null write keeps a revision tombstone in the live
namespace. Its previous value moves to a private, immutable snapshot. Multi-piece sync entries
share one ticket, so restore checks every current tombstone before writing any piece. A
replacement save, changed revision or exhausted quota returns a conflict without an overwrite.
A full area can be restored only into an empty area. Re-read after restoration to obtain the
new generation, revisions and cursor.

Only active rows participate in read, list, export, hint and quota queries. Expiry after
30 days and earlier manual clearing end self-service recovery. Neither path removes retained
rows. Terminal account erasure separately drains retained records in bounded pages.

## Transaction and cost

The account's route selects its partition. A serializable command takes the account share lock and orders
the namespace counter and quota update with the record, outbox and receipt. The [account tombstone barrier](../access/lifecycle-fence.sql)
deletes all its namespace rows and cascades to their active records in the same transaction. A temporary account
fence preserves the data. Ordinary command attribution and request digests remain under Kernel retention.

Each namespace has an independent quota of 4,096 keys including tombstones, 8 MiB of live compact UTF-8
JSON and 192 KiB per record. The byte limits include the [Gamebook head reservation](#gamebook-progress).
Larger inputs fail validation or the body limit. Exceeding storage capacity
returns 413. A deletion frees value bytes. Launcher clear releases its key slots and leaves game saves
intact. A point operation seeks one namespace and one record. Listing seeks by namespace and change
number with at most one lookahead row. Read work is logarithmic
in stored keys plus the returned page. A full clear or area restore visits at most the active namespace cap per
installed product. A sync entry restore checks at most eight retained pieces.

[Native scenarios](../../test/application-data/native.test.ts) cover authorization, concurrent writes,
independent editions, replay, cursor stability, quota and deletion. [Contract scenarios](../../test/application-data/contract.test.ts)
cover the portable shapes. [Client scenarios](../../../../packages/client/tests/application-data.test.ts)
cover transport, retry boundaries and malformed responses.

The Gamebook counts below cover product statements after [admission](routes.ts). Reads check the
account and read grant before loading progress. A separate grant determines write advice. Commands
also incur authorization, receipt and event work. The Website reads the saved page after an
accepted move, including after replaying a receipt.

### List interactive editions

- **Touches** include namespace counters and the reader's [heads in change order](gamebook-list.sql).
- **Bound** is two statements. Read eight summaries and one lookahead head. A continuation starts
  strictly below the last returned change. Summaries omit visits, option IDs and names.
- **Growth check** compares the first and second windows while adding pages to this edition,
  to another edition and to other accounts. Pages must not displace the requested heads.

### Resume an edition or read an earlier visit

- **Touches** include the head, at most one page of eight visits and the [latest edition](gamebook-latest.sql)
  of this catalogue. Each [point read](store.ts) also seeks the namespace generation.
- **Bound** is three statements at the opening and five elsewhere. A step past the end stops
  after reading the head. No outline or other page is needed to resolve a visit.
- **Growth check** compares an empty slot, a deep page and a missing catalogue. Adding pages
  to a sibling edition must not cause a scan through its story.

### Look up confirmed Atlas choices

- **Touches** include the current head and [option matches](gamebook-choice-hints.sql) in this edition.
  A placement-specific key must match both the option and the chapter on the current path.
- **Bound** is two statements for an empty route or stale revision and three for a live route.
  Request at most 24 keys. The head holds at most 32,768 ancestry flags. Only candidate pages
  need individual option checks. No visit or chapter body leaves Kernel through this operation.
- **Growth check** separates a missing option, one seen only by other readers or in another
  edition, a rare occurrence and a repeated choice. Compare rows and buffers as each history grows.

### Change or recover private progress

- **Touches** include the locked namespace, head and any appended pages. Rewinding to an
  ancestor truncates the active path. Switching to an abandoned visit can read its
  [parent numbers](gamebook-ancestors.sql). [Trash](gamebook-trash.sql) releases only this edition’s active quota.
- **Bound** is six product statements per changed record, including the generation read, point
  read, account lock, namespace lock, revision recheck and write. A marker or revisit changes
  one head. A move also changes one page. Importing 128 visits can touch 17 pages across an
  unaligned boundary. Restoring another branch adds at most one ancestry query. Moving a save to Trash takes
  six statements and retains at most the namespace's 4,096 records, including the head.
- **Growth check** compares short and deep returns, trashing a small sibling and trashing the
  growing history. The [transaction scenarios](../../test/application-data/native.test.ts)
  cover denied writes, interleaving, quota rollback, replay and stale writes after deletion.
