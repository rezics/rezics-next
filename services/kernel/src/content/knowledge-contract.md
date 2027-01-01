# Private memos, research tables and notebook documents

Check [publication preview](knowledge-publication-preview.ts) against the selected revisions. A [private
copy](knowledge-transfer.ts) and a [restored document](knowledge-restore.ts) have different identity and
ownership rules.

## Named research tables

At `/v1/accounts/{accountId}/knowledge/tables`, [Content](tables/routes.ts) keeps one
current snapshot per table. [Personal account checks](knowledge-personal.ts) require
the active direct owner, matching authentication epoch and open erasure fences.
Reads use `account:read` and writes use `account:update`. All responses are private,
no-store. There are no collaborators, public reads or notebook placements.

| Operation | Request and result |
| --- | --- |
| GET collection | `limit` defaults to 20 and tops out at 50. Pass the returned `next` as `cursor` for another page. |
| GET `/{tableId}` | Read the summary and `table`. To export, write this table with the [shared file writer](../../../../packages/definitions/src/research-table.ts). Choose separately whether to include notebook locators. |
| POST collection | Send `name` and `table` to create an independent copy. |
| PUT `/{tableId}` | Send `expectedVersionId` and the complete replacement `table`. |
| POST `/{tableId}:rename` | Send `expectedVersionId` and `name`. Names can repeat and must be trimmed, single-line text of 1–80 UTF-16 units without control characters. |
| POST `/{tableId}:trash` | Move the table to account Trash with `expectedVersionId`. Restoring assigns a new version. Local files and device copies remain. |

All four [commands](tables/commands.ts) require a fresh idempotency key per decision.
Retry an uncertain request with the same key and exact input. A receipt identifies only
the table and resulting version. It can confirm an earlier operation after another change,
including deletion. A new write checks the owner and locked version. On 412 keep the
working table, read the current version and decide which to keep or save a separate copy.
A hold blocks changes, trash and restore. Only terminal [account erasure](erasure-contract.md) drains unheld tables.

Each [summary](tables/list.sql) contains `tableId`, `versionId`, `name`, `rowCount`,
`createdAt` and `savedAt`. The owner index seeks by descending creation time and ID.
One page reads its limit plus one summary, without table bodies or a count of the library.
The cursor binds the reader, client, scopes, authentication and partition epochs and page size.
Edits leave the ordering key intact. Restart for newer creations or a stale cursor.

