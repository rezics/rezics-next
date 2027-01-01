# Own and organize knowledge documents

[Knowledge workspaces](README.md)

A notebook gives its author a way to collect and arrange documents. A reference can point to a public Subject without changing who owns either record.

## Objects and authority

| Object                | Meaning and authority                                                                             | Important boundary                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Subject               | Semantic identity for a public or otherwise authorized topic, work, character or knowledge object | A subject is not owned by a notebook; attaching notes confers no editorial or publication authority over it |
| Memo                  | Private text with dated revisions, Subject links and references to the same person's saved memos | A memo has no notebook, collaborator, public projection or publication action                                |
| Notebook              | Content-owned routed authoring aggregate, initially owned by one account                          | A product workspace, not another Community Space, Realm, permission engine or private Semantic catalogue    |
| Document              | Stable authored resource in one notebook; private working head and explicit publication selection | Two documents about the same subject remain different documents                                             |
| Document revision     | Immutable canonical body, title, language, references, authorship and licence metadata            | Revision identity fixes content, not permanent permission to read it                                        |
| Placement             | Stable occurrence in the notebook's ordered primary tree, with parent and order                   | Moving a placement changes organization, not document ownership or visibility                               |
| Reference             | Source-owned, typed edge to a subject, document or exact document revision/block                  | A reference neither grants access nor duplicates the target                                                 |
| Publication selection | Explicitly selected revision of one document, with approved public associations                   | Saving a draft, publishing its parent, or adding a reference never publishes it                             |
| View                  | Configuration over an admitted source and presentation                                            | A view cannot widen source permission or invent indexing support                                            |

Notebook, document, revision and placement identities are permanent and distinct from Semantic canonical identity.
Use native routed IDs, commands, revisions, events, History, Work and Access. Keep document authority, revisions and
primary structure in the notebook's partition. At launch an account-owned notebook uses that account's native home,
so the private attachment directory and document writes can commit together without an asynchronous private index.
Referenced subjects and foreign documents can live elsewhere and are acquired through declared ports and bounded
full-key reads. One notebook may be large; it must never be fetched as a whole. A very busy account/home can become
a storage hotspot, and a busy notebook can contend on structure mutations; later sharding needs an explicit native
ownership migration that preserves routed resource identity. Realm-owned notebooks require their later-version
routing and membership contract before creation is offered.

### Private memos

A signed-in person can save one line from Notes without choosing a title, notebook or Subject. The time list
shows the original capture date and an excerpt of the current text. Editing or linking keeps that date.
Opening an older save shows the text and Subject links from that save under current permissions.

