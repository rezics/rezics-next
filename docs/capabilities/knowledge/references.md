# Cite, copy and export knowledge

[Knowledge workspaces](README.md)

A reference follows an identified source. A copy creates a document with its own identity. Keep both operations clear when restoring an export.

## Reference and mathematical meaning

References have stable source-local identities and a discriminated target:

- `subject`: original routed Subject ID, resolved through current Semantic identity and disclosure;
- `fact` pins one publicly selected Global statement. It stores `subjectId`, `property`, `statementId` and
  the statement's own `rezics.revision` and `rezics.release` as `revision` and `release`.
- `document`: current readable publication or authorized working head, explicitly labelled as a live reference;
- `revision` pins a document ID, revision ID and digest, optionally a block ID within that revision.
- `conversation` pins a [public Conversation](conversations.md) by its public ID, publication revision and
  message ID. Use the message link from the reader. Private draft addresses and unpinned links are invalid.

### Cite a catalogue fact

On an edition's [Sources](../catalogue/sources.md) page, find the translator under **By fact** and choose
**Cite in a private note**. Check the credit, language qualifier and citation parts. Write the claim in the note,
choose its passage and role, then apply the reference. Save the note, preview publication and select that version
of the analysis. Its notebook, ancestors and neighbouring notes stay private. Readers can check the fact in place
and return to the passage. Closing the inspection or leaving the page discards the result.

Only a currently displayed, non-spoiler structured statement in the public Global reading can start this path.
A realm, focused synopsis, authored document, media credit or bibliography group cannot stand in for it.
A public check never borrows the writer's access. The locator carries no label, value, evidence URL or notebook
coordinates. A check reads the original Subject and compares the whole locator, even if another candidate has
the same translator and the same citations.

- **Currently selected** shows only this statement and its own visible qualifiers and citations. Unrelated
  changes to the edition's head do not move the citation.
- **Selection changed** requires a visible assertion outside the displayed rank or the exact, still disclosed
  [proposal detail](../catalogue/changes.md) establishing that the candidate is no longer selected. Never show
  a replacement as the cited fact.
- **Unavailable** includes withdrawal, redirection, inconsistent provenance and absence from a bounded preview
  without independent evidence of a change. A revision skeleton alone proves no change.

These checks establish today's reading. A locator is an author's claim, not proof that the assertion was
selected on a particular date. Changes does not reconstruct a former value or its historical label. Preview,
public reading, public copy and public export retain a neutral marker and the disclosed locator only. They
drop the locator as well when disclosure fails. Private backup and restore preserve the original locator.
The author's own prose remains part of the selected analysis.

### Cite a conversation

A writer can paste a whole-message link, check the public turn and name its role in the argument. Text range
links remain anchored to their selection in the Conversation reader and cannot be pasted as a whole turn.
Inspection shows only the selected message. The link opens the full exchange at that message.

Publication preview, reading and public export use the same current Conversation disclosure check. They hide
the target and fallback label together after withdrawal, replacement, a missing message or loss of access.
A private backup or authoring copy preserves the original public locator even if it is unavailable.
Restoring links between documents in a notebook leaves that locator intact.

Each citation requires at most one candidate and one exact account and message selection, with current Subject
checks under Conversation's bound. Only the database inspects the bounded message array during disclosure.
No transcript is copied into the reference or fetched to render a list of citations.

### Reference identity and disclosure

An exact citation never silently follows a newer revision or falls back to the live head. A missing block produces an
unavailable citation, not a nearby guessed paragraph. Subject merging may change the displayed canonical destination;
it never rewrites original reference provenance, merges documents, combines placement trees or identifies theorem
versions. Unmerge must recover references to their original identities.

The authored body uses a versioned reference component carrying a source-local reference ID. Target locators,
selection mode and role live in that revision's typed reference manifest. Resolver-generated labels/previews are
read projections, not copied body attributes. An optional literal label is authored text and is reviewed as such
on publication. Use the existing opaque-extension facility with a registered, validated definition rather than
adding service imports or a second document format to the standalone Document package.

Content owns references made by an authored document. Semantic owns adopted subject-to-subject statements. Use the
same declared vocabulary where meanings agree, with an explicit promotion/contribution operation between them.
First-release reference roles are finite and versioned: about, cites, explains, uses and inspired-by. Definitions
owns their identifiers and descriptions. These are directed authored claims; none implies mathematical entailment,
causation, category membership, symmetry or transitivity. General references may contain cycles. Navigation expands
only on request and always has a finite depth and node limit.

