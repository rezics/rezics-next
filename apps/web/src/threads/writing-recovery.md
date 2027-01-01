# Protect unsent writing

[Threads](README.md)

Distinguish unsaved editor input, a saved local copy, a manually exported file
and a command whose result is unknown. A copy can recover text. Only the owning
operation can confirm whether the server accepted it. See
[account drafts](own-drafts/README.md) for writing saved on the service.

## Authoring departure and caller lifetime

Stale-edit recovery reads the current post with the same author credential as the rejected revision;
the composer return preserves the admitted publication or Subject address, as successful creation does.

The default new-thread, reply and inline-edit composers compare their current local work with the mounted editor's
baseline. The page's departure owner protects unsaved writing, review and discussion selections, uploads, active submissions
and unresolved outcomes. A local writer flushes a pending validated snapshot before the decision. A title and
body already covered by an exact, complete local copy can leave quietly. The owner shows one accessible Stay/Leave
decision for router navigation and coordinates an explicit discard decision for changed inline edits. Editors retain
their own draft and command state; the navigation owner keeps only live predicates and never copies a command.
Registered drafts may supply a Leave callback so the owner can retire local continuations synchronously before router
navigation resumes; this does not cancel a command already sent to the native authority.

On the thread reader, changing the post locator or page cursor can replace an inline editor even on the same
pathname. Router navigation and Back/Forward share the reply and edit decision for those changes. A fragment-only
jump keeps the same post page and does not prompt.

New-thread navigation compares the pathname and validated preset subject, including browser Back/Forward. Stay keeps
the mounted draft, references, media and focus; Leave retires it and mounts the selected board/subject context with
a fresh command key, even if search navigation reuses the loader result.
Confirming Leave retires the original caller immediately, before a replacement route read can complete.
Subject titles are display hints: title-only, unrelated query and anchor changes keep the current editor without a
prompt, as do refreshed loader command keys for the same context. Session observations still retire authority.

While any registered work needs protection, the page also installs the browser's native `beforeunload` warning.
Browsers provide its text. A confirmed submission releases protection synchronously before its existing success
navigation. A refusal keeps the changed editor protected. An unknown result remains protected with wording that
explains the local retry recovery will be lost and that leaving does not cancel or undo the request. Native sign-out
and a changed or lost session release protection and retire the old editor.

### Keep the original writer and command

Each editor owns its in-flight reads, uploads and submission continuations. Unmounting, changing its container or
new-thread intent, or losing/replacing the signed-in subject retires that work irreversibly, including switching
away and back to the same account. Credential or locale replacement retires the mounted editor and its private recovery; a late reply cannot publish,
invalidate, rotate a key or invoke completion after retirement. Copied-image reads are aborted; late results
cannot reserve an image, restore private writing, change a
replacement editor or call its parent. A prepared editor with an unknown session does not gain upload authority.
Choosing an ordinary reply parent keeps the current writing and reply-intent rules.

After a media refusal, [observe processing images](composer.tsx) in one batch for this writer and exact
attachment set. A reserved or uploaded image permits a status read. Leave other states alone. Wait
1.5 seconds, double up to eight seconds and stop after eight reads. Pause hidden or offline. Stop on
retirement or attachment replacement and ignore late answers. Failed or exhausted checks offer an
image-specific read. Once the last issue clears, enable submission. Never repeat a submission or upload
while waiting. A failed copy offers **Retry upload** for just that source. An existing image that needs
a new copy offers **Upload again**.

Copied images retain their original File and target in the existing bounded upload recovery. Explicit retry resumes
the exact reservation when known and never makes a second fresh reservation after an uncertain reserve. Removal
retires that image's recovery. Network uncertainty stays unknown. Submissions reject synchronous duplicates and
retain the exact immutable command and key for current-editor retry. Leaving only retires local continuations; an
already accepted native command is neither cancelled nor undone.

Create, reply, save and publish recovery retain one immutable original request beside one editable working
draft. Original Retry retrieves that request independently of draft preparation and uses its original sender,
credential/context, action, target/parent, revision, title, document, media and key. A changed working draft is local
writing, never another command while the original outcome is unknown. The recovery reader shows the submitted
document and action separately from current writing; imports and media changes cannot replace the request. Known
refusal releases the attempt for correction; stale edit review retains its exact-current flow. Acknowledgement clears
only the submitted working version. Newer writing and its upload ownership stay mounted, with the acknowledged
result retained until deliberate completion through the existing success/departure owner.

