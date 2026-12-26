# Knowledge interface

## From notebook discovery to writing

Knowledge, a notebook, a document and new-document creation are distinct destinations. The directory offers creation
under its existing grants and shows the supplied titles and creation dates in native order. Selecting a Subject uses
the same authorized notebook query as the Subject page. Each choice starts at the first page, retires the previous
cursor and clears rows from the previous disclosure scope. More retains the current page while waiting, then replaces
it. A refusal removes the rows and dates. A denied Subject can be cleared to request the unfiltered directory.
The Subject page keeps its fixed scope and places the private note action next to the public notes heading.
Guests see the same action. Sign-in returns to creation for that Subject and any exact public citation.
Copying returns to the cited publication. Neither return submits a command or reads private data before admission.
The notebook picker in creation lists the writer’s notebooks. Choosing an existing notebook or selecting a
notebook starts the corresponding bounded read. Confirming placement leaves a compact destination summary above
the draft. Changing it preserves the writing. Choose by title and creation date. Only rows that still
look alike need a compact code. Carry the same display label through the destination and copy review.
Labels stay separate from the exact placement and notebook operands. Structural identifiers and the
duplicate body preview are disclosures. Restore keeps the admitted title through retry and receipt,
scoped to the current visit. The title never replaces the original file, digest or request binding.

New private note in an open notebook uses `rootNotebookId` alone. A fresh owner metadata read supplies its title
and Subject. A matching root outline supplies the structure revision, even for an empty notebook. A conflict
requires another read and confirmation. Neither root nor child coordinates travel through sign-in.

A Book reader can open `/knowledge/new` with a URL-encoded `chapter` and optional public `subjectId`. Only
the reader's relative [exact chapter address](../books/reader/address.ts) can pass through topic selection and
sign-in. Child placement and chapter handoffs are separate. The author can reopen the chapter without leaving
the draft. Authors can also paste the reader’s same-site chapter link when adding a source.
Insert chapter link appends an ordinary hyperlink to that exact version after explicit selection.
The chapter is neither a managed Knowledge revision nor a passage selection. Never include a private bookmark,
position, return cursor or excerpt. Readers of a saved or published note can see the inserted link and the Book
reader checks access on opening it. Starting text is available only before the writer adds a title or content.

A notebook starts with its admitted title when available, the collaborator's role when applicable and its outline.
An acknowledged rename updates that visit's heading. A reader can follow document links and explore children.
The adjacent add action requires a permitted placement and opens the exact child creation route. Indentation stops
growing after four levels so both controls fit the phone and the rail. Collaboration has its own owner admission.
Closing the collaborator list clears its account selection and returns focus to its opener. A review or uncertain
change must be resolved first. Rename, trash, backup and restore live under Manage notebook. Structure commands and
history remain a separate disclosure. Move review names the note, old and new paths and position.
Placement identifiers remain in details for checking duplicate titles. A confirmed move offers a fresh outline read.

An admitted document provides a notebook return link in the main canvas even with navigation collapsed. Directory
and notebook links match their exact routes. Keyboard return to an outline marks the selected document as current
and restores focus to the original placement after the page is admitted again. Only this return accepts the
shell's temporary focus on main after the link unmounts. A subsequent Tab, pointer action or move to another
control cancels it. Only an admitted outline takes the shell's workspace rail or phone menu.
The document and its departure guard live above that host.
Opening a branch reads at most twenty placements, with no body prefetch or guessed child count.
An outline refusal leaves the independently admitted draft intact. Read-only collaborators see the body and role.
The same editable heading and writing surface serve new and existing notes. A new note keeps its notebook
and parent above the title. A successful creation rereads the document through its normal gates. If the
account can read the document but cannot revise it, the saved article replaces the form. History and
publication require independent grants. The exact private address is available in document details.
Leaving with unsaved changes or an unresolved command requires a decision. Staying keeps this visit's
draft and any retry. A confirmed save cannot clear edits made after submission.