A problem document can cite an exact theorem document and definition document today. The theorem's assumptions,
conclusion and chosen notation stay with that exact statement; another proof is a separate authored document. A
statement with changed assumptions must not replace an existing exact citation's meaning. Later mathematical
profiles can expose Definition, Statement, Problem, Proof and notation vocabulary, plus a distinction between
mathematical objects and authored formulations. They must not classify every theorem as an interchangeable Concept.

An explanation can attach a use-reference to a source block and say why a theorem applies there. The authored
explanation and source block are selected together in the source revision. Outgoing links and one-hop prerequisites
are first-release capabilities. Exhaustive prerequisite closure, minimal prerequisite sets, automatic proof checking
and pedagogical ordering are later capabilities with separate completeness semantics.

Managed references resolve current target metadata only through target authority. Private references can target
public or otherwise readable material; public publication cannot expose a never-public target, private title,
target ID, excerpt or fallback copied by the resolver. The preview shows the unavailable citation so the author
can replace or remove it, publish the target separately, or confirm the disclosed representation.

If a target later becomes unreadable, the source reader preserves an unavailable citation marker and withholds
resolved target metadata and content. Public APIs and exports serialize the disclosure projection, not an unchecked
canonical authoring snapshot containing hidden reference attributes. The projection has its own representation
digest; it must not claim byte identity with the source revision digest. Source-owned text already deliberately
published by its author is distinct from resolver-fetched text. Legally permitted quotations are explicit authored
content with attribution, not a hidden target cache. Current erasure and moderation policy still governs retained
copies. Access control cannot retract bytes a recipient already downloaded or prevent deliberate manual disclosure.

Public reads expose `sha256` for the disclosed representation and `sourceSha256` for the immutable selected source
revision. Public export selections retain both with their exact publication ID; authoring selections use their
canonical `sha256`. Exact managed citations use the source digest, while downloaded-byte verification uses the
representation digest. Neither digest grants access or causes target bodies to be loaded during reference checks.

An explicit re-selection of a revision already admitted in the current publication generation reuses that
generation's immutable publication identity and binding. It may move the current selection but does not invent
another origin identity for the same admitted revision. Withdrawal or lifecycle replacement closes the generation;
later explicit publication requires a new binding. Receipt replay never moves a publication pointer.

Document reads, publication previews and portable exports include the reference manifest, even when empty.
Only create and revise commands can omit it. Their bodies must then contain no reference components.

The Web editor retains each admitted reference manifest beside its compatible body and freezes both in
create/revise intents, including exact uncertain retries. Inline reference editing requires explicit Apply or Cancel;
body/manifest inconsistencies require explicit component restoration, unavailable-entry retention, duplicate removal,
or source-anchor detachment before Save. Existing source block IDs stay stable. Fact references always use a neutral fallback in public.
For other targets literal labels remain authored component fallback text. Inspection uses the selected native
public read or an explicitly addressed authorized private read. A missing fact can also require one exact proposal
read. There is no fallback between private and public authority. Public rendering uses only the native source disclosure manifest. Consumer cost is O(B + R), with
manifest64/selected1: at most 64 source entries and one retained inspected target body, no background target reads
or recursive expansion. Three Reference stories illustrate this behavior; native save/reopen/publish/exact-read and browser/visual proof remain required.

### Live links to this page

To see which surveys follow the latest *Ferry timetable*, open the timetable in Notes. Choose
**Saved revisions** → **Live links to this page**. Select one of your notebooks and choose
**Find live links**. If you just used **Copy to new page**, first add the reference to the parent
draft and **Save revision** there. Creating a child alone adds no link. Live references saved through
**Link a note** or resolved during folder import work the same way.

Look for the source ID beside a shared title. **View context** opens one saved occurrence.
Step between references, including repeats from one source. **Check current page** reads the current
private save and shows its opening, which may differ from your draft or have changed since the search.
**Return to draft** resumes writing. A live link follows the document across saves. To find a citation or
copy tied to a particular version, use that version’s **Backlinks** even when it is the latest save.
See [which survey follows the timetable](../../research/product-visits/liveuses.md).

