# Review history and recover a private document

[Knowledge](README.md)

Use a saved revision to compare writing or trace a reference. Use the lifecycle
record to decide whether editing or recovery is available. The
[native contract](../../../../docs/capabilities/knowledge/objects.md#native-first-loop-contract)
owns the saved object and its identity.

## Keep unsaved writing

While editing an existing note you own, open **Draft recovery** before leaving.
Review the changes and choose **Download changes**. Check the file on disk.
When downloads are blocked, expand the manual option and copy the entire JSON
to a private UTF-8 file. Anyone with it can read the text and account ID.
Keep it somewhere private and delete it after checking the recovered save.

* The [file](draft-file.ts) contains the changed title, edits to ordinary
  top-level paragraphs or headings and new plain paragraphs. Keep the
  formatting of an existing passage while editing its words. Check the
  list for missing writing before leaving. The limit is 10,000 changes
  and 2 MiB. A file of changes cannot restore a lost notebook.
* Keep a page with an uncertain save open when possible. Downloading the
  changes leaves the original retry available. Only that retry uses the
  original command. The file carries no operation, receipt or session.
* For a [protected memo draft](writing.md#add-to-a-saved-note), the changes file also
  carries `requireUnshared: true`. Applying any selected changes retains that restriction.
  Saving still requires fresh destination review. The file cannot grant access.
* Return to the same account, notebook and note with no unsaved edits.
  Open **Draft recovery** and choose your own file. The editor checks the
  base revision ID and digest. A later version requires history and comparison
  access to check the exact pair. The file is editable and cannot prove authorship.
* [Compare](draft-recovery.tsx) the file and current wording. Matching text
  needs no action. A changed destination starts unchecked. A missing block,
  incompatible formatting or lost insertion anchor prevents automatic placement.
  Review six changes at a time. Selections apply across pages.
* **Use in draft** checks the saved version again. If the note changes during
  review, reopen it before trying again. Inspect Preview, then return to editing
  or choose **Save revision**. A matching read after an uncertain save never
  confirms what happened to the earlier command.

### Recover wording inside a formatted paragraph

A bold opening can stay in place while you change the final sentence.
Existing top-level paragraphs and headings with up to 64 runs of ordinary
text can carry one change within one run. A run is consecutive text with
the same styling. Plain, bold, italic and inline code are supported.
Review the underlined passage in context. The file contains the replacement
span, without the surrounding runs or any formatting.

The extra edit form is `[blockId, [run, from, to, replacement]]` in
`rezics-note-writing-v1`. The run index starts at zero. The half-open range
counts UTF-16 units within that run on the exact saved base. Neither end
can split a surrogate pair. The editor strips common ends when capturing
a replacement. A replacement that still shares word tokens with the
removed span
is omitted to avoid copying text between separate changes. This can
exclude a rewrite that reuses a word. Review the manual JSON before
moving a file.

A newer change to the same run starts unchecked. Selecting it replaces
the **entire underlined run** with the proposed wording from the base and
file. To keep both edits, leave it unchecked and combine the words yourself.
Edits to another run remain in place when the structure still matches.
A changed style, missing run, more than one changed run, inline link,
concealed content, reference anchor or nested block prevents automatic
placement. Save rich content, formatting, moves, deletions and metadata
separately. Recheck the list after changing the draft.

## When another writer saves first

If **Save revision** finds a newer version, the editor loads it once. Use **Read current version again** if that read fails.
Read the current note beside your retained draft. **Keep editing my draft** keeps every word of
your draft, including old text you never touched. Saving it can undo another writer’s changes.

With read, edit and comparison access, use **Choose edits to keep** to start from the current save.
This also works when another tab or device saved your own note first.
In the [collaboration pilot](../../../../docs/capabilities/knowledge/access.md#private-notebook-collaboration-pilot)
an Editor can check this exact pair without opening a history list.

1. Review up to four changes per page. Block numbers refer to the current save. Independent
   wording starts checked. For a disputed title or passage, compare the starting version with
   **Current save** and **With my change**. The current save starts selected. If you see
   **Keep both changes**, read the combined wording before choosing it. A matching edit
   needs no choice. The count covers selected changes across every page.
2. **Cancel** leaves your draft intact. **Use in draft** checks the pair and reads the current
   version again before opening Preview. **Use current save only** leaves nothing new to save.
   A newer save requires a fresh review. A temporary failure leaves your choices for another
   attempt. Loss of access can close the editor and discard unsaved writing.
3. Check the title, both writers’ passages and the order. **Undo choices** returns to the
   original draft and conflict during this visit, before further edits or a save attempt.
   **Back to editing** lets you refine the result. **Save revision** submits the whole note
   against the reviewed revision. Another intervening save can still stop that command.

### Keep two corrections to a sentence

One visit changes the pier, another the opening time. **Keep both changes** offers the
[revised instruction](../../../../docs/research/product-visits/reconcilepage.md) when the
edits have a clear gap. When both visits change the same words, pick the closer version,
then refine the sentence in **Back to editing**. Check that the result still makes sense.

The [selection](parallel-writing.ts) matches existing top-level paragraphs and headings by
block ID. In a passage with bold, italic or code, the dotted underline shows the part that
would change. Each side can edit one run under the [recovery rules](#keep-unsaved-writing).
Other runs keep their current saved text and styling.

The [suggestion](reconcile-wording.ts) needs an unchanged word, space or punctuation mark
between changes. It treats each side's changes as one range and allows 8,192 UTF-16 units
per version of that text. Overlap, a longer passage or a browser without word segmentation
leaves the two original choices. A combined title must fit the usual 512-character limit.

The selection keeps current block attributes, order and document details. It stays in
memory and uses the same size and change limits as draft recovery. If any part cannot be
represented, keep the draft open and reconcile manually. Examples include local moves,
deletions, formatting and metadata edits, missing or incompatible destinations and edits
to reference source blocks. See the [two-writer example](../../../../docs/research/product-visits/parallelnotes.md).

### Keep paragraphs between two saved blocks

Insert one group of plain paragraphs between two existing paragraphs or headings.
After a conflict, open **Choose edits to keep**. The first checkbox covers the entire
group. Read the saved blocks above and below it. Their numbers come from the current
save, so another writer’s earlier insertion can shift both numbers. Clear the box
to omit the group while keeping other edits. Use **Preview** to check both writers’
instructions in order before saving. See [the two pier calls](../../../../docs/research/product-visits/keepmiddle.md).

Both neighbors must have visible plain text and keep their original block IDs, type,
attributes and wording in both versions. They must still be adjacent in the current
save. If someone inserted at the same spot, replaced a neighbor with identical words
under a different ID or changed either block, compare the versions manually. A reference
on either neighbor, a second group or an insertion before the first block also stops
selective review. Your draft stays open while access continues.

### Keep new paragraphs at the end

Type new paragraphs after the last saved paragraph or heading. A pilot Editor can also use
**Prepare handover → Insert into draft**. After a conflict, check the last saved block and
the new lines directly below it. The first checkbox keeps all new paragraphs together,
in order. Clear it to omit them all. The rest of the choices still apply independently.
Check Preview before saving. If the reply is lost, **Retry this save** uses the original
command. Inserting the lines again could duplicate them.

The final saved block must have visible plain text and the same identity, wording and
attributes in the starting version, the local draft before the added lines and the current
save. If someone else appended text, changed that block or moved it away from the end,
close the review and compare the endings manually. The local draft stays open while
access continues. The [ferry handover](../../../../docs/research/product-visits/keepend.md)
shows how a new first paragraph can shift the block number without changing the destination.

## Revision history navigation

If the history check or operation is unavailable, return to the open document. No history page has been
requested yet. A denied history operation stays out of the workspace.

Choose revisions by title and saved time. When both match, the choices include a distinct short code.
Keep the selected labels and exact left and right revision IDs across page changes. One replacing metadata
page and a bounded set of successful request coordinates share twenty opaque cursor slots across previous
requests, the current request and native continuation. A writer can return to the first history page or any retained
position. The pager omits intervening positions once their addresses expire. The parent editor retains the draft and
uncertain save intent throughout history actions.

A request for history, backlinks or the source notebook can follow empty positions through
[one group of four serial reads](history-turn.ts). Only a successful result enters the page trail.
Skip an empty forward page without adding a number. A previous position must not bounce forward.
Failure conceals the former page. Retry uses the failing address, even after an empty page.
A stale continuation can restart once in the same group under the same account, scope and target.
A second rejection, a rejected first page or an exhausted allowance leaves recovery with the reader.
A first-page action remains available after a failed later read.
Oldest previous coordinates are dropped to keep at most twenty prior entries and twenty
opaque cursors in total, each with the existing 4096-character admission cap. No previous page bodies are cached.

Comparison reads one oriented exact pair, including selections made on different pages. Back restores the supplying
page and its selections without another read. Return to draft and retirement discard pages, comparisons, selections,
coordinates and deferred focus. After a failed page read, Return to draft goes directly to the same writing
field or preview. Current native status, credentials, exposure and locale remain authoritative. Late results
cannot redisclose a retired page or move focus. Pointer navigation does not request deferred focus. Keyboard requests are
cancelled by pointer use, focus movement, unrelated keys, departure or a superseding action, and land on the visibly
focused heading or returning control only while their action remains current.

### Recover one paragraph

In **Saved revisions**, use **Compare with current** on a different save. The shorthand pairs that row
with the open editor’s saved base. Keep the base label across pages. Check both revision IDs and
metadata digests against the admitted comparison. Saver labels describe the whole revision. No author
identifiers or profile lookups are needed.

In **Show both sides**, choose a changed top-level paragraph. The earlier block can move, but its
identity must still exist in the current version and the untouched draft paragraph. The [review](history-paragraph.tsx)
distinguishes saved and draft positions. Keep extension content, footnotes, managed source anchors and
locally edited targets out of this operation. Only the owner with admitted history, comparison, private
read and revision access can use it. Pending snapshots, unresolved commands and conflicts prevent application.

**Use in draft** validates the resulting document and current reference manifest, rereads one private
head and compares the base ID and digest. A changed head opens current-version review. A temporary
failure keeps the choice for retry. Cancellation, replacement or a concurrent edit retires the pending
application. On success, check the focused paragraph in Preview. **Back to editing** and Undo reverse
the replacement in one step. A second Undo still reaches the earlier edit. Choose **Save revision**
to append a private revision. The conditional
write and readback belong to the [existing editor](private-page.tsx). Reopen history to compare again.

In [Paragraph recovery](../stories/content/knowledge/knowledge-history.stories.tsx) edit the title and
last line, then choose the older page and the second bell instruction. Confirm that the flag, ramp,
reference and publication choice remain. **Changed head** changes only the title in another save.
Even the same body digest must fail that check. **Interrupted recovery** fails the first fresh read.

### Live document backlinks

From **Saved revisions**, [live links](../../../../docs/capabilities/knowledge/references.md#live-links-to-this-page)
open in a separate dialog without loading the revision list. Reopening the dialog starts a fresh search.
Both modes reuse notebook selection, the twenty-source page, local filters and the occurrence reader.
Live results require the explicit live discriminator and an observed head. Reject
a copy result in that mode. Compare the saved source identity, reference ID, role, attachment and
document locator again on open. A changed source retires the context and closing it refreshes the list.

**Check current page** uses the private inspector on demand. Verify the returned authoring selection,
document, revision and digest before showing a short opening outside spoiler text. Distinguish a later
save from the observed search head. The [live preview](live-backlink-target.tsx) offers no repair
handoff. The [timetable study](../../../../docs/research/product-visits/liveuses.md) explains why
choosing the newest revision would answer a different question.

### Exact revision backlinks

A saved history row lets the owner find current saved documents that cite or copy that exact revision. Start with
the current notebook or explicitly select one from the existing owned notebook inventory. The saved row supplies the
revision ID and immutable digest. A group stops at the first page containing matches, at most twenty.
Only an unfinished empty group or another page after visible matches needs a further traversal.
Changing notebooks remains a separate decision.

Several saved rows can stay open together. Expanding a row reads nothing. **Find backlinks** starts a search for that
row alone. Each row keeps its own source notebook, filters, results, request and cursor. Closing one discards its
search and ignores late results without moving focus out of another row. Replacing the history page, entering comparison,
closing history or changing owner, access, document or locale clears all these searches. The draft stays in the editor.

In [IndependentBacklinks](../stories/content/knowledge/knowledge-history.stories.tsx#IndependentBacklinks), filter the
earlier revision by source title. Find the newer revision's source beyond its empty first page without any extra action. Check that the title
filter survives and that closing the earlier search leaves the newer result in place.

Each result shows the reference role or copy provenance and identifies the matched saved source revision in its details.
The source link opens the source document's current editor and obtains fresh access through the ordinary private route.
No source document body is fetched while browsing backlinks. The mounted history regression and generated-client wire
test cover exact operands, bounded traversal, draft retention and retirement. The Kernel scenario covers cross-notebook
citation and copy, independent historical selections, scoped continuation, unauthorized reads and source trash.

[View context and repair](../../../../docs/capabilities/knowledge/references.md#check-and-repair-a-passage) reuse
the editor’s private operations and departure protection. The shared dialog keeps one selected occurrence
through a change of viewport. Dismissal after a source change rereads the supplying page. The separate
repair link in source details carries a visit token when the current owner can revise.
The exact source revision, digest, reference ID and backlink target stay in an in-memory handoff bound to the
current session, exposure observation and locale. The repair view verifies the saved edge and compares its target
with a newly inspected exact replacement. Paste a same-site document or citation link, or choose the
latest public version. Exact links retain their revision, digest, passage and publication checks. Manual
coordinates remain available.

Compare the cited locations before saving. The current passage comes from the selected reference in the
verified source. A document link or an empty target block ID cites the whole document, even if the original
block ID still exists in the new revision. The review calls out that change beside Save revision. To cite a
passage, edit the replacement and supply its exact link or block ID. Review shows the visible text of a
verified paragraph, heading or code block when available.

Saving rereads the replacement and the current source, then sends the existing conditional revision command
with only the selected manifest target changed. The body, role, source anchor and other references stay intact.
A changed source or HTTP 412 requires selecting the reference again from Backlinks. An uncertain command
retries the original key and payload. The receipt identifies the reference by its number in that saved version
and shows the chosen scope. Open source document returns to the current private document.

### Review the effect of a correction

In the changed document's **Saved revisions** area, open revision history and find
the earlier save's backlinks. Choose **Review all uses in this note** beside a citing
note. The checklist checks every reference to the changed document in that one saved note,
including live links outside the current backlink filter. Copies alone have no occurrences.
Choose another result for a different note. Keep paging the original search to check
other notes and repeat in each intended notebook.

For a [personal assistant selection](../../public/agents/skills/rezics-knowledge/SKILL.md#review-a-correction-in-one-citing-note),
choose **Review changed citations** in that same area. Paste only the JSON `selection`
from `knowledge_review_references`. **Check saved versions** checks the open document
and two selected revisions, then reads the citing note. A stale note, mismatched digest
or lost access cannot carry a proposal into review. The selection has no authority.

- The [shared reader](../../../../packages/client/src/knowledge-review.ts) pairs the claim
  with the exact cited block and, if present, the same ID in the current save. Reused IDs
  can have different meanings. Live links and whole-document pins show opening text.
  A missing passage has no automatic replacement. An unverified pin can refer to a third
  version. Hidden targets have no known relationship to this document.
- **Keep** and **Dismiss** are reversible for this visit. Choose **Show kept** to narrow
  the review. Positions always refer to the original reference list. Closing the checklist
  clears decisions. The [mounted review](reference-review-panel.tsx) keeps a maximum
  of 64 occurrences, four per page, and bounded visible excerpts. Private IDs and decisions
  stay out of navigation, persistent storage and the query cache.
- For an earlier pin, choose **Review repair** and choose a passage in the current save.
  Review both versions before **Save source revision**. The [native repair](reference-repair.tsx)
  rechecks the current target and citing head and binds the unshared notebook placement,
  structure and metadata in the conditional revision. Another target save can follow that
  check. The saved citation still names the exact reviewed revision. A lost response needs
  the same action and key. **Back to checklist** reopens the acknowledged save and carries
  decisions only for unchanged uses. Publication remains a separate decision.

In [Citation checklist](../stories/content/knowledge/knowledge-workspace.stories.tsx#CitationChecklist),
open the backlinks of **A promise at the lighthouse**. Continue past twenty notes and
retry the interrupted second page. Open the first **Crossing at dusk** there. Compare
the keeper's lamp with the revised two flashes. The other cited passage has disappeared.
Dismiss it, review the first passage and retry the uncertain save. Check the new pin,
the retained dismissal and the unverified fifth entry. **Winter lights** changes before
it opens. The [host regression](../../tests/knowledge-reference-review.test.ts) starts
with a body change that leaves the corrected document's own reference list untouched.

## Private document lifecycle

The private document URL reads native lifecycle metadata before opening the existing editor. The signed-in viewer
supplies the account coordinate; a document ID supplies neither ownership nor publication authority. Lifecycle
metadata, command reviews and credentials belong to one session/exposure/address/locale visit and are never cached
in browser storage or a shared query.

Require saved edits and explicit confirmation for subtree trash and restore.
The [lifecycle contract](../../../../docs/capabilities/knowledge/access.md#access-and-lifecycle)
and [native owner](../../../../services/kernel/src/content/knowledge-contract.md#trash-and-restore-lifecycle)
define the operation. See the [routes](../../../../services/kernel/src/content/knowledge-routes.ts)
and [schemas](../../../../services/kernel/src/content/knowledge-schemas.ts) for the wire format.

Lifecycle mutations compare both the observed notebook structure revision and lifecycle generation. They reuse the
private editor's session-bound encrypted credential, CSRF header and native idempotency key. Retrying an uncertain
operation preserves the complete reviewed intent, including its original key and credential. A definite conflict
discards that intent and rereads the lifecycle before another review. Permission or session loss retires the visit.
The lifecycle controls use the shared Web operation-admission hook with the exact native lifecycle, trash and
restore operation names. Its viewer-bound exposure query preserves independent decisions and fails closed for
unknown, denied and unavailable outcomes; native authorization remains authoritative.

Trash conceals the selected document and its primary descendants. Leaf restore can finish synchronously; subtree
restore can acknowledge `complete: false` with reason `restoring`. Native lifecycle state remains `trashed` with
non-null `restoreProgress` until the durable traversal finishes. The adapter admits `processedDocuments` and
`pendingPlacements` as canonical nonnegative decimal strings and displays them without number conversion. These are
counts of work already processed and placements still pending, not a total or percentage. Missing/malformed counts
or progress on an active response are invalid HTTP input: reads become unavailable and mutation outcomes uncertain.

Each mounted lifecycle effect generation owns its reads, commands, completion flags and retained review.
Address, viewer, CSRF/session credential observation, operations or read-admission replacement immediately hides the
former metadata and intent and starts a fresh read. The parent session/exposure/locale owner still retires its
mounted editor. Late former completions cannot release a current read or command, retire the current visit, or
reopen editing. A former unresolved command remains unknown for its original document and is never retried against
the replacement; exact retries are retained only within the same live visit. Focused controller fixtures cover late
completion, replacement reads, current refresh and review/credential retirement; existing acceptance stays intact.

After an acknowledgement or reload, read the owner metadata at the same address. While it reports restoration,
keep the latest counts visible and follow that read serially for up to 24 checks. Wait one second after the
first observation and double each delay up to 15 seconds. Count only visible online time. Stop on a settled
state, failed read, retired visit or exhausted budget. Offer a fresh check after exhaustion and a retry on
read failure. Never replay a write or walk the subtree from the browser. A receipt alone cannot reopen the editor.

Trashed and restoring documents omit the title, body, history, transfer and publication controls. Before
restoration show the native deadline. During restoration show the work remaining without the former trash
instructions or a second acknowledgement. Expired windows disable new restore reviews; a late
request can still receive the native not-found response. Exact retries remain possible after local expiry because
only native authorization and retention determine whether an earlier receipt can be recovered. Restore never
implies a publication selection. After a fresh active lifecycle read, the existing editor reads the private head
again before exposing editing. Creation keeps its acknowledgement visible while the same lifecycle check runs, then
reads the new private head. Returning to the notebook rereads its outline with the existing navigation flow.

Unsaved edits and other pending authoring operations prevent lifecycle review. Confirmation locks editing and
other mutations. Document actions stay open through confirmation and unresolved commands so the writer can
cancel a review or retry the exact request. Pending or uncertain lifecycle commands join the existing departure protection.
Cancelling an unsubmitted review keeps the draft. Refresh cannot interrupt a reviewed or unresolved command.

## Check recovery

- [History](../../tests/knowledge-history.test.tsx) needs a comparison across pages,
  sparse continuation, exact retry and deliberate keyboard return.
- [Lifecycle](../../tests/knowledge-lifecycle.test.tsx) needs reload during subtree
  restoration, large decimal counts, a fresh head without republication, unsaved
  edits, expiry and conflicts. Distinguish absent progress from an unfinished restore.
- [Replace the visit](../../tests/knowledge-lifecycle-current.test.tsx) before completion.
  Confirm an old result cannot affect the next document or unlock its controls.
