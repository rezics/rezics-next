# Save private memos and manage notebook documents

Check [publication preview](knowledge-publication-preview.ts) against the selected revisions. A [private
copy](knowledge-transfer.ts) and a [restored document](knowledge-restore.ts) have different identity and
ownership rules.

## Private memo operations

[Memo routes](memos/routes.ts) live at `/v1/accounts/{accountId}/knowledge/memos`. Only the current
personal account can use them. Read admission requires `account:read` and writes require `account:update`.
Check the active account, authentication epoch and erasure fences. A notebook role, delegated actor or
organization cannot open a memo. Responses use private, no-store caching and the account partition session.

| Operation | Input and result |
| --- | --- |
| POST collection | Save one nonblank text-profile snapshot, up to 2 MiB of canonical bytes. The owner route receives a memo, version and first revision. |
| GET collection | Page through active memos by capture time or request `state=trashed` for restorable memos by deletion time. |
| GET entry | Read the active head or an exact `revisionId` with its digest, current memo version and currently readable link slots. |
| GET entry/history | Page through immutable save summaries by save time. |
| PUT entry | Send `expectedVersionId` with a replacement body, a single link change or both. Preserve omitted fields. |
| POST entry:trash or entry:restore | Send `expectedVersionId`. Change the version while keeping the same revision. |

[Commands](memos/commands.ts) lock the owner and, for an existing memo, its current head before replay.
Every write needs an idempotency key. Retry the same key and payload after an uncertain response. A keyed
request digest protects short thoughts. The receipt carries only memo, revision and version IDs. Each new
write emits one owner-associated change with an empty payload. Read the memo again to obtain current data.
A fresh edit locks and compares the current version. On 412, keep the draft and reload before choosing a new
basis. A trash and restore cycle invalidates a pending edit even when the text has stayed the same.

Each revision stores up to 16 distinct original Subject IDs in order. Add with `{add: subjectId}` or remove
by zero-based position with `{remove: index}`. [Disclosure](memos/authority.ts) checks both the original
and the currently released terminal. A missing, hidden or changed mapping yields a null slot on read.
Removing that slot or editing the text requires no access to the target. Link changes append a revision with
the previous canonical bytes when the body is omitted. The operation never creates a reverse index.

[Pages](memos/reads.ts) use descending timestamp and routed ID pairs. They select 20 summaries by default,
up to 50 plus one lookahead, using the owner or revision index. Each summary includes at most 160 Unicode
code points of excerpt. Pages omit bodies, links, counts and Subject lookups. Bind the cursor to the account,
client, authentication epoch, scopes, operation, state or memo, page size and partition epoch. Resume after
the last returned tuple with full database precision. Each page reflects current state. Refresh from the
start to see new captures. Expiration or partition changes require a restart.

A detail read selects one body and at most 32 distinct Subject endpoints. After preparing their permissions,
recheck the active version and both endpoints in one owner snapshot. A revision operation reads at most
one prior body and writes one complete revision. Storage grows with all saved bytes, including link edits.
[Lifecycle](erasure-contract.md) drains the revisions in bounded steps. The
[native cases](../../test/content/knowledge-memo.test.ts) exercise retries, time ties, withdrawn targets
and restore conflicts.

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

### Trash and restore lifecycle

[Access and lifecycle](../../../../docs/knowledge/access.md#access-and-lifecycle) owns the product contract.
Native `documents/{id}:trash` and `:restore` require expected structure revision and lifecycle generation. They lock
the notebook then the keyed document and authorize current ownership/retention before receipts. Trash updates the
selected root immediately; current ancestor eligibility conceals every descendant without walking it. Leaf restore
is synchronous. Nonleaf restore persists an owner-scoped operation and a placement-keyset frontier, advances at most
64 direct children per native command, clears each live descendant's publication pointer and advances its lifecycle
generation, and reopens the root only after the final frontier page commits. Independently trashed roots are skipped.
The owner `/lifecycle` read returns only processed/pending counts while traversal runs. Restore keeps identity and
private revision history, respects the strict 30-day deadline and purge fence, and never republishes. Legal hold is
preserved; it suspends future automatic purge, not the restore deadline. Existing notebook locks, current Access and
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

`POST /v1/knowledge/notebooks/{id}/documents:copy` accepts an exact `source` selector, an expected destination
structure revision and a nullable parent placement. It shares the create transaction, account update authority,
ancestry bound, structure CAS and registered document-created event. The stable receipt digest binds the destination
notebook and original request, including the selected source revision; concurrent same-key delivery creates one
private document and returns one result. No source grants, child documents or sibling content are copied.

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

### Notebook reorganization and revision recovery

Preserve current adjacency reads and record each revision with a copy-on-write AVL sibling root in
[`versioned-outline-order.ts`](versioned-outline-order.ts); Knowledge keeps its native adapter. Keep bounded order-key rebalancing local and
body/publication history independent from structural moves.

`POST /v1/knowledge/notebooks/{id}/placements/{placementId}:move` moves or reorders one stable placement with a
structure-revision precondition and optional sibling anchor. Each successful structural write records an immutable
revision and a copy-on-write AVL sibling root; bounded order-key rebalancing touches only nearby siblings. Historical
outline reads page that exact root, while structure history pages revision metadata and bounded placement changes.
Private document history lists immutable revisions, and compare returns the exact bytes and digest for two owned
revision IDs. These reads require current notebook authority and recheck current Subject eligibility. Moving a
placement does not change ownership, body revisions, or explicit publication selection.

Native recovery coverage is in [`test/content/knowledge-history.test.ts`](../../test/content/knowledge-history.test.ts): nested moves and reorder retain identity,
reload exact old and current structures, compare exact body revisions, preserve publication selection, exercise
receipt replay before structure CAS, and reject cycles.