A same-thread refresh may replace the page reader while a reply awaits confirmation. Retry uses the current
reader for admission only while the original visit, account, session and publication place still match.
The submitted content, parent and idempotency key stay with the original request. A read cannot establish the
outcome of an uncertain command. The reader does not poll, persist a request copy or scan history.
Session, credential, locale and target retirement remove private late effects. Source assertions and stories describe this contract; native replay and mounted
accessibility verification remain separate acceptance.

### Handle pending uploads

The composer joins the editor's admitted image occurrences to `ComposerAttachmentEpisode` under
`thread-upload-episode`. Each occurrence retains its exact File, native command, caller and target independently,
including identical filenames or repeated selection of the same File. Current rows announce observed reservation,
byte transfer and processing stages only when they change. Accepted bytes remain pending until the editor publishes
the inserted occurrence in its validated current snapshot. An insertion failure retries that accepted occurrence
without another native command or duplicate insertion. Failed and pending rows both prevent Send.

Uncertain reservation failures offer only exact original-command retry. Known media recovery first reads that same
reservation and sends the original bytes only when still needed; it retains the 32-observation/60-second processing
bound, including the first resumed read. Neither stopped polling nor unavailable infrastructure means rejection.
An unavailable exact recovery explains that limitation without inventing a replacement receipt. Rejected images and
local type/size refusals offer fresh-file replacement. Replacement keeps the editor's tracked position and description,
but retires the old occurrence before admitting the new File. Removal stops this caller's work and removes only that
local occurrence; it makes no native cancellation or erasure claim. Unrelated text, accepted images and other failures
remain intact. Closing the transient image chooser alone does not retire a draft or an uncertain command.

One future-thread episode retains the disclosed native container across its current attachments, with independent
reservation commands per occurrence. Attachments keep using the draft key until a reservation against the existing
thread succeeds. Later images can reserve directly in that admitted container. A disclosed 409
can admit a container reservation; an undisclosed 409 without a current known container remains unavailable. Retries
retain each original key, body, viewer and any admitted container command. Accepted discard, departure, successful
creation receipt and account/credential/CSRF/board/key replacement retire the existing caller irreversibly. Old stage,
insertion and action callbacks remain inert after A/B/A. A new composer starts independently; no File, command or
private container identity is restored from browser storage. Native media already in a document retains the separate
claim-failure/check/reupload path and gains no claimability from these attachment observations.

Review image beside the blocked submission focuses the first pending or failed row. Each row links to the next.
The number and filename identify the row to the writer. Focus and recovery follow the editor occurrence even
when filenames and descriptions match. The editor supplies the insertion point control through `renderUpload`
alongside retry, dismissal and replacement. It tracks the position through edits until the image can be inserted.
Threads owns the localized status and recovery advice.

Publish-with-attachment acceptance is the native host walk of a Global Work Board post, a second-member
reply, exact reservation retry, type-refusal replacement, one Stay decision, and an anonymous fresh read. Component
and fake-kernel composer tests remain focused regressions, not that walk. Type-refusal replacement uses a native 415
on an admitted PNG; the editor chooser never creates a row for a locally unsupported type such as SVG.