One explicit open, create or revision processes one [v1 table](../../../../docs/capabilities/knowledge/research-table.md#file-and-work-limits)
of at most 3 MiB and 200 ordered records. The shape and cross-field checks match file import.
An answer must fit its defined field, and a saved view cannot filter a missing property.
References are inert coordinates. Resolving one requires a separate authorized read.
Storage grows with current table bytes. Revisions replace the snapshot without retaining
a separate body history. A public URL, search result or change event carries no table details.

## Private memo operations

An interrupted private create can send the same input and key to the create endpoint
with `receiptOnly=true`. Check current owner access and the original receipt digest.
A matching receipt returns the original identifiers. An absent receipt returns 404
without running a new write. Absence does not rule out an in-flight command.

[Memo routes](memos/routes.ts) live at `/v1/accounts/{accountId}/knowledge/memos`. Only the current
personal account can use them. Read admission requires `account:read` and writes require `account:update`.
Check the active account, authentication epoch and erasure fences. A notebook role, delegated actor or
organization cannot open a memo. Responses use private, no-store caching and the account partition session.

| Operation | Input and result |
| --- | --- |
| POST collection | Save one nonblank text-profile snapshot, up to 2 MiB of canonical bytes. The owner route receives a memo, version and first revision. |
| GET collection | Page through active memos by capture time or request `state=trashed` for restorable memos by deletion time. |
| POST collection:search | Read an active page by capture range, pin, tag, tasks, selected Subject link and literal text, or request a label page, day counts or one direction of private references. Keep private criteria in the JSON body. |
| GET entry | Read the active head or an exact `revisionId` with its digest, current memo version and currently readable link slots. |
| GET entry/history | Page through immutable save summaries by save time. |
| PUT entry | Send `expectedVersionId` with body, Subject link, pinned or tags in any combination, or with a single private memo relation. Preserve omitted fields. |
| POST entry:trash or entry:restore | Send `expectedVersionId`. Change the version while keeping the same revision. |

[Commands](memos/commands.ts) lock the owner and, for an existing memo, its current head before replay.
Every write needs an idempotency key. Retry the same key and payload after an uncertain response. A keyed
request digest protects short thoughts. The receipt carries only memo, revision and version IDs. Each new
write emits one owner-associated change with an empty payload. Read the memo again to obtain current data.
A fresh edit locks and compares the current version. On 412, keep the draft and reload before choosing a new
basis. A trash and restore cycle invalidates a pending edit even when the text has stayed the same.

Only creation accepts `originalCapturedAt`. Send it for a reviewed private import as a valid UTC instant
with milliseconds (`YYYY-MM-DDTHH:mm:ss.sssZ`, year 0001 or later). Omit it for ordinary capture.
[Creation](memos/create.sql) rejects a future instant against the authoritative command time. The date
participates in the request digest. A retry keeps the same date and key. The receipt contains no date.

Active and trashed summaries and current and exact reads return the nullable original date alongside
`createdAt`, the time this account created the copy. The original is the owner's claim. It confers no
authority and never changes `savedAt`, revision order, deletion deadlines or erasure. A later edit,
link, label change or restore keeps the same capture instant.

Each revision stores up to 16 distinct original Subject IDs in order. Add with `{add: subjectId}` or remove
by zero-based position with `{remove: index}`. [Disclosure](memos/authority.ts) checks both the original
and the currently released terminal. A missing, hidden or changed mapping yields a null slot on read.
Removing that slot or editing the text requires no access to the target. Link changes append a revision with
the previous canonical bytes when the body is omitted. Subject pages and indexes carry no reverse reference to these memos.

[List and history pages](memos/reads.ts) use descending timestamp and routed ID pairs. They select 20 summaries by default,
up to 50 plus one lookahead, using the owner or revision index. Each summary includes at most 160 Unicode
code points of excerpt. Pages omit bodies, links, collection totals and Subject lookups. Bind the cursor to the account,
client, authentication epoch, scopes, operation, state or memo, page size and partition epoch. Resume after
the last returned tuple with full database precision. Each page reflects current state. Refresh from the
start to see new captures. Expiration or partition changes require a restart.

A detail read selects one body and at most 32 distinct Subject endpoints. After preparing their permissions,
recheck the active version and both endpoints in one owner snapshot. A revision operation reads at most
one prior body and writes one complete revision. Storage grows with all saved bytes, including link edits.
[Lifecycle](erasure-contract.md) drains the revisions in bounded steps. The
[native cases](../../test/content/knowledge-memo.test.ts) exercise retries, time ties, withdrawn targets
and restore conflicts.

### Follow private memo references

To link a saved correction to a survey, send the correction's current `expectedVersionId` and
`relation: { add: targetMemoId, expectedTargetVersionId }`. To remove that one link send the
source version and `relation: { remove: relationId }`. A relation occupies the whole change.
Adding [locks both heads](memos/commands.ts) in ID order within one owner and route. Replay
the authorized receipt before checking a fresh addition against both active versions. A
changed version requires another review (412). A missing endpoint or absent removal gives 404.
A self-link or [duplicate pair](memos/add-relation.sql) gives 400. A successful change advances
the source version and keeps its body revision. A new addition after removal has its own ID,
so an old [removal](memos/remove-relation.sql) cannot remove the replacement.

Use `relations: { memoId, direction }` in the search body with only optional `cursor` and `limit`.
`outgoing` lists targets. `incoming` lists sources. The result has empty top-level `items`,
`examined`, `next` and `relations: { versionId, items: [{ relationId, memo }] }`. The active
focal version and current peer summaries come from one authorized snapshot. The cursor binds
the private reader, operation, focal memo, direction, limit and partition epoch.

Each [direction](memos/relation-page.sql) seeks by relation time and ID descending, takes 20
raw rows by default (maximum 50) plus one lookahead, and reads at most one summary per row.
An unavailable target leaves its removable relation ID with `memo: null`. A missing source is
omitted. Twenty trashed sources can fill the first page. Continue with `next` even on an empty
page. Only null ends the walk. Restart to pick up additions and restorations above the cursor.
Incoming references and endpoint visibility can change without advancing the focal version.

For a known pair, send only `reference: { sourceMemoId, targetMemoId }` to `knowledge_memo.search`.
The response reports one examined pair, empty `items`, null `next` and `reference` with both IDs,
`sourceVersionId`, `targetVersionId` and `relationId`. A null relation means two active, owned
memos have no link in that direction. Missing permission, trash or purge withholds the observation.
The [point read](memos/reference.sql) checks two exact owner keys and the unique directed pair
in one snapshot. No excerpt, body, relation page or writing history is needed.
[Removal and lost access](../../test/content/knowledge-memo.test.ts)

### Reopen a saved memo view

[Saved views](memos/views.ts) belong to the same direct personal account as private memos.
GET `/v1/accounts/{accountId}/knowledge/memo-views` reads a single ordered set. Before the first
save it returns `{versionId: null, views: []}`. PUT sends `{expectedVersionId, views}` with an
idempotency key. Only the first writer can use a null basis. Removing the last view keeps a new
version so an older device cannot recreate the set. Retry an uncertain write with its original
key and payload. On 412 reload the set before choosing whether to replace it.

Each of at most 24 views has a distinct UUID, a name of 1–64 characters and nonempty `filters`.
Names use the same normalization and case-insensitive comparison as labels. Keep only literal
`q`, exact `tag`, optional distinct `alsoTag` with `tag`, `order`, `pinned`, `tasks` and absolute
UTC `from` and `until` instants. Opening a view starts a fresh active search. Apply `alsoTag` to
admitted summaries in the reader. No search cursor, results or link proof travels with a view.

The receipt carries only the new version ID. The owner-associated event has an empty payload.
[Account erasure](knowledge-account-erasure.ts) deletes the set in one keyed operation.

### Organize and find a private memo

Create and revise accept `pinned` and `tags`. The default is unpinned with no tags. A supplied array replaces
the tags, including an empty array to clear them. Accept up to 12 distinct labels of 1–48 Unicode code points.
[Normalize](memos/organization.ts) with NFKC and collapse whitespace. Keep the author's case for display and
lowercase the key for comparison. A pin or label change advances the same version used by text, link and
lifecycle changes. It leaves the writing revision, save time and capture time intact. Active and trash summaries
and all detail reads carry the current organization. The history list describes writing revisions only.

When saving text, the [writer](memos/commands.ts) counts canonical `taskItem` nodes in the accepted
snapshot once. Each node counts independently, including an unchecked child of a checked parent.
An absent check is open. Plain text markers, code and attributes never introduce tasks. The head
stores two integers in the same write as the revision. Other changes keep them. Active, recoverable
Trash and search summaries include `checklist: {total, open}` only when total is positive.
These are facts about one saved body. Callers cannot write the counters or request them from history.

`knowledge_memo.search` is a read-only POST under ordinary account read authority. It uses the
shared search admission queue and the original job deadline. It carries no write budget or command key. The [agent](../../../../packages/client/src/agent/knowledge-memos.ts)
uses the same private operation. For a page select any combination of the following fields.

| Field | Meaning |
| --- | --- |
| `from`, `until` | Inclusive start and exclusive end of capture time. Send UTC instants with milliseconds. Convert each local calendar boundary independently. |
| `order` | `newest` by default or `oldest`, ordering both capture time and memo ID in the requested direction. |
| `pinned` | True selects pinned work. False selects unpinned work. Omit for both. |
| `tag` | One exact normalized label. |
| `topic` | An admitted original Subject link selected from the current detail, described below. |
| `tasks` | `open` for at least one unchecked item, `done` for a nonempty checklist with none open, `any` for either. Omit for no checklist restriction. |
| `q` | A literal substring of 1–128 code points in the current plain text. Both sides use Unicode lowercase and collapsed whitespace. Punctuation is literal. |
| `limit`, `cursor` | Same page limits as the ordinary list. Resume with the same filters, order, account, client and page size. |

To find active memos linked to one original Subject, choose a visible slot on a current
`knowledge_memo.read`. With links present the response includes `subjectSearch` aligned with
`subjectIds`, at most 16 entries. A hidden slot has null in both arrays. A visible slot adds
`{ terminalId, proof }` so a client can check the current preview destination. Exact revision
reads omit these choices. Send `topic: { memoId, versionId, slot, proof }` with the zero-based
slot on every search page. The proof uses the [cursor](../tokens/cursor.ts) lifetime of 15 minutes
and binds owner, client, requester, authentication epoch, scopes, partition epoch, source version,
slot, original ID, terminal ID and released mapping epoch. A continuation binds the same proof.

For each such request [read the slot](memos/topic.sql) under owner authority, prepare
[disclosure](memos/authority.ts) and recheck the active source, version, slot, mapping and
both permissions in the snapshot selecting the results. A changed or unavailable link, stale
source or expired proof returns 404 without results or progress. Reopen the source and select
again. Match the original ID in the current revision of each bounded candidate, even when
multiple originals resolve to one terminal. Title changes alone do not affect membership.
This adds no write work, public lookup or account-wide index.

To find a label send only `tagLookup` with `prefix` (empty for all, otherwise normalized like a tag)
and optionally `after`, a label with that prefix. [Tag pages](memos/tag-page.sql) return
`tagPage.labels` in C order by lowercase key, one spelling per key from the latest active capture
(memo ID descending breaks ties). When `tagPage.more` is true pass the last spelling as `after` in the
next private body. This is a strict lower bound, independent of whether that spelling still exists.
Restart to include changes before it. The page has no summaries, examined memos or cursor.
A tag last used on capture 21 can already be absent from the initial timeline. Even a million uses
of a preceding label cost one step. Seek the existing active tag index up to nine times per snapshot,
with at most nine keyed heads for eight labels and lookahead. No count, text read or new write work.
Browsing all D distinct labels still takes ceil(D/8) nonempty pages. Narrow by prefix first.

For a calendar send only `dayBounds`, 2–32 strictly increasing UTC instants with milliseconds,
at most 48 hours apart and spanning at most 32 days. Supply each local midnight independently and
omit duplicate boundaries for skipped dates. [Day counts](memos/day-counts.sql) returns one count per
consecutive half-open interval in order as `dayCounts`. Values 0–20 are exact and 21 means at least 21.
No summary page is traversed (`items: []`, `examined: 0`, `next: null`). A day with 21 or more captures can
hide every earlier day from the first page. One authorized snapshot instead seeks the active account
capture index up to 31 times, taking at most 651 keys without reading text or revisions. No new write
cost. Later day pages may reflect changes since this read.

The [reader](memos/search.ts) selects candidates in one repeatable-read snapshot after preparing authority. The first
candidate statement seeks the account's tag, checklist, pin or active capture index, in that priority, within the requested date range. All
use `captured_at`, the stored `COALESCE(original_captured_at, created_at)` on the head, copied to each
active tag on creation, retagging or restore. This puts a newly imported October memo in the October range
even when millions of later captures precede it. Active lists and searches use the same key for ordering
and continuation. A head with tasks occupies two additional partial indexes, one for all checklists
and one grouped by open or done. A text query, a selected Subject or a combination of at least two of tag, checklist and
pin examines up to 128 keys
and one lookahead. A direct range takes the requested limit and one lookahead. Size probes use the keyed active
head. Admit a contiguous prefix with at most 4 MiB of normalized text for comparison. The [second statement](memos/search-page.sql)
checks active ownership, pin and checklist state, compares text literally in PostgreSQL and joins only current summaries.
It returns at most the requested page plus one match. Candidate probes fetch no canonical bodies, Subject details or revision history.

`examined` counts the keys consumed by this page. A further match resumes just before that match.
Otherwise resume after the last admitted key when more keys remain. An empty page with `next` still has
coverage left. Keep the query on the client and request another window explicitly. Only a null continuation
proves exhaustion for this walk over unchanged data. The cursor authenticates the exact query and range
without carrying either the query text or the tag. Refresh after changes to pick up earlier matches.
Sparse text or links can require a linear number of candidate checks across repeated requests. A deadline failure
never establishes absence.

A body save replaces one folded text value on the head. Each tag change replaces up to 12 keyed active
memberships in the command transaction. Trash removes those keys and restore rebuilds them from retained
display labels. Both the native and shared Trash lists use the same owner deadline and clear marker.
Only [account erasure](erasure-contract.md#memo-purge) drains retained memos. Nothing is sent to Search.

## Native Knowledge publication

### Publication preview and confirmation

`GET /v1/accounts/{accountId}/knowledge/notebooks/{notebookId}/documents/{documentId}/publication-preview` uses
current owner authority with `account:update`. The request names the selected revision, observed head and observed
public pointer. The owner receives the prospective shared public projection and a digest in a private response.
The digest binds the source identity, lifecycle generation and current projection policy. Previewing never writes
a public selection, an outbox event or a media retention marker.

Positive `publication:select` requires the preview digest. Replay checks the exact native receipt under the current
owner fence before re-projecting. Fresh selection runs the same preview checks and compares the locked head, pointer
and lifecycle generation. Withdrawal uses its existing pointer and head preconditions.

- Touches: the exact owner, notebook path, saved revision, public associations, one-hop references and admitted images.
- Bound: at most 65 source Subjects, 64 reference entries and 32 managed images per projection. The command adds one
  exact receipt lookup and rechecks policy once per attempt. No private tree or outgoing target references are loaded.
- Growth check: the mounted preview, public reading and Media cases use the same fixed source neighborhood. Preview
  additionally verifies zero changes to publication rows, selection, receipt and outbox, and exact media retention.

`knowledgeRoutes` mounts native account-home notebooks, private documents and immutable canonical revisions.
Writes use `account:update`, native receipts and structure/head/publication CAS; owner reads use `account:read`.
Public reads select the current publication, check anonymous Subject authority and recheck the pointer/digest.
They omit notebook/account identity and depend on current Content selection, including while Search is paused.
Knowledge permits 32 primary placements per ancestor chain and 64 revision Subject references plus the notebook
Subject. Notebook size is uncapped; canonical bytes use the existing 2 MiB validator.

### Current outline pages

The [owner and collaborator reader](knowledge-reads.ts) checks the selected parent and its ancestors once in
the authorized notebook snapshot. A nested page uses one [recursive query](knowledge-placement-ancestors.sql)
for at most 32 placements. A root page needs none. Each candidate must link to that parent, fit within 31
ancestors, have a distinct placement and pass its own deletion and purge checks.

The [sibling read](knowledge-store.ts) returns up to 128 candidates and one lookahead in position and placement
order. Each row carries one lifecycle flag. A Subject filter adds at most one batch of current-head matches.
Hidden rows consume the same scan budget. An extra eligible child resumes the page after the last returned
placement. Exhausting the scan with more candidates resumes after the last examined placement, even on an
empty page. These bounds describe returned rows and ancestry queries. Physical join work depends on the plan.
The [lifecycle case](../../test/content/knowledge-lifecycle.test.ts) covers the parent query count across a cursor.

### Private document backlinks

[Backlinks](knowledge-backlinks.ts) uses the existing account read on
`GET /v1/accounts/{accountId}/knowledge/notebooks/{notebookId}/documents/{documentId}/backlinks`.
Require exactly one selector. With `revisionId`, match saved revision references by document, revision,
digest and valid optional target block. Include verified copy provenance. With `scope=live`, match only
`document` references by document ID. The [target lookup](knowledge-backlink-target.sql) returns the
current saved revision and digest for comparison in this mode. Only this response carries
`target.scope=live`. A later save moves the observed head without changing the link.

Require the current owner of both notebooks and an eligible target. Scan only the chosen
`sourceNotebookId` (defaults to the target notebook). Materialize at most 128 document keys and one
lookahead in ID order. Read eligible current source heads and return at most 50 matching documents,
each with its own revision, digest and up to 64 reference occurrences. No bodies or excerpts travel
in the list. Resume after the last returned match on result overflow or the last examined key on scan
overflow, even with no matches. Bind the cursor to the selector, address, source notebook and limit.
Reject a changed source structure, anchor epoch or live target head as stale. Each request takes its
own snapshot. Source edits can change matches between reads, including behind the cursor.
[Live links in Notes](../../../../docs/capabilities/knowledge/references.md#live-links-to-this-page) describes the
separate source and target checks before a writer relies on an occurrence.

### Trash and restore lifecycle

[Access and lifecycle](../../../../docs/capabilities/knowledge/access.md#access-and-lifecycle) owns the product contract.
Native `documents/{id}:trash` and `:restore` require expected structure revision and lifecycle generation. They lock
the notebook then the keyed document and authorize current ownership/retention before receipts. Trash updates the
selected root immediately; current ancestor eligibility conceals every descendant without walking it. Leaf restore
is synchronous. Nonleaf restore persists an owner-scoped operation and a placement-keyset frontier, advances at most
64 direct children per native command, clears each live descendant's publication pointer and advances its lifecycle
generation, and reopens the root only after the final frontier page commits. Independently trashed roots are skipped.
The owner `/lifecycle` read returns only processed/pending counts while traversal runs. Restore keeps identity and
private revision history and never republishes. Every restore page checks the same open Trash window.
After a clear or expiry, the root stays concealed even if a traversal was underway. A legal hold
survives either action. Existing notebook locks, current Access and
ancestor eligibility fence subtree edits, insertion and moves while the root is hidden; unrelated branches proceed.

Cost: one notebook/document lock, at most 32 keyed ancestors, one indexed child page of at most 64 rows, and at most
128 registered lifecycle/publication events per restore page. No reference traversal, sibling-wide read, body rewrite
or second worker runtime. Source selection, history, outlines, export/copy and discovery share current lifecycle
eligibility. Historical outline cursors advance over hidden rows. [`test/content/knowledge-lifecycle.test.ts`](../../test/content/knowledge-lifecycle.test.ts) pins
subtree concealment, persisted progress/resume, nested trash, unrelated work and old-publication retirement alongside
leaf replay, denial, retained history, legal holds and expiry or purge guards. Check the races against the
real relay and default worker.

### Single-document export and copy

`GET /v1/knowledge/documents/{id}/export` returns `knowledge-document-export-v1` as canonical JSON, selecting the
current eligible publication, optionally pinned by `revisionId`. The equivalent owner document address ending in
`/export?revisionId=...` requires an exact own revision and returns its authoring representation. Neither path
upgrades a public request to owner bytes. Both use `private, no-store` and record source session positions.
The wrapper and Document have independent validators; the wrapper digest excludes only its own `sha256` field.
Its selection digest names the actual exported Document representation, including any disclosure redaction.

Public export accepts `revisionId` alone or with both `expectedPublicationId` and
`expectedProjectionSha256`. A reviewed export compares the entire disclosure used
to build the envelope and returns 412 on change, even for a provenance-only change.

`GET /v1/knowledge/documents/{id}` supplies `document.projectionSha256` for a reviewed copy. It hashes the RFC 8785
JSON of that public document excluding `canonicalBytes` and `projectionSha256`. The included `sha256` covers the
disclosed canonical bytes. `sourceSha256` identifies the immutable source. The projection also binds the publication,
licence, attribution, Subject identities, disclosed references and provenance.

`POST /v1/knowledge/notebooks/{id}/documents:copy` takes an exact source revision, an expected destination structure
revision and a nullable parent placement. A public `source` may add `expectedPublicationId` and
`expectedProjectionSha256` together from the reviewed read. Omitting both permits reselection of that revision.
Each new attempt reads the public projection again. A missing source remains concealed. A different publication
or disclosure returns 412 with `reason: source_changed` before destination insertion. A destination structure
conflict has no such reason. Copy shares the create transaction, account update authority, ancestry bound and
registered document-created event. The receipt binds the destination and original request including both source
preconditions. Replay under current destination authority recovers a committed result before reading the source,
even after withdrawal. Concurrent same-key delivery creates one private document. No source grants, child
documents or sibling content are copied.

Revision-owned `reference_manifest` and `copy_provenance` accompany canonical Document bytes. An immutable generated
`block_ids` projection, derived only through Document child nodes, proves exact block existence without loading a target body. The registered
`rezics.knowledge.reference` version `1` component carries only a local reference ID; the manifest owns target kinds,
roles and exact selections. Public reads, exports and copies share one projection: metadata-only one-hop current
target checks preserve eligible locators and replace withheld targets with null and an unavailable marker. Public
provenance is withheld unless its original public selection is still eligible; authoring provenance stays private.
Media nodes become unavailable markers in public projections because Knowledge has no native media claim destination.
Other opaque authored extension payloads, mathematical source, licence and language round-trip through Document.
Copy regenerates node/reference identities, manifest source anchors and fragment links while retaining exact external
citations. No Markdown artifact is offered; the installed Document package has import only.

Cost is proportional to one bounded body (2 MiB), at most 64 references and one placement path (32 rows). Each
managed document/revision target uses two exact publication metadata reads and at most 65 Subject identities per
currentness round; no target body, target manifest or outgoing reference is loaded. The shared destination write
reads only its notebook, parent path and indexed sibling maximum. [`test/content/knowledge-portable.test.ts`](../../test/content/knowledge-portable.test.ts) pins
artifact validation and local remapping; [`test/content/knowledge-transfer.test.ts`](../../test/content/knowledge-transfer.test.ts) pins native owner/public selection,
private copy, CAS, replay, target withdrawal and disclosure.

Knowledge route schemas are memoized factories over the portable references/provenance schemas and are
constructed during route installation; report repeated-query keys are derived from the page schema at installation.

### Concurrent document saves

[Revision writes](knowledge-commands.ts) hold the author and owner accounts, then the notebook,
then the document. A matching expected head and unchanged title use [a shared notebook lock](knowledge-revision-share.sql).
This allows separate documents to hold the same notebook through commit. Moving a placement, changing
grants, trashing a subtree and erasing a notebook require the exclusive lock. An editor checks grants
under the notebook lock. Every attempt checks current lifecycle before receipt lookup.
[Media claims](claim-knowledge-media.sql) retain the shared fence, including for a revision with no
images. The claim still locks the selected media rows for update in ID order.

A changed title needs the exclusive notebook lock up front to invalidate title cursors without
upgrading competing shared locks. A stale basis takes the same fallback. The comparison that decides a
new save still uses the locked document head after receipt lookup. Two saves of one head with distinct
keys give one winner and one 412. An exact retry can recover the first receipt.

The shared path replaces one notebook lock statement with a keyed notebook, document and revision
lookup. Fallback adds one notebook lock statement. Neither path reads a previous body. The same-pool
[command gate](../command/gate.ts) still orders attempts by home. Separate pools can overlap before
the partition commit fence and may retry serialization conflicts.

The [native lifecycle fixture](../../test/content/knowledge-lifecycle.test.ts) pairs saves on one
document, sibling documents and separate notebooks of one account through one and two pools. To collect
samples set `REZICS_KNOWLEDGE_SAVE_SAMPLES` to 2–100 pairs per case. Group `knowledge_save` observations
by pool count, scope and HTTP status. Compare p50 and p95 for elapsed time and each phase alongside
contention retries. Durations accumulate across attempts, including rejected SQL.

| Stage | Timing fields |
| --- | --- |
| Local home queue and writer checkout | `gate_wait` and `transaction_pool_wait` |
| Lifecycle and head checks | `knowledge_account_lock`, `knowledge_notebook_lock` and `knowledge_document_lock` |
| Body and media | `knowledge_body_prepare` covers validation and canonicalization before the command gate. `knowledge_revision_write` covers the revision, head and any title invalidation. `knowledge_media_claim` covers the owner's claim even for an empty set. |
| Partition write and commit | [`event_fence`](../command/fence.sql) advances the home and writes the outbox, basis and receipt. `commit` times the subsequent native commit. |

The query phases include execution and round trips. Correlate them with database wait events to
isolate lock waits. A two-pool conflict can reach the partition write before retrying. A stale
head rejected on the first attempt reaches neither the partition write nor commit.

### Notebook reorganization and revision recovery

Preserve current adjacency reads and record each revision with a copy-on-write AVL sibling root in
[`versioned-outline-order.ts`](versioned-outline-order.ts); Knowledge keeps its native adapter. Keep bounded order-key rebalancing local and
body/publication history independent from structural moves.

`POST /v1/knowledge/notebooks/{id}/placements/{placementId}:move` moves or reorders one stable placement with a
structure-revision precondition and optional sibling anchor. Each successful structural write records an immutable
revision and a copy-on-write AVL sibling root; bounded order-key rebalancing touches only nearby siblings. Historical
outline reads page that exact root, while structure history pages revision metadata and bounded placement changes.
Owner-only document history labels the saver of each revision as owner or collaborator from the stored author.
Each page reports the authorized document's current `headRevisionId` from the same placement lookup.
For an incremental check, request one metadata row. Only when the ID differs, compare the two exact
saved revisions and match references by local ID. This costs at most two bounded bodies with 64 references
each, independent of other saves. It covers the selected source's outgoing references. Another document
can add a backlink without changing this head.
A cleared author returns unavailable. This adds a projection to each bounded metadata row without profile lookups,
account IDs or claims about authorship of individual passages. Compare returns the exact bytes and digest for two owned
revision IDs. These reads require current notebook authority and recheck current Subject eligibility. Moving a
placement does not change ownership, body revisions, or explicit publication selection.

Native recovery coverage is in [`test/content/knowledge-history.test.ts`](../../test/content/knowledge-history.test.ts): nested moves and reorder retain identity,
reload exact old and current structures, compare exact body revisions, preserve publication selection, exercise
receipt replay before structure CAS, and reject cycles.
