# Edit drafts, preview and compare versions

[Studio](README.md)

Keep one editor in the workspace. Navigation can change what the author sees
without discarding an unsaved body, its media or a pending command. Use the
[language guide](workspace-language.md) for labels and fallback behavior.

## Writing workbench

Book chapters and Column drafts live in the main Shell sidebar through
`ShellContextNavigation({ workspace: true, label, children })` from `shell/contextual-navigation.tsx`. Shell owns placement, the phone
drawer, dismissal and focus restoration; Studio contributes one mounted navigation subtree, never a second aside,
responsive disclosure or navigation column inside the content width. The center chooses between retained document,
creation and Book organization canvases.
On phones, the current book title opens the Shell **Table of contents** menu. The rail or menu
brings the current chapter into view when the document has one placement. A switch review identifies
the selected destination by its displayed title. The source ID still determines which document opens.
A private save leaves the reader version unchanged.
Book parts retain their native nested order. The draft inventory lists only documents not already placed in that
outline, avoiding repeated chapter navigation. Column series context stays distinct from independent articles.
Both inventories use `studio-draft-navigation.tsx` for document rows, current-document highlighting and compact
visibility descriptions. Each draft button's accessible name includes its visible title and status. Choosing
the current draft uses Shell's focus handoff to restore the existing editor's focus and selection after dismissal.
The original `pages-studio-workbench--book` story renders this same workspace and controller in AppShell.

Apply the shared [navigation and working-context rules](../../../../packages/ui/docs/overlays.md#navigation-selection-and-working-context).
The central canvas leads with current document or organization context and its available primary task. Version
inspection provides an explicit return to the same editor; technical revision evidence stays secondary. Publication
inclusion, review and confirmation remain a separate central task, never navigation controls. An unavailable native
publication or history capability stays visible and truthful in both mounted workspaces and fixtures; layout does
not grant it. Phone return follows the existing current canvas/departure owner rather than remounting writing.

Book and Column use an explicit document/creation canvas choice, retaining one selected editor and one
lazily mounted unsent form outside Shell navigation; first-save acknowledgement clears only its submitted version.
The header's **New draft** opens the central creation canvas, including when navigation is collapsed. Idle workspaces
show their empty canvas until that action. Native creation composes and previews its structured body there; simple
creation retains the installed title-only blank-draft command, with body editing and preview after first save.
Each has exactly one form owner. **Return to documents** hides creation without discarding it. Returning to the same
selection performs no read and preserves Write/Preview/history choice, saved-version confirmation, caret and undo.
Reopening creation restores its own form, metadata, editor and selection. Hidden owners are inert and outside the
tab order; their reading inspectors retire on hide and reopen as fresh readers.

Book add, rename, move and removal share one central organization form owner in `workspace.tsx` through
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
the [exact outline placement](manuscript-workspace.md#chapter-drafts-and-the-outline) for a fresh owner
visit. Studio keeps capped native-depth indentation, wrapping titles, touch-sized rows, current-document
treatment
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

Opening creation from a dirty selection uses Save and switch / Discard and switch / Keep editing. Pending snapshots
and uploads retain their existing save/discard restrictions; a cancelled switch cannot resume after a late save.
Changing the selected document uses the same controller guard and retains the independent unsent form. Creation and document drafts
contribute to departure protection while hidden. Sending or unknown creation retains its original command and explicit
replay; the retained form remains reachable. An acknowledgement opens the saved document only when it clears that
form version; newer unsent edits remain in creation. Account/session, locale and visit replacement retire both owners.
Publication, Book activation and producer authority keep their installed controllers.

### The writing canvas

The editable title leads the writing canvas. A new discussion shows unsaved changes and snapshot
problems beside **Preview** and **Create private discussion draft**. After creation, discussions,
columns and book posts keep the save state beside **Preview** or **Write**, **Version history**
and **Save draft**. On narrow screens the view commands keep their icons and the save action
keeps its text. Select a saved time to inspect its exact UTC value. The bar scrolls with the page
on short screens. Book outline import follows the editor.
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
keeps the admitted page, inspected version and copy confirmation. Choose a page number to move to
another admitted position. Closing retires history readers, inspectors and pending keyboard focus, while the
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

## Working preview

The native first-save preview and the acknowledged-draft preview use `StudioDraftPreview` for the region, title
and working-state notice. Each caller admits its own snapshot and reader lifetime. The acknowledged-draft caller
also supplies the exact saved provenance and pending-snapshot feedback.

**Studio → Editor → Saved versions** mounts the Studio workbench for both Book and Column. Prepared history
metadata opens the existing history canvas. The stories use supplied version and save responses and exercise
the same toolbar, preview return and copy review as Studio.

Working Book/column preview composes the public `PostReadingBody` over `selected.body`; each body,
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

## Revision conflict recovery

A rejected draft save opens an inline comparison as soon as the visit is visible and online.
Keep the writer's focus, editor and undo history. Read the same authorized draft once, or use a head
already inspected for recovery. If the complete writing and private context match, adopt that head without
another save. **Cancel** closes the comparison. **Review revision conflict** opens it again.

Compare the title and whole paragraphs by stable ID, in the same order, under unchanged audience,
licence, subjects and media. Keep independent edits and ask only about overlaps. **Save reviewed draft**
checks the inspected version and live editor again, then conditionally saves the reviewed result if it
differs from the saved draft. A new edit, closed comparison or retired visit invalidates a pending decision.
A newer head replaces the comparison, never the writing. Preserve the separate confirmation for discard.
When structure or context cannot be combined, keep the original editor and offer inspection and copying.
A lost save reply keeps its exact recovery flow.

## Saved-version language

Book and column version comparison uses complete `studio_revision_*` messages in all eight launch locales,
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

Saved-version navigation keeps one native metadata page of at most 20 rows, eight predecessor
cursors and one staged address. The [shared page controls](../search/visited-page-navigation.tsx)
offer the first page, retained addresses and the next supplied cursor. Each successful read advances the
rank or returns directly to a retained page. Retry reuses the failed cursor, including a null first-page cursor.
Sparse pages remain continuable, and generic
unavailability never infers cursor expiry. No page/body cache, refill, prefetch or row read is added. Comparison uses
independent shared structured/wide-content reader visits. Copy review binds the inspected exact version and working
document; replacement refreshes the review and requires another deliberate acknowledgement. Copy retains history
position through later saves of the same document; only explicit navigation changes the admitted page. The current
saved reader retains its own disclosures while another exact version is inspected. Saved times use the interface
locale with the exact native datetime and technical identity preserved.

An author comparing two exact versions of the same private Post can apply one changed top-level paragraph to
the saved draft. The action uses the paragraph's stable ID and is available with a clean working editor.
Content compares the complete selected paragraph with the current head and retains the current sibling blocks.
Studio accepts the exact saved revision receipt, retains the editor on a selected-paragraph conflict, and uses
the original command key when the result is uncertain.

## Post revision headers

Book chapter and column Studio enumerate saved versions with the installed native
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

## Check interrupted work

In [workspace continuity](../../tests/studio-workspace-continuity.test.tsx), change the selection,
open organization and try to leave with edits pending. Use
[working preview](../../tests/studio-working-preview.test.tsx) to compare the unsaved body
with an acknowledged revision. Confirm that cancellation preserves the editor and
a comparison cannot publish or silently overwrite a newer save.
