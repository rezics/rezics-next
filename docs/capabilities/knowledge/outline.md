# Store and read a versioned outline

[Knowledge workspaces](README.md)

Use this contract for structural operations, concurrent changes and reads that span several outline pages. Check the [delivery priorities](README.md#release-priorities) before assuming a consumer is available.

## Structure, storage and concurrency

Reuse the [Document contract](../../../packages/document/README.md) and Content's canonical byte/digest/licence handling.
Save bounded whole-document snapshots with debounced autosave, local draft retention and acknowledged Save/navigation.
Stale revisions preserve drafts for comparison. CAS is not coediting; a later CRDT adapter needs authority, compaction,
reconnect, schema migration and erasure proof. Published snapshots stay exact.

### Shared versioned outline primitive

Implementation decision: the shared core uses stable-ID implicit AVL nodes with `treeParentId` distinct from
containment, bigint count/chapter aggregates, root-checked rank/select, and one selected-snapshot/read-set plus
transaction write overlay for split, arbitrary-height join, splice and range move.

Decision: share an owner-neutral **versioned ordered forest** with linear generations: stable placement handles,
containment, balanced sibling/preorder/chapter sequences, generation/as-of node and occurrence lookup, current
membership proof, and head CAS. Book and Knowledge keep distinct storage adapters, tables, permissions, publication
and lifecycle. Book owns [point and staged publication](../../../services/kernel/src/content/hosted-chapters.md#book-publication-contract).
`10cec8a9ed` delivered keyed copy-on-write balancing only in
[`versioned-outline-order.ts`](../../../services/kernel/src/content/versioned-outline-order.ts); it does not implement
rank/select, split/join, as-of occurrence lookup, chapter indexes or membership proof. No total placement, sibling,
chapter or publication-selection count defines supported structure. The installed 512-row request bounds remain
compatibility bounds. This decision names the shared port and initial adapter; it changes no installed route, schema
or production setting.

A generation is one forward-only sequence of committed snapshots. Draft and publication are independent generations.
A snapshot names generation, sequence and the sibling, preorder and chapter-only roots. Facts contain membership,
containment parent, owner value reference and subtree size. Sequence-tree parent links are distinct from containment.
Identity bindings survive removal. Historical lookup seeks the last node/occurrence row at `sequence <= snapshot`
through a complete equality prefix, then proves membership by walking inverse sequence parents to the selected root;
it never replays an unbounded history chain or a per-edit full copy. An old whole-tree root is readable; continuing
writes on it in the same generation is unsupported and starts a new generation. Commit changed node versions, roots,
head CAS, receipt and identity-only event in one owner transaction. Versions freeze structure, not permission.

The structural port is `point(snapshot,id)`, `children(snapshot,parent,cursor,limit,direction)`,
`outline(snapshot,cursor,limit)`, `projected(snapshot,origin,direction,cursor,limit)` for chapter-only pages,
`rank(snapshot,index,id)`, `select(snapshot,index,rank)`, `insert(expectedHead,freshId,parent,before)`,
`move(expectedHead,id,parent,before)` and `remove(expectedHead,id)`. `apply` computes the local split/join/rotation
write set; owners authorize and CAS. `before` is a stable sibling handle; null means end. Resolve source, destination
and anchor against the same snapshot, excluding source from neighbors. Reject self, missing, foreign and wrong-parent
anchors. Never reinterpret a stale rank or deleted handle as end. Same-position movement is a no-effect; cross-forest
transfer is a separate operation. `point` and `children` fail closed unless membership to the selected root is proved;
a residual sibling root must not disclose a detached subtree.

Choose **stable handles and count/rank/select**, not persisted numeric ranks or global key relabel. Insert, remove,
reorder and subtree cut/splice change O(log N) sequence nodes plus O(H) containment ancestors, without relabeling
unaffected siblings or rewriting descendants. Book chapter-count summaries skip empty parts. Dense Book
position/preorder and Knowledge decimal position are compatibility projections, never mutation addresses.

Knowledge's current `(numeric(38,0) position, placementId)` comparator and 64-neighbor/side repair remain a keyed
compatibility adapter. 130 consecutive integer keys around a middle gap can exhaust its repair window; that bound is
a step budget, not a permanent total capacity. Do not copy Knowledge's notebook/document columns into a shared schema.

Serialize structural writers and lifecycle fences on one forest head. Under that lock check owner admission,
complete source/destination ancestor paths, self-parent/cycles and destination depth plus exact moved height.
Update exact height/size/chapter summaries only along those paths, using indexed child maxima/sequence aggregates.
Keep Book depth 16 and Knowledge's 31 ancestors/32 placements as per-operation resource bounds, not total counts.
References may cycle. Opposite moves against one head have at most one winner. Current admission precedes receipt
replay; authorized replay precedes head CAS and returns the original immutable result.

### Historical reads and implementation boundary

Historical point selects placement facts plus its member-ancestor chain: detaching a root hides its descendants
in that version without touching each descendant. Children seek the selected parent's sequence root. Cursors bind
owner/forest, version, representation/generation, parent/mode/direction, traversal frontier, viewer/session and
partition epoch with owner expiry. Concealed raw candidates advance the frontier. Keep Knowledge current-outline
`409 stale_cursor`; historical membership/order is exact but titles use currently eligible working values.
Book freezes selected titles/target revision/digest and uses current disclosure, never current-head bytes.

A preorder cursor retains the per-level AVL traversal stacks, bounded by H times tree height; it does not reseek
from the root for every emitted row. Chapter summaries select previous/next without scanning
empty parts; parts remain origins and unavailable chapters consume slots. Stack traversal and rank/select derive
legacy ordinal views without materializing a whole outline. Keep Book page 20/no refill and Knowledge's own page/
scan bounds. Metadata paths read zero bodies; exact opening remains each owner's native byte/digest reader.

[`versioned-outline-order.ts`](../../../services/kernel/src/content/versioned-outline-order.ts) supplies keyed copy-on-write
AVL insert/remove and bounded seek behind node/value/summary ports. Count/rank/select, split/join, generation/as-of
lookup, sibling/preorder/chapter indexes and membership proof are additional port operations, not that extract.
[`knowledge-order.ts`](../../../services/kernel/src/content/knowledge-order.ts) keeps the keyed native adapter.
[`knowledge-commands.ts`](../../../services/kernel/src/content/knowledge-commands.ts) supplies head locking, stable anchors,
ancestor/cycle checks and exact heights. Its parent-root predecessor rows and
[`knowledge-reads.ts`](../../../services/kernel/src/content/knowledge-reads.ts) prove historical children, not historical
placement-ID lookup, sequence handle lookup or Book preorder/chapter navigation. Those are new access paths.
Knowledge still publishes individual documents; Book release membership never becomes Knowledge policy.

### Cost, storage choice and retention

Let N be placements, S sibling width, H bounded owner depth, P raw page size and T retained edits. Count **logical
probes** (node/occurrence/membership visits) separately from **physical SQL/I/O**. Logical point membership is
O(log N) sequence probes plus the containment path; children are O(log S + P); preorder and chapter navigation are
O(log N + P) once the cursor carries the traversal stack. Native disclosure adds per-raw-candidate checks, never body
loads. A move or point publish copies O(log N) sibling, preorder and chapter index nodes plus O(H) containment facts.
H is bounded independently of N. A million-descendant move has the leaf move's bound at equal ancestor paths and
sibling widths: no descendant rewrite, global key relabel, history-chain replay or per-edit full copy.

A hot gap costs the same O(log S) path/rotation changes on every insertion; there is no spacing generation to scan.
T edits retain O(N + T (log N + H)) logical node versions. Whole input/release build costs O(N log N) with incremental
insertion (or O(N) with an ordered builder), in bounded resumable steps. Never rescan the committed prefix on resume
or rebuild the full selection on every batch. Structural withdrawal changes one pointer; reclamation costs O(retained
storage) total in bounded steps. Finite address/counter widths, bytes, deadlines, depth and page/batch limits are
architectural resources, not a business count cap. There is no permanent total structure cap.

Decision: the initial persistence adapter is **row-per-node PostgreSQL temporal storage**, hidden behind the sequence
port: `(owner, generation, index, nodeId, sequence DESC)` for as-of node lookup and the matching occurrence-state
index. One logical probe is one historical B-tree seek; if history rows are V, conservative physical work is
O((logical probes) · log_B V), plus WAL and round trips. Do not treat O(log N + P) logical as already-proved
O(log_B N + P/B) I/O. A later **fixed-page** adapter may replace the row layout only after native evidence on the
same 1k/10k/100k fixtures (hot-gap inserts, large unchanged subtree moves, historical point/children/preorder/
chapter pages, complete Book publish/withdrawal, interrupted batches and reclamation) recording buffers, EXPLAIN
rows/loops, WAL and retained bytes. Predecessor-history versus radix-directory comparison is not the remaining
choice. Algorithm, point-publication and durable-preparation work start against the port; staged Book activation
still waits for the owner proofs in the Book contract.

Keep identities stable across serialized moves. Bound sequence maintenance and distinguish the
cost of one page from the work needed to prove complete coverage. Record the generation, observation
time and physical costs of all three indexes. A whole-snapshot read on every move would erase the
benefit of paging.

Removal tombstones membership/detaches one root; targets and old exact membership survive under current lifecycle.
Book withdrawal does not erase retained releases; Knowledge restore never republishes. Erasure/moderation governs
old disclosure. Transactional holds cover heads, exact revisions/receipts/releases, preparation/migration roots,
unexpired cursors and legal holds. Bounded durable mark/sweep fences new holds and includes abandoned/rotation nodes;
retire reader holds before sweep. Opaque value references let owners redact private payloads separately from shared
structural nodes. Book's [title lifecycle](../../../services/kernel/src/content/hosted-title-lifecycle.md) protects
published snapshot labels and governs private title erasure. Knowledge's [lifecycle](access.md#access-and-lifecycle)
owns trash, restore and erasure.

### Find a live page by title

The first page of siblings can end on the wrong [closing checklist](../../research/product-visits/findpage.md).
The active copy might sit under a parent the reader has never opened. A walk of every branch would
read O(N) placements even for a unique prefix. On the current owner and admitted collaboration outline
reads, `titlePrefix` selects the whole addressed notebook. Omit parent, historical revision and applied
Subject. Trim both ends and lowercase each Unicode code point independently. Match the resulting literal
UTF-8 prefix, including punctuation. An empty prefix is invalid.

The [native page](../../../services/kernel/src/content/knowledge-title-page.ts) seeks the active
`(route, notebook_id, title_key, document_id)` index. One statement examines at most P + 1 keys
(P ≤ 50, Web 20), each with at most 32 indexed placement, head and revision steps. Only a complete live
path to root yields a row. Return ancestor titles in root order, never body bytes. A hidden path consumes
its slot. Resume after the last examined document, even on an empty page. For M prefix candidates,
exhaustion costs at most max(1, ceil(M/P)) uninterrupted reads on a stable notebook, including
O(M × H) path work and one index seek per page. No count or tree traversal precedes the first result.
The index stores one bounded key per active document. Creation and revision maintain the key with
the head. Moving a branch or hiding a parent rewrites no descendant title keys. Account erasure
clears the key with private identity.

[Each read](../../../services/kernel/src/content/knowledge-reads.ts) checks current permission in the
notebook snapshot. Bind the cursor to the reader, operation, notebook, prefix, limit, partition epoch,
structure and title revisions. Resolve the last document's key within that snapshot. An insertion or
move changes the structure revision. Renaming any page, trashing a root or completing a restore changes
the title revision because visible paths can change. Reject stale continuations. Body-only edits keep
the search position and opening still fetches the current private document.

### Find text in saved pages

A remembered [instruction](../../research/product-visits/pagebody.md) can be absent from every title
and occur after the last loaded child. For one owned notebook, POST
`/v1/accounts/{accountId}/knowledge/notebooks/{notebookId}/documents:search` with `q` and an optional
`cursor` in JSON. This private read requires self `account:read`. Recheck the owner and complete live
ancestry in the notebook snapshot. Search only current saved text runs, across formatting marks.
Trim a single line of up to 256 UTF-16 units and match literally with Unicode case-insensitive comparison.
Blocks and inline objects break runs. Attributes, linked targets, media, earlier revisions and local drafts
are outside the search. Keep phrases and excerpts out of addresses, durable storage and query caches.

The [reader](../../../services/kernel/src/content/knowledge-body-search.ts) seeks the unique
`(route, notebook_id, document_id)` index after the last examined key. A statement sizes at most
65 candidates with at most 32 ancestry steps each, admits up to 64 keys and reads at most 2 MiB
of canonical bytes **in total**. A maximum-size first head fits. Stop after 12 matching documents.
Hidden rows advance the cursor. Return document and revision IDs, title and the first match with
up to 48 leading and 60 trailing units plus ellipses. No bulk body transfer or new projection.
Bind continuation to account, client, principal, scopes, authentication epoch, notebook, query,
structure and partition epoch. Restart on stale structure or expiry. This is a live scan. Changes
behind the frontier, including restored pages, need a fresh search.

[Web](../../../apps/web/src/knowledge/body-search.tsx) stops on hits, exhaustion or eight sequential
windows per action (at most 512 examined, 16 MiB processed in Kernel). Pause and retry resume the
interrupted window. Keep one group and eight prior addresses. The private return remembers the
group, query and selected identity for up to 15 minutes. Reauthorize on open, select in the editor
only on the same head, then read the group again on return. A changed viewer or lost admission
retires the visit. A stable N-page notebook takes up to max(1, N) uninterrupted reads to exhaust,
including one seek and bounded candidate work per read. Small sparse pages can fit 64 per read.
A million such pages still need at least 15,625 reads for absence. Use title lookup for a known
prefix. Reconsider a maintained private text index for frequent exhaustive searches at that scale.

[Your notebooks](../../../apps/web/src/knowledge/directory-search.tsx) also starts a
[phrase search across owned notebooks](../../research/product-visits/allnotebooks.md).
Keep the current Subject filter. Each action allows at most eight sequential reads
**including** the directory, so at most seven body windows, 448 examined pages and
14 MiB processed in Kernel. A directory page discloses at most 20 notebooks. Recheck
the notebook ID and structure on continuation. An empty directory page can offer
another. Stop on the first window of hits. Skipping a notebook retains a partial
coverage notice until restart or a return to an earlier group. The same private
return retains at most eight prior positions and the supplying window, with no rows.
Reopen the exact window even if the selected page no longer matches. A stable visit
costs O(directory pages + notebook body windows), including bounded rechecks, without
an account index or background copies.

### Owned notebook organization consumer

Decision: the existing notebook route offers explicit source selection, lazy destination-parent browsing, and a
before-sibling/end review from observed placement identities. One native structure revision binds both observations;
labels and order keys confer no authority. Native Content resolves cycles, depth and order maintenance. A conflict
preserves the prior choice for comparison, requires fresh source and destination selection, and creates a new command
only on deliberate review. An uncertain retry retains the exact operands, key and captured credential. The native
receipt remains visible while a separate explicit fresh outline establishes current placement. Document IDs and
existing editor/exact addresses survive movement; organization reads no bodies and changes no publication.

History uses one explicit twenty-row native history page and one selected-revision/parent historical outline page.
Unavailable history is labelled, never rendered as an empty historical tree. Historical rows cannot select a move;
returning to current root or the prior current parent admits a fresh reading first. More and Retry replace one page,
retain opaque continuation and retry the attempted cursor; stale traversal offers an explicit parent restart.
Session, account, CSRF, exposure, source, locale and address replacement retire pages, choices, late work and focus.

Consumer cost: **Touches** one generated read per Open/More/Retry/history selection or one move per confirmation/retry,
with the existing private-session preparation for a new review. **Bound** one twenty-row page, at most 32 visited
breadcrumbs, one selected source and one sealed intent/receipt; history changes retain the native 129-per-revision
ceiling. **Growth** O(page + depth) retained data, no tree scans, prefetch, refill, body reads or per-row hydration.
Content owns native mutation/history costs; consumer bounds do not claim native cost proof.

### Public contribution discovery consumer

A readable Subject overview mounts one named Knowledge contribution region with first-public grants. A named
view keeps it in the Subject tools. Listing contributions for the chosen Subject works independently of general
Search. Finding another Subject by text still needs ordinary Search admission. The first page loads on mount.
After a reader chooses a page, follow admitted sparse pages and preparation frontiers at that same
page number. The generated `subjects({id}).knowledgeDocuments.get` call carries `limit=20` and the
attempted opaque cursor. Yield between reads, honor Retry-After and pause when hidden or offline.
**Stop checking** retains this selection. Offer **Resume checking** after a stop or 32 further reads.
A repeated address stops the walk. Keep denied, unavailable, empty and restart-required outcomes distinct.
An operational retry repeats the failed cursor. For a 409 on the first logical page try one fresh
first-page read. Restarting from a deeper page stays explicit. An empty continuation at the end of
a reading does not imply an empty Subject. On entering the browser's back-forward cache, retire rows
and pending reads. A settled first page can reload when the same binding is current again. Otherwise
offer a restart. Rows keep native order, titles and exact publication destinations, with no per-row
body, author, permission or Subject hydration. Missing author identity is not invented.
Public destinations reauthorize at the installed live/exact reader and never receive a private ancestor
path from this list. Return carries only a bounded same-origin Subject visit path including the locale. Remounting
the Subject checks admission again. Subject, viewer/session/CSRF, locale, source or access replacement retires rows, cursors and late
work. Missing discovery stays in this region and does not break the rest of the Subject. Personal notebooks keep
their independent entry.

Each mount, page choice, Retry or Restart begins with one public page request through the Web transport.
Keep a single twenty-row page, up to nine visited page addresses, a bounded cursor history for cycle
detection and a bounded same-origin return path. Never prefetch other pages or hydrate rows individually.
Search owns native physical proof.

Discovery cases cover order, exact links and return, preparation within the chosen page, retry,
restart and late replies. The [Subject overview story](../../../apps/web/src/stories/subjects/subject-page/subject-view-frame.stories.tsx)
shows the signed-out entry. [W38](../../../apps/web/tests/native/knowledge-journey.host.test.ts) exercises the
same entry with the native stack, sign-in and copy.