Writers see the editable title, draft status, preview and save. Local preview uses the current draft, keeps the
editor mounted and makes no revision or publication decision. Pending editor changes and unresolved references
block entry to preview. Returning to editing, closing the phone menu and retrying a branch preserve the draft.
Preview centers the last uniquely identified edited paragraph. Back to editing reveals the last edited text block and offset in the mounted draft when the editor is ready.
Moving through headings alone does not change that location. A missing or ambiguous block leaves focus on the
toggle. Remounting the draft clears the location.
The saved history remains independently available. Document actions group saved-source publication, transfer and
lifecycle controls. A collaborator receives no owner actions. Conflicts and uncertain saves pair one message
with the corresponding recovery action. A keyboard reread after a conflict focuses the comparison heading if
the writer has stayed there. Each version leads with its title and body, followed by language, licence,
subjects and the saved revision identity where applicable. Keeping the draft returns to the writing field and
sets the reviewed revision as the base for the next save. It neither merges changes nor saves.
An acknowledged save becomes the baseline for unsaved edits immediately. If verification fails, offer a
reread and keep any later edits. Verification checks the accepted revision without saving again.
The publication gate describes publishing rights. A separate preview refusal leaves any admitted withdrawal
available. The editor shortcuts lead to saved revisions and publication, with a return action at the destination.

The editor admits a head only for the current viewer, notebook and document. A mismatched document during conflict
review leaves the draft intact and allows another read. A matching read shows both versions’ metadata and bodies
before the writer chooses a new base. An unresolved save locks new edits and new saves while exact retry reuses
the original payload and key. This includes an unavailable response while the save is unresolved. Tell the
writer to keep the page open. Reloading can lose both the draft and the retry key. After creation, retrying
a failed first read keeps the receipt and issues no new creation command.
The [private editor stories](../stories/content/knowledge/knowledge-private.stories.tsx)
exercise these transitions. Knowledge stories use the Web toolbar locale for rendering, links and interactions.
Fixture titles and document bodies stay in their authored language.

