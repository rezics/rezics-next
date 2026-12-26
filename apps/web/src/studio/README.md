# Studio

In **Works**, choose **New book** to [write an original Book](manuscript-workspace.md).
The opening and chapters are private documents. Saving a chapter, choosing a version for the outline
and releasing that version are separate steps. None requires a discussion.

An author can also [start from a discussion or include a Post](#hosted-author-inventory).
The Post keeps its own author and access rules, including when it appears beside original chapters.
The device drafts and discussion composer below apply to Post drafts.

Choose [Replies to my writing](../insights/README.md#replies-to-my-writing) in the Studio menu.
Find a discussion or review by title on each page and open its public reply count to read the replies. For an individual Book's publication history, use Insights.

## Conversations

Open **Conversations** in Studio to resume a private [Conversation](../../../../docs/conversations.md).
Choose an exported chat, select one exchange from a local archive, or write messages manually.
[Connect](../../../../docs/browser.md) can transfer a reviewed JSON selection to the blank import form. Apply each turn to the working copy.
Use **Edit message and references** on an AI response to link its model, release or application.
Keep models mentioned in the text under **Topics discussed**.

Choose **Save privately** to keep the entire working copy. To leave sensitive turns off the server,
choose **Review before saving**. Select a branch, replace sensitive words and choose **Preview on
this device**. Check the title, text, links and Subject associations. Choose **Save only this version
privately** to send just that copy to REZICS. Keep the original export on your device if you need
it again. Publication requires a separate review.

Choose a saved version and select turns or a branch. Anonymous review starts enabled. Review every page
of the proposed public transcript, including the title, model labels and references. Export the preview to
inspect the full JSON. Confirm permission for the selected contributions before publishing. Subsequent
private saves leave the public version unchanged. Withdraw before deleting the draft.

Choose **Conversations** under Explore on a Subject. A model opens responses by that model first.
Readers can search the transcript and follow alternate answers. To cite a passage, select up to 240 UTF-16
code units in one visible paragraph and choose **Copy citation**. The link pins the publication, message,
paragraph, offset, length and digest. Other selections copy the exact message address. **Continue privately
from here** loads the selected branch into Studio. Save it to keep a separate draft.

## Device drafts

An invited author can unlock device recovery for a private, editable Studio draft. Studio verifies the explicit
`studio_device_drafts` account grant and the native draft before opening the recovery copy. The device holds the full
working title, structured document and its media references. The encrypted record belongs to the verified account,
authorization epoch, project, Post and exact starting revision. A confirmation indicates that the device write has
settled. On this device an unlocked draft can continue in the shared Editor after connection loss. Its dedicated
offline Studio page can reopen an enrolled copy using its local passphrase after the browser page closes.

While a device write or removal is pending or failed, Studio requests the browser's leave warning. Retry uses
the latest pending edit or removal and the last confirmed storage token. A changed token stops retries so another
copy cannot be overwritten.

Online Studio checks the current grant and exact draft even if the browser reports it is offline. Connectivity
events, focus and Retry can start a new check. While a check is pending or Web cannot confirm access, Studio
keeps local edits and pauses server saves. It preserves the original read, the saved base, the authored working
copy and the newly observed head. A newer native head enters the existing comparison flow. Observed denial
quarantines the device copy. Another account or authorization epoch cannot inherit an unlock.
The standalone offline page offers explicit passphrase recovery when the browser reports offline. It acts on the
device copy and closes it when the browser next reports online. When the hint remains online through a transport
cut, the standalone page shows the Open Studio action. A remote revocation first becomes observable when a current
server check is possible.

The offline shell has a standalone client build. The Website publishes its JavaScript, styles and other assets at
`/studio-offline/assets/` without adding a client entry to the Start manifest. The standalone Editor's picker uses
the full English dataset, matching the offline interface. Authored text keeps its original Unicode content.
The scoped worker fetches up to three assets at a time and caches only the offline graph and public shell. Its
generation binds the emitted HTML and the worker's instructions, including the asset paths. Studio observes worker
activation for the life of the current draft visit. An activated shell keeps the saved draft bookmark available
while its replacement downloads or fails. An interrupted update can be retried from Studio and only an activated
replacement takes over the bookmark. First-time preparation exposes the bookmark after activation.
[Asset packaging check](../../scripts/studio-offline-assets.test.ts)

[Protected-vault cases](device-draft-vault.test.ts) cover the storage boundary. The shared verifier owns native
browser evidence for disconnect, closed-page reopen, revision conflict, account switch and grant loss.

## Book manuscript import

An author with the explicit `studio_book_import` account grant opens **Import Book chapters** on a private Hosted
Book draft. One EPUB proposes new root chapters in reading order. Ordered Markdown chapter files each propose one
root chapter. An explicit Markdown title takes priority. If the first heading contains a spoiler, use the
filename fallback instead of promoting the heading to a chapter title visible in Contents. The heading stays
in the chapter with its original disclosure. The author can include, rename, reorder and read the proposed chapters through the shared Document
reader before writing. The optional Book title and chapter languages are suggestions. Media references appear as
review notices, with available alt text preserved. EPUB chapter previews keep supported footnote references inline
and place the definitions after the chapter text in source order. The preview keeps selected files in the browser.

The preview allows one ZIP-based EPUB of up to 32 MiB and 2,048 entries, at most 64 chapters, and up to 1 MiB per
selected source document. Expanded selected input and canonical draft documents have separate 16 MiB totals.
Each Text snapshot must fit the native 2 MiB body limit. Invalid, unsupported and over-limit input fail before writing.

For an original Book, Studio saves each chapter in that Book's private drafts. For a Book started from
a discussion, it saves a private Post in the discussion's home. The author can recover a saved chapter
even if placement fails. See [chapter sources, placement and recovery](hosted-import-write.md).
Import leaves publication and reuse consent unchanged.

[Preview cases](hosted-import-preview.test.ts) · [Write recovery cases](hosted-import-write.test.ts) ·
[Native import and publication journey](../../tests/native/hosted-book-journey.host.test.ts)

## Creator center

Choose Studio from Create or the signed-in account menu. Guests return to `/studio` after sign-in.
Overview shows up to three Books in native inventory order. Select a title for Book Studio, Chapter drafts
for a manuscript’s saved chapters, or Manage books for Works. Discussion drafts offers the most recently
saved eligible discussion opening on the loaded account page and New draft when the visit can create. The two reads settle and retry independently. The overview never reads
manuscript bodies or device storage. A preparing draft list, sparse Book page or incomplete coverage cannot
establish that the account has no work.

Shell hosts one workspace rail. On phones, the current section and the header open the same menu.
Escape returns focus to the opener. A selection closes the menu and opens the named section.
Works uses `/studio?books=1` with the existing
[owner inventory](#hosted-author-inventory), exact Book destinations and bounded editing tools. Overview and Works show catalogue visibility.
History pairs it with the original creation date and the presence of a release record. A release record can describe
a withdrawal. Publication history at `/studio?section=history` opens the [exact history](#exact-book-history) of
a selected inventory row on demand. Closing it or changing pages retires its read. Insights opens
`/insights/studio`, optionally with the selected catalogue ID. The destination rechecks access.

The Drafts section at `/studio?section=drafts` groups eligible account openings and explains device-only recovery separately.
`/drafts` owns the full list, including replies and older pages. A resume link carries the Post ID to the
existing exact reader. New draft at `/studio?section=create` opens the existing creation canvas after admission.
The writing workspace replaces the overview and supplies its own outline in the same Shell host. Its route
links back to Overview and Works use the authoring departure guard, including during unresolved operations.

### Account writing

The account workspace consumes the bounded Content own-drafts inventory, opens only an explicitly selected
discussion opening, and uses the existing Studio editor,
revision history and comparison. The inventory is account scoped; it does not imply project membership. Each page
contains at most 20 rows, keeps its opaque continuation, and retries the exact failed cursor.

Studio creates a private discussion with the selected board, nonempty body, title, licence, subjects and media IDs.
The generated `thread.create` operation receives draft visibility and one stable idempotency key. Acknowledged drafts
use the current exact-resume reader and the conditional revision writer for later edits. The editor retains one
selection and one working document; it does not add a second body store.

Saving an edited discussion title uses the selected opening Post's revision in `If-Match`. Studio updates the
draft row and offers publication review with the new title after the current Thread and saved Post revision
agree with the submitted edit. A title change keeps the Thread ID.

## Structured initial drafts

This section describes the Post composer. [Original Book operations](manuscript-contract.md)
use the author's own manuscript and outline.

Decision: native creation uses the installed shared rich editor and its admitted `DocumentSnapshot` from the first
keystroke. Write and private preview retain one editor lifetime; pending or invalid snapshots cannot create or preview
an older body. Global is the initial destination. Choose a Realm from the current account’s memberships or look one
up by address, site link or exact reference. Choosing a destination pauses the first save until confirmed or canceled.
The selected title and address stay with the submitted draft during replay. The native write checks publishing rights.
Open **Licence and optional references** to select Subjects by title, link or reference. The first save includes
image references from the structured body and any additional supplied media references. Saving remains private and
publication requires its separate review. The first save and later edits use the same writing width. Actions keep the workspace's wrapping, focus and minimum
touch-target styles.

Decision: before the first save, Book and column creation share the same composer's `PostReadingBody` preview,
including the installed outline, structured-reference list and table/code inspector. The preview always describes
unsaved working content. Its reader identity belongs to the unsent body, snapshot generation, editor, preview entry,
controller, locale and caller lifetime. Body replacement, pending/invalid snapshots, Write, discard or caller retirement
retire reference/wide callbacks synchronously; returning to Preview starts a fresh reader. Title, licence, subjects
and media edits retain the current reading position. The editor stays mounted for undo and snapshot recovery.
Only a ready nonempty structured snapshot reaches the reader or create command. Saving uses the current admitted
form snapshot; sending/replay keeps the existing sealed intent, and acknowledgement preserves newer local edits.
There is one retained working snapshot and at most one mounted reader, with no body fetch, attachment/mention
resolution, fanout, polling or persistent private draft. Missing media and mention presentation uses the shared
reader's existing unavailable states; media IDs do not confer a resolved image or persisted provenance.

Sources read for this preview decision: `native-draft-composer.tsx`, this owner guide,
`studio-native-drafts.test.tsx`, `studio-native-drafts.stories.tsx`, `workspace.tsx#WorkingPreview`,
`threads/post-reading-body.tsx`, the declared module map and the read-only main checkout's `.reference/INDEX.md`.
Focused acceptance source covers rich preview, wide/reference retirement, editor undo lifetime and acknowledgement
preserving newer edits. Existing creation, privacy, snapshot and departure assertions remain in place. Illustrative
stories cover ready rich preview, working reference inspection and departure from a wide inspector; they establish
no native or visual acceptance.
Source-only review covers the diff and formatting. Test execution, compiler/build checks, Storybook/browser captures,
native creation and eight-locale phone/desktop/theme/keyboard acceptance remain unverified with the separate verifier.

The creation form contributes unsent edits to the workspace's existing departure protection. Cancel requires an
explicit local discard choice. Sending and unknown recovery retain the controller's frozen command, credential and
key; edits made afterwards remain local, and replay sends the original intent. An acknowledgement opens the exact
created Post and clears the creation form only if it still represents that submitted version. Account/session,
locale and workspace replacement retire the local editor and its callbacks. No creation transport, upload authority,
lookup or parser is added.

Sources read before design: `workspace.tsx`'s native composer and shared editor integration, `contract.ts`'s
`NativeDraftCreate`, `controller.ts`'s creation/retry and visit lifetime, `account-port.ts`,
[editing language](workspace-language.md), the shared editor/snapshot contract, Web's `document-body.tsx`, existing
native-draft tests and stories, and the read-only main checkout's `.reference/INDEX.md`.
Acceptance source covers structured first creation, preview, pending/invalid snapshots, failure and same-intent
recovery, acknowledgement with newer edits, cancellation and visit replacement. Execution, native create/continue,
keyboard and phone/desktop visual acceptance are deferred to the separate verifier. The existing language-completion
case now authors through the shared editor, and existing creation story plays wait for its admitted snapshot.

Before account publication, Studio freezes the acknowledged Post revision and digest, body, board, licence, subjects
and media IDs in a local review. Editing retires that review. Publication uses the installed conditional revision
command with the exact `If-Match`, captured session credential and original idempotency key. An uncertain outcome
retries that same intent; a new observation is a separate action. Studio reports publication only after an exact
current-post readback agrees with the acknowledged body and operands.

Decision: article publication renders only the frozen `review.articleSnapshot` through the shared structured
reader. The confirmation region names the destination and licence together with the exact revision. Show
reference groups only for supplied subjects and media. Each review owns its disclosures and wide-content
inspector. Replacement or retirement removes those views and suppresses late focus. Supplied destination,
licence and operand labels may lead presentation,
but exact IDs remain inspectable and an absent destination label stays unnamed. `StudioPublication.articlePresentation`
is a synchronous, caller-supplied label projection of that exact review. It performs no reads.
Studio can display an admitted board title or the Global place confirmed by the Thread.
The board ID and place ID are distinct. The default licence has a readable name and retains its exact value in details.
After confirmed publication, **Open thread** targets the acknowledged Thread and opening Post. A later observation
cannot change that destination. Media IDs never resolve attachments;
there are no new reads or mention lookups. Notes use the admitted document's paragraphs/lists and shared spoiler
disclosure; Studio adds no footnote schema. Consent belongs to one review object. Sending and uncertain same-intent
retry use existing controller actions; acknowledged publication and a later current observation are distinct.
The shared wide-inspector description says “document content” because the same renderer serves unpublished reviews.
Book selection, expiry, native commands, authorization and departure protection retain their existing owners.

Sources read before design: this guide's account publication and shared release sections, `publication.tsx`,
`controller.ts`, `account-port.ts`, exported Studio contracts, `threads/post-reading-body.tsx`, Web/shared
`document-body.tsx`, the declared public-entry map, existing Studio native/publication tests and stories, and the
read-only main checkout's reference index. Cost is O(document nodes + supplied operands), with one current review
and no attachment resolution or additional network requests.

Source-only acceptance: `studio-article-publication.stories.tsx` illustrates structured body, missing presentation,
unknown replay and replacement during wide inspection using the real panel and contract-shaped reviews. The focused
mounted regression `apps/web/tests/studio-article-publication.test.tsx` pins frozen structured content, missing and
supplied labels, equal-byte replacement, disclosure/inspector retirement, same-intent replay and separate later
observations. Its execution and existing Studio account/publication/retry suites, keyboard/visual inspection and
original native author-to-reader acceptance remain unverified until the separate verifier runs them. Story fixtures
are illustrations, not native publication evidence.

Hosted Books stay on `/studio?books=1`. Their selected-manifest review and hosted publish command remain independent
and atomic. The manifest freezes exact chapter bodies and required table-of-contents ancestors; later draft edits and
unselected drafts do not enter the release.

The route uses public Threads and Content entries and the installed generated operations. Native authorization,
session retirement, producer recordings and the mounted native/browser acceptance remain separate verification
responsibilities. `studio-native-drafts.stories.tsx` labels its supplied outcomes as illustrations, not native proof.

Decision: Studio owns one account-draft inventory and private creation flow, composes the existing exact-resume and
revision lifecycle, and keeps local acknowledged-revision publication separate from hosted Book publication. Studio
exact document operations use a focused Content public entry that exposes only those operations and required types;
implementation stays in Content and Studio remains the receiving owner.

Shared Studio puts the document first; Shell owns its sidebar and phone drawer.
[Editing language](workspace-language.md) owns localized feedback and evidence.

After admitting the current private draft, Studio offers **Resume editing here**. It retains one stable block ID
and block-relative caret offset per signed-in account and Post on this device. Only manuscript-editing transactions
record positions. Resume locates the block in the current editor, clamps the caret to the block if it has shortened,
and reports if the block is unavailable. A selection-only transaction preserves the manuscript and its undo history.

In Outline and statistics, the writer can set or remove a device-local target of 1 to 1,000,000 words for the
current private draft. The editor's existing locale-aware count drives progress. The preference belongs to the
current account and Post across saved revisions. Studio continues to save and review the native draft and
publication selection through their existing commands.

## Writing workbench

Decision: Book chapters and Column drafts live in the main Shell sidebar through
`ShellContextNavigation({ workspace: true, label, children })` from `shell/contextual-navigation.tsx`. Shell owns placement, the phone
drawer, dismissal and focus restoration; Studio contributes one mounted navigation subtree, never a second aside,
responsive disclosure or navigation column inside the content width. The center chooses between retained document,
creation and Book organization canvases.
On phones **Table of contents** opens that same workspace menu from the Book header. The rail or menu
brings the current chapter into view when the document has one placement. A switch review identifies
the selected destination by its displayed title. The source ID still determines which document opens.
A private save leaves the reader version unchanged.
Book parts retain their native nested order. The draft inventory lists only documents not already placed in that
outline, avoiding repeated chapter navigation. Column series context stays distinct from independent articles.
Both inventories use `studio-draft-navigation.tsx` for document rows, current-document highlighting and compact
visibility descriptions. Each draft button's accessible name includes its visible title and status. Choosing
the current draft uses Shell's focus handoff to restore the existing editor's focus and selection after dismissal.
The original `pages-studio-workbench--book` story renders this same workspace and controller in AppShell.

Apply the shared [navigation and working-context rules](../../../../packages/ui/README.md#navigation-selection-and-working-context).
The central canvas leads with current document or organization context and its available primary task. Version
inspection provides an explicit return to the same editor; technical revision evidence stays secondary. Publication
inclusion, review and confirmation remain a separate central task, never navigation controls. An unavailable native
publication or history capability stays visible and truthful in both mounted workspaces and fixtures; layout does
not grant it. Phone return follows the existing current canvas/departure owner rather than remounting writing.

Decision: Book and Column use an explicit document/creation canvas choice, retaining one selected editor and one
lazily mounted unsent form outside Shell navigation; first-save acknowledgement clears only its submitted version.
The header's **New draft** opens the central creation canvas, including when navigation is collapsed. Idle workspaces
show their empty canvas until that action. Native creation composes and previews its structured body there; simple
creation retains the installed title-only blank-draft command, with body editing and preview after first save.
Each has exactly one form owner. **Return to documents** hides creation without discarding it. Returning to the same
selection performs no read and preserves Write/Preview/history choice, saved-version confirmation, caret and undo.
Reopening creation restores its own form, metadata, editor and selection. Hidden owners are inert and outside the
tab order; their reading inspectors retire on hide and reopen as fresh readers.

Decision: Book add, rename, move and removal share one central organization form owner in `workspace.tsx` through
`book-organization-canvas.tsx`; the sidebar contains document rows, part disclosure chevrons, active-row highlighting
and ellipsis menus for native organization actions. Publication inclusion belongs beside the central publication
review in `book-publication-selection.tsx`, retaining explicit chapter, part and whole-Book choices. Opening a document
never changes its publication inclusion. Structure identifiers and placement capacity remain in collapsed details.
Opening an action uses Shell's admitted-selection handoff, so phone Menu dismissal cannot destroy its fields. The
selected document editor remains mounted and inert while hidden. **Return to documents** deliberately restores that
same editor, selection and Write/Preview/history choice without a read; it retains the organization draft. Hidden
organization fields and their Select popups are inert. Column keeps its article navigation and creation workflow.

Navigation overflow uses public `Menu` from `@rezics/ui/menu`, sharing desktop dropdown and phone-sheet behavior.
Book parts use controlled `Collapsible` with `keepMounted` panels so collapsing a parent retains nested disclosure
state. Book and Column lists use context-free `SidebarMenu` and `SidebarMenuItem`; Shell alone owns the sidebar
provider and drawer. Post and part rows use buttons for in-place actions. Original chapter titles link to
the [exact outline placement](manuscript-workspace.md#chapter-drafts-and-the-outline) for a fresh owner visit. Studio keeps capped native-depth indentation, wrapping titles, touch-sized rows, current-document treatment
and visibility descriptions; shared primitives own menus, disclosure semantics and list structure.

Opening organization from dirty document work uses the existing Save and switch / Discard and switch / Keep editing
review. A cancelled review cannot resume after a late save. Changing an organization action or selecting another
document while organization values are dirty requires Discard and switch / Keep changes. Returning to the same
document hides compatible values without discarding them; reopening an unsent placement after saving binds the current
exact saved selection. A pending command remains reachable even after editing that document again, without
discarding its newer text. Cancel explicitly discards unsent organization work. Only one organization draft and one
selected editor exist per visit; account/session, locale and visit replacement retire their owners together.

Submission resolves the current catalogue, occurrence, parent and anchor through the existing bounded index and
checks saved chapter eligibility and placement capacity/depth again. A structure refresh never keys or resets the
form. Missing or invalid operands stay visible for correction or cancellation. Pending/unknown organization remains
reachable from the header, contributes to departure protection even while hidden, and uses only the controller's
frozen native intent on retry. Authors may prepare newer fields while a command settles; acknowledgement clears
only the submitted form version, preserving newer local values. Quick native moves, pinned versions, publication
selection and frozen public editions keep their installed owners.

Sources read before this choice: this guide's Writing workbench and Direct Book moves, `workspace.tsx`,
`book-organizer.tsx`, `book-toc.ts`, `contract.ts`, controller organization/retry and selection/save owners,
`studio.css`, focused placement/selection/continuity tests, workbench fixtures and stories, Shell's contextual
navigation/selection owner, and the read-only main checkout's `.reference/INDEX.md`. This is a local presentation and
lifetime change with no command engine or producer dependency.
Focused source acceptance in `studio-book-placement.test.tsx` relocates existing field/locale assertions to the
central form, preserves exact native command assertions, and adds navigation unmount, newer-edit acknowledgement,
unknown replay and current-structure rechecks. `studio-workspace-continuity.test.tsx` adds dirty organization entry,
cancelled late save, caret/editor return, incompatible dirty switching and pending replay beside newer document work. `studio-book-selection.test.tsx` supplies
the new presentation callback with all selection assertions unchanged; the mounted outline in
`studio-hosted-draft-picker.test.tsx` supplies the same callback without changing its attachment assertions. `BookOrganizationDraft` is the named retained
form story. The code-only window permits source edits and commits only. Formatting, compiler, focused tests,
Storybook/browser/captures, native phone/desktop/keyboard interactions and original/promoted acceptance remain
unverified and belong to the separate verifier.

Opening creation from a dirty selection uses Save and switch / Discard and switch / Keep editing. Pending snapshots
and uploads retain their existing save/discard restrictions; a cancelled switch cannot resume after a late save.
Changing the selected document uses the same controller guard and retains the independent unsent form. Creation and document drafts
contribute to departure protection while hidden. Sending or unknown creation retains its original command and explicit
replay; the retained form remains reachable. An acknowledgement opens the saved document only when it clears that
form version; newer unsent edits remain in creation. Account/session, locale and visit replacement retire both owners.
Publication, Book activation and producer authority keep their installed controllers.

Sources read before this choice: this guide, [Shell current workspace navigation](../shell/README.md#current-workspace-navigation),
[shared editor and document body](../../../../packages/ui/README.md#editor-and-document-body), `workspace.tsx`,
`native-draft-composer.tsx`, the controller's open/discard/save/create/retry owners and `contract.ts`, focused workspace
and native tests, native/rich-create and ordinary workbench stories, Shell's contextual navigation and Menu owner,
and the read-only main checkout's `.reference/INDEX.md`. This is a local placement/lifetime choice.
Focused acceptance source adds Book/Column dirty creation entry, pending snapshot/upload restrictions, retained
simple/native forms and selected editors, history continuity and same-intent creation replay with newer edits.
Existing language, native first-save and rich-preview assertions remain, with explicit entry and cleared-form reentry.
The original Book/Column story IDs remain stable; named creation stories cover both simple profiles.
Remaining exception: simple creation has no unsent body command. Shell owns the installed admitted-selection
handoff for Menu dismissal. Real first-save, dirty switch/cancel, preview/history, original native authoring, keyboard and phone/desktop acceptance at the original
URLs remain separate verifier work, as do compiler, tests, build and browser/capture execution.

The editable title leads the writing canvas. The toolbar reports save progress and offers Save, Preview or Write
and the history toggle. It scrolls with the page on short screens. Book outline import follows the editor.
Choosing Preview focuses the private reader. Escape from the reader or Write returns to the editor.
When available, Publication opens and focuses the review area. It makes no selection or publication request.
Chapters show their titles and inclusion choices. Their menus expose the exact revisions and digests.
In a Book release review, **Inspect version** reads one pinned chapter at a time through the admitted
Post revision or manuscript reader. Switching occurrences, replacing the review or leaving the visit retires
the read. A failed read never substitutes another version. **Publish reviewed chapters** confirms an
original manuscript release. Reused Posts, notices and withdrawal keep the separate acknowledgement.
The receipt leads with admitted reader links and keeps revision IDs in details.
If a selection, document or continuation is available, Return to documents hides the unsent composer.
New draft reopens the same form.
During creation, the submitted title, destination and replay action stay together in the form. The workspace
retains recovery when the form is hidden. Version history is a
secondary disclosure opened only by an explicit action; it temporarily occupies the canvas and closes back to the
same writing canvas. Opening history requests its first bounded metadata page only when none is retained. Reopening
keeps the admitted page, inspected version and copy confirmation; explicit First/Previous/Next and retry keep their
existing controller semantics. Closing retires history readers, inspectors and pending keyboard focus, while the
bounded metadata and confirmation stay local. History does not silently copy or reload a draft. Copying a saved
version still requires its separate current confirmation and is the deliberate editor replacement. Locale
replacement retires the list, inspected body, copy review and page coordinates together. Reads that finish after
the URL locale changes are ignored even before the replacement view renders.

One selected editor stays mounted across preview and history, preserving working text, undo, upload ownership and
authoring selection. Closing Preview or history restores the last title selection or body caret, with a single
selection update preserving the anchor and focus order. A deliberate saved-version copy starts the replacement
editor without restoring a detached caret. Keyboard opening
orients to the history heading; pointer opening keeps the initiating control. Draft selection uses the existing
save/discard/keep-editing guard and current command permissions. The supplied rich working preview and first-save
composer retain their existing snapshot and native command owners.

Draft maintenance, exact saved provenance and publication remain secondary. Unsaved text and discard
confirmation keep draft actions visible; active publication review and acknowledgement keep publication visible.
Unknown commands and exact retry remain visible outside disclosures. Book-start recovery stays outside both disabled
fieldsets so its frozen same-intent retry remains actionable. Missing titles keep localized untitled/unavailable
presentation while the title input remains empty. Publication, final whole-Book binding, native activation and producer
contracts retain their existing owners.

Cost: one selected editor, no additional document store, one existing bounded organizer and history page, and no new
fetch effect, polling, per-row body hydration or prefetch. Creation and editor owners stay in the central canvas;
Shell contributions contain document choices, release selection and concise bounded organizer actions.
One visit-local organization draft stores only fields and exact identities, with no body copy or per-row form owner.

Source-first choice: commit product and focused acceptance source; diff/format review only. Compiler, tests, build,
browser/captures, old-editor parity, native acceptance and eight-locale phone/desktop/keyboard verification are deferred
to the separate verifier. Story IDs remain stable. Stories illustrate supplied responses, not native publication.

Sources read before this layout decision: this guide and [editing language](workspace-language.md), `workspace.tsx`,
`studio.css`, `workbench-region.tsx`, `workbench-copy.ts`, `book-organizer.tsx`, `revisions.tsx`, controller exports and
version/save/selection entry points, `contract.ts`, route callers, the shared rich editor's props and focus lifecycle,
`hosted-draft-picker-view.tsx`, Shell's README and AppShell, ordinary workbench stories and focused workspace,
working-preview and native-draft tests, the declared module map and the read-only main checkout's `.reference/INDEX.md`.
The brief's legacy editor comparison is behavioral guidance (one document/preview frame, selection-backed preview,
state-preserving reconfiguration); its named commit and paths are unavailable in this checkout's legacy refs, so no
legacy source is ported and old-editor parity remains unverified.

Focused acceptance in `tests/studio-workspace-continuity.test.tsx` covers Book/Column selection from one context
contribution, unsaved text/undo/caret across Preview and history close, explicit bounded history reads, protected
replacement, and dirty-switch choices. Text-caret restoration excludes file controls and retired editor generations.
`tests/studio-workspace-language.test.tsx` retains its locale, autosave, unknown-intent replay and publication assertions;
its navigation helper follows Shell placement. `tests/studio-native-drafts.test.tsx` replaces only the obsolete local
disclosure layout assertion and helper. Ordinary workbench walks cover both profiles; native phone/desktop keyboard
stories use AppShell and the concise toolbar. First-save rich-preview story assertions retain their existing owner.

### Leaving the workspace

A change to the Studio route or to its query-selected draft, Book or task uses the existing authoring departure
dialog. Stay retains the writing canvas, editor selection and exact unresolved command. Leave retires the visit
and its local retry controls. A submitted write may still settle on the server. A clean workspace can leave
while a read is pending and after a verified Book start. Browser reload and tab close use the native warning.
The draft-switch decision stays inside the selected workspace and keeps its deliberate Save option.

Studio owns the selected-workspace coordinate and the classification of writes, local edits and uploads. Threads
owns the reusable dialog, locale guard, router blocker and browser warning. The account route’s Books link enters
the router blocker through the same route. Hosted chapter editing also uses the shared decision when returning
to the Book task. Stay keeps the mounted chapter and its retry. An accepted return retires the chapter and
restores focus to the opener inside the still-mounted Book outline.

Feed and Discussion owns the shared departure dialog. `DepartureDialog` currently uses registration-level
messages for the title and provider-level messages for navigation descriptions. An embedded Studio under
another provider would need the selected registration's pending or unsaved description. Standalone Studio
supplies all three strings through its own boundary.

## Atlas references

In a Blocks manuscript, Book opening or Post draft, choose **Atlas** or type `/atlas`. Find a release
or paste its link. Pin the selected revision to keep the same Atlas in a chapter, or choose to follow
subsequent releases. Studio stores the reference and any note you write. The map, its media and the
reader's route stay outside the chapter. Editing or removing the block changes only the working draft.

Draft, saved version and publication previews open the referenced release with exploration saving disabled.
An author can see sources their readers cannot. Each reader still needs access to the Atlas and the
original Post. A missing source does not prevent reading the chapter or editing its reference.

## Interactive chapter choices

Open an original manuscript chapter or an editable Post chapter in a Book. Put the caret in a top-level
paragraph and choose **Reader choice** beside Atlas, or type `/choice`. A choice between two sentences
splits the paragraph. An existing selection, list, quote or table cannot be replaced with a choice.

Write each option in the chapter language. Open the next step under the option to choose what follows.

- **Keep reading** continues in this chapter until the next choice. When all options continue, the author
  can allow several selections and set a minimum and maximum.
- **Go to a chapter** jumps to that placement. **Visit a chapter and return** also remembers where to
  resume. At the end of a visit the reader can return to the remaining text.
- **Return or finish** resumes the previous visit immediately, or finishes if there is none.
  **End the story** finishes immediately, including during a visit.

### Pick a destination

Find a chapter by title or number. **Load more chapters** reads the next page. After typing a
title, **Search later chapters** continues through up to 25 more pages, stopping at the first
matching page. Chapter numbers and part names distinguish placements of the same source.
The picker reads titles on demand. Editing a caption preserves a target that is still outside
the loaded pages.

In the chapter editor for an original Book, choose **Create a chapter** to write a title and opening
text, or **Use an existing draft** to place a saved manuscript again. **Add to Book** appends the
private chapter to the outline immediately and selects it as the destination. Cancelling the choice
leaves the new placement in place. Retry an uncertain result with the same request. If the outline
changed after the document was saved, reopen the Book and find the saved text in **Chapter drafts**.

### Remember a decision

Under **Reply and rules**, add a reply or choose when to show or enable an option. All conditions in
a group must hold. Effects run in the order of the chosen options, then in their listed order within
each option. Flags and counters share names throughout the story and start at zero.

- Choose **Flag** under **After selection**. Name it “Has the lamp” and choose **Remember**. A later
  option can require “Has the lamp” to be **Yes**. Choose **Forget** when the lamp is lost.
- Choose **Counter** to add a number to “Trust” or set it directly. Reuse a name from the chapter or
  use **Find in a chapter** to look up a flag or counter elsewhere in the Book.
- Turn on **Remember this option** to check the exact decision later. In a later condition choose
  **Previous choice**, the numbered chapter and the option. **Chosen** and **Not chosen** apply to
  that placement. In [Atlas Studio](../atlas/studio.md) the picker can link any option and also
  offers a deliberate choice to include every placement.

### Write a conditional passage

Choose **Conditional passage** or type `/variant` at the caret. Selecting plain paragraphs first
uses them as the default text. Write each alternative and its conditions. Leave a blank line
between paragraphs. Put the most specific alternative first. The first alternative that meets
all its conditions wins, and the default text applies when none match.

Use **Edit passage** or **Edit choice** to revise, move or remove the block. **Place after** offers the
chapter start and the other top-level blocks. **Copy as new** inserts an independent decision or
passage below the original. Each option or alternative gets a fresh identity. To place the same
source at a second point in the Book, use **Use an existing draft** in the destination picker.

### Translate decisions and passages

Open the target language’s working draft, or start a new chapter draft. Choose **Translate**, then the
source chapter and language. Studio reads the saved manuscript head or the exact authorized Post.
Review each [story block](../../../../packages/narrata/src/choice.ts) alongside its source. Studio
marks changed rules, reordered options and missing text. Write the new translations or explicitly use
the source wording. A change that removes translated lines needs confirmation.

**Apply** brings the choice order, destinations, limits, memories, conditions and effects into this
draft. Stable option and alternative identities keep existing translations with the right decisions.
Ordinary paragraphs and media keep their order. Check where new blocks landed and move them as needed.
Keep conditional passages in the same order and between the same decisions in each language. Use
**Undo** to restore the working draft in one step.

Save the draft, then [associate its saved version with the chapter language](#chapter-body-language-associations).
Each language retains its own title, prose, replies and reasons for unavailable options.
A wording change keeps the decision identities.

## Draft trials and route inspection

Follow [Play an unpublished chapter](manuscript-workspace.md#play-an-unpublished-chapter) for the
author workflow. [TrialHost](narrata-trial-entry.tsx) keeps the editor mounted and loads the panel on
demand. A trial belongs to one editor, owner session, Book placement and language. Its history,
recorded inputs and chosen opening live in memory. It uses the [reader passage](../narrata/passage.tsx)
and shared interpreter. Atlas receives only decisions on the current trial path. The trial has no
reader save, Library or publication command port.

[DraftSource](narrata-draft.ts) pages the private outline and reads the exact occurrence, selected
language, revision and body digest. The server rechecks the owner and authorization epoch on private
reads. [TrialBook](narrata-trial-session.ts) freezes the outline revision and overlays the working
body only at the active placement. A resumed trial keeps that copy. Replay captures a new one.
A session change or loss of the active placement retires the trial. A transport failure preserves
the last action for retry. Missing destinations remain distinct from interrupted reads.

[Trial routes](../../../../packages/narrata/src/trial.ts) record the entry and ordered occurrence,
decision and option IDs with each expected transition and destination. Replay checks each input
against the current decision and stops at the first divergence. The last observed ending, return
or unanswered decision also belongs to the route. Adding a choice after an ending is visible even
when all earlier inputs still match. A paused failed replay keeps the remaining inputs for the next
attempt after the author repairs the draft. Labels can change freely. The
inspector exposes the route and any failing step under **Source details**. Simulations use a local
starting decision and supplied values. They never enter the saved route set or the coverage report.

Sampling tries recorded routes first within 512 steps. It then explores in deterministic breadth-first
order, up to 24 routes, 32 steps per route and 192 moves in total. Manual replay uses the entire
selected route. A repeated position with different values or a different return stack can lead
somewhere new. The inspector warns about a repeated state only when the checked transitions show
no path from it to an ending. Coverage counts options tried at observed decisions. Inspect incoming
links separately, in batches of 20 chapters. A missing incoming link is reported only after a
complete scan of the available placements.

[Release diagnostics](gamebook-release-source.tsx) use the rejected candidate’s placement and
language. [Source links](narrata-source-address.ts) carry a focus hint. Studio independently admits
the placement and translation before opening the field. Conditional rule comparisons can identify
the group, row and field within the option. The
[publication checks](../../../../services/kernel/src/content/hosted-chapters.md#gamebook-releases)
own release acceptance for direct, prepared and single-chapter changes.

In [Author with no books](https://storybook.rezics.com/?path=/story/pages-studio-manuscript--empty-author),
create a Book, save a chapter and add it to the outline. Open **Edit outline**, edit that chapter
and insert a choice. Create a destination in the first option and leave **Keep reading** on the
second. Play both paths, save the chapter and use **Review outline change** to pin it. Publish
the Book opening, select both chapters and choose the first as the Gamebook starting chapter.
The preview checks the selected versions and keeps the release in this story until reload.

The [Play a draft stories](../stories/content/studio/narrata-trial.stories.tsx) cover two routes
through a shared chapter, a [delayed opening](https://storybook.rezics.com/?path=/story/connected-studio-narrata-trial--delayed-opening)
at the third placement, an interrupted read, a blocked return, an unlinked appendix, a loop and
a bilingual release with an omitted destination and a changed rule.

## Working preview

The native first-save preview and the acknowledged-draft preview use `StudioDraftPreview` for the region, title
and working-state notice. Each caller admits its own snapshot and reader lifetime. The acknowledged-draft caller
also supplies the exact saved provenance and pending-snapshot feedback.

Version Browsing stories mount the installed Studio workbench for both Book and Column. Prepared history
metadata opens the existing history canvas. The stories use supplied version and save responses and exercise
the same toolbar, preview return and copy review as Studio.

Decision: working Book/column preview composes the public `PostReadingBody` over `selected.body`; each body,
saved-source or editor replacement starts a fresh reader visit, including equal-byte reloads and same-document save
acknowledgements. Title edits preserve that visit. Returning to Write retires reader disclosures, references, wide
inspection and late focus/clipboard effects while the mounted editor keeps undo, uploads and unsaved changes.
Pending or invalid snapshots withhold the reader rather than presenting an older body as current. Dirty preview
keeps its unsaved explanation; the separately labelled current saved draft shows only saved provenance, never a
claim that working edits have that revision or digest. Save, publication and uncertain replay keep their controller.

The supplied `presentation.reader` provides admitted images, mentions and labels; shared controls use all eight
interface locales. Missing media stays unavailable and absent references stay absent. Account/source currentness,
selection generation, body/source identity and locale fence callbacks before replacement renders. The shared reader
owns one bounded projection and one inspector; Studio adds no reads, scans, body copies or second editor. Wide
content uses the canvas width while the shared reader owns prose measure, overflow and inspector recovery.

Sources read before design: `workspace.tsx`, `revisions.tsx`'s `RevisionBody`, public
`threads/post-reading-body.tsx`, `contract.ts`'s `StudioPresentation`, `controller.ts`'s selected/currentness/save
lifecycle, this README, existing workspace language tests and ordinary workbench story fixtures, and the read-only
main checkout's `.reference/INDEX.md`.

Source-only acceptance adds `tests/studio-working-preview.test.tsx` and extends the ordinary workbench stories with
explicitly illustrative native-format structured bodies in `kernel/fake/studio-workbench.ts` (the only additional
implementation path). Existing language assertions remain, with reader/provenance assertions added. The verifier
separately runs that suite and `tests/studio-workspace-language.test.tsx`, plus mounted Book/column authoring,
keyboard, phone, themes and all eight locales. Tests, typing, builds, browser and capture remain unverified in this
source attempt.

## Revision conflict recovery

A stale draft save leaves the working editor and its undo history available. **Review revision conflict** makes an
authorized read of the current head for the same draft and compares changed text by stable block ID. The writer can
copy an unsent passage, close the review, or continue editing. Closing the review leaves both bodies intact.

The review owns its read lifetime. A canceled or retired review discards late results, and a comparison never
advances the writer’s original save baseline. Reopening the draft through the existing Studio flow loads the
current head after the writer has chosen how to keep their unsent changes.

## Saved-version language

Decision: Book and column version comparison uses complete `studio_revision_*` messages in all eight launch locales,
reusing shared history and cancellation messages. Replacement review names the supplied title and localized saved
time, with separate complete prompts for clean and dirty working text. Titles, exact IDs and digests remain intact;
each saved time retains its exact native datetime and an inspectable unmodified timestamp. Comparison shows the
selected exact version beside the current saved draft, while unsaved working text stays in the editor. Copy remains
a deliberate draft-only action under the existing permissions, pending/upload and unresolved-command guards;
publication stays separate.

The comparison summarizes visible title changes and added, edited, removed or reordered top-level blocks from
the two admitted saved revisions. Stable block IDs establish correspondence. Edits use structured node
equality. Reordering counts only when the relative order of retained IDs changes. The summary displays
aggregate counts based on the two loaded snapshots.
The compact rows draw on [affectUI Change Summary](https://www.affectui.com/components/change-summary).

Decision: saved-version navigation keeps one native metadata page of at most 20 rows, eight predecessor
cursors and one staged address. Previous, Next and explicit First commit their coordinate only after success;
retry reuses the failed cursor, including a null first-page cursor. Sparse pages remain continuable, and generic
unavailability never infers cursor expiry. No page/body cache, refill, prefetch or row read is added. Comparison uses
independent shared structured/wide-content reader visits. Copy review binds the inspected exact version and working
document; replacement refreshes the review and requires another deliberate acknowledgement. Copy retains history
position through later saves of the same document; only explicit navigation changes the admitted page. The current
saved reader retains its own disclosures while another exact version is inspected. Saved times use the interface
locale with the exact native datetime and technical identity preserved.

Sources read for bounded browsing before design: this Saved-version language section, `revisions.tsx`, controller
versions/inspect/restore and their selection callers, `contract.ts`, `post-revision-headers.ts`,
`threads/post-reading-body.tsx`, the existing saved-version/header tests and `publication-body.tsx`.

Sources read before design: this owner document, `revisions.tsx`, `controller.ts`, `contract.ts`, the workspace caller,
`tests/studio-post-revision-headers.test.tsx`, the existing Studio mounted fixtures and Web's
[acceptance](../../../../docs/goals/web.md#acceptance).
The native one-page header continuation and explicitly selected body reader already support this workflow.

An author comparing two exact versions of the same private Post can apply one changed top-level paragraph to
the saved draft. The action uses the paragraph's stable ID and is available with a clean working editor.
Content compares the complete selected paragraph with the current head and retains the current sibling blocks.
Studio accepts the exact saved revision receipt, retains the editor on a selected-paragraph conflict, and uses
the original command key when the result is uncertain.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test src/studio/version-navigation.test.ts
 tests/studio-version-browsing.test.tsx tests/studio-saved-version-language.test.tsx
 tests/studio-post-revision-headers.test.tsx`. Existing saved-version assertions remain, with only localized date
presentation, catalogue size and explicit navigation labels updated. Focused additions cover bounded coordinates,
failed Previous/First retry, sparse continuation, independent reader IDs/disclosures, tab and post-save position
retention, stale copy review, locale/admission retirement and late keyboard focus. The illustrative `studio-version-browsing.stories.tsx` uses the
installed controller/view, native-shaped metadata pages and separate exact body replies for both profiles. Its named
states are comparison, empty-with-next, failed Previous retry and dirty draft copy review; locales and viewports are
selected manually. Native authoring/comparison/copy, keyboard and phone/desktop visual review, original Book parity,
Storybook, compiler and promoted-commit acceptance remain unverified. This source-only delivery inspects the actual
diff and transitions; it submits no optional test, typecheck, build, browser or capture.

## Native author outline window

Decision: keep a separate exact-revision, one-page author outline reader, now consumed by read-only Book history;
root append uses the separate bounded visit described below. `hostedOutlineWindowNative` uses the authenticated session BFF and the installed
generated outline route. Its request carries the admitted catalogue/kind/revision/source and an opaque cursor;
the acting private viewer comes from the prepared session. Both boundaries keep no-store and request cancellation.
The closed response admits at most 20 slots with nonnegative safe-integer sibling positions, including positions
beyond 511. Withheld slots retain only native addresses, kind and availability. Missing parents, labels and targets
are never synthesized, empty sparse pages keep their continuation, and each call makes exactly one native request.

`HostedOutlineWindow` is the page owner for the mounted history inspector. It keeps only the current page, retries
the failed cursor exactly, and permanently retires on session replacement (including the same account), aborting requests and discarding late
responses. A caller disposes it on departure or supplies the owning workspace's currentness predicate. Its page wire
is separate from `HostedBook`: no partial or withheld page becomes an editable whole tree. The existing complete-tree
reader still drains the exact stream, refuses unavailable slots or more than 512 placements, and retains the legacy
position, dense sibling, parent and depth checks. Replacement commands and the mounted editor keep those bounds.

Sources read before design: `hosted-contract.ts`, `hosted-native.ts`, `hosted-actions.ts`, this Book owner document,
the installed `hosted-chapters-routes.d.ts` outline declaration and `hosted-chapters-reads.d.ts`, Content's
[Book author outline contract](../../../../services/kernel/src/content/hosted-chapters.md#author-outline), and the
existing complete-tree fixture, inventory/history callers and session provenance source. The generated route is
already present on the base; no merge, cherry-pick, public-reader or Backend change is needed.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-hosted-outline-window.test.ts
tests/studio-hosted-outline.test.ts`. The new source fixture pins exact URL/cursor, one request, positions beyond 511,
safe-integer and closed wire admission, withheld slots, sparse pages, exact revision matching, cancellation, native
failure categories, exact retry and credential retirement. Existing assertions remain unchanged. Source verification
formats changed files and runs one affected Web typecheck. Browser, native, Storybook and broad checks are deferred.

## Bounded saved-chapter root append

Decision: add a separate bounded root-append visit from each owned Book entry before complete-tree loading; reuse
`HostedDraftPicker` and `HostedOutlineWindow`, freeze exact reviewed intent for same-key replay, and keep
acknowledgement separate from readback. Stale refresh retains saved choice/title and requires fresh review; the
editor and publication engine remain unchanged.

The additional owned-Book link opens `/studio?catalogueId=…&append=1` with the existing native viewer comparison.
It reads only one exact owner-head outline page, never the Book Post, complete structure or publication. The author
explicitly opens the existing account picker and selects one saved own discussion opening. The exact Post port and
picker retain their existing owner, revision, body/digest and session admission; no second inventory or parser is added.
Review displays the saved body, timestamp, Post/revision/digest and editable chapter title. Preparing review freezes
catalogue, expected head, a fresh route-bound occurrence, exact target/title, original key, CSRF and session intent.
Editing retires review. Unknown results only replay that frozen command; stale results preserve selection and title
for an explicit owner-head refresh followed by a new review and fresh occurrence/key. There is no automatic rebase,
resubmission or publication.

The private CSRF/no-store BFF uses the installed `$appendRootChapter.post` and admits the closed HTTP200 receipt
without the complete-tree `command()` helper. Acknowledgement is final even when separate outline readback fails.
The returned revision binds a new bounded window; readback recovery retries only its exact failed cursor and cannot
submit another append. Each explicit page request replaces at most 20 rows, retaining sparse continuations and native
large sibling positions without refill, draining, per-row reads or synthetic labels. Partial, withheld and oversized
windows never enter `HostedBook` or its replacement editor. Existing 512-placement/depth limits, working drafts,
dirty-editor protection, Book/article publication and frozen public reading keep their contracts.

The route owns departure/locale/credential lifetime; source, account and session incarnation changes permanently
retire the visit, picker, selection and window, abort requests and fence late commands, reads and focus. All actions
use shared controls, wrapping labels and distinct `studio_root_append_*` messages in all eight launch locales.
Review, recovery and explicit next-edit orientation request keyboard focus only while the initiating focus remains;
later focus, pointer or Tab navigation cancels that request. Next-edit success returns to the saved-draft heading,
and review editing returns to the title field. The shared draft-command continuation below also applies to append.

Sources read before design: this owner, the [native bounded-root contract](../../../../services/kernel/src/content/hosted-chapters.md#bounded-root-append),
[Web outcome and acceptance](../../../../docs/goals/web.md#acceptance), installed `hosted-chapters-routes.d.ts`,
`routes/studio.tsx`, `hosted-contract.ts`, `hosted-native.ts`, `hosted-actions.ts`, `hosted-inventory.ts`,
`hosted-draft-picker.ts` and its view, `hosted-outline-window.ts`, `post-document-port.ts`, `hosted-workspace.ts`,
workspace/structure callers and existing picker/outline regressions. The base already has the generated append
operation and bounded readers; no generator, Client declaration or native changes are needed.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-hosted-root-append.test.tsx
 tests/studio-hosted-draft-picker.test.tsx tests/studio-hosted-outline-window.test.ts tests/studio-hosted-outline.test.ts`.
The authored mounted regression covers the inventory entry, exact reviewed command and receipt, same-key replay,
stale refresh preserving choice/title, sparse/large-address paging and exact failed-cursor retry, acknowledged append
with failed readback, same-account replacement, departure/late results and retained complete-tree refusal bounds.
Source verification is changed-file formatting, message key/argument parity, one explicit changed-UI path detection
and one affected Web typecheck. Native, keyboard/phone/desktop, legacy parity, browser/Storybook, broad suites and
promoted-commit acceptance remain separate verifier obligations.

## Stable draft outline anchors

Decision: insert and move use the bounded point visit with one replacing page and explicitly observed
source/parent/before anchors; native owns cycle, depth and admission. Exact updates and single-chapter publication
keep their separate reviews. Switching between draft changes and publication retires the previous selection and
refreshes owner pointers; batch activation remains separate.

The owned Book inventory offers `/studio?catalogueId=…&points=1` with its native viewer comparison before any
complete-tree read. The separate point visit uses the existing picker and one replacing outline page of at most
20 body-free occurrences per explicit request. Opaque continuations, sparse pages, large sibling addresses and
same-cursor retry retain the bounded window contract. Only an available, displayed occurrence can become a move
source. Only an available, displayed part can become a parent; root is an explicit destination. An observed sibling
under that parent can become the before anchor, or the author chooses parent end. Selected anchors retain their
supplied human titles, stable IDs and exact draft revision across page replacement. Reobserving the same parent
preserves a retained before choice, which still requires its own current observation. Changing parent clears it.
The view shows the supplied parent ID, kind and zero-based sibling position without rounding, clamping or inferring
hidden ancestors or depth. It never scans descendants, enumerates destinations or refills a sparse page.

Move review freezes the catalogue, expected head, source occurrence, parent/before IDs, original sender,
idempotency key, CSRF and session/locale intent. A move preserves the occurrence identity and saved chapter versions;
it moves a part's subtree without loading its descendants. Native decides cycles, depth, admission and adjacent
no-op behavior. Removal separately reviews the chosen occurrence and explicitly removes its whole subtree from the
draft without inventing a count or erasing saved documents and historical versions. Switching operations retains only
the active source and placement anchors, rather than accumulating selections from previous tasks.

The chapter picker reads only the deliberate selection through `post-document-port.ts`. The page displays its
saved body, timestamp, revision and SHA-256. Insert review freezes the fresh route-bound occurrence, title and exact
chapter target as well as the destination anchors. Unknown results replay the original command, sender and credential
with native current authorization. A stale result preserves the original identities, titles and observation revisions
but marks each anchor unconfirmed, even when owner refresh returns the same head. Explicit owner-head refresh,
current-page observations and fresh review precede any new intent/key. Insert/update chapters additionally require
an explicit reread of their original exact saved version; the latest chapter head is never substituted.
The private authenticated CSRF/no-store BFF validates the request union and calls the installed generated
`$insertDraftPoint.post`, `$moveDraftPoint.post`, `$updateDraftPoint.post` or `$removeDraftPoint.post`. External
receipts and pages retain HTTP validation; no Client declaration, complete-tree writer or native changes are needed.

`hosted-draft-point-lifecycle.ts` owns shared root-append/point replay, stale refresh, receipt and retirement.
An HTTP200 receipt acknowledges the write independently of observation. Its exact revision, including historical
replay, selects a new bounded window; failed readback retries only that exact page and never resubmits the command.

Decision: after acknowledgement, both callers offer explicit Next edit. It discards the sealed command, title,
selected saved version and all point anchors, closes the picker and retires the receipt window before one native
owner-head read. Only a successful owner observation admits a new operation, using the existing picker, outline,
preparation and exact head CAS. A failed or denied read stays locked with an explicit read retry; repeated activation
while reading does no additional work. The last receipt remains historical acknowledgement, never a claim about
the current draft, publication or public reading. Unknown original commands retain only their original replay path.
Each explicit next-edit/retry costs one bounded owner read plus the existing new-head window and selected reads;
one window and O(1) intent are retained, without scans, hidden refill or persisted private drafts.

Continuation sources read before design: this draft-point contract and the bounded-root-append section;
`hosted-draft-point-lifecycle.ts`, point and root-append visits/views/tests, both entry compositions,
`hosted-draft-picker.ts`, `hosted-outline-window.ts`, `hosted-contract.ts`, `hosted-native.ts`,
`hosted-actions.ts`, the existing point stories and locale copy; Content's versioned-outline and bounded-root
contracts; and the read-only main checkout `.reference/INDEX.md`. The brief's append paths refer to the delivered
`hosted-root-append.ts`, `hosted-root-append-view.tsx` and `studio-hosted-root-append.test.tsx`.

Account, session incarnation, source, credential, locale and departure retire selections, abort pending requests and
fence late results and focus. Shared wrapping controls and eight-locale point and draft-command messages retain
the existing Studio appearance. Review/recovery requests keyboard focus only while the initiating focus remains;
subsequent focus, pointer or Tab movement cancels that request. An available chapter on the bounded draft outline
opens its own private editor. An original chapter opens the manuscript editor for this Book and document. An
explicitly reused Post opens the Post editor. Saving either leaves the outline pin and release intact. After
an explicit manuscript repin, Studio clears the old selection and rereads the owner head and one outline page.
A failed observation offers a read retry without repeating the repin. Book history and staged release
preparation remain reachable from the bounded tools.

Continuation acceptance source extends `studio-hosted-draft-points.test.tsx` and the delivered
`studio-hosted-root-append.test.tsx`: fresh-head continuation, repeated activation, failed/denied read retry,
cleared selections including removed anchors, a second key/occurrence and acknowledgement, original uncertain
replay, retirement and cancelled orientation. Existing exact-replay and deep/bounded-outline assertions remain.
Point stories add only fresh-next-edit and failed-next-read states at phone and desktop widths. Execution is
deferred: the verifier runs both suites, mounted native repeated editing, original Book acceptance and
keyboard/phone/theme/eight-locale review. This source-only continuation claims no compiler, test or native pass.

Sources read before design: this owner's Stable draft outline anchors and Native author outline window sections;
`hosted-draft-points.ts`, `hosted-draft-point-lifecycle.ts`, `hosted-draft-point-view.tsx`, `hosted-native.ts`,
`hosted-contract.ts` and `hosted-actions.ts`; Content's
[point-command contract](../../../../services/kernel/src/content/hosted-chapters.md#authoring-and-release);
the installed `hosted-chapters-routes.d.ts` move declaration; entry/workspace/window/picker callers and existing point
and update acceptance; [Web acceptance](../../../../docs/goals/web.md#acceptance); and the read-only main checkout
`.reference/INDEX.md`. The base supplies the native move and bounded readers but lacks the move request/caller/UI.

Deferred acceptance: the verifier runs `bun run --cwd apps/web test tests/studio-hosted-draft-points.test.tsx
 tests/studio-hosted-draft-picker.test.tsx tests/studio-hosted-root-append.test.tsx tests/studio-hosted-outline-window.test.ts
 tests/studio-hosted-publication-point.test.tsx`. Point acceptance extends existing assertions with cross-page exact
moves, supplied large positions/hidden-parent addresses, explicit root/end, unconfirmed same-head stale recovery,
fresh review, original sender/key/credential replay, exact failed-readback retry and focus/session retirement.
Existing insert/remove/update assertions and story IDs stay intact. Named illustrative move review, stale recovery
and uncertain replay stories add three-page source/parent/before selection at phone390 and desktop1280, without
claiming native proof. Native insert/move/replay, >512/deep Books, phone/desktop/keyboard/locale visual review,
legacy parity, compilation and promoted-commit acceptance remain unverified, separate verifier obligations.

## Review and publish one exact chapter

Draft updates freeze the expected draft revision, occurrence, title and explicit target (null for a part).
A chapter keeps its source throughout editing and replacement. For a reused Post, the saved draft picker can
select another version of that same Thread and Post. For an original chapter, changing its outline title
preserves the pinned version. Use the chapter editor to select a different version of that document.

In a mixed Book each chapter determines its own read and consent path. Studio reads a manuscript pin by
Book, document and revision with the current author session. The document must belong to this Book and
differ from its opening. A mismatched author, source, revision or digest prevents review. The author sees
the exact body and licence with a notice when a newer draft exists. Only the placement title enters the
outline. Publication requires a separate confirmation that the selected version will become public.
Source consent controls apply only to reused Posts and clear when the author selects a manuscript.

Point publication requires an existing non-null public pointer. It reads exact publication metadata and owns one
replacing draft window and one replacing public window, each capped at 20 body-free rows with explicit continuation
and retry. No complete-tree reader, manifest synthesis, scans, automatic refill or per-row request is involved.
Select the draft chapter and explicitly read its exact saved bytes. Add review freezes both expected pointers,
occurrence, target, public parent/before anchors and at most 15 explicitly included ancestor parts. The author
observes each required draft ancestor and either includes its title or confirms the corresponding public part.
Ancestor insertion anchors also come from the expected public snapshot. Newly included parts retain draft ancestry;
the chapter can use a reviewed new part or a public part as its parent. Replacement observes the matching public
chapter, keeps its public title/parent/order and freezes only the exact changed target.

A 412 retains choices but refresh invalidates every prior anchor observation and body review, even if pointers
happen to match. A fresh intent needs reobserved anchors and an explicit exact-version read. Unknown results lock
the original key, operands, CSRF and session/locale binding for replay after later heads. Current native catalogue
eligibility and any required Post consent remain authoritative. A refused manuscript review directs the
author to check the Book opening and chapter availability before refreshing.

HTTP200 confirmation survives failed readback. Exact receipt metadata and a single outline window are read separately;
retry reading never reissues publication. A fresh matching owner pointer, nonempty bounded confirmed evidence and
anonymous admission of that exact release precede the shared published-Book link. Historical receipt replay can be
observed without presenting it as the current owner pointer. Account/session/source/credential/locale/departure
boundaries retire drafts, responses, links and focus effects. Controls retain Studio's wrapped labels.

Sources read before design: generated `packages/client/src/kernel/content/hosted-chapters-routes.d.ts` point routes,
Content's [authoring, publication and consent contract](../../../../services/kernel/src/content/hosted-chapters.md),
this guide's stable draft anchors and published-Book action, [Web acceptance](../../../../docs/goals/web.md#acceptance),
the point entry/view/lifecycle and tests, picker, Post exact revision port, outline window and reader-link projection.
The installed generated routes supersede Content's historical “not installed” wording.

`tests/studio-hosted-publication-point.test.tsx` pins exact operands, public anchors, fresh review after 412, original
replay, bounded receipt readback and retirement. Its focused execution and the native mounted author-to-reader
journey belong to the dev verifier. Illustrative review, stale, readback and reader-link stories are presentation
examples, not native, visual or promoted acceptance.

## Book outline index

Decision: Book organization memoizes one index for the loaded structure revision, derived from the existing admitted
`bookTocRows` projection. Two linear passes retain preorder rows, occurrence lookup, ordered child rows and maximum
subtree depth. Rendering, stable sibling/parent moves and nested-removal confirmation use those lookups; release
review builds the same index once to resolve selected exact chapters and retains preorder when freezing the outline.
There are no per-row whole-outline scans. Admission, draft identities, exact revisions, depth/placement limits and
the shared placement fields retain their contracts.

Sources read before design: this owner document, `book-toc.ts`, `book-organizer.tsx`, `hosted-workspace.ts` `reviewFor`,
their exported contracts/callers, and the existing placement and hosted publication tests.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-book-outline.test.ts
 tests/studio-book-placement.test.tsx tests/studio-hosted-publication.test.ts src/studio/publication-withdrawal.test.tsx`.
The focused outline fixture covers deep subtree limits, stable move operands, sibling order, empty outlines and
exact chapter versions; existing placement, focus and release assertions remain unchanged. Source verification is
changed-file formatting and one Web typecheck; ordinary acceptance, native, browser, Storybook and broader suites
are deferred.

## Book release selection

Decision: Book and part checkboxes share one atomic current-outline chapter selection operation. A mixed checkbox
selects all descendant chapters; a checked checkbox clears them. Empty parts and an empty Book stay unchecked and
disabled. Individual chapter selection remains available. Localized counts describe each part and the whole Book;
one reverse-preorder pass derives checked and mixed states without per-row outline scans.

The controller resolves current admitted chapter occurrences through the outline's child index, preserves selection
outside the chosen subtree, and emits once only when selection changes. Unknown or removed occurrences and empty
subtrees are no-ops; malformed outlines throw before any selection update. No-op clicks retain exact review, while
real changes retire it once. Selection never writes a draft or publication. Exact pinned targets, preorder, draft
revision and the current release remain unchanged; explicit review, publication CAS, withdrawal and repair retain
authority. Selection is unavailable without publication permission, during a command or after visit retirement.

Sources read before design: this owner document, `book-toc.ts`, `book-organizer.tsx`, `controller.ts`, `contract.ts`,
`hosted-workspace.ts` `reviewFor`, the outline/placement/hosted publication and withdrawal tests, and the shared UI
[choice controls](../../../../packages/ui/README.md#choice-controls), Checkbox and Field implementations. The named
direct-move dependency is already integrated in the base; no merge or cherry-pick is needed.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-book-selection.test.tsx
 tests/studio-book-outline.test.ts tests/studio-book-placement.test.tsx tests/studio-hosted-publication.test.ts
 src/studio/publication-withdrawal.test.tsx`. New selection cases cover atomic nested/root selection, individual
selection, no-op review retention, current-outline resolution, exact preorder, empty and invalid outlines, current
release preservation, availability and checkbox states. Existing assertions stay unchanged. Source verification is
changed-file formatting and one Web typecheck; acceptance, mounted native, browser and broader suites are deferred.

## Direct Book moves

Decision: Each occurrence's concise organization disclosure opens central Move to with shared labelled Selects for
Book root or an eligible part and an exact sibling insertion point, including a labelled end-of-list option. Values
are stable occurrence IDs; outline numbering distinguishes repeated titles. Options reuse the current outline index, exclude
the source and descendants, account for the deepest moved descendant, and omit invalid anchors and unchanged
positions. Destination enumeration happens only for an opened move form and visits the indexed child lists once.

Submission resolves the retained identities against the controller's current structure before issuing the existing
organize command. A removed or reparented destination/anchor, newly excessive subtree depth or already completed
move cannot submit a stale form. The form closes on acknowledgment of its submitted version or explicit
cancellation, retains failed choices, and keeps newer local edits when an older command acknowledges. The controller
and hosted adapter continue to own stale/uncertain recovery and conditional native revision writes. Moving a chapter or whole part subtree makes one draft revision and keeps occurrence IDs, exact Post
versions, release selection and the current publication. Quick moves retain their existing behavior.

Sources read before design: this Studio owner document, `book-toc.ts`, `book-organizer.tsx`, `contract.ts`,
`controller.ts` `organize`, `hosted-adapter.ts` `change`, the placement/outline/hosted publication tests,
[UI form fields](../../../../packages/ui/README.md#form-fields) and Select implementation, and Content's
[authoring and release](../../../../services/kernel/src/content/hosted-chapters.md#authoring-and-release) contract.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-book-outline.test.ts
 tests/studio-book-placement.test.tsx tests/studio-hosted-publication.test.ts`. Added cases cover exact destination
and sibling identities, repeated titles, root and empty parts, subtree depth/cycles, no-op exclusion, form retention,
current-structure rechecks and one native revision preserving pinned targets and selection. Existing operand and
selection assertions stay unchanged; form location assertions follow the central organization owner. Source
verification is changed-file formatting and diff review; compiler, acceptance, browser, mounted native, Storybook and broad suites remain deferred.

## Native author outline

A Book can start with its own private manuscript opening or an explicitly selected discussion Post. Studio
compares the opening kind, revision and visibility as well as the outline and release heads when it opens the
workspace. An original has no opening Post. Authors edit it and its chapter drafts in the manuscript tools.
The shared outline still offers moves, titles, language associations, removal and release selection. Only a
deliberately chosen Post opens the discussion editor or supplies Post disclosure consent.

A chapter pins either a Book and document or a Thread and Post, plus the revision and SHA-256 digest. Manuscripts
must belong to this Book and cannot use its opening as a chapter. Moving or renaming a chapter preserves all
four operands. Repinning changes only the exact version of the same source. A private save leaves placements
and releases unchanged. An author can reuse the same source in several occurrences and mix both kinds in one Book.

The author publishes the original opening separately before reviewing a chapter release. Review identifies the
selected manuscript versions that will become readable with the release. Publishing a Book leaves reused Posts
at their existing visibility. Each full-outline edit and publication uses the current owner account and
authentication epoch, CSRF protection, expected heads and a stable command key. Studio compares the returned
occurrences and exact source identities with the submitted selection, including on recovery. An unconfirmed
readback keeps the original command available for retry.

Decision: Book Studio reads the installed private author outline stream, with one bounded request per page,
including nested and empty parts. It first admits the requested current or exact draft/release revision, then sends
the same catalogue, kind, pinned revision and limit with every opaque continuation. The existing credential-bearing
client retains native session anchors and admission; public release disclosure does not grant author access.

The shared body-free occurrence decoder retains exact chapter targets, parent identities and sibling positions.
Only a completed stream enters `hostedBookStructure`, the common tree model for editing, preview, withdrawal and
publication. Its depth, parent and dense sibling checks also apply to outlines; the stream must match its preorder.
Duplicate identities, malformed or repeated cursors, empty continuing pages, withheld rows and failed later pages
reject the entire read. No prefix becomes an empty or editable tree. An empty terminal outline remains valid.
Command recovery reads the acknowledged exact revision through the same operation. Release verification stays
separate from the draft and still checks the source structure revision.

Sources read before design: this owner document, `hosted-native.ts`, `hosted-contract.ts`, `hosted-structure.ts`,
`book-toc.ts`, the adapter/workspace callers and hosted inventory/publication fixtures, the installed generated
outline declaration, and Content's [author outline](../../../../services/kernel/src/content/hosted-chapters.md#author-outline)
contract. The base includes the named native fix and generated operation; no merge or cherry-pick is required.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-hosted-outline.test.ts`.
One transport fixture covers ordered pages, nested/empty parts, exact targets and write/readback, cursor and tree
corruption, partial denial and aborted reads. Existing publication assertions remain unchanged. Source checks are
changed-file formatting and one affected Web typecheck; acceptance, native, browser, Storybook and broad suites
remain deferred.

## Book placement fields

Decision: Book placement composes shared `Field`, `FieldLabel` and shadcn `Select` primitives, following Book catalogue
Search. Controlled `items` supply selected labels before opening; the trigger owns the field ID and saved-document
description. The shared widget owns keyboard navigation, opening and dismissal. Book root is an explicit `null`
choice; every other parent value remains the exact part occurrence ID, with the existing depth filter. Kind stays
`part | chapter`. Placement submission, saved-document checks and publication review retain their existing contracts.
Studio uses the component styles and has no raw-select overrides.

Sources read before design: this owner note, [UI form fields](../../../../packages/ui/README.md#form-fields), the shared
Select implementation and story, and [Book catalogue Search](../books/catalogue/page.tsx).

Later acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-book-placement.test.tsx` for selected
labels, exact parent identity with duplicate titles, root selection, allowed parents/depth, dismissal, saved-document
checks and disabled controls. Source verification is changed-file formatting and one Web typecheck; native, browser,
Storybook and broader suites are deferred.

## Book outline language

Decision: Every Book organizer label and accessible name follows the current locale through Paraglide, including
placement, quick moves, rename, removal confirmation, pinned versions and structure details. Title-bearing names
and labels use complete messages with arguments; authored titles, occurrence IDs and exact revision operands stay
unchanged. Reuse existing release, direct-move, part and revision messages where their meanings match. Keep the
shared Selects, exact selection, focus, nested moves and explicit removal confirmation unchanged.

Sources read before design: this owner document, [Web Goal](../../../../docs/goals/web.md), `book-organizer.tsx`,
the existing related messages in all eight installed catalogues, and `studio-book-placement.test.tsx` /
`studio-book-selection.test.tsx`. The base localizes release selection and direct Move to fields; the remaining
outline controls need message-backed labels. No producer or generated-output change is required.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-book-placement.test.tsx
 tests/studio-book-selection.test.tsx`. The mounted locale-switch case pins nested placement, complete quick-move
and destructive-confirmation names, leaf versus subtree removal, rename, saved-version operands, retained typed
input and unchanged authored titles. Existing English assertions remain unchanged. Source verification checks key
and argument consistency in all eight catalogues, formats changed files and runs one Web typecheck. Acceptance,
native, browser, Storybook and broader suites remain deferred.

## Post revision headers

Decision: Book chapter and column Studio enumerate saved versions with the installed native
`GET /v1/posts/{id}/revision-headers` operation, one metadata page per request. Rows contain only native
`recordedAt` and exact Post/revision/digest; the API has no historical title. Timestamp precision and opaque
continuations survive projection unchanged. An empty page with a continuation remains progress, with a next-page
control and a page-empty label rather than terminal absence. Selected comparison bodies still use the existing
exact `post.revision` reader. Public thread history and hosted-catalogue structure history keep their own readers.

The private no-store BFF prepares the actual session and binds each response to the viewer, mounted visit,
currentness generation, Post, locale, cursor and distinct `post-revision-headers` projection. The existing adapter
retires credentials permanently on session replacement, including replacement by the same account, and discards
late results. Native failures remain unavailable; no fallback or enrichment request supplies missing metadata.
Foreign Post identities and malformed digests are rejected before exposing selectable exact versions.

Sources read before design: this owner document, `post-document-port.ts`, `contract.ts`, `controller.ts`,
`revisions.tsx`, Threads' `reads.ts`, `historical-reader-provenance.ts`, `studio-document.ts`, the installed client's
revision-header operation and schema, and Content's [metadata-only revision headers](../../../../services/kernel/src/content/README.md#metadata-only-revision-headers).
The generated operation is present on the base; no merge or backend change is needed.

Later acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-post-revision-headers.test.tsx`.
Cases pin metadata-only request count, native timestamp/cursor projection, sparse progress, exact comparison,
projection/reader mismatch, malformed external identities and credential retirement during reads. Existing exact
body assertions remain unchanged. Native, browser, Storybook and broader suites remain deferred; source verification
uses changed-file formatting and the affected Web typecheck.

## Hosted author inventory

The **Works** section at `/studio?books=1` offers [New book](manuscript-workspace.md) as soon as the current
author inventory confirms the viewer. This works on empty, sparse and populated pages. A continuation or
temporary paging failure keeps the creation form mounted. The form uses the current session, CSRF token
and confirmed account and authentication epoch. Overview and Publication history show the same catalogue
links without mounting creation tools.

The inventory title opens the confirmed catalogue with the viewer comparison.
For an original, the workspace starts with an empty Post list. The author can work on the opening and
chapter drafts even when the complete outline is too large to edit at once. The bounded outline editor,
append and release tools use the same catalogue. Returning to Works starts a fresh inventory visit.

Only a discussion-backed opening loads a Post on entry. Choosing to reuse a discussion opens its own
draft picker or attached Post. Resolving a new manuscript pin checks the exact revision, digest, author
and catalogue independently of the working head. An opening cannot become a chapter. Book history shows
the saved document or Post identity for each available chapter and keeps withheld slots anonymous.

Book Studio requests the installed owner list with `scope=all-homes` through the existing session-bound
BFF. It retains the native scope, account and authentication epoch. Only a native `same-home` response enables
same-home continuation; errors never trigger an inferred fallback. A page contains at most 20 visible books.
Incomplete coverage stays visible independently of rows and pagination. `partial` means indexing can still reveal books,
`unavailable` means only the reported home is covered, and `complete` is a native census claim rather than an
inference from an empty page. Empty sparse pages retain their native continuation.

The mounted inventory owns its page and opaque continuation. Previous rows remain visible while the next page
is pending. Failure or session retirement clears them. Paging keeps the native scope
and viewer binding, and retry repeats the failed cursor. A repeated continuation, changed scope/home, denied access
or changed native viewer cannot expose the previous page as current. Browser session replacement permanently retires
the visit, aborts its request and removes its rows, including replacement by the same account. Reopening starts a new
observation; it never silently replaces a rejected cursor with the first page.

Exact selection carries only the native catalogue ID and viewer comparison operands. The BFF derives the acting
account from the session; URL account/epoch values provide no authority. Owner get resolves the actual home. The
existing organizer opens the admitted exact structure head and current publication, then confirms the owner
metadata before exposing the workspace. Publication review keeps its selected manifest and uncertain-command
recovery. Neither catalogue IDs nor account IDs establish cross-home completeness or new authoring authority.

Sources read before design: this owner document, the installed client owner-list/get declarations, the current Studio
native/BFF/route/organizer callers, and Content’s [hosted author inventory](../../../../services/kernel/src/content/hosted-chapters.md#author-inventory)
contract. Native production is already present on the base; no merge, cherry-pick or backend query is needed.

Later acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-hosted-inventory.test.ts tests/studio-hosted-inventory-view.test.tsx tests/studio-hosted-publication.test.ts`. Focused cases pin cross-home
and native same-home decoding, coverage versus empty pages, sparse continuation and exact retry, changed viewer or
scope/cursor/access, session replacement during reads, and exact organizer/publication opening. Existing publication
selection assertions remain unchanged. Mounted browser/native/Storybook and broader acceptance are deferred to the
dev verifier; implementation verification is changed-file formatting and the affected Web typecheck only.

### Native inventory titles

Decision: the shared owner list/exact-get decoder accepts the generated optional `title` as a string bounded to
512 UTF-16 units. The existing Book link displays that admitted title verbatim, wrapping long unbroken labels;
an absent or blank title uses the localized creation time. Destination catalogue/account/epoch, opaque cursors,
session and coverage binding, creation date and visibility retain their existing behavior. Both native methods
already use the shared decoder, so no adapter change or enrichment request is needed.

Sources read before design: `hosted-contract.ts`, `hosted-native.ts`, `workspace.tsx`, this owner document,
the existing inventory fixtures and link builder, installed client owner-list/get declarations, and Content's
[author inventory](../../../../services/kernel/src/content/hosted-chapters.md#author-inventory) note.
The named native and generated-client dependencies are present on the base; no integration change is needed.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-hosted-inventory.test.ts
 tests/studio-hosted-inventory-view.test.tsx`. Updated transport fixtures cover titles present/absent in both reads
and the native string bound. The view fixture checks title fallback, exact destinations and release visibility. This source pass formats changed files and runs one Web typecheck;
mounted native, browser, Storybook and broader acceptance remain deferred.

## Exact Book history

The Book organizer and the Publication history directory mount author history only when requested. The exact
outline is read-only. Closing the disclosure destroys its visit. History never enters the draft adapter,
release selection, review or publication commands; the current draft remains usable throughout inspection.

The authenticated session-bound BFF calls `hosted_catalogue.history`, requesting at most 20 metadata rows per page.
The list uses localized UTC dates and makes no detail reads. Inspection exposes the exact timestamp with
its original precision and offset. Technical details group the catalogue and source references and each
outline entry's position, parent and exact target when admitted. Current draft and release markers come
from the native page. Both revision kinds
share native ordering. An empty release is shown as a withdrawn release when its exact outline is opened.

In Publication history, the return button focuses the Book title without closing the history or changing pages.
When a current release matches the listed Book and its inspected window contains an available chapter,
**Check reader access** can offer a link to that exact public release in a new tab. The action rereads the
owner and publication pointer, then requests anonymous metadata independently. A withdrawal, changed owner,
different release or failed admission leaves the link unavailable. Listing and inspecting versions never
start this check. Leaving the window cancels it.

Each mounted visit owns its opaque cursor and exact inspector. Retry repeats the failed cursor; stale continuation
requires an explicit restart. Empty first history, empty continuation pages, denied access and unavailable reads have
distinct presentation. Failed replacement pages remove old rows and outlines. Duplicate/repeated continuations cannot
loop. Browser account or session replacement, including replacement by the same account, permanently retires the visit,
aborts its reads and discards late responses. Book navigation and closing the panel dispose the same lifetime.

Decision: selecting a listed entry owns one `HostedOutlineWindow`, pinned to its catalogue, kind, revision, source
revision and viewer generation. Inspection makes one authenticated outline request per explicit page action and keeps
only that page; it never calls the complete-tree reader, hydrates metadata or traverses parents. Native preorder and
safe sibling positions survive pages beginning inside a part. The flat read-only list shows withheld slots using only
their admitted addresses and kind, without a title or target, and synthesizes no ancestry. The draft editor, organize
and publication command paths keep their complete-tree bounds; root append uses the separate bounded visit described below.

Next explicitly requests the opaque continuation; retry repeats the failed cursor, including rejected continuations.
Loading or failed replacement pages remove the prior outline. History-page replacement, another selection, closing
inspection/disclosure, Book departure and session replacement retire the old window and discard late results. Only an
empty initial terminal page means an empty structure or withdrawn release; empty continuable and terminal continuation
pages remain page observations. A keyboard page action or exact-inspector action can focus its settled result,
including a failure. Pointer activation and subsequent focus or input movement leave orientation with the reader.
Studio's version and hosted history controls provide taller touch targets on narrow or coarse-pointer displays.
Current flags and history listing retain their native metadata behaviour. The native
author-history permission remains authoritative; public release access never grants history discovery.

Sources read before this receiving design: this owner document, `hosted-history.ts`, `hosted-history-view.tsx`,
`hosted-history.test.tsx`, `hosted-outline-window.ts`, its source fixture, `hosted-contract.ts`, `hosted-native.ts`,
`hosted-actions.ts`, the `hosted-workspace.ts` binding, `routes/studio.tsx` caller and historical reader provenance.
The base already supplies the authenticated one-page window; no merge, cherry-pick, Backend or inventory change is
required. The inspector lazily binds that existing BFF capability when its disclosure mounts.

Later acceptance: the dev verifier runs `bun run --cwd apps/web test src/studio/hosted-history.test.tsx
 tests/studio-hosted-inventory.test.ts tests/studio-hosted-publication.test.ts`. History cases cover metadata-only
paging and exact retry, native timestamps/markers, empty/denied/unavailable/stale states, exact identity and chapter
order, withdrawal, session replacement, late selections and disposal. The updated focused source fixture also pins
mid-part pages, safe positions, withheld slots, sparse continuations, exact page retry and browsing over 512 entries
without retaining earlier pages. Exact identity assertions now exercise the existing external page adapter, while
selection assertions use the page wire instead of a whole Book. Existing publication and inventory assertions
remain unchanged; their native doubles include history. Native, browser, Storybook and broader acceptance remain
deferred; this source pass uses changed-file formatting and the affected Web typecheck.

## Book history language

Decision: the mounted Book history and exact outline inspector use current-locale messages in all eight launch
locales, sharing existing Studio catalogue/retry/digest and Book part/chapter terms and using `studio_book_history_*`
for the remaining copy. Metadata has no Book title: title-bearing inspection names combine the localized saved
structure/release title with the exact revision ID. Supplied chapter labels, IDs, digests, native microseconds/offsets
and sibling positions stay intact. Error copy follows the existing safe failure kind instead of rendering native
English messages; unavailable reads never become empty outlines or invented chapters. Focus return, exact-cursor
retry, one-page bounds, withdrawal and session retirement keep the existing read-only lifecycle.

Sources read before design: this owner document, Web's [Goal](../../../../docs/goals/web.md#done-when),
`hosted-history-view.tsx`, the existing `hosted-history.test.tsx` fixture, `hosted-history.ts`,
`hosted-outline-window.ts`, the exported history/failure contracts and native error mapping, and the current-locale
handling in `revisions.tsx` and its existing saved-version language fixture.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test src/studio/hosted-history.test.tsx`.
The focused locale fixture spans the list and an exact sparse/withheld outline, preserving focus, native identities,
retry cursors, escaped supplied labels and localized failures. Existing English assertions remain where meaning
matches; raw-error assertions now expect classified copy. Source checks are locale key/parameter parity,
changed-file formatting and one affected Web typecheck. Browser, native, Storybook and broader acceptance are deferred.

## Author Book withdrawal

Decision: Studio offers a separate withdrawal review only for an admitted currently published Book with a nonempty
current release. Ordinary publication still requires selected saved chapters. The review names the exact current
release and requires explicit confirmation: withdrawal removes the Book from current discovery, preserves drafts
and the editable outline, and leaves historical exact releases and chapters under their existing access rules.
Columns and article publication keep their existing flow.

If a chapter is no longer available, the complete outline can no longer be opened for editing.
Studio can still establish that the current release contains entries from one bounded window,
including anonymous slots. Before offering confirmation it rereads the owner, opening and both heads.
The withdrawal clears the current table of contents and preserves the opening’s visibility.

Withdrawal uses the installed `hosted_catalogue.publish` command with an empty occurrence selection, the reviewed
structure revision and current publication revision. It retains the existing session, native authority, conditional
write and idempotency recovery. Success requires the acknowledged empty withdrawal revision, the matching owner
publication pointer and an admitted current empty release. The native discovery contract excludes that empty
release; Studio does not scan Subject pages to infer absence. A null pointer, unavailable read, mismatched current
release or nonempty receipt cannot confirm withdrawal. Uncertain recovery repeats the same command and key even
after review expiry. A stale conditional write requires a fresh review after reopening the current Book.
If an admitted owner read identifies a third release, distinct from both the reviewed release and the
acknowledged result, the command has settled. Stop replaying it. Reopen the Book for current release
details before claiming that a publication or withdrawal is live. Saved chapters can later
be selected and republished with the withdrawal release as the publication precondition.

Sources read before design: `hosted-workspace.ts` review/publication, `hosted-native.ts`, `hosted-adapter.ts`,
`controller.ts`, `contract.ts`, `publication.tsx`, the organizer/workspace callers, existing hosted publication and
inventory tests, and Content's [hosted catalogue contract](../../../../services/kernel/src/content/hosted-chapters.md)
(authoring/release, current discovery, exact reads and author history). The installed native API already supports
empty releases; no merge, cherry-pick or backend change is required.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test src/studio/publication-withdrawal.test.tsx
 tests/studio-hosted-publication.test.ts tests/studio-hosted-inventory.test.ts`. Focused cases cover the exact review,
confirmation control, admission, empty-publish rejection, stale CAS, lost receipts, null/unavailable readback, review
expiry during retry, session replacement, preserved drafts and subsequent republish. Existing selection assertions
remain unchanged. Native acceptance verifies author withdrawal and subsequent republish, current discovery removal
and historical exact release/chapter reads with unchanged current Access checks. Native, browser, Storybook and
broader acceptance are deferred to the dev verifier; this source pass uses changed-file formatting and the affected
Web typecheck.

## Start a Book from a saved opening

Decision: the current account-draft visit offers Start a Book only for its admitted, saved, clean native opening.
The action freezes that Post/thread, empty placements and one idempotency key. An uncertain command retries those
same operands; a successful create or existing-catalogue conflict switches to exact owner-read recovery without
creating another draft. Document controls remain held during recovery. The exact owner response must match the
Post/thread and account/authn epoch before its existing owner href can open Book Studio. Session generation
replacement, including the same viewer, aborts requests and discards late responses. This creates a private outline;
the Post body, visibility and ordinary article publication lifecycle remain independent.

Before the Book has a publication and while the opening remains a draft, the writer can use Subject search on
that same opening and save the chosen references through its existing conditional revision. The save preserves
the Book and Post identity. A Subject-only save keeps the manuscript and editor history. Studio leaves device
draft recovery focused on manuscript content. Content owns prepublication admission and public discovery.

Sources read before design: this owner note, `routes/studio.tsx`, `account-port.ts`, `workspace.tsx`,
`hosted-actions.ts`, `hosted-contract.ts`, `hosted-native.ts`, `hosted-inventory.ts`, the native
[Hosted catalogue authoring contract](../../../../services/kernel/src/content/hosted-chapters.md#authoring-and-release),
`hosted-workspace.ts`, `hosted-adapter.ts`, and existing native-draft and hosted-publication fixtures. The native
create, saved opening admission and exact owner response are already installed on the base; no integration commit
or API change is needed. The read-only history inspector remains independent.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-hosted-book-start.test.tsx`.
Focused cases cover clean saved-opening eligibility, start, duplicate clicks, exact uncertain retry, existing Book
reopen, owner-read retry, mismatched viewer/identity, session replacement and first exact chapter placement through
the installed replacement command. Mounted native/browser acceptance must also exercise the account draft visit →
Start a Book → Book Studio path, retained retry, existing Book reopen, stale viewer disposal, and first saved chapter
placement. Source fixtures do not claim native/browser proof. Existing assertions remain unchanged. Source validation
formats changed files and runs one affected Web typecheck; ordinary acceptance, native/browser, root and growth
suites remain deferred.

## Saved account draft picker for Books

Decision: an existing Book offers one explicitly opened account-draft picker, sharing the installed own-drafts
list/resume reader and the existing exact Post port. Selection opens the saved discussion opening in the shared
editor; only the organizer's separate chapter placement revises the outline, at Book root or an existing part.
The picker sends the Book's prepared account/authentication epoch on every page and resume, compares the exact
Post/thread/revision, body, media and native metadata, and relies on the Post port's existing owner and digest checks.
It changes neither native permissions nor publication.

One replacing page retains at most 20 metadata rows and one opaque continuation. No list/body is prefetched, no ID
entry is required, and no document body is stored by the picker. Sparse/preparing pages retain continuation; failed
pages retry their exact cursor. Replacement, close, stale/denied selection, session replacement (including the same
account) and departure retire former rows and abort or fence late results. Dirty, invalid, pending or uploading
editor work and unresolved commands hold selection. The shared controller opens only after its existing clean-editor
guard. Admission retains just the selected candidate identity, the Book opening and currently attached document
identities; picker-enabled Book document summaries drop former unplaced selections and removed attachments.

Sources read before design: this owner document, Web's launch scope and acceptance in `docs/goals/web.md`, mounted
Book and account visits in `routes/studio.tsx`, `account-port.ts`, `post-document-port.ts`, `hosted-workspace.ts`,
`threads/own-drafts/model.ts`, `native-reader.ts`, `visit.ts`, and the organizer/controller contracts and existing
placement, native-draft and hosted-publication fixtures. The installed list/resume and replacement revise contracts
already support this journey on the base. No integration or backend/API change is required.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-hosted-draft-picker.test.tsx`.
Focused mounted source evidence covers an independently saved own opening selected and placed exactly under a part,
unchanged outline/publication before placement, sparse continuation and exact retry, page/selection retirement,
foreign/stale refusal, same-account replacement, late responses and dirty editor preservation. Existing assertions
remain unchanged. Source validation formats changed files and runs one affected Web typecheck; native, browser,
Storybook, ordinary acceptance, root and growth checks remain deferred.

## Chapter body-language associations

Open **Chapter body languages** from a chapter’s outline menu. In an original Book, **Chapter drafts** lists
saved chapters in this Book, including unplaced drafts. Choose **Use saved version** on a chapter or on an
earlier version in **Version history**. Studio checks the exact revision and digest with the current author’s
[private manuscript reader](manuscript-contract.md). The opening and documents from other Books are excluded.
For a reused Post, the form takes the clean saved Post or the historical version inspected in Versions.

**Saved chapter languages** shows the titles and exact versions the author can currently inspect. Each page
belongs to the same chapter and draft revision. A page may be empty and still have a continuation. Choosing a
row keeps its language, title and pinned version visible while you browse other pages or choose a replacement.
Neither a row nor a source selection sends a change.

For an original chapter used as an alternative, choose **Inspect version** to read the pinned text directly.
If a newer draft exists, compare the two versions and choose **Use saved version** to propose that exact
newer revision, or open **Version history** for the same document. The translated chapter title stays editable
and survives a change of revision in the same document. Later saves never move the attachment automatically.

Enter the proposed title and choose **Review edit**. Studio checks the author, draft head and the selected
language again, including a code entered by hand. Compare the current title and exact version with the proposed
ones before attaching or replacing. A selected row must still resolve to the same title, default status and
exact target before replacement or removal. Only the unchanged canonical body can declare the default language.

The [language lookup](../../../../services/kernel/src/content/hosted-chapters.md#chapter-body-languages) can
fall back to the canonical chapter when the requested language is absent or inaccessible. Studio warns that
attaching could replace an unseen version. A failed lookup cannot confirm a change. **Review language removal**
requires a matching, disclosed alternative before confirmation. The default stays protected.

If the result is unknown, reopen the language form to inspect the pending action and retry only that command.
When delivery is uncertain the original draft head remains the write precondition. A later draft head cannot
substitute a new command. Saved documents and previous releases stay unchanged.

The Book organizer sends the association through its existing CAS, idempotency and uncertain-command pipeline.
Unknown recovery retains the original version, language, title, default choice and key; native failure preserves
saved Posts. The form also composes the existing exact source-permission control as a separate explicit action.
Its prepared viewer, CSRF boundary, Post-author consent, uncertain replay and revocation stay with the source owner;
Book ownership and a language association grant no source authority. Permission work retires with source/viewer
replacement and does not publish the standalone Post. Binding waits while that consent command is unresolved.
Unsent fields join the organization canvas's departure guard. A stale Book requires reopening its
current draft. The native owner still validates target authority, the current head and every frozen publication.
Native create, revise and direct publication use the canonical ordered representation. Studio exposes no mutable-draft
or public-baseline conversion controls. Ordinary bounded selected-publication preparation, progress and activation
remain explicit author actions; every published selection retains its exact frozen structure and body revisions.

## Shared release review language

The Book picker shows selected and total chapters while the author is choosing. During review, the frozen
outline replaces the picker. Each selected placement carries its own exact version and any distinct saved
title. Cancelling returns to the selection. Withdrawal shows the current release and its consequences,
and refreshing a withdrawal requests another withdrawal review.

Decision: Book and article release review uses distinct `studio_release_*` messages in all eight launch locales,
locale-selected plural chapter/article counts and complete messages around exact revisions and expiry timestamps.
Visible copy and accessible names share the mounted locale. Existing withdrawal and account approval messages,
review/confirm/withdraw lifecycle, user content, pinned outline, exact versions, current/empty meaning and unavailable
states retain their contracts. Shared controls and semantic publish/cancel messages remain in use.

Sources read before design: this owner document, Web's [outcome and acceptance](../../../../docs/goals/web.md),
`publication.tsx`, its withdrawal fixture, `revisions.tsx`, exported Studio contracts and controller review/publish
callers, and the existing hosted publication and mounted saved-version language tests. The base still contains
English release review copy; no merge or cherry-pick is needed.

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-publication-language.test.tsx
src/studio/publication-withdrawal.test.tsx tests/studio-hosted-publication.test.ts`. One focused mounted German
example covers exact review, accessible confirmation and outcome copy; existing assertions stay unchanged.
Source verification checks changed-file formatting, locale key/argument consistency and one affected Web typecheck.
Ordinary acceptance, native, browser, Storybook and broader suites remain deferred.

## Open the published Book

Decision: a dedicated action beside the publication panel uses the shared localized `HostedBookReaderLink` and
pins the current confirmed nonempty release in `release`. It never selects the draft or an implicit latest release.
The Book opening must be public, whether it is an original manuscript or a Post. Studio also requires one
anonymous native catalogue metadata read to admit that exact publication. The generated operation uses no author
credentials, chapter bodies, outline hydration or per-entry requests. The destination performs normal current
reader admission again. Private/protected catalogues, denied/unavailable public reads, draft-only Books and empty
withdrawal manifests have no action.

With a matching complete release manifest, the workbench can offer a named chapter in a new tab.
The selection must identify a single placement. A missing or repeated match leaves only the Book link.
After a single chapter release, the receipt and reviewed placement can identify that chapter even beyond the
first page. A correction keeps the public title and uses the selected draft revision and language.
The link pins the release, occurrence, revision, digest and disclosed body language. It carries either `bodyPost` for a reused Post or
`bodyDocument` for a manuscript in the Book identified by the route. Studio withholds chapter links for an empty,
replaced or mismatched manifest, including any manuscript from another Book or the opening itself.
Bounded metadata alone supplies no chapter coordinates. Reader admission runs at the destination.

The action is a visit-local projection bound by `hosted-workspace.ts`. Fresh owner observations reconfirm or remove
it; starting a publication command clears it. Only the verified release and matching owner pointer can restore it,
including recovery with the original idempotency key. Failed/uncertain commands and session retirement cannot
leave a stale action. The optional workspace binding occupies one slot after `StudioPublication`; the publication
panel, draft picker and history retain their owners. Following the link uses the existing reader and changes no
Studio draft, working document or chapter selection: it opens a new tab with `noopener`, leaving Studio mounted.
The shared link's optional new-tab target retains its default navigation elsewhere and supplies the existing
localized new-tab hint here.

Sources read before design: this owner document, [Web acceptance](../../../../docs/goals/web.md#acceptance),
`hosted-workspace.ts`, `hosted-adapter.ts` confirmation/readback, `controller.ts`, `contract.ts`, the mounted workspace
and route callers, `books/reader/link.tsx`, its address/native API contracts, and Content's
[hosted reading contract](../../../../services/kernel/src/content/hosted-chapters.md#reading).

Deferred acceptance: the dev verifier runs `bun run --cwd apps/web test tests/studio-hosted-release-reader-link.test.tsx
 src/studio/publication-withdrawal.test.tsx`. The focused fixture pins the real-shaped exact localized href, a single
anonymous metadata request, private/public refusal, draft-only and withdrawn states, replacement/recovery, unchanged
selection and structure, and session retirement during admission. The withdrawal fixture supplies the new public
admission dependency with existing assertions unchanged. Source verification uses changed-file formatting and one
affected Web typecheck after commit; ordinary acceptance, native, browser, Storybook and broader checks are deferred.

## Hosted Book author-to-reader witness

The existing Auth/native stack hosts an author journal and an independent prepublished control. The author journal
saves private canonical and actual French Posts in mounted Studio, compares saved versions, previews them, and
creates/reorders/nests chapter occurrences. The central language form separately grants exact Book-scoped source
consent and binds the selected English default and French alternative; standalone Posts remain private.

Selected publication preparation retains its native stage locator, sparse windows, exact source head and excluded
chapter assertions. Real mounted authority checks and explicit activation publish that selected frozen TOC with its
language targets. Later private source edits and draft moves leave both published exact bodies unchanged. Native
canonical-byte readback and the mounted anonymous reader prove French choice, Automatic, unchanged interface
locale, exact links and Back/Forward. A member saves/resumes the French checkpoint and follows Continue; its exact
Post/revision/digest/language stay bound, and its block offset is not applied to English.

The prepublished journal separately proves point source consent, later selected versions, moved links, Library
checkpoint readback and withdrawal. It cannot substitute for an unreached author activation or language stage.
Every required failed or unreached journal stage fails the suite. The single entrypoint remains
`bun apps/web/scripts/check.ts --host tests/native/hosted-book-journey.host.test.ts`; its fixture owns setup and cleanup,
without another seed, stack or publisher. Source assertions are not observed native/browser acceptance.

The read-only earlier app at `95167ceab7173dc1c5fb0ee70568c5c95f1dba8d` supplies the Book author/reader parity floor.
Frozen whole-selection publication, independently selected exact body languages and stable occurrence links after
moves are intended improvements whose actual execution remains required; implementation and illustrative fixtures
alone cannot establish them. The native [journey runbook](../../tests/native/README.md#hosted-book-author-to-reader-journey)
owns invocation evidence.

## Private Book release preparation

Decision: Book Studio freezes the admitted catalogue, exact draft and known release (including proven absence) at
explicit review, prepares the whole draft or an explicit selection in bounded interruptible steps, and seals only
native candidate readiness.
The existing release stays current. Resume changes in place to “Pause after this step” so a keyboard user can
pause while an advance is waiting for its reply. The issued step settles and the loop stops before sending another.
If the author moves focus while waiting, the phase update preserves that choice.
An ambiguous command retains its exact body, step and key in memory for replay. Only the stage locator is added to
the private Studio URL. Placements, command bodies and credentials stay out of browser storage and the address.

On a device with local storage, Studio remembers the last sealed stage ID for the account, authentication
epoch and Book. **Resume preparation** reopens that stage through the ordinary private route. The server
checks the signed-in owner and current progress again. The ID alone provides no authority and can never
trigger a command. An activation receipt or a terminal stage clears the matching hint. If storage is
unavailable, the private stage link still works.

On `/studio`, a direct `window.history.replaceState` notifies Router subscribers and can start a progress read
before Start reaches the server. The mounted visit writes its own `stageId` through the in-page history owner.
The URL and live browser history both receive the locator. The same entry retains its navigation key, reviewed
command and exact retry key while waiting for the original reply. Leaving the entry, reloading, switching stages or replacing the admitted Book
or session retires the visit and its pending command. A visit entered with a stage locator reads native progress
under current admission. Activation remains a separate outcome.

Sources read before design: Content's [Authoring and release and Prepared Book publication](../../../../services/kernel/src/content/hosted-chapters.md),
`hosted-publication-preparation-routes.ts`, `hosted-publication-preparation-schemas.ts`, the focused native HTTP test
`hosted-publication-preparation-http.test.ts`, architecture's [Release selection and retention](../../../../docs/architecture.md#release-selection-and-retention),
`routes/studio.tsx`, `hosted-release-preparation-native.ts`, and `hosted-publication-point.ts`.

Preparation uses the generated KernelClient catalogue and stage operations. The interrupted desktop and expired
narrow Storybook stories exercise a controller fixture. The existing 390px `pages-studio-workbench--book` capture
shows the signed-in workbench with its publication section collapsed.

The mounted-entry regression holds Start open across the browser history notification and checks same-command
retry, stage replacement and return after departure. The mounted view case uses Enter to resume, Space to pause
an outstanding advance and Shift+Tab to leave the control during a later advance. The dev verifier can run
`bun run --cwd apps/web test tests/studio-hosted-release-preparation.test.tsx`. When browser and native capacity
is available, use the ordinary signed-in `/studio` preparation entry and observe Start settle before reloading.

### Selected release preparation

Decision: selected release preparation uses the same lifecycle with one exact draft outline window and one pending
page batch. Each batch keeps its routed ID, idempotency key and exact operands until acknowledged; an unknown append
must resolve before navigation, new choices or freeze. Only native counts describe retained input, including duplicate
settlement. Input must be nonempty and explicitly frozen before building; withdrawal remains the separate action.
Ancestors must be selected explicitly, and native incomplete, missing-ancestor and stale-source results require fresh
review and a new stage. Account, source, draft and visit replacement retire the window and discard late replies.
Decision: collecting progress returns only the stage's immutable source revision, expected draft and expected release
IDs. After reload, Studio reads the current owned Book, compares both current pointers, then opens one bounded outline
page at the retained source revision. A changed pointer requires fresh review; native append checks both pointers,
while an exact prior receipt still replays. Older receipts can omit these additive IDs; the client reads fresh
progress for the binding before opening a page. No current draft is substituted and no selected-ID listing is added.

After reload, the acknowledged count and the current draft page show what can be continued. Checkboxes only
represent unsent choices on that page. Technical details hold input and stage identifiers, placement and parent
addresses and the source document. Available chapter choices show the pinned default body revision and its
declared language from that outline page.
Adding an occurrence submits its default body and all associated language alternatives together.

Selection sources read before design: the [Prepared Book publication contract](../../../../services/kernel/src/content/hosted-chapters.md#prepared-book-publication),
`hosted-publication-preparation-routes.ts` and schemas, the existing preparation visit and transport,
`HostedOutlineWindow`, and the owner outline transport. Focused deferred acceptance adds
`tests/studio-hosted-release-selection.test.tsx`; the stories cover two-page desktop input, same-stage recovery after
reload and narrow lost-batch recovery with the existing published release unchanged.

## Permission to reuse a saved Post

The Post author can grant permission for one saved version and one Book. The draft outline, a saved
language alternative and the publication review all allow the author to check that permission.
Opening the permission controls for a verified Post asks Content for one exact disclosure. The lookup
does not run for outline rows. Retry an unknown result with **Check existing permission** before changing rights.
Only a confirmed active permission enables **Revoke this permission**. An unsuccessful
lookup leaves the status unknown. Checking never issues permission or publishes either resource.

The thread, Post, revision, digest and Book stay fixed for a deliberate command. An uncertain reply
allows retry of the same command with its original key and CSRF binding. Source, account, session or visit
replacement clears receipts and fences late replies. Raw receipts and command keys stay out of the UI,
navigation addresses and storage. The [source Post](../../../../services/kernel/src/content/hosted-chapters.md#private-to-public-boundary)
owns lookup, issue and revoke.

Issue does not publish the source or Book, retry publication or confer client-side source authority. Native Post
admission decides issue/revoke and exposes denial independently of native Book publication and current Access.
Generic failures leave permission state unknown. HTTP receipt validation binds the Book, expected issued/revoked
state and, for revoke, the exact receipt ID. Whole-release preparation is unchanged.

Sources read before design: Content's [Private-to-public boundary](../../../../services/kernel/src/content/hosted-chapters.md#private-to-public-boundary),
`revision-disclosure-routes.ts`, `revision-disclosure-schemas.ts`, generated Post client operations, this owner,
`hosted-publication-point.ts`, `hosted-publication-point-view.tsx`, `hosted-draft-point-entry.tsx`,
`hosted-source-consent-view.tsx`, `hosted-release-preparation-actions.ts` and the existing point/preparation fixtures.
Studio warns before leaving an unresolved command. The publication review keeps its selected version
and waits for the permission command to finish before allowing confirmation or edits. A failed lookup
can be repeated or abandoned without affecting the publication decision.

Deferred acceptance: `bun run --cwd apps/web test tests/studio-hosted-source-consent.test.tsx`. Focused coverage
pins explicit issue/revoke without publication, exact retry operands and key, denial, selection/session retirement
and response identity/state checks. Illustrative stories show same-author desktop review, issue and explicit
revoke, plus narrow denial and lost-reply replay. Source verification formats changed files and runs the Web
workspace typecheck after commit. Native, browser, ordinary acceptance, root and Storybook checks stay deferred.

## Prepared Book release activation

Decision: ordinary Studio continues from a sealed preparation through Content's mounted generated activation
operations. `hosted-release-activation-actions.ts` binds the existing injectable consumer; `routes/studio.tsx` passes
that transport to `HostedReleasePreparationEntry.activation`. Point publication stays independent. Generated
declaration emission, native currentness proof and publication acceptance remain separately scheduled; they do not
hold consumer source wiring. One visit retains the exact catalogue, stage, source,
sealed candidate generation and previous release.
Each explicit check advances one native page of at most 20 targets; pause retains the candidate, and a native restart
uses explicit advance to reset authority without preparing or sealing again. Readiness never activates a release.
The final Activate action is separate. Progress, pass identity and decimal counts come from native replies.

Before activation, Studio can compare the sealed candidate with its expected current publication. Each explicit
page reads Content's authorized comparison for the same catalogue, stage and candidate generation. Studio matches
the returned source revision and publication before showing added, changed or removed chapter-language targets.
Both sides must identify a Post in its Thread or a chapter document of this Book. Studio preserves the returned
order. A details-only change requires matching source kind, source IDs, revision and digest.
Show the change, language, titles and default or alternative role first. Technical details provide the exact
occurrence, source IDs, revisions and digests for both sides. Unavailable entries carry no language or body metadata. A page can contain no changes and still have a continuation.
Comparison reads never advance the authority pass or send an activation command. If the opening is private,
the author must explicitly make it public before retrying. An original Book uses its opening visibility control.
A Book started from a Post keeps the article publication flow.

An ambiguous command retains its original body, idempotency key, viewer comparison and CSRF credential in memory for
exact replay. Reading a current publication cannot settle that command. Once activation is acknowledged, current
owner publication and exact native publication metadata are reread before the existing anonymous exact-reader
admission can offer the shared reader link. The sealed candidate supplies nonempty chapter evidence for that exact
generation. Readback retry does not resend activation or discard its receipt. A changed current release, private
opening, absent public admission or empty candidate offers no link. Session, credential, source, catalogue, stage,
candidate or locale replacement retires the visit, aborts its requests and discards private effects and late replies.
The private URL and device hint carry a stage locator. The activation command, key and receipt stay in memory.

Sources read before design: [Web Book acceptance](../../../../docs/goals/web.md#acceptance), this guide's
[private preparation](#private-book-release-preparation), Content's
[Prepared Book publication](../../../../services/kernel/src/content/hosted-chapters.md#prepared-book-publication),
`services/kernel/src/content/hosted-publication-activation.ts` and its focused
`hosted-publication-activation-currentness.test.ts`, preparation contract/controller/entry/actions/native/view,
`hosted-release-reader-link.ts`, its anonymous admission/action, and the existing preparation tests and stories.

Content owns the [activation semantics](../../../../services/kernel/src/content/hosted-chapters.md#release-candidate-disposition-and-acceptance)
and the producer mounted by `hosted-chapters-routes.ts`. The generated stage at
`client.hostedCatalogues({ id }).publicationPreparations({ stageId })` supplies `$startActivation`,
`$advanceActivation` and `$activate`. Each posts the strict empty body `{}` with the retained idempotency key and
current private admission; catalogue and stage remain path operands. The server function admits the HTTP envelope,
keeps its response private/no-store and leaves native authorization and receipt replay to Content. The existing
activation boundary binds the returned progress to the retained stage and candidate generation. No owner read
precedes an exact command retry. Existing owner/publication reads and anonymous exact-reader admission run only in
their separate readback flow. Web adds no handwritten Client method or replacement progress DTO.

Binding sources are `services/kernel/src/content/hosted-publication-preparation-routes.ts`, its schema and mount in
`hosted-chapters-routes.ts`, the Client's exported `HostedPublicationActivationProgress`, the activation
contract/native transport/actions/entry, and the ordinary preparation entry. Content owns official declaration
emission; source integration does not assert that emission or native currentness acceptance has run.

Deferred acceptance: align the existing focused command-body assertions with the native empty body and add generated
transport and ordinary-entry coverage, then run `bun run --cwd apps/web test tests/studio-hosted-release-activation.test.tsx`.
Focused cases cover explicit checks/activation, pause/restart, same-intent replay, observations versus receipts,
readback retry and exact-reader admission, malformed external progress, replacement and late replies. Three stories
exercise the consumer with explicitly illustrative operations: desktop checks then activation, narrow authority
restart retaining the candidate, and lost-reply recovery. These are source/interaction evidence only. The verifier
must use the ordinary Studio preparation entry to activate a real sealed private candidate, receive the acknowledged
publication receipt, match that receipt to the current owner publication and pass anonymous exact-reader admission.
Injectable tests and illustrative stories cannot prove this journey. Native/browser/root/growth suites and promotion
acceptance remain unverified here.
The source-only pass does not run checks or expand test coverage. Declaration generation, affected Web typing,
focused execution and native/visual acceptance remain with their scheduled owners.