The same account can keep [named views](../../products/personal/knowledge.md#keep-a-search-in-the-sidebar)
of active memos. A view selects current results. Saving it creates no additional copy
of the writing. [My tasks](../../research/product-visits/mytasks.md) works directly
on the original checklist items. Completing a task saves a new version of its memo.

[Link two saved memos](../../research/product-visits/memolinks.md) to follow one from the other.
A correction points to the current survey. The survey shows which corrections refer to it.
Both belong to the same personal account. The choice stays with the source across edits.
Changing the link leaves the writing history intact. Copying or exporting the text leaves
these links behind. Trash hides a target's identity and excerpt and hides incoming links from
trashed sources. Restoring both ends makes a retained link usable again.

When importing a private copy, you can keep the original date after review. Use that date to find the
memo in the timeline or a date range. Open it to see both the original date and when you imported it.
If you leave out the original date, the timeline uses the creation time of the new copy. The account's
revision history starts when you save that copy.

Pin work you want to revisit or give it personal labels. Pins and labels apply to the memo across saves.
Changing them leaves the writing history and the original capture time intact. Combine a label, pinned status
and capture dates to narrow the list. Read oldest or newest first.

If another device saves first, [review both changes](../../research/product-visits/taskduet.md)
against the same saved memo. Independent checks require unchanged tasks, wording
and structure. Review the resulting labels and pin with the text. Applying the
choice edits the draft. A subsequent save still requires the latest version.

[Find a label by its beginning](../../research/product-visits/tagdesk.md) across the owner's active memos.
A label belongs to each memo that carries it. The latest active capture supplies the suggested spelling.
A slash is part of a label. Choosing a name filters by that exact label or adds it to one draft.
After the last use goes to Trash the name leaves the suggestions until restored or used again.

[Tag selected memos](../../research/product-visits/tagbatch.md) changes one exact label on each chosen
active memo. Review each replacement against its own version. Existing destination labels survive a
merge. A conflict requires another review. Each accepted change stands even if the next one fails.

A private text search looks for a literal phrase anywhere in the current plain text. It ignores case and
repeated spaces. It excludes old revisions, Trash, notebooks and linked Subject details. The reader checks
a limited range at a time. If more remains, a page without matches tells you only about that range.
Continue with the same filters or narrow the dates. Start again after edits to see earlier matches.

An item in a saved checklist can still be open under a checked parent. Search by
[checklist status](../../research/product-visits/checklist.md) to find the memo that
needs attention. Checking off the last item changes which results contain the memo,
even if the words and capture time stay the same.

A book link points from the memo to an existing Subject. The link gives the book and its readers no access to
the memo. If the book becomes unavailable, keep the text readable and let the owner remove the unavailable
link. A link can become visible again when the owner regains access. No memo appears on a public Subject page,
in notebook collaboration, in Search or in a notebook backup.

Trash hides the body and history immediately. The owner can find the dated excerpt in Trash and restore it
for up to 30 days. A clear or expiry closes that window and preserves every private revision.
[Deletion](../accounts/deletion.md) governs account erasure separately.
The [native contract](../../../services/kernel/src/content/knowledge-contract.md#private-memo-operations)
covers concurrent saves, current disclosure and page limits.

### Native first-loop contract

The first native slice creates an account-owned notebook around one existing public Subject. The notebook, its
private attachment directory, stable document resources, immutable document revisions and primary placements use
the owner's account home and route. Each first-slice document inherits the notebook's Subject association; changing
that association is a separate admitted operation. Private reads and writes require the owning account's current
native account admission and a full placement-ancestor check. Admit at most 31 parent ancestors (32 placements on
one path); this bounds the path and Access work without borrowing the hosted-book occurrence or node-count limits. There is no notebook
document-count limit. Sibling pages and mutations use indexed positions and a structure revision rather than
loading or rewriting every sibling.

The exact owner notebook read returns the current title, original Subject ID and metadata revision. Renaming requires
current owner `account:update` and the observed metadata revision. A successful command returns a native receipt with
the notebook and accepted metadata revision, while the private title stays in the notebook row. An unchanged title
returns the same revision. A stale revision requires a fresh read before another submission. Renaming preserves the
notebook identity, structure revision and document addresses.

Decision: reload navigation pages owned notebooks through the owner index and immediate outline children through the
parent/order index. The first outline page selects the current structure revision; its encrypted continuation binds
the owner, notebook, parent and selection, and returns `409 stale_cursor` after a structure change. Each outline
request examines at most 128 indexed candidates and advances past sparse ineligible rows.

A signed-in Subject visit can read the same owned-notebook directory with `subjectId`. The requested Subject and
its current canonical Subject both require current disclosure. Semantic reads the published terminal directory in
windows of at most sixteen originals, including the terminal in the first window, and verifies current native
mapping and visibility. Content applies current Subject Access and seeks only the writer's indexed notebook
ranges for the admitted originals. Within each window, rows order by descending creation time and ascending
notebook ID. A sparse window can return a continuation even without rows. The row's Subject ID stays the stored
attachment original.

The encrypted continuation binds the authenticated viewer, owner epoch, requested Subject and canonical scope.
Within a window it also binds that window's current mapping and admitted originals. A changed basis requires a
restart. Pending, moved or incomplete mapping returns unavailable. Content rechecks the owner, subject authority
and mapping in the snapshot that supplies the rows. The private section reads only after browser session and
exposure admission. Public contributions use their independent read.

Web's native outline admission, twenty-row request bound, in-place branch browsing and ephemeral document-return
contract are owned by the [Knowledge interface](../../../apps/web/src/knowledge/writing.md#in-place-notebook-outline).
The owned-notebook directory remains bounded and replacing. Native cursors bind owner, notebook, parent and structure;
these readings never enter SSR, shared query caches, persistent storage or URL payloads. Native/browser/visual
acceptance uses the seeded integration lane.

Decision: Private document history stays inline in the retained editor. One explicit history request reads one
replacing native page with `limit=20`, preserving order and opaque continuation; retry repeats the attempted cursor
and restart explicitly clears it. Empty with continuation remains sparse, not exhausted. Selection retains two
exact revision IDs across pages; explicit comparison reads one oriented `leftRevisionId`/`rightRevisionId` pair and
holds at most those two saved bodies. Canonical source is retained losslessly; the existing Document renderer
shows each side with block-identity difference labels and supplied references, without target hydration. Native
response admission rejects mismatched document/revision identities, digests and oversized metadata pages.
Within a disclosed pair, rows follow the left revision with right-only blocks last. Each side shows the
original block position. First and next difference skip matching rows and include one-sided blocks, changes
to saved blocks and reversals in the relative order of shared IDs. An insertion alone does not reorder the
shared blocks. Matching blocks leave metadata and reference differences open. Jumps and the return to comparison
controls stay in the current view without another read, a URL fragment or a change to the selected revisions.
Conflict review can compare the saved base with the explicitly observed current head beside the retained local
writing, which is never labeled a saved revision. Reading changes neither publication selection nor save basis.
The existing adopt-current-head action admits that basis, followed by deliberate Save; uncertain retries keep their
original intent, key and sealed credential. Session, CSRF, exposure, locale, document and source retirement discard
history, selections, callbacks and late work. No history/body enters public SSR, shared caches, URLs or persistence.
An explicitly compared revision can be copied into a clean working draft with its body and references. The current
head and publication stay selected until a separate conditional save or publication command.

An owner can also [recover one paragraph](../../research/product-visits/revisiondesk.md) from a compared
revision into a draft with unrelated edits. The history summary distinguishes owner and collaborator saves.
A missing author stays unknown. These roles describe the save, never authorship of individual words.
Compare against the editing base, match one unchanged draft target by block ID and recheck the current
head on application. Return to the passage in preview. A different head requires review with the draft
intact. An explicit conditional save appends a private revision and reads it back.

Consumer work is O(P + B + R), for P ≤ 20 metadata rows, two bodies of at most 2 MiB each and at most 64 supplied
references per body; block comparison uses a linear identity map, not edit-distance alignment. Content owns native
query and authorization cost. History stories illustrate these states. Native two-editor/history, accessibility and visual proof remain required.

Every saved document revision fixes its validated canonical document bytes, SHA-256 digest, title, language,
references, authorship and licence. A publication is an immutable record selecting one exact document revision and
the notebook Subject. The document's current-publication pointer is the only public availability authority. Saving
a later private revision does not change it. Publication and withdrawal use native receipts and compare-and-swap
against the expected document and publication revisions; withdrawal clears that pointer in the same transaction.
Public resolution checks the pointer and exact bytes again when returning a response, so delayed or paused indexing
cannot preserve access after withdrawal. Unknown or non-current revisions are concealed.

Search owns candidate ordering and its indexed association observations; Content owns exact publication bytes and
currentness. A Search-facing useful-page source accepts a bounded candidate observation, checks each candidate
against its current publication and Subject authority, and retains preparation over that fixed observation when
sparse stale candidates prevent a useful page or proved exhaustion. Candidate rows are never read authority, exact
totals are not returned, and missing Search or Subject authority is unavailable rather than an empty result or a
scan of account homes. Direct public resolution is available as soon as the Content publication commits and does
not wait for Search acknowledgement. The native first-loop proof selects and reads one exact publication, then
withdraws it while derived indexing is paused.

`GET /v1/subjects/:id/knowledgeDocuments` (`knowledge_document.discover`) is available on an ordinarily
readable public Subject with general Search closed. Search indexes explicit publication identities through
Content's native publication effect and seeds current selections at installation. A committed per-Subject
receiving cut fixes the visit's indexed population. Publication time descending, document ID and publication ID
fix the order. Post-cut rows spend the same bounded scan budget and are omitted.

Each step examines up to 128 candidates. A sparse step returns `202` with a confidential continuation
until the requested page fills or the index ends. The [cursor](../../../services/kernel/src/search/docs/documents.md#current-public-knowledge-by-subject)
holds the cut, full ordering position and any unfinished nominations. Retry the same cursor after a lost reply.
Each step renews the lifetime for the next step. No reader occupies a shared preparation slot.
Content rechecks anonymous Subject authority and exact current publication metadata on every continuation
and before disclosure. Withdrawal and replacement close the old row even while index delivery is paused.

At account-erasure time, private notebook structure, attachments, heads, unselected revisions and owner links are
erased. An eligible current publication retains the immutable revisions selected in its current lifecycle generation
and permitted public fields as a de-identified contribution, without its notebook ancestor chain or account identity. The existing publication
record remains the source; no second publication store or writer is introduced. A publication already withdrawn at
the erasure fence has no retained public selection. Moderation and later source withdrawal continue to govern the
retained contribution.

Decision: Knowledge create, revise, select and withdrawal commands commit registered domain events with native
receipts; event data carries resource and revision identities only, and withdrawal without a current selection is a
receipted no-effect command.

Decision: Knowledge route metadata comes from the public Content adapter; imported schemas are memoized when routes mount.

Decision: Web’s first public consumer is the localized `/knowledge/documents/$id` reader, with optional `revisionId`, over `knowledge_document.public_read`. Live and exact addresses stay distinct; null `authorId` is deidentified attribution; the primary Subject link uses the supplied id without a label lookup. Acceptance includes live/exact states, malformed HTTP, one-read/no-store, retry, replacement and copy feedback.
An exact citation link also carries the immutable source digest and its optional block ID. The reader checks them
against the disclosed exact response before rendering and opens the selected block in context.

Decision: Web creates a private notebook only after the writer reviews and submits its title, then holds the acknowledged notebook receipt separately while creating a root document. The editor keeps private bodies, drafts, command intents and receipts only for the current visit. The prepared viewer reads exact private heads directly. Revision writes compare against the observed head.

An owner may explicitly take a [recovery file of unsaved writing](../../../apps/web/src/knowledge/history-recovery.md#keep-unsaved-writing).
The unencrypted file contains title and plain text changes, block IDs and account, document and revision
identifiers. It carries no command or authorization. Applying it requires the original account and document,
an admitted base revision and a fresh private read.
Only a clean editor can accept the reviewed changes. A save remains a separate decision.

Decision: Web reviews only a captured saved current head before explicit single-document publication or update;
withdrawal reviews the observed current publication identity. Confirmation freezes the document, expected head,
expected publication, selected revision and prepared-session credential with one idempotency key. A changed private
observation retires confirmation. A conflict or missing reply triggers one private read at the same address
when the service has not requested a wait. Keep the draft and require fresh review after a conflict. Uncertain
commands permit explicit exact replay only, and a matching read never acknowledges them. Native receipts, private
current-head readback and independently admitted public reading remain separate. Acknowledged live and exact links
retain the selected revision through later private saves and retire on withdrawal or changed publication identity.
Acceptance retains publish A, save B privately, update B, withdrawal, conflict, immutable replay and visit retirement.

Decision: Web pins the first-public Knowledge loop with one native mounted witness through the existing private,
publication, public reader and reuse pages. Content native first-loop and focused Web tests remain the source
owners. Invoke `bun apps/web/scripts/check.ts --host tests/native/knowledge-journey.host.test.ts` after
integration.

Primary placements form a forest under one notebook root. A document has one primary placement there. Later reference
placements can show the same document elsewhere without moving or copying it; they do not recursively acquire its
children. Their placement IDs remain different. First-release reuse uses ordinary document references. A deep copy
creates new document and block identities and keeps explicit provenance; it is a later bulk operation. The first
release supports a one-document copy.

A not-yet-public character or idea can start as an ordinary private root document. Publishing a topic is an explicit
Semantic create/contribution journey followed by attaching the existing documents; it never turns all private
documents into public catalogue facts. Duplicate-topic advice and identity resolution retain their Semantic owner.

Definitions owns reusable vocabulary and schema validation. Content owns authored documents and local record state.
Library Collections continue to organize their contracted subjects and occurrences; a notebook is not a disguised
Collection with new membership semantics. Zones may present published documents through their existing composition
contracts after that source is admitted. They do not become the content or permission owner.

## Copy a saved passage to a child page

In an owned notebook, save the draft first. Select text in ordinary top-level paragraphs
or headings, or put the caret inside the desired section. **Copy to new page** reviews
the selected range or the innermost heading through its subheadings, ending before the
next heading of equal or higher rank. Check the block numbers, contents, title and
parent. Whole sections can include lists, tasks, quotes, rules and code. A spoiler,
link, special presentation, table, footnote, mention or embed in scope stops the copy.
Choose a smaller passage. [Why the survey and schedule stay separate](../../research/product-visits/extractpage.md)

The [private editor](../../../apps/web/src/knowledge/private-page.tsx) requires current personal
read, create and revise admission. Review and submission each read the same source revision
and digest afresh. The [copy](../../../apps/web/src/knowledge/extract-page.ts) gets new block
IDs, the reviewed language and licence and the notebook Subject alone. No references,
other pages, grants or publication travel. The create command checks parent, structure
and [unshared audience](access.md#first-save-in-an-unshared-notebook) under the notebook
lock. A concurrent edit after the last read cannot change the reviewed bytes. The source
head is not locked by creation. A missing reply keeps one exact request in visit memory.
A changed source stops reuse. Check the notebook before starting over.

Open the new document by its receipt or separately add an **About** reference to the
original draft. The [review](../../../apps/web/src/knowledge/extract-page-panel.tsx) checks
both pages again. The reference uses the first source block, the title as visible label
and the new document ID as live target. Saving still requires the ordinary expected head.
The new page survives dismissal or a rejected source save. In the original preview, follow
the marker to **Read in this notebook**. A matching private inspection offers **Open
current note**. The public link is a different reading and requires publication.

The second identical heading or a heading past the first outline window defeats title
lookup. Compute the interval across one bounded revision (2 MiB) in linear time.
Validate and render only the requested copy. Each read addresses one document. Each
create checks one placement path and adds one revision. Reference review adds two exact
reads and checks at most 64 source references. No sibling, descendant or title scan.

## Keep a heading and a live reference

After **Create child page**, choose **Keep heading and link only** to maintain
one copy of a complete section. Compare the exact numbered blocks leaving
the original with the heading that stays and the new child’s title and ID.
**Cancel** returns to the receipt. **Replace in draft** shows the whole
original with a live **About** reference at the same heading. **Undo**
restores the section and **Child page created** reopens the receipt.
**Save revision** commits the parent edit separately. The child stays
saved either way. [Why keep one timetable](../../research/product-visits/sectionlink.md)

The [replacement](../../../apps/web/src/knowledge/extract-page-section.ts)
requires a confirmed whole copy with content after the heading. Selections
and blank outlines are ineligible. The original heading keeps its ID and
the interval ends before the next peer or ancestor. A reference that would
lose its source block stops replacement. Each of review, confirmation and
parent save reads the same two documents again. The original must still
match its saved revision and the child must match its receipt, placement,
title and copied body. No search or child enumeration is involved.

These are independent writes. The parent uses the usual expected revision.
The child can change after the last read. If a check fails, keep the child
and inspect both pages again. A missing parent acknowledgement keeps the
exact retry and child destination available in the current visit.

## Start a blank outline

In a saved personal document, place the cursor under the heading you want
and choose **Copy to new page** → **Start a blank outline**. A text selection
offers ordinary copy only. Use the [whole section](#copy-a-saved-passage-to-a-child-page)
if it is already a clean master with instructions you need to keep.
[Why the reading group chooses prompts](../../research/product-visits/blankoutline.md)

1. Read the exact phrases. Choose each parent before its children. Clearing
   a parent excludes the entire branch. A heading may itself name a person.
   Leave that branch out or begin at a narrower heading.
2. **Open blank draft** checks the saved version again. Give the draft a
   new title. Add plain answers in the empty fields or leave them blank.
   **Change selection** returns to the phrases. Only selected rows and their
   current answers enter the preview.
3. **Preview draft** shows the new body. Check the reset tasks, title and
   location. **Edit draft** returns to the fields. Only **Create child page**
   saves a revision. The same unshared destination, receipt, retry and
   separate reference review as section copy apply. A changed source or
   placement stops the operation. The draft stays in this visit only.

The [outline builder](../../../apps/web/src/knowledge/blank-outline.ts) uses
the same whole-section eligibility check as copy. A single pass takes
top-level headings and tasks in top-level or directly nested task lists.
It keeps the first line of each heading or first task paragraph up to a
colon or through a question mark. It collapses whitespace and discards
marks, other paragraphs, list continuations, quotes and code blocks.
A missing label, invisible control or label over 160 UTF-16 units prevents
reuse. Choose a section with at most 64 headings and tasks in total.
Each new response can contain up to 4,096 UTF-16 units. Preview rebuilds
the selected hierarchy with fresh block IDs, plain text, empty response
paragraphs where needed and unchecked tasks. The source title, references,
other attributes and completion states never seed the new fields.

## Private pages on a Subject

Use `view=documents` with `subjectId` on the [owner directory](../../../services/kernel/src/content/knowledge-subject-notebooks.ts).
Each result locates a current page by notebook, placement, document and revision. The ordinary
private read checks access again. The default directory still returns anchored notebooks.
View, owner, reader, Subject, identity basis, visible original window and limit bind the cursor.

The private index records each distinct applied Subject when a head becomes current. Creation,
copy, restore and revision replacement cost at most 64 new links and 64 removals per document.
Purge and erasure clear the document's keys. A move leaves them intact. The read repeats owner
and head checks and excludes trashed paths. It seeks up to 16 admitted originals for at most
51 keys each, merges overlapping document IDs within that window, then checks at most 51 current
heads with paths of at most 32 placements.

A page appears under its first readable original. The terminal comes first, then aliases in UUID
order. In later windows, check up to 64 distinct earlier links among the candidate heads for
current membership, visibility and Access. An unrelated, hidden or denied attachment cannot
suppress a match. If the next head would exceed the budget, resume before it. The cursor advances
over duplicates even on an empty page. It carries no document history. Start over to pick up
changes to links or permissions behind that position. No document bodies, global index or
per-notebook walk are required.