Both searches show one page at a time. Filters apply to the displayed page. The search can skip
empty windows within four reads, including one automatic restart of a stale continuation. If the source
changes, select its reference again after refresh. A fresh search also catches later additions behind the cursor.

### Backlinks to a saved revision

From private document history, the author can choose an exact saved revision and find its current backlinks in
one owned source notebook. The current notebook is the default. The author can choose another notebook from
their authorized notebook list. Results identify currently readable saved source documents that cite or copy the
selected revision and show the matching source revision. The title opens the source’s current editor. **View context** reads one saved occurrence in place.
See the [writer’s comparison](../../research/product-visits/linkdesk.md) for the difference between following
a page name and checking which claims still depend on an older passage.

The page follows the native continuation even when its current window has no visible matches. An empty final
continuation ends the search without discounting earlier matches. Previous rereads an earlier page using a bounded
history of cursors. It retains no prior results. At the limit the author can start over. Retry preserves
the exact failed request. A second stale response requires a deliberate restart. The source editor checks its own permissions when opened.

Open **Backlinks** on several saved revisions to compare their sources in the list. Each row waits for
**Find backlinks** and keeps its own source notebook, filters and page. Changing notebooks or closing a row clears
only that row’s results. Moving to another history page, starting a comparison, leaving history or losing access
clears all open searches.

### Check and repair a passage

While writing in Notes, open **Saved revisions**, open the history and choose **Backlinks** beside the
version that changed. **Find backlinks** reads up to 20 sources per page. Narrow that page by source
title or document ID and relationship. Counts cover the matching sources and individual references
on this page. A copy alone has no citation to change. Continue to the next page even if the filter
found nothing here. Each new page starts unfiltered.

**View context** checks the current source head, occurrence and exact destination before showing the
attached source passage. A whole-document attachment or missing preview never borrows text from a neighbour.
**Next reference** and **Previous reference** follow the matching occurrences on this page, including
repeated uses in one source. A short ID distinguishes [same-name sources](../../research/product-visits/notepath.md).
Closing returns to the last inspected occurrence. **Return to draft** resumes the mounted writing field.
The editor, its unsaved body, the inspection and filters stay in this visit. No private text travels
in the URL or persistent browser storage.

**Check saved version** reads the cited target in its private notebook. **Check public version** checks
the same document, revision, source digest and optional block through public disclosure. Each check
replaces the previous preview. Only the requested representation can supply the target text.
Neither check determines whether the referring source is public or selects a replacement.

An owner with revision access can open **Repair this reference**, then **Choose from the latest saved
version**. Compare the old passage with the saved text. A surviving block can have different words. A missing block requires
a fresh choice. Search covers the readable paragraph, heading and code excerpts of that saved revision,
including later pages. **Use another link** retains the separate public and private checks. A whole-document
replacement needs an explicit review. Repairing a reference from the open document itself uses the
separate repair route in source details to avoid advancing the editor’s own save basis underneath a draft.

**Save source revision** rechecks the selected exact target and the source head. It changes one locator,
preserving the source body, role, attachment and other references. A changed source requires a fresh
selection. Retry an unknown outcome with the original command. Returning after a save refreshes the same
backlink page and retains the filter when still offered. Look under the replacement revision for a moved
citation. Saving a source never saves the open draft or selects a publication.

The list loads metadata only. Filtering and stepping use at most 20 × 64 occurrence records.
Each step reads one private source and each explicit target check reads one version, retaining
only the selected text and identifying information. Choosing from this note reads a
pinned passage when present, then the saved head. Each step releases the previous body after extracting
the needed text. One pass over the bounded head supplies choices, six mounted at once. A search examines
that version’s text, never the notebook. Review keeps the selected excerpts. Saving rereads one target
then one source and can retain one exact retry payload. There is no recursive inspection.

## Copy and portable export

Native export selects one document. The primary artifact is a versioned `knowledge-document-export-v1` JSON envelope containing the existing Document version/profile
and snapshot, selected document/revision identity, language, licence, permitted provenance and a typed reference
manifest preserving target kinds, exact revision/digest/block selections and relation roles. Serialize with the
existing canonical JSON rules; validate the envelope and the contained Document independently. This wrapper is an
exchange artifact, not another native body format. It carries no recursively fetched targets or sibling documents.