The [November 11, 2026 workspace study](../../../../docs/research/knowledge-workspaces-product-astra.md) describes
Notion's source permissions and Obsidian's explicit publication selection. Keep notebook membership separate from
access to a specific head, and local draft preview separate from reviewing a saved public revision. The
[December 12 shell review](../../../../ref/web/rezics-structure.md#page-layout) motivates one responsive outline
with the editor outside it.

## Public reading and return

Checking for updates compares the latest private revision and publication selection with the displayed pair.
The result belongs only to the pair that was checked. Previewing a publication shows the public projection of
the saved revision. Withdrawal review explains what readers will lose. The writer can inspect associated
Subjects and exact version details before confirming. The public reading links keep their published
revision separate from the private saved version. Neither opening a review nor following a link publishes a draft.

Publication reading links retain one ephemeral return coordinate in the current QueryClient lifetime. Ordinary
clicks use the installed public route; modified clicks carry no private origin. Session or exposure replacement,
locale change and departure to unrelated routes clear the coordinate. The return never enters a URL parameter,
query result, persistent storage or SSR. A retired public document visit hides its body and exact-reuse controls immediately.
When no loader is running, it offers Read again at the current live/exact address rather than an indefinite
preparing state. The action obtains fresh native admission; it never revives a retired response. Its callback is
bound to the current request and monotonic session revision, so an older detached control cannot initiate a read
under a replacement credential. Loader transitions keep the existing preparing state.
Returning opens the original private route and requires fresh admission;
it supplies neither public permission nor a saved draft. A direct notebook return reads the installed notebook route.
A link callback captured before session/exposure retirement cannot reinstall the old return coordinate. Existing
notebook-frontier return semantics stay separate.

The [workspace stories](../stories/content/knowledge/knowledge-workspace.stories.tsx) mount the editor, shell outline and
public reader with example notebook data. CollaboratorList checks keyboard return, SharedReadingAndReturn opens a
long title without editor controls, and PreviewAndResume saves a retained draft. Exercise these at phone and desktop
widths alongside the [directory retry](../stories/content/knowledge/knowledge-notebook-directory.stories.tsx)
and [Subject filter](../stories/content/knowledge/knowledge-navigation.stories.tsx).
NestedOutlineDraftAndBranchRecovery follows two placements, retries a failed
continuation in its original branch and checks the unsaved title back in the editor. PublicationReturn reviews a saved
revision, confirms its selection, opens the exact public revision and returns to the originating private document.
These interactions exercise Web components with in-memory operations. The Kernel owns native publication and admission.

Sources read before this composition: [the product owner](../../../../docs/knowledge-workspaces.md),
`private-page.tsx`, `navigation-page.tsx`, `page.tsx`, `history-panel.tsx`, `publication-panel.tsx`, their native
operation types, source-lifetime callers and existing routed stories, plus the read-only main reference index.

Remaining API limits: exact private heads and outline pages do not supply a notebook title or unvisited ancestor
labels. The interface uses document identity and visited breadcrumbs rather than inventing those labels. The
private publication observation supplies the publication identity. On a fresh editor visit, a separate anonymous
public read matches that identity and returns the published revision for the visible label and exact link. An
acknowledged command receipt can supply the same display immediately. A later private save keeps the display tied
to the selected publication. Each public link checks current public access when opened. Native authorization and
all command contracts remain with their existing owners.

From a public note, admitted writers can start a new private note with the exact citation, including a selected
passage. The handoff carries only the public Subject and a relative citation with its publication identity.
Cite this source checks the public selection again. Only Apply reference adds the managed target and the
writer’s optional label. A failed check never substitutes the live version. Titles shown during verification
stay out of the note. Add reference starts with exact link entry, offers Subject search and keeps manual entry
in a disclosure. Before applying, the author can review visible text from a verified public paragraph,
heading or code block. This excerpt belongs only to the check. The passage chosen under Attach to belongs
to the author's draft. Both the attachment picker and public passage links show the chosen text so the
reader can distinguish repeated beginnings. Editing, opening and inspection
share one row per reference and retain separate controls for each action.

When reading, a numbered marker identifies the attached paragraph or heading as a whole. There is no
phrase range. Follow it to the source row and use Back to passage to focus that marker, even when titles
repeat. Trailing standalone labels for these references keep their block addresses on the corresponding
rows. Other authored components remain in place. Public links open in another tab from the body. Escape
in an inspection returns to its opener. Private inspection offers the current notebook when available. A canonical private document link must
identify this target, and explicit notebook ID entry remains available. The selection stays out of public
links. Changing the field retires displayed and pending results immediately. Returning to
an earlier address requires a fresh inspection. Tall targets start below the shell and inspection controls.
Short targets stay centered.

An owner can choose a live document or saved revision from the same notebook. The picker reads one
outline window at a time and excludes the current document. Confirmation checks the reviewed revision
and digest again. Live references recheck the current document and store only the document address.
A pasted live link must be canonical. An exact citation or a private link cannot become a live public link. A short excerpt outside spoilers helps distinguish same-title notes during
review and stays out of the draft. Confirmation fills the target and clears any previous target block. The author
keeps the existing label and source block and decides when to apply the reference. No notebook title or
private document title is inserted into the writing. A change of reader retires the selection.

## Public citation identity and disclosed bytes

Public documents require both digests: `sourceSha256` identifies the immutable raw revision for exact citations;
`sha256` verifies the disclosed canonical bytes. The anonymous reader verifies those actual bounded bytes before
showing them. Redaction may make the two digests differ; it never changes the citation to the projection digest.
Public reference inspection returns source identity while rendering only the admitted public body. Private
inspection keeps the raw authoring digest. Public portable selections and public provenance require both digests
and their publication identity; authoring provenance retains its independent canonical digest without invented
public metadata. Missing or malformed public source identity is not inferred from visible bytes.

An exact public reader can explicitly compare with the current publication before citing. One live public read
and, for a different selection, one recheck of the pinned public revision supply the pair. Loss of admission or
a change to the pinned body, references or source attribution retires the displayed source. Withdrawal
of a copied source can remove its attribution even when the visible body digest stays the same. No history
enumeration or private read is involved.
The comparison uses the history block identity and order algorithm on visible text runs only, excluding spoilers,
footnotes, media and formatting. Passage comparisons start with the cited top-level block,
including when only other blocks changed. A citation outside the comparable text has no inferred match.
Readers can inspect differences individually and return to the citation. Both links pin their own publication
and source digest. The original citation remains selected.
Closing the comparison or leaving the reading discards the pair.

The private editor can compare a saved copy's original public selection with the current public selection.
The same action is available from either saved history revision with a public copy origin and after an explicit
public inspection of an exact citation. An authoring origin and an inspection through a private notebook
cannot start this public comparison. Only the source's public address, revision, publication and source digest
participate in the reads. No notebook address, draft, private label or local selection goes to the public reader.
Both sides require fresh public disclosure. A lost publication or missing block clears the comparison, and
a changed citation body also clears its inspected preview. The editor keeps its body, pending edits, source
manifest and original save basis. Opening either version in a new tab leaves the comparison in place.
Closing the pair drops its public text. A later comparison reads again.

Exact reuse keeps public reading independent of its private destination. Copy refusal can mean destination
permission or absence, so it retires the transfer controls without claiming the public source disappeared. A
source-only export refusal may retire that source reading. Session/current-reader fences still close all old
transfer controls and their retained bytes.

The transfer visit follows both digests, the publication, the admitted references and the public source
attribution. A fresh public export compares that same selection with the canonical envelope before downloading.
Any mismatch retires the displayed source, its loader observation and the retained download. Retry requests a
fresh reading at the original address. Local Save again still uses the admitted bytes of the same visit.
Keep the document title, the public or private scope and the limits of the file visible. Source details
hold the exact identifiers and filename. Once a file is prepared, the main download action saves those
same bytes. A separate request in source details rechecks access and exports this revision again.
Choosing a notebook replaces export controls with the destination and its private-copy consequences.
Cancelling an unsubmitted selection preserves the prepared download. A pending, uncertain or acknowledged
copy must resolve through its existing command and readback path.

Fresh export and copy confirmation cannot overlap, so an export cannot discard a pending copy, an uncertain
retry or an outstanding receipt read. A source change never rewrites a previously created private copy.

## Managed image bindings

Knowledge images retain `rezics-media:` locators in the canonical image/media `src`. Bare locators request an owned
claim; explicit locators preserve their independent original authoring/public selection. Public source coordinates
use the immutable source digest and publication identity. Rendering never replaces those attrs with a derivative
URL or a temporary grant, and copying never turns an original source into a new ownership claim.

One bounded index collects at most 32 managed sources. The existing Media presentations operation groups them by
exact source context, at most four groups in flight, with no per-node metadata or body hydration. Only native
returned format/width variants produce byte links, through the ordinary media route with the original Knowledge
context. Public-context metadata is independently anonymous; authoring context requires the prepared owner.
Unavailable groups or byte failures conceal their image/credit while the document and independent images remain
useful. The existing MediaImage primitive owns lazy picture selection and failed-byte presentation.

Discovery rows show the publication date and available language. The document keeps its licence beside the
citation tools. List every disclosed image credit in Sources at the end of the document, including drafts and
individual revisions. Repeated uses of one source share an entry while at least one copy has loaded successfully.
Keep comparisons separate by revision. Changing access or losing the image removes the corresponding credit.

Uploads use the existing reservation, byte transfer, completion and recovery port with `knowledge-image` and a
real saved document ID. An ordinary blank save establishes that container. Each editor occurrence/File retains its
original key and CSRF/viewer binding for retry; returned bare locators remain canonical. Shared editor insertion
already bounds images and pending attachments to 32. Pending/failed attachments hold Knowledge save/reference
editing until the existing upload retry/dismissal flow settles. Generic image node-view resolution remains the
shared editor owner's display-only hook; it must not alter snapshots or exported bytes.

## Revision history navigation

Choose revisions by title and saved time. When both match, the choices include a distinct short code.
Keep the selected labels and exact left and right revision IDs across page changes. One replacing metadata
page and a bounded set of successful request coordinates share twenty opaque cursor slots across previous
requests, the current request and native continuation. At the retained edge, Previous stops and explicit Restart reads the first page. Keyboard navigation
alone requests focus, and unrelated movement cancels that request. The parent editor retains its draft and uncertain
save intent throughout history actions.

Each explicit traversal or Retry performs one read through `history.ts`. Previous rereads the last retained request
cursor; More uses the admitted native continuation, including on sparse pages. Only a successful read commits its
coordinates. Failure conceals the former page and retains the exact attempted request for Retry; stale history
requires explicit Restart. Oldest previous coordinates are dropped to keep at most twenty prior entries and twenty
opaque cursors in total, each with the existing 4096-character admission cap. No previous page bodies are cached.

Comparison reads one oriented exact pair, including selections made on different pages. Back restores the supplying
page and its selections without another read. Return to draft and retirement discard pages, comparisons, selections,
coordinates and deferred focus. Current native status, credentials, exposure and locale remain authoritative; late
results cannot redisclose a retired page or move focus. Pointer actions do not request focus. Keyboard requests are
cancelled by pointer use, focus movement, unrelated keys, departure or a superseding action, and land on the visibly
focused heading or returning control only while their action remains current.

Design sources: `history-panel.tsx`, `history.ts`, the editor caller in `private-page.tsx`, this owner document,
existing `knowledge-history` tests/harness/stories, the private history contract in
[Knowledge workspaces](../../../../docs/knowledge-workspaces.md#native-first-loop-contract), and the read-only main
reference index. Source fixtures cover bounded previous/next, sparse continuation, failed exact retry, comparison
return and deliberate focus. Test execution, typing, builds, native acceptance and keyboard/phone/desktop browser
acceptance remain unverified until the separate integration verifier runs them; the single publisher owns publication.
Existing focus-return assertions use keyboard activation; pointer actions assert no requested heading focus. The
exact-pair fixture spans pages and retries the same operands while retaining its draft and original-save assertions.

### Exact revision backlinks

A saved history row lets the owner find current saved documents that cite or copy that exact revision. Start with
the current notebook or explicitly select one from the existing owned notebook inventory. The saved row supplies the
revision ID and immutable digest. One explicit action reads at most twenty matches from the native operation. A sparse
page keeps More, a failed read can retry the same cursor, and stale pagination restarts with the same target and notebook.
The selected history row, source notebook, matches and cursor live within the editor visit and clear on owner, exposure,
address or locale replacement. The draft stays in the existing editor throughout.

Each result shows the reference role or copy provenance and identifies the matched saved source revision in its details.
The source link opens the source document's current editor and obtains fresh access through the ordinary private route.
No source document body is fetched while browsing backlinks. The mounted history regression and generated-client wire
test cover exact operands, bounded traversal, draft retention and retirement. The Kernel scenario covers cross-notebook
citation and copy, independent historical selections, scoped continuation, unauthorized reads and source trash.

Each reference result offers a repair link when the current owner can revise. The link carries a visit token.
The exact source revision, digest, reference ID and backlink target stay in an in-memory handoff bound to the
current session, exposure observation and locale. The repair view verifies the saved edge and compares its target
with a newly inspected exact replacement. Paste a same-site document or citation link, or choose the
latest public version. Exact links retain their revision, digest, passage and publication checks. Manual
coordinates remain available. Saving rereads the replacement and the current source, then sends the
existing conditional revision command with only the selected manifest target changed. The body, role, source
anchor and other references stay intact. A changed source or HTTP 412 requires selecting the reference again
from Backlinks. An uncertain command retries the original key and payload.

## Private document lifecycle

The private document URL reads native lifecycle metadata before opening the existing editor. The signed-in viewer
supplies the account coordinate; a document ID supplies neither ownership nor publication authority. Lifecycle
metadata, command reviews and credentials belong to one session/exposure/address/locale visit and are never cached
in browser storage or a shared query.

Decision: require saved edits and explicit confirmation for subtree trash and restore; show durable native counts
with explicit refresh, retain exact uncertain commands, and reopen editing only after fresh active lifecycle and
private document reads. Mounted/native/browser acceptance is deferred to the dev verifier.

The native [lifecycle owner](../../../../services/kernel/src/content/README.md#trash-and-restore-lifecycle),
[implementation](../../../../services/kernel/src/content/knowledge-lifecycle.ts), installed generated
[client declaration](../../../../packages/client/src/kernel/content/knowledge-routes.d.ts) and
[access and lifecycle contract](../../../../docs/knowledge-workspaces.md#access-and-lifecycle) were read before this
adapter design. The native [routes](../../../../services/kernel/src/content/knowledge-routes.ts) and
[schemas](../../../../services/kernel/src/content/knowledge-schemas.ts) own the HTTP contract.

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

Decision: each mounted lifecycle effect generation owns its reads, commands, completion flags and retained review.
Address, viewer, CSRF/session credential observation, operations or read-admission replacement immediately hides the
former metadata and intent and starts a fresh read. The parent session/exposure/locale owner still retires its
mounted editor. Late former completions cannot release a current read or command, retire the current visit, or
reopen editing. A former unresolved command remains unknown for its original document and is never retried against
the replacement; exact retries are retained only within the same live visit. Focused controller fixtures cover late
completion, replacement reads, current refresh and review/credential retirement; existing acceptance stays intact.

Reload reads the same owner metadata and recovers progress without submitting a command. The progress panel has an
explicit refresh control; neither it nor the controller starts polling, performs background writes, traverses a
subtree or starts another restore while progress exists. Acknowledged commands reread lifecycle once through the
existing flow. Receipts never optimistically open the editor; failed refreshes keep it closed. The route does not
provide a trash inventory.

Trashed and restoring documents render metadata and their native restore deadline at the same private URL, without
the title, body, history, transfer or publication controls. Expired windows disable new restore reviews; a late
request can still receive the native not-found response. Exact retries remain possible after local expiry because
only native authorization and retention determine whether an earlier receipt can be recovered. Restore never
implies a publication selection. After a fresh active lifecycle read, the existing editor reads the private head
again before exposing editing. Creation keeps its acknowledgement visible while the same lifecycle check runs, then
reads the new private head. Returning to the notebook rereads its outline with the existing navigation flow.

Unsaved edits and other pending authoring operations prevent lifecycle review. Confirmation locks editing and
other mutations. Document actions stay open through confirmation and unresolved commands so the writer can
cancel a review or retry the exact request. During subtree recovery the restore receipt can still name the action,
but only refresh is available. Pending or uncertain lifecycle commands join the existing departure protection.
Cancelling an unsubmitted review keeps the draft. Refresh cannot interrupt a reviewed or unresolved command.

Focused lifecycle wire and mounted acceptance tests cover subtree trash, reload with durable progress, explicit
refresh, large decimal counts, fresh-head reopening without republication, unsaved edits, exact retries, conflicts,
expiry and visit retirement. The former subtree-refusal assertions now follow the durable restore contract; other
assertions remain. The boundary fixture includes native `restoreProgress: null`. Tests run after landing in the dev
verifier, including mounted/native/browser acceptance for reload, busy subtrees and no republishing.

## First-public mounted journey

Decision: one native mounted witness pins the complete private-to-public Knowledge loop through the existing pages
and installed APIs. Content native first-loop and the focused private, publication and transfer tests remain the
source owners. The fixture is `apps/web/tests/native/knowledge-journey.host.test.ts`. Invoke it after integration
with `bun apps/web/scripts/check.ts --host tests/native/knowledge-journey.host.test.ts`. Native/browser execution
stays with the Goal verification lane.

## Notebook navigation orientation

Decision: only a focused keyboard page action or deliberate keyboard document return requests orientation;
pointer actions and ordinary observations preserve the reader's focus. One ephemeral request is cancelled by
focus movement, pointer use, another key, window departure, a superseding request or owner replacement. Embedded
navigation leaves orientation to its caller. More and Retry may orient their own branch result or failure boundary; disclosure retains focus on its expanded control;
no focus request starts a read. The organization-enabled notebook caller shares this ownership while its
commands, history and native producer keep their existing state contracts. Native page order, sparse continuation, exact-cursor Retry and explicit first-page
Restart retain their existing contracts and twenty-row bound.

Sources read before design: this owner document, `navigation-page.tsx`, `navigation.ts`, `navigation-model.ts`,
`navigation-return.ts`, `navigation-return-link.tsx`, the mounted `knowledge-navigation.test.tsx` and existing
navigation stories, the writer/reader and organization contracts in [Knowledge workspaces](../../../../docs/knowledge-workspaces.md),
and the read-only main reference index. The separate history/comparison journey retains its own focus ownership.
Source review covers every request, arrival and cancellation; execution of mounted regressions, typing, builds,
native document return, and phone/desktop keyboard and visual acceptance belongs to the integration verifier.

A deliberate return consumes the existing one-slot frontier and selected document once, then makes the existing
fresh native observation. A matching current result restores the selected document link; a missing selection or a
failed/changed reading orients its boundary only while the keyboard request still owns focus. Pointer return restores
the position and selection without orientation. Expired or changed coordinates keep explicit Restart; return stores
no page rows, body, DOM target or private data in persistent storage. StrictMode reattachment preserves the same live
request, while actual unmount and reader, locale, source, selected target or embedding replacement cancel it.

The mounted source now exercises plain and organization-enabled outlines, embedded ownership, initial/pointer
non-interference, keyboard success/failure/exact Retry, focus/pointer/key/window cancellation, selection replacement,
document return with fresh admission, missing returned selections and retired late results. The existing wire
return assertion now includes its selected document identity; the frontier, expiry and identity assertions remain.
KeyboardCompletion and KeyboardRetry stories use the actual entry component with illustrative native DTOs admitted
through the existing adapter; they are not native acceptance recordings. The extra changed paths are the shared
`navigation-focus.ts`, existing return seam/link, organization caller, and wire return test.

## In-place notebook outline

Decision: all `KnowledgeNavigationEntry` outline readers share an in-place nested outline with independent
parent-placement pages, More and exact failed-cursor Retry; the private editor declares that outline through
[Shell contextual navigation](../shell/README.md#current-workspace-navigation), retaining one central draft canvas.
Organization commands and structure history remain an explicitly opened secondary panel with their existing
bounded destination reader and immutable command intents. The owned-notebook directory remains replacing.

This migrates routed notebook reading, plain and organization-enabled entries, embedded private editing and their
workspace stories. Knowledge owns native outline and document-return coordinates. Shell owns placement and responsive
hosting; [Book reading](../books/reader/README.md) owns its in-place reading convention and transport. Neither Book
transport nor its occurrence state is imported here. No route-navigation outline consumer remains to migrate;
organization destination selection and explicit historical/compare readers are independent secondary journeys.

An explicit Notebook root action freshly reads root from a returned child/page. The Browse documents disclosure retains its already revealed branches while hidden; closing the shell phone Menu retires its mounted outline according to Shell ownership.

A branch keeps supplied order and native placement identity, including repeated document IDs. Expand reads only
that placement's first page. More appends only its parent's supplied page, including sparse continuation; an
unavailable read retains revealed siblings and its exact attempted cursor. Collapse retains revealed state and
reopen makes no duplicate read. A pending explicit read may finish while collapsed, without moving focus. Storage
is O(revealed rows), with no prefetch, refill, body read or reconstructed whole notebook. Structure replacement
conceals the outline and requires explicit Restart; permission or lifetime retirement removes all branches, private breadcrumb labels and cursors.
Root omits the native parent parameter; children use placement identity. Direct notebook entry starts at root. Document return lasts at most fifteen minutes in one in-memory slot, then requires explicit Restart. It stores one supplying frontier, selected document and placement, never rows, and freshly admits that page. A missing returned placement falls back to the branch boundary for deliberate keyboard return. An acknowledged move or definite structure conflict conceals the browsing outline until explicit Restart, without altering the command intent or starting another read.
Disclosure, continuation and retry do not replace or remount the editor; document links retain its existing dirty
and uncertain-command departure protection. Account, credential, exposure, locale and source replacement retire
all old branch callbacks and pending responses.

An admitted outline row opens the existing private creation page with its exact notebook, document, placement and
supplying structure revision. The creation page rereads the current owner-visible parent and requires destination
review. A structure conflict preserves the draft and requires an explicit reread of the same parent and renewed
review before another create. Placement depth and the current create admission bound which rows expose the action.

The standalone notebook offers rename and trash after current session and operation admission. Rename explicitly
reads the current metadata revision, holds the proposed title and exact command key through uncertain outcomes,
and requires another review after a stale revision. Trash reads one bounded page on open, search, or continuation,
keeps the applied search with the cursor, and links each recoverable root to its existing exact restore journey.
Both panels clear retained private values on visit retirement.

Sources read before design: `workspace-navigation.tsx`, `private-page.tsx`, `navigation-page.tsx`, this README,
`navigation-read.ts`, `navigation-model.ts`, return/focus seams and their tests, the installed private outline DTO in
`packages/client/src/kernel/content/knowledge-routes.d.ts`, the organization consumer/model, Shell's installed
contextual-navigation seam and pattern, Book reader's owner document and the main checkout's read-only reference
index. `navigation-reading.ts` is introduced by this migration; it was absent on the base.

Authored interactions cover independent branches, sparse More, exact retry, collapse/reopen, selected return,
retirement and one-canvas private editing. Source-only delivery leaves compiler, tests, build, native, mounted
phone/desktop/keyboard and eight-locale acceptance unverified for the separate verifier.

Changed acceptance source: `knowledge-navigation.test.tsx` now asserts retained parent/sibling rows, per-branch
continuation and disclosure focus instead of replacing child frontiers; exact operands and retirement assertions
remain. `knowledge-private.test.tsx` adds the shell-hosted draft and dirty-departure case through an optional host in
`knowledge-history-harness.tsx`. Existing organization tests/stories explicitly open their secondary command panel;
their command assertions stay intact. The navigation KeyboardCompletion story retains disclosure focus, and continued
story rows use distinct native placements. Workspace NestedOutline and IndependentRecovery use the installed shell.
Other changed paths: `docs/knowledge-workspaces.md` points the superseded outline UI contract here; the optional
private test host and existing navigation/organization story/test fixtures are supporting consumer migrations.