This behavior protects against accidental departure. Admitted signed-in writers automatically resume new threads, reviews and
replies with [browser-only writing recovery](#browser-only-writing-recovery). Unsaved changes and current-visit exact
retry still need the departure guard. Inline edits remain current-visit-only. The guard does not create, replay or
alter a write command or its authority.

### Compare a conflicting edit

A definitive edit precondition conflict exposes **Review current version** using only the current-post result
returned by that edit. The inline editor opts into paired inspection: **Your retained draft** and **Current version**
are separate, independently labelled readings. Phone panels stack; desktop panels share a bounded dialog without
horizontal page overflow. They are neither a merge nor a native revision history. The supplied current licence,
creation time and revision time appear only when present; no author or change attribution is inferred.

Each document has a local, paged section index, a complete reader and an optional selected-section reader through
`DocumentBody`. A selected section references its original block, including all text, rather than an excerpt.
Labels contain at most 96 Unicode code points and never disclose spoiler text, component payloads or image labels.
A label is navigation, not a truncated document. Image placeholders are inert because the conflict result supplies
no exact media disclosure; no media, revision or neighbouring-post request fills this reading. Installed codec
admission refuses unsupported snapshots and documents above the smaller installed native/editor limit of
2,097,152 UTF-8 JSON bytes. Oversize content is explicitly unavailable, never silently shortened or repaired.

The optional `presentation` port on `EditConflictRecovery` supplies a draft reference, monotonic local revision,
original authoring authority, abort signal, snapshot readiness and a synchronous read guard. Callers without it retain
the single-current-reader visit. The composer increments that revision before editor snapshot publication, on snapshot
failure and on every body/media-reference replacement. It retains ownership of the rich editor, media recovery,
file tools, local recovery and immutable command preparation. The route supplies the original post-reader admission
through `inspectionAdmission`; a new reader/session cannot reuse the original visit even if its displayed identity
looks the same. The original caller's guard is consulted before replacement, section navigation, spoiler disclosure
and return focus. No alternate session or content read is created.

Opening binds the exact conflict result object, post/thread/revision/security identity, current-body and media-list
references, licence, authority, signal and retained draft revision/reference. Changed writing, pending snapshots,
a replaced result or a retired admission permanently invalidates that visit and clears both readings. Reopening
uses the still-admitted conflict result afresh; it does not refresh the native post. Missing and erased current bodies
remain unavailable while the draft stays editable under its existing admission. Unknown delivery never opens this
visit: it retains the exact original key and immutable payload for retry/readback in its existing owner.

**Keep editing**, cancellation and Escape change no draft value, selection, media recovery or command intent. Return
restores the originating editor selection where supported, falling back to its Review button if needed; a newer
outside pointer/focus action wins. Closing frees document projections. Retirement cancels selection/focus state and
late callbacks. **Replace draft with current** is the existing destructive confirmation: it only replaces local
writing through the original owner callback, retires discarded uploads and resets the settled command with a fresh
key and returned base revision. Replacement submits nothing and adopts no native revision. Only the existing
explicit **Save changes** prepares the next command.

Projection performs bounded codec/byte admission and one O(B + N) node walk; it retains only two original document
references, bounded labels/offsets and constant-size visit data. Each index page mounts ten section controls, so the
paired dialog mounts at most twenty. Each side mounts one reader, either the full document or one complete selected
block. Paging starts zero requests; opening review adds zero reads and local replacement adds zero writes.

Opening Review explicitly opens both full readings; selecting an index entry shows that entire section,
and **Read full document** restores the complete reader without changing either writing.

The inline edit still inherits native licence and review metadata and offers no separate controls for them.
Revision commands send that inherited licence. An author-erased slot without a restore window shows
“Removed by its author” and no overflow menu; a restorable deletion keeps the deleted tombstone, copy
menu and restore control. Edit discard reads live draft dirtiness, including the editor host text and a pending
snapshot, so Escape can confirm before the debounced onChange paints.

## Browser-only writing recovery

Admitted signed-in writers resume unsent titles and bodies automatically on this browser. Open
**Settings → Privacy → Local drafts** to turn this off for the browser profile, including its other tabs.
Existing copies remain on the device. Anyone with access to this browser profile may read them.
The preference and the drafts stay local. Account drafts have their own explicit save and resume flow.

Save once after 750 ms without edits, including the editor's snapshot delay in that interval. Save the latest value before leaving,
when the document becomes hidden or on page hide. A pending editor change uses the shared editor's synchronous
validation. Preserve the departure decision for unfinished input, attachments, errors, conflicts, unresolved
requests and choices outside the saved content. Clearing the last text removes the owned revision.
**More tools** offers text export and a confirmed **Clear draft** for the live title, body and local copy.
With local drafts turned off, clearing only affects the live editor.

A new visit admits only the same account, post kind, place, work, thread, reply parent and selected Subject IDs.
Restore a verified unsent copy in an empty editor with a new command key, without taking focus.
Keep an existing seed or live edit in place. Show the dated alternative and require confirmation against both
the current document and the saved revision before replacing live writing. Never restore polls, rating consent,
themes, upload authority or a command. The page and native submission retain their own checks.

Without an installed reload media-admission method, browser copies retain attachment descriptions as text
and require attaching files again; they store no upload references, upload permissions or opaque component payloads.
Validated [board references](navigation.md#subject-references-and-community-boards) retain their non-upload fields.

The versioned private namespace `rezics:private-writing:v1` uses one bounded metadata index and 16 fixed payload
slots. Each serialized payload envelope is at most 128 KiB in UTF-8, including its title, document, text projection
and format metadata, for a 2 MiB committed payload ceiling. Metadata has a separate 64 KiB bound. New copies use an
empty slot; when full, the oldest copy (including copies older than 30 days) is proposed for replacement with its
date and explicit confirmation before any replacement. No old copy is silently expired. Another account's body or
title is never read to choose an eviction. Only the current visit's exact revision allows silent updates.

The store reads O(K) indexed metadata, K <= 16, and encodes/decodes only the selected payload in O(B), B <= 128 KiB.
It never enumerates unrelated localStorage. A mounted scope owns one idle timer. Retirement cancels it without retries.
Account/readiness/CSRF replacement, including away/back notifications
before React renders, aborts the existing composer lifetime, clears the preview and export immediately and prevents
late restore/save work. Route departure retires the caller before resuming navigation. Changing context retires the
old browser-draft scope without moving its text to the replacement context. When the index changes in another
tab, compare the bound revision and submission state. A matching change suspends saving until the author reviews
the latest copy. Changes to unrelated scopes leave the timer and editor alone.

Before a native submission starts, any exact saved copy (and any unchosen same-context preview) is synchronously
marked unknown in the index. If that marker fails, the browser keeps writing and does not start transport. Saving
and restoring stay suspended while submission is in flight or unknown; the explanation explicitly says a browser
copy cannot determine whether a request was applied. Reloaded unknown copies can be discarded but cannot become
fresh commands. The existing same-visit immutable retry remains usable. A known refusal re-enables the original
confirmed-unsent copy; confirmed success deletes only the submitted draft's exact saved revision, preserving any
replacement copy. Cleanup failures leave an unknown copy and an actionable storage error, never a restorable replay.
Previously unknown reload previews cannot become confirmed-unsent merely because an unrelated request was refused.

Storage denial, quota errors, damaged index/payload pairs and unsupported versions keep live writing intact. In
a review, show a failure below the editor with retry and export. Remove it when saving resumes. Export reveals a
selectable plain-text field. Copy reports success only after clipboard completion and falls back to manual selection
on denial. Text export excludes formatting and attachments. A separately confirmed
reset removes only this namespace's 16 known slots and index, with a warning that other accounts' local copies are
also removed; it never changes the live editor or published content. Index/payload revision mismatches fail closed.
The bounded v1 reader rejects unknown versions rather than guessing a migration from legacy data that may contain
publication commands. It does not scan or import legacy draft keys.

## Local writing files

Open **Writing files** from **More tools** in a review or below a new thread or full reply editor.
A failed snapshot exposes raw recovery even in quick reply. Existing browser drafts, save failures and
replacement decisions stay accessible while the writing tools are collapsed.
This journey owns local file reads, previews and explicit replacement, never browser autosave, native submissions,
inline stale-edit recovery or publication. The original rich editor, upload controls, mention lookup, Send and exact
uncertain-command retry remain their owners. Inline edits keep their existing recovery surface.

Local writing uses Blocks codecs, replaces media and opaque components with visible text, rejects nesting
beyond 64 JSON containers, and adds a narrow editor snapshot-state callback because the installed editor lacked one.

Supported imports are `.json` (a strict `rezics-document-v1` Text or Blocks snapshot), `.txt` (literal plain text),
and `.md`/`.markdown` (the installed CommonMark codec, including its spoiler support). Text snapshots become Blocks
for the existing discussion editor. HTML in Markdown stays literal text. No other suffix, network URL, archive,
legacy command envelope or guessed schema is accepted. Invalid versions, attributes, unsupported nodes, malformed or
duplicate block IDs refuse the entire import with a localized error; original writing stays intact. File MIME is
only a chooser hint. A suffix chooses a codec, never provenance, licence, attribution or attachment authority.

The chooser rejects more than 1,048,576 bytes before reading. This is the smaller of the journey's 1 MiB ceiling and
the installed editor's 2 MiB snapshot ceiling; the document codecs declare no smaller byte limit. Exactly one
`File.text()` and one admission journey run per selected file. Cancellation reads nothing. Actual UTF-8 bytes are
also checked after reading. Plain-text paragraph expansion has a conservative early lower-bound refusal; converted,
normalized snapshots are checked against 2,097,152 bytes before preview. Oversize conversion never truncates text.
The iterative JSON depth guard runs before recursive validation. Work is O(B + N) over bounded file bytes and admitted
nodes, without polling or network access. The focused tests project 1 KiB, 64 KiB and 1 MiB inputs without timing
thresholds and cover a one-byte overflow, invalid IDs, nesting, paragraph expansion and late file completion.

Preview renders only the admitted projection through `DocumentBody`, with an explicitly unavailable image renderer
and no metadata resolver or extra reader context. Image/media references become paragraphs containing their alt or
caption; opaque components become their fallback text. Their source URLs, arbitrary payloads and capability fields
are absent from the projection. Unsafe links and links containing URL credentials or named authentication parameters
lose their link mark while retaining visible text. Separate localized counts explain every category of repair.
Supported text, marks, IDs and language attributes otherwise keep their document meaning. Reattach files through the
existing native upload control if needed. Importing does not queue an image read or reservation.

Inspecting a file never changes writing. **Replace unsent body** explicitly replaces only the body, leaves title and
posting choices intact, resets a settled current-visit command key and returns keyboard focus to the editor.
**Keep current writing**, Cancel and Escape retain the draft. A synchronous editor transaction, title/body change,
normal recovery restore or upload-source replacement invalidates the pending preview/read. Confirmation compares the
exact current draft revision again. The chooser captures that revision before opening, and Replace acts only on
the displayed preview. If the projected body has no editor content, for example after removing an image without
a description, the writer can keep the draft and choose another file or attach the image directly. An empty
projection cannot replace the body. A newer file selection or cancellation retires older callbacks. In-flight commands
and pending uploads suspend replacement. During uncertainty a confirmed replacement changes only the working body,
retaining the original request and key; a file never changes that request or establishes its outcome.

Exports contain only the currently identified editable body, using installed canonical `serializeDocument` or
`documentText`, with the same media/component/link repairs and notices. An account mention becomes a literal `@`
with a repair notice. Handwritten text stays intact. Exports never include command metadata, receipts,
credentials, session state, upload capabilities, titles, private fetched context or publication choices. Plain text
is a projection and loses formatting. An editable confirmed snapshot remains exportable during an uncertain command;
this does not establish the command outcome. Pending snapshots cannot be exported as current writing. A failed editor
snapshot blocks normal export and Send; **Download raw recovery** is visibly separate, carries only editor text and
node structure without attributes or capabilities, and is explicitly neither portable nor submit-ready. Raw recovery
uses compact JSON to leave room for long documents and is never offered as a valid document import.

A complete JSON or plain-text export can exceed the chooser's 1 MiB limit. The export panel warns when this
happens and directs writers to copy passages from the plain-text export. The full download and manual copy
remain available within the existing 2 MiB bound.

Each visit retains one current preview and at most one object URL. Repeated export, changed writing, close and
retirement revoke the prior URL. A download request reports only that the browser was asked, never that a file was
saved. Every export also provides a focused, selected read-only content field and explicit Copy; clipboard refusal
retains manual selection and never reports success. Account/readiness/CSRF replacement, sign-out, route departure and
unmount retire the existing composer signal synchronously, clear private preview/export DOM, revoke the URL and fence
late file/clipboard results. There is no second draft store or autosave timer.

## Inspecting current unsent writing

New-thread, reply, private draft and inline-edit composers offer **Inspect writing** beside Send or Save.
Quick replies show its preview icon once there is writing or an upload to inspect.
Show the draft and its destination first, followed by repair controls and optional measurements. Inspection
captures one immutable current body and the applicable title; its single read-only `DocumentBody` is separate from
the mounted editor. Board/thread/reply context and an edit's source revision remain distinct from draft text. It adds
no author identity, publication date, licence choice, review routing, storage, import/export or publication command.
Close preserves the unchanged editor's selection. Structure links move within this one preview; Repair closes it and
resolves the exact current `data-block-id` in the existing editor. If that ID cannot be found, focus returns to the
editor with an explanation, without selecting a neighboring block. Keyboard dismissal and dialog focus are owned by
the installed dialog; controls retain 44 px targets, wrapping labels and reduced-motion behavior.

Measure body text in Unicode code points, title capacity in the current Web caller's UTF-16 code units,
and document sizes in UTF-8 bytes; leave the unavailable per-request and body-text budgets explicitly unknown.

`documentText` owns text projection: hard breaks and paragraph separators count, combining marks count separately,
emoji and CJK retain their code points, mentions contribute `@` without account lookup, and link targets remain in
JSON rather than being counted as resolved labels. Ruby annotations are not base text; image alt text, media captions
and component fallbacks follow the codec. `serializeDocument` owns canonical normalized bytes. Inspection also counts
the exact supplied body JSON's UTF-8 bytes. Neither byte count includes the request envelope or claims upload admission.
Supported IDs, marks, link targets, media references and Unicode spelling are never rewritten to fit a counter.

The delivered editor checks body snapshot JSON against 2,097,152 UTF-8 bytes. The portable-writing adapter's existing
64-container local safety guard is applied iteratively before recursive document admission; over-depth or oversize
snapshots are rejected whole, not truncated. Canonical output must also fit that smaller delivered document ceiling.
The document codecs expose no smaller size bound. The current Web new-thread validator accepts at most 512 title
UTF-16 code units (the native thread schema's 1024 maximum is not this caller's budget). The shared
`threadTitleCodeUnitLimit` names that unchanged rule. The existing image composer admits at most 32 image slots;
remaining slots describe editor structure, never attachment permission. No maximum is invented for other media,
visible body text or total request bytes. The native content reader has a 2 MiB request envelope cap, but Web exposes
no typed per-post request budget; context, IDs and title consume that envelope too, so it is not displayed as capacity.

Inspection consumes portable writing's installed `onSnapshotPending`, `onSnapshotError` and admitted `onChange` port.
An unnormalized current editor state is honestly pending or unsupported; inspection never falls back to an older body
as though current, nor replaces the editor's recovery authority. Inline edits now consume that same optional port.
Inline current-writing and paired-conflict inspections share the admitted snapshot revision and native
reading-admission identity; admission loss retires current-writing inspection without changing command ownership.
A valid profile/schema is distinguished from an empty body, unfinished uploads, unavailable attachments, supplied
server refusals, in-flight commands and unknown outcomes. Inspection does not read media state, resolve accounts,
fetch metadata, acquire upload capability, retry, reseal or unlock a command. Without admitted current image summaries,
the existing reader's unavailable-image placeholder is used; no media URL is invented.

Only one captured snapshot plus summaries is retained by an inspection visit. Explicit inspection performs one
O(B + N) admission/projection pipeline under the installed bound, reusing results for the same source identity and
revision. Traversal collects at most 100 outline entries and 20 diagnostic rows with exact omitted counts. The full
reader remains a single document even when navigation is shortened. Tests cover 1 KiB, 64 KiB and 1 MiB inputs,
many small blocks, one large block, long links, the 32-image boundary and deeply nested rejection. Work is linear in
serialized bytes and nodes; there are no per-node reads or requests. Typing only invalidates the optional inspection
in O(1). Only opening or refreshing the preview measures the document. Unready editor snapshots show their
pending or recovery state in place of the reader.

Changed writing or supplied readiness facts clear the prior preview immediately and require explicit refresh while
inspection is open. Target, admission, route, edit source and authoring lifetime replacement retire the old visit.
Session/account/readiness/CSRF away-and-back changes use the composer's existing synchronous abort authority: private
preview DOM, selection callbacks and cached measurements are discarded and cannot revive. Browser-only confirmed-
unsent recovery and same-visit immutable-command recovery retain their separate owners; inspection creates no copy
in browser storage and cannot turn a saved unknown outcome into a new replay. Prepared stories supply outcomes and
exercise the connected composer; they do not establish native acceptance or final browser capture evidence.