An authorized owner can select an exact own working revision and export its authoring representation and owned
reference manifest. A public reader can export only a currently eligible publication's disclosure projection and
permitted manifest. The envelope declares `authoring` or `public` representation and its own digest; a redacted
public export is not described as a byte-identical original. Current source/target erasure and media authority apply.
Opaque extension payloads and mathematical source text round-trip where permitted. Markdown remains a potentially
lossy convenience.

Single-document copy uses the same permitted selected representation, creates new document/block/reference IDs,
remaps source-local anchors, and retains exact external references and provenance. It never clones hidden revisions,
target content, public grants or child documents. The copy starts private in the destination owner's notebook.

Native export uses canonical JSON only. Owner export requires an explicit revision ID.
Public export and copy use the same current publication disclosure as the public reader, even for the author.
Copy requests pin an exact revision and use the destination notebook's existing account authority, structure CAS
and receipt transaction. Revision-only reuse can follow an explicit reselection after withdrawal. When the reader
chooses a particular public disclosure, copy must also bind the reviewed publication ID and projection digest.
Recheck both against current disclosure before copying. This includes references and public provenance that can
change independently of the body. A mismatch requires a new review even if the revision is unchanged. A committed
copy keeps its original receipt. See the [Content contract](../../../services/kernel/src/content/knowledge-contract.md)
for the wire fields and digest definition.

The versioned reference component is `rezics.knowledge.reference` version `1`, with only `{referenceId}` in its opaque payload. The revision
stores the finite-role typed manifest separately. Missing targets become unavailable markers without target IDs.
Block IDs, component IDs, reference IDs, manifest source anchors and local `#block` links are regenerated on copy;
external exact locators and unrelated opaque payloads are preserved. Provenance retains the original permitted
source selection, and public output withholds authoring-origin provenance. Copy creates no new media ownership or
claims: an independently retained source context must remain currently readable, otherwise its media is unavailable.

Knowledge media reuses Content's uploader-bound reservation, processing, variants, claim and moderation machinery.
The destination is an existing owned Knowledge document, never a surrogate Post. Claim during a saved revision
validates the ordinary current notebook/account authority, same-home destination, uploader and exact managed IDs;
the immutable revision retains its bounded managed-media membership. A revision admits at most 32 distinct managed
media sources, using Content's existing media request bound. Private uploads that are not in the selected
revision cannot become public through publication of that document.

Private media reads retain current Knowledge ancestry and owner admission. Public media URLs carry an explicit
exact Knowledge source context and recheck current publication eligibility, exact revision/source digest, membership
and current Media moderation/erasure before serving bytes or derivatives. They are not globally readable blob URLs.
Withdrawal, trash or terminal lifecycle conceals this context immediately, including delayed derivative work. Public
projection/export emits only admitted source-gated managed media; unclaimed, foreign or opaque signed locators remain
unavailable markers. Rendering and editor bindings consume the same ordinary media port, without a separate grant
engine or eager body/reference hydration. Media and lifecycle acceptance remain required before opening capability.

The export digest is SHA-256 over RFC 8785 JSON of all envelope fields except `sha256`; `selection.sha256` hashes
only the selected representation's canonical Document bytes. Both can be checked independently of storage. There
is no timestamp or generated export identity to make repeated exports differ. `references` on create/revise is
optional for existing clients; when supplied it is limited to 64 entries and must match the registered components
one to one. Each entry has a local ID, finite role, optional source block and a Subject, live document, exact
document revision or exact Conversation message target. A `null` target retains an unavailable citation.
Target disclosure performs bounded metadata-only checks one hop away. It never fetches target bodies or
follows their outgoing references. A stored block-ID projection derived from canonical Document child nodes
checks exact block selections. A missing block is unavailable and never falls back to a nearby block.

Web transfer pins the publication and disclosure shown in the reader or the saved authoring revision. An unsaved
editor must save first. Public actions retain the public representation even for the author. An owner can select
a history row or either
side of a saved comparison in the same transfer panel. Selecting a source changes no draft, save basis or
publication. The panel identifies the document and revision before the owner requests export or reviews a copy.
The selection survives closing history. Losing that source requires an explicit choice to use the current saved
version. Pending and uncertain copies lock the source and keep the original retry available on uncertainty.
After acknowledgement the owner can retry reading the exact copy without sending the command again. If that
read fails, the source stays locked until the read succeeds or the owner explicitly gives up opening the copy.
Giving up releases the receipt and leaves the created document in its destination notebook.

Export captures the native canonical JSON
response unchanged, keeps bytes and a revocable download URL only in this visit, and distinguishes another local
save from a fresh admitted export. Signing in from public reuse returns to the displayed revision, source digest
and publication, with the cited block and Subject return when present. The exact reader rechecks disclosure
before reuse. Private copy reviews one owned notebook and a current root/parent outline;
each explicit request replaces at most 20 rows in native order. A structure conflict keeps the choices but needs
refresh, review and confirmation. An unknown result keeps the exact source, destination, key and prepared
credential for explicit replay. A separate exact copied-revision readback precedes editor resume. Source loss,
session/CSRF/exposure replacement, locale/address change and departure retire callbacks, selections and bytes.
Illustrative Transfer stories cover the six named states.

### Export selected pages as Markdown

The [Web notebook action](../../products/personal/knowledge.md#take-selected-notebook-pages-with-you)
projects up to eight admitted owner exports into a local Markdown ZIP. It requires outline,
private reading, own export and [owner metadata](access.md#check-whether-a-notebook-is-shared) access. The authenticated owner
reads metadata before and after each pass. The response must confirm that the exact notebook
remains unshared. Neither a collaboration grant nor a roster request is needed. Review, ZIP
delivery and manual text selection separately read the current heads with placements and
their exact authoring exports. A mismatched structure, title,
revision, digest or manifest invalidates the selection. These are sequential observations.
There is no atomic notebook snapshot or continuing control over a downloaded file.

Number pages in outline order. Resolve a live reference only to its selected page and a
revision reference only to the same selected revision and digest without a block locator.
Do not follow targets. A link in Markdown no longer pins a revision. Only visible text,
supported labels and generated relative links enter the files. Exclude native IDs,
provenance fields, hidden content, media payloads and metadata. Authored text can itself
contain private information. Reopen the ZIP locally through the folder reader to verify
every file and link before offering delivery. The standard folder limits apply. Use a fixed
outer filename and root directory. The manual view shows that same verified Markdown, one
relative path at a time. Only the active visit holds it. Closing or retiring the visit
discards the text. The user controls any clipboard or file copy.

### Restore authoring files

The notebook page previews an authoring `knowledge-document-export-v1` file with the ordinary Document renderer
before the author confirms restoration to their private notebook. The private Knowledge index accepts a
`knowledge-notebook-backup-v1` file, including for an account with no notebooks. A notebook backup contains its
title, Subject anchor and the active outline's saved working revisions in parent-before-child order.
It supports at most 32 documents and 8 MiB of canonical JSON, with the existing 2 MiB canonical body bound per
document and 3 MiB per document envelope. Export examines at most 128 placement rows with one lookahead and
skips trashed branches. A backup fails as a whole if a saved head is unavailable or the supported bounds are exceeded.
The file captures one consistent private outline and its saved heads. Unsaved edits, historical revisions, trash,
publication selections and grants are outside the backup.

Preview independently checks the envelope and Document versions, the file and body digests, the reference
manifest and the bounded outline. Confirmation binds the exact reviewed digest. Document restore uses the
destination's structure revision and placement. The Web notebook page restores at that notebook's root.
Notebook restore creates a new account-owned notebook
and commits its outline and documents together. An ambiguous response can replay the same request and
idempotency key. A stale destination requires a fresh preview and confirmation. A different payload under the
same key conflicts.

The result uses new routed notebook, document, revision and placement identities where those objects are created.
Block, component and reference IDs are regenerated. References to documents and exact selections in the file
follow the newly allocated identities and matching block anchors. Exact references outside the selected revisions
remain external. External typed references retain ordinary current Access and disclosure checks. Uploaded file
locators cannot transfer media ownership or media grants. Unavailable media remains visible as placeholders in
the same Document format. Restored documents start private and open in the existing editor.

The new preview, restore and notebook backup operations require the direct current Global
`gate:knowledge_portability` account grant, the corresponding client scope and ordinary account authority.
The platform gate is closed by default and discovery lists exact admitted operations for the signed-in viewer.
