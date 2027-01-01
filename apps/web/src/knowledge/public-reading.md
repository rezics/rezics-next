# Publish, cite and reuse an exact revision

[Knowledge](README.md)

A public link identifies a selected revision. The writer can continue editing in
private while readers follow the same public source. Check the source again before
copy, export or comparison.

## Public reading and return

**Copy exact citation**, **Copy passage link**, Dialogue’s whole-message copy and Research’s
**Copy source link** use [Main](../../docs/public-pages.md) even when the reader is on a dedicated
site. If the clipboard is blocked, the reader offers the same address for manual copying. Copied
links omit the reader’s return path. Selecting text in Dialogue gives a quotation, which cannot
stand in for a whole message in Notes.

To cite a source from another site, use the reader’s copy action. Notes and Research accept a
public citation as a relative path or with the literal origin of Main or the current site.
The address must still match the reader’s canonical spelling. Another product’s address bar may
include its own host or visit details. Research can discard a valid Subject return after checking
the full reading link. Notes stores public chapter links on Main. Private notebook links in
inspection and repair stay on the current site.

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

Exact private heads and outline pages do not supply a notebook title or unvisited ancestor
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
heading or code block. This excerpt belongs only to the check. The attachment belongs to the author's
draft. Both the attachment picker and public passage links show the chosen text so the
reader can distinguish repeated beginnings. Editing, opening and inspection
share one row per reference and retain separate controls for each action.

For a [selected catalogue fact](../../../../docs/capabilities/knowledge/references.md), Review fact to add checks the incoming
assertion before Apply reference can add it. Each attached fact has its own numbered check. The private editor
uses the same visible draft text as Attach to. Opening a fact for editing retires any previous inspection.
Only a fresh check can display the edition, field, value and sources. In a private note, a matching
attached fact also offers **Why this value**. Open that public Global statement in a separate tab
without a referrer or a return address. The destination reads the current selection again. A changed
or unavailable fact leaves the writer's claim intact and offers no evidence link.

When reading, a numbered marker identifies the attached paragraph or heading as a whole. There is no
phrase range. Follow it to the source row and use Back to passage to focus that marker, even when titles
repeat. Trailing standalone labels for these references keep their block addresses on the corresponding
rows. Other authored components remain in place. Public links open in another tab from the body. Escape
in an inspection returns to its opener. Private inspection offers the current notebook when available. A canonical private document link must
identify this target, and explicit notebook ID entry remains available. The selection stays out of public
links. Changing the field retires displayed and pending results immediately. Returning to
an earlier address requires a fresh inspection. Tall targets start below the shell and inspection controls.
Short targets stay centered.

In the public reader, **Whole document** and **Cited passage** distinguish two same-title sources.
When label, role and scope coincide, a short code distinguishes revisions or separate blocks in one
revision. The list uses only the admitted manifest and labels. Inspecting one document checks that
target anonymously. An inconclusive read can retry the same target.

If the target is missing or access is denied, the reader drops the old display and reads the citing
analysis once more. Even a live entry now uses the displayed revision, publication, source digest,
incoming passage and validated Subject return. The fresh analysis supplies the entire disclosure,
including any unavailable markers. **Read again** on a marker repeats this pinned analysis read.
Only a newly disclosed citation can reopen its source. An unavailable analysis can retry its exact
address. A source check and an unresolved copy command or receipt cannot displace one another.

The source-local reference ID carries focus through that one load in the current browser session.
It stays out of the address. Focus returns to the same row unless the reader already moved elsewhere.
**Back to passage** returns to the numbered marker in the argument. See
[Conflicting sources and recovery](../stories/content/knowledge/knowledge-public-document-route.stories.tsx).

## Compare before republishing

In **Publication → Preview publication**, choose **Compare with the current publication**
once the panel has verified the published revision. The owner compares one saved public
preview with one live publication. Unsaved edits stay out. Check the two titles, revision
codes, languages, licences and primary Subjects. **Added** and **Removed** beside Subject
links describe changes in membership by ID. Changed links come first on each side.
A label can change independently. Show more links four at a time.

Use **Next difference** and **Previous difference** to visit one changed visible block at a
time. Block numbers give positions in each document. Shared IDs identify edits and changes
in relative order. A new ID can appear as a removal and addition even for identical words.
The comparison follows public order, then visits blocks found only in the preview.
An excerpt emphasizes the span from the first to the last change, which may include unchanged
words. Use **Show more** for the full visible text of a long block.

Matching visible text leaves formatting, spoilers, footnotes, images and ordinary link
addresses unchecked. Review managed references separately below the text.
**Close comparison** returns to the full preview.
Inspect it before **Publish this exact version**, or cancel to edit. See the
[flight correction](../../../../docs/research/product-visits/publishdiff.md) for a worked decision.

Opening the [comparison](publication-comparison.tsx) checks the anonymous live document against
the observed publication and revision. It repeats the [owner preview](publication.ts) for the
same saved head and verifies the original proof. Each body uses the existing 2 MiB canonical
read limit. The comparison fetches no revision history, related documents or image bytes.
Hiding the page drops the pair. Returning requires fresh reads. An interrupted check, lost
access or a different selection clears the review. A changed selection reloads the private head once.
If the observation fails, use **Check for updates** before starting again. Session retirement ends the visit. Only the separate publish command can change the
selection and the server rechecks its preconditions.

### Review changed references

The **References** section compares the two admitted lists even when the visible words
match. Each page shows one affected reference. Read the bracketed numbers as the positions
in each version. The review pairs references by their IDs within the source note. Replacing
an ID produces a removal and an addition, even if the labels and targets look identical.

Check the role, the block the reference is attached to and the disclosed target. A change to
the cited revision, digest or passage matters even with identical link text. **Source details**
shows the identifiers for that side. **Target unavailable** counts pairs with at least one
withheld destination. A role or attachment can still change on such a pair. Even if both
sides withhold the target, its identity stays unknown. The other side cannot supply a
missing label or destination.

Use **Back to preview** with the candidate number to focus that exact entry in the full preview.
For an attached paragraph or heading, **Back to passage** takes you to its marker. A removed
reference has no candidate entry. Use **Close comparison** or continue to another reference.
Review the saved version again before confirming or cancel to edit.

The [reference review](publication-references.tsx) uses only the already checked projections,
at most 64 references per version. It makes no target requests. A stable live reference can
lead to different content later. See [the peak flow correction](../../../../docs/research/product-visits/refchange.md).

## Find a reference across branches

In **References → Add reference**, choose a note from this notebook. **Filter loaded titles** stays
within the open outline. Use the same words with **Find page** for a title prefix across branches,
or **Find text** for a phrase in a saved paragraph. These [notebook searches](../../../../docs/capabilities/knowledge/outline.md)
require an owner's outline and private reads. Text search additionally requires notebook search access.
When it is unavailable, browse the outline or enter a locator manually.

The [reference picker](reference-finder.tsx) keeps the search and page position in the current
reference entry. Pause or retry an interrupted text read. A page without matches can still have a
next page. Compare branch names for title results and the matching lines for text results.
Opening a result checks its document and title. Text matches must still have the same saved revision
and excerpt. **Return to results** reads that page again. If the notebook changed, restart the search.
Closing the picker leaves the draft and existing target alone.

An exact text match carries the phrase into **Choose a passage**. Select a block explicitly.
The search excerpt never becomes a label or block ID. For a worked example see
[the three shift reports](../../../../docs/research/product-visits/findcitation.md).

## Cite a passage in this notebook

From **References → Add reference**, leave **Exact revision** selected and choose a note in this
notebook. Compare same-title notes by their openings.
**Use the whole revision** clears any previous destination block.
**Choose a passage** lists visible paragraphs, headings and code blocks in saved order. Each page holds up to six.
Longer lists offer a filter across all choices. For repeated labels, the picker shows the preceding
visible passage when it falls outside the results on screen. Review that cue and the selected text
before **Apply reference**. The separate **Attach to this draft** field marks the writer's own paragraph.
An optional link label is the writer's text.

The [picker](reference-local.tsx) excludes the current document and reads one outline window at a time.
It checks the reviewed document, revision and digest again on selection. A passage must also retain its
block ID and visible text. If the second read fails, return to the outline or close the picker. The old
fields stay intact. Choosing a target keeps the source attachment and any authored label.
Preview text, private titles and passage numbers stay out of the draft. **Apply reference**
updates the draft. Save it separately. Reopen via **Read in this notebook → Go to cited block**.
When editing, **Same block** identifies an existing selection in the same exact revision.
A change of reader retires the selection.

**Link a note** rechecks the current document and stores only its address. A pasted live link must be
canonical. An exact citation or a private link cannot become a live public link. Manual ID entry remains
available. See [two identical shift entries](../../../../docs/research/product-visits/chooseblock.md)
and [reference identity](../../../../docs/capabilities/knowledge/references.md#reference-identity-and-disclosure).

## Research a claim

Open [Research](../routes/knowledge/research.tsx) at `/knowledge/research` or choose **Compare sources**
in a published note. Paste a REZICS public link or a document ID and optional revision ID.
With Search access, **Inspect source** also opens from each published contribution found by Subject. Close to return
to the same field or list. Inspecting a document uses no comparison slot.
**Add source** checks the chosen exact citation again. **Add a cited source** still
works directly from an admitted reading.

A live address becomes an exact citation on its first successful public read. For a revision,
[inspection](research/paper-inspection.tsx) checks that selection first and only then asks
which publication is current. Compare the two readings by date, revision and passage.
A supplied block stays with its revision even without visible text. Only a matching visible
text block can suggest the corresponding passage in another revision. If it is absent, choose
the whole version or a new passage there. A failed exact read offers no substitute. A failed
current check leaves the verified exact reading available with version status unknown.

For a [DOI or arXiv identifier](../../../../docs/research/product-visits/paperlookup.md),
review the external address before opening it in a separate tab. The
[recognizer](research/paper-address.ts) accepts one common DOI spelling or modern numeric
arXiv identifier, including a version suffix, with optional provider prefix or supported URL.
It rejects query strings and fragments. Only the identifier enters the fixed HTTPS address.
The link sends no referrer. REZICS makes no provider request and proposes no match.
Research and public reading lists offer the Subject picker only with Search access. A public note link
works independently. The external identifier stays out of the comparison, note and share link.

Two sources with the same title can have different revisions or passages.
Choose a passage to compare its text in context, or follow the title to open the exact reader in a new tab.
Whole-document previews show the first three visible text blocks. The reader handles images and other
material outside the text preview. Searching a long document narrows the passage choices locally.
Only changing the selected passage changes what will be cited. **Add another passage** keeps the
original assessment and adds a separately checked selection from the same revision. The second picker
preserves document numbering and omits passages already on the workbench.

**Trace references** follows [outgoing references](../../../../docs/research/product-visits/paperpath.md)
even when the comparison is full. It considers each selected revision's entire public manifest.
The same destination document, revision, source digest and optional block form one group.
Groups shared by more distinct citing revisions appear first, then first encounter in comparison
and manifest order. Two passages of one revision count once. Each mention keeps its role and
source attachment. A label belongs to the citing author. Open the source title to see the passage
in context. Missing targets stay separate and have no destination action. Live links, facts,
Subjects and conversation messages stay with the ordinary reader.

**Read reference** checks one target anonymously and pins its returned publication for this visit.
Follow another reference from that reading or add just this selection to the comparison.
Back checks the previous exact selection again and returns to the same list position when available.
Retry an interruption there. A missing target requires returning to the citing reading before
following a newly disclosed link. Returning to the comparison checks its admitted sources again.
The trail lives only inside this Research visit and never enters a share, sign-in return or draft.

Choose **Compare citation** in a reading to read [the citing passage](../../../../docs/research/product-visits/papertrail.md).
Research verifies the exact target again before checking its current version and the immediately
preceding sources. At the first step these are the distinct selected publications that referred
to the target. At later steps only the previous publication qualifies. Read up to four referring
passages per page. Each shows its own attachment and authored role. An unavailable origin leaves
a gap. The current publication can differ from the cited one.

With space for both selections, **Add both sources** brings the referring attachment and exact
target back together. If the target is already selected, choose **Add referring source**. If the
origin is selected, use **Add source** on the target. The paired action rechecks both pins and
their relationship before adding either. A change of role, attachment or target can prevent the
addition even when both sources still open separately.

When the pair will not fit or the comparison is full, use
**Check pair separately** under the referring passage. Research reads both exact public
addresses again. The referring block must still name this destination with the same role.
If the citation changes or either read fails, **Read again** repeats the inspection.
Return to the previous reading to choose another available reference.

**Open pair in a new tab** starts a [separate comparison](../../../../docs/research/product-visits/trailpair.md).
Its public link carries the referring selection first and the cited selection second.
It omits other sources, assessments, writing and trail history. The new tab admits each
source again, so availability and connections can still change. Return to the original
tab to continue tracing at the same attachment. The control resets after opening the pair.

In comparison and review, numbered connections link the selected passages in either direction.
Read each relationship from the first number to the second. Research derives it from a visible
reference on that exact attachment to the selected document, revision, digest and block.
A whole-document reference matches only a whole-document selection. Reopening a public comparison
recomputes these connections from its admitted readings.

**Check versions and review** checks the current public selection for each admitted document.
A matching document, revision, publication, source digest and optional block verify the pin.
For a different version, Research checks the original exact address separately. It shows the
current version beside the original, even if an editor returned to an earlier publication.
A matching visible block ID opens the corresponding passage in the other revision. Text can change
at the same ID. Without a match the only offer is the whole version. Choose a passage there explicitly.
With room, add either option for a separate assessment after another exact check.
You can [replace the selected version](#replace-a-revised-source) even with four sources.
Use the numbered links to move between versions of the same document. Matching titles or
similar text cannot establish that relationship.

A failed current lookup leaves version status unknown. A successful exact read still allows comparison
and sharing. **Review again** repeats the checks for the full comparison without editing it.
A failed exact read hides that source and keeps the other readings.
Retry the pinned address, or remove it to change the set explicitly.
If any exact read fails, the public list starts empty. Choose available citations explicitly.
An unavailable row stays in the comparison and blocks private continuation until corrected or removed.
If a target disappears when added from another document, Research also refreshes the affected citing
selections. The selected revision, source digest and publication must still match.
A new disclosure of the same revision needs
another review. The public link contains a count and one to four complete public addresses. A truncated
set fails before any read. Opening the link runs fresh anonymous checks even for signed-in readers.
Use the link to revisit the selection or send just the sources to someone else. The link cannot recover
private assessments or the text of a withdrawn publication.

After changing a source or passage, choose **Check versions and review**. Select every source and
choose **Copy source link** to keep the whole comparison. If you leave with changes outside that
link, choose **Stay** to return to them. Copying part of the list leaves the rest on this page.
Private writing still needs its own save, even after copying every source.
Keep a [named project](#keep-projects-on-this-device) to return tomorrow.
To change browsers, [sync your projects](#return-on-another-device) or carry a
[private working file](#resume-an-unfinished-comparison).

In **Public citation list**, choose what to take away without changing the comparison. An explicit
selection follows the exact addresses through edits. A different passage requires its own selection.
**Copy source link** uses Main. **Download Markdown** gives a readable list with each public title,
publication date, licence, revision and exact link, plus a link to reopen the set when it fits.
Open the Markdown text for manual copying. No previews, assessments, claim, conclusion or notebook
location enter the file. A downloaded file retains this public metadata after withdrawal. Each link
still needs an independent public read. See [the source notebook comparison](../../../../docs/research/product-visits/claimbook.md).

For a [dated evidence report](../../../../docs/research/product-visits/evidencefile.md), choose
**Preview report** below the list. Each selected citation retains its comparison number,
title, locator, licence, publication date, exact address and version status at the recorded
check time. Failed exact reads appear only by number and reason. Deliberately deselected
citations are absent. Each URL stands alone, with a comparison link at the end when it fits.
Use **Review again** for a fresh check before making another report.

The report starts without private writing. With writing access, opt into a claim and
individual observations. Each observation pairs the assessment with its reasoning.
Only a complete selection offers the conclusion. Check the plain text, including anything
you typed about other sources or spoilers. Anyone with the clipboard text or file can read it.
Closing resets the choices. Keeping a file leaves the unsaved comparison on this page.

[Report preparation](research/report-text.ts) takes the host’s selection of at most four
[reviewed public citations](research/citations.ts), optional approved writing and public origin.
It never reads the source body. It adds no requests or stored state. A change to the selection
or departure aborts pending preparation. The [visitor file check](memo-visitor-export.ts)
reads the UTF-8 text back through the memo reader before offering a download. If delivery fails,
select the full text and copy it manually. [Import the file](memo-import.md) to save one new
private memo. The addresses stay ordinary text. Paste the comparison address in a browser to
check the publications again. An offline copy can outlive public access.

With private writing access, state a claim, judge each source and write a conclusion. A change to
the passage clears that source’s assessment and keeps the explanation for revision. After review,
**Continue in a private note** starts the existing new-note editor with the first source’s Subject.
The claim becomes the title. Each assessment has a managed revision reference at its own paragraph.

Before choosing **Edit reference** or **Remove reference**, check the numbered paragraph from
your draft. When citations share a label, role and scope, a short ID distinguishes different
revisions or passages. The edit form repeats the row number and any distinguishing ID.
These cues come from the note and its reference list. Inspecting the target still requires access.

Only the researcher’s writing, the selected judgments and the managed citations enter the draft.
Public text previews, resolved titles and the comparison link stay out of it. Choose an unshared
notebook and confirm its location before saving. The first save checks the notebook again under
the same lock as access changes. Its normal review, command and readback rules apply.
Outside a named project, writing stays in this visit unless you keep a working file.
Use **Your notebooks** to reopen the notebook, revise an interpretation or review publication.

[Installed examples](../stories/content/knowledge/research.stories.tsx) cover direct entry, a signed-in
comparison, a corrected paper, a removed passage and failed current and exact reads. Before version
checking, four exact reads could still miss a changed public selection. A review now costs one anonymous
[current selection](../../../../services/kernel/src/content/knowledge-public-selection.sql) per distinct
admitted document plus one [pinned read](../../../../services/kernel/src/content/knowledge-public-exact-selection.sql)
per unverified citation. Both use the routed document ID, with the generation and revision identifying
the exact selection. Four different superseded sources cost at most eight reads in two rounds. Four
passages of one current version can share one read. A fifth selection needs a separate comparison.
Review keeps only the checked readings and the corresponding visible passage previews and locators
from other versions. No scan of historical revisions, unrelated papers or incoming citations.
A single add or retry costs one read plus at most three citing reads on refusal.
Previously the first same-title candidate could occupy a slot before the reader saw its text.
[Paper lookup](../stories/content/knowledge/paper-lookup.stories.tsx) retains one
[discovery page](../../../../services/kernel/src/search/docs/documents.md#current-public-knowledge-by-subject)
of up to 20. Continue to record 21 with the service cursor. Opening one candidate costs one
anonymous read by document ID, or one exact read and at most one current read for a pinned
candidate. Inspection holds at most two 2 MiB bodies. Closing releases both. Recognition
of an external identifier uses at most 320 characters and no reads. Text choices use a single scan per admitted document and display 40 options at a
time plus the selected passage. Each input is limited to 4,096 characters and the encoded sharing query
to 6,400. Oversized sets must be split explicitly for a combined link. Building the list uses
only the reviewed set of at most four citations. Before selection, sending two of three meant removing
and later adding the third again. Changing the output now needs no further reads or assessment edits.

Previously, following another step from four sources required removing one or leaving Research.
The [reference index](research/reference-index.ts) scans at most four admitted documents
(2 MiB each, 64 references each), groups at most 256 occurrences and sorts at most 256 groups.
Search covers all groups before paging by six. After the first step only one inspected body supplies
the next list. Each step or return to a paper costs one exact read. Four steps keep only addresses
and list positions including the local filter. At the limit continue in the exact reader.
Returning to the combined list or comparison costs up to four exact checks. An explicit addition
also pays the normal add cost. No target prefetch or reverse lookup.

### Replace a revised source

After **Check versions and review**, choose **Review replacement** beside a changed reading.
Compare dates, passages and exact addresses. **Cancel** keeps the review. **Use this version**
keeps the position, claim, conclusion and other assessments. If the block is gone, **Use whole
version** requires a separate passage choice to cite a specific result. Reconsider the conclusion,
assess the replacement and review again. Select its new citation explicitly for public output.

Each position keeps one previous address and its writing until you leave. Choose **Review
previous version** to check that address again. Restoring it brings back your reasoning and
labels the old assessment as previous. Choose a fresh assessment. Only active sources enter
copies, notes and reports. Save a [working file](#resume-an-unfinished-comparison) before
switching to keep the original comparison. To cite
[both estimates](../../../../docs/research/product-visits/newfinding.md), add the other version
separately with a free position.

[Preview](research/replacement.tsx) costs one exact read. Confirmation repeats it and checks
the current selection for a new version. Restoring a previous choice needs only its exact read.
If the target has changed or access fails, the source stays in place with a warning. An
unavailable previous version retains its address and private writing without an excerpt or
restore action. A failed check refreshes up to four active readings and clears public selection.

### Keep projects on this device

Open **My projects** when signed in or **Projects on this device** as a guest.
Choose **Save as project** to name the comparison in front of you, or
**New blank project** to start a separate investigation. Guests
can write a claim, assess sources and record reasons and a conclusion inside a
local project. Notebook, report and private working file permissions still apply.
[Compare two estimates and start a second investigation](../../../../docs/research/product-visits/researchprojects.md).

Use a trusted browser profile. Anyone using it while signed out can see guest
projects. Signing in opens a separate local shelf for that account. An unknown
session cannot open either shelf. Local copies are unencrypted. Clearing site
data deletes them and forgets this browser’s sync choice.

1. Naming a project starts automatic saving. Wait for **Saved on this device**
   before leaving. The active project keeps your question, ordered exact links,
   assessments, reasons and conclusion. Undo history and inactive versions last
   only for this visit. **Save a copy** starts an independent line of work.
2. **Close project** returns to an unnamed comparison. Find the name among recent
   edits or search a longer list. **Open and check sources** reads the exact publications again
   without credentials. Cancel a switch to keep unsaved edits. Reopening never
   selects public citations. Read each **Previous assessment** and judge the
   source again. An unavailable reading keeps its position and your reasoning
   without the source text. Retry the original address or remove it.
3. If a new source cannot be verified, automatic saving pauses. Retry or remove
   that source. If another tab changed the project, keep your edits under a new
   name with **Save a copy**, or reopen the latest version and explicitly discard
   your edits. If browser storage fails, keep the page open and try again.
4. **Rename** keeps the project’s identity. Confirm **Delete project** to
   remove the writing. Publications and other projects remain intact.

### Return on another device

Sign in to the same account in each trusted browser. Named projects sync by
default, including your writing, exact links, edits and deletions. Guest projects
and unnamed comparisons stay out. Use **Research projects** to pause or resume on
this device. **My projects** stays available while paused. Wait for **Synced** before changing devices. In **My projects**, check
the short IDs if you chose the same name for two projects on different devices.

If you lose the connection, finish your edits and check for **Saved on this
device**. Return to Research online to resume sync. A rename can accompany a
change to the writing. If both versions changed the writing, expand **Review
changes** to compare excerpts. Keep one version. To preserve both, choose
**Save a copy** on the device with the other version open before replacing it.
Incoming changes never replace an open comparison. Reopen the project to load
the selected version. If it was deleted, **Save a copy** starts a separate one.
**Stop on this device** keeps the local shelf.

The [local store](research/project-store.ts) reads one directory of up to 32 names
of at most 64 characters per viewer. Each entry includes a stable ID, version, time
and source count. A committed save or removal signals sync for its owner even if
the project view just closed. Sync validates a complete snapshot of the account's named
working files (up to 80 KiB each or an empty project). Opening a project
requests up to four exact readings. Sync excludes fetched text, publication
titles, session data and public choices.
The [editor](research/project-save.ts) keeps one write in flight, coalesces subsequent
edits and compares versions inside the same IndexedDB transaction as the write.
Closing the visit retires pending work. An unnamed comparison never autosaves.

### Review publication changes in a project

Opening a project checks its saved addresses. To compare them with what readers see
today, choose **Review publication changes** beside the saved project name.
The [project review](research/project-review.tsx) lists all four positions when full.
Select any row to inspect it. The first different publication opens initially.
[Compare a 12% finding with the corrected 2% result](../../../../docs/research/product-visits/papershift.md).

- A different publication can have the same visible passage text. Research compares
  the text previews at the cited block ID. Formatting, hidden text and changes
  elsewhere are outside that comparison. Follow a title to read the publication.
  A missing match gives no evidence about where the passage went.
- **Keep cited version** leaves your citation and reasoning together. Reassess it
  if needed. **Review replacement** opens both versions and lets you choose the
  current passage before switching. A passage citation needs a passage in return.
  **Use this version** checks the selected address and current publication again.
  The new source starts with no judgment or reasoning. To recover the old choice
  during this visit, use **Edit comparison** and **Review previous version**.
- A failed current check leaves the version unknown. A failed exact check withholds
  that reading. **Review again** starts a fresh check. **Edit comparison** returns
  to individual retries and project controls.
- Choose **Revisit conclusion** to read or revise it alongside all the assessments.
  **Check versions and review** checks the sources again before output. The citation
  and writing changes save automatically to the project. The review marks expire
  on leaving or checking again. Keeping a citation never silences a later change.

Opening still reads up to four exact addresses. Previously a single switch ended
the review. Now the same [version checks](research/evidence.ts) cost at most eight
additional public reads for the set. Selecting rows, keeping a citation and choosing
a passage from an open preview require no reads. A switch adds one preview and two
confirmation reads. Other rows retain their original check time. A refusal exits
to the [existing recovery path](#replace-a-revised-source).

### Resume an unfinished comparison

With private note writing access, open **Private working file** from comparison or review.
**Download .json** keeps the whole comparison, including unavailable exact links and sources
unchecked in the public list. Keep a claim on its own, or stop with separate reasons for the
[original and corrected results](../../../../docs/research/product-visits/researchresume.md)
and no conclusion. If a link still lacks an exact publication, retry or remove it first.
Only the active rows travel. Undo a removal before making the file to include that source.

Anyone with the file or clipboard contents can read the addresses and everything you wrote.
Keep the copy private. Check the download before leaving. If the file is missing, choose
**View full file** and copy the entire text into a UTF-8 JSON file. On
[Desktop](../../../desktop/README.md#save-a-web-export), keep the comparison in front
until **Save** opens. A download request leaves your notebook and the departure
warning unchanged. Make another copy to keep later edits.

1. **Choose a working file** reads a local preview. Inspect the writing and expand **Exact
   revision** to see each address. No publication is requested by this step.
2. **Check exact sources** reads each address anonymously. A matching title, a different
   publication or the latest version cannot stand in for a missing reading. An unavailable
   row keeps its address and your writing. It has no excerpt or public citation.
3. To [add a counterexample](../../../../docs/research/product-visits/claimjoin.md), select
   readings to add to your current comparison. Check the numbered matches. Another passage
   of the same revision, a whole revision and a corrected revision can each take a separate
   place. The same document, revision and passage already has a place. A conflicting
   publication or digest cannot replace that reading. Unavailable entries cannot be added.
4. **Add selected sources** keeps the claim, conclusion and current assessments. Only the
   selected readings come across, in file order, up to four readings total. Choose whether
   to include their reasons and previous assessments. A new assessment is still required
   to use each addition in a private draft. **Undo addition** removes the batch before
   another source edit or review. A previous **Undo removal** remains available when there
   is room and the removed passage is absent.
5. **Cancel** leaves your work intact. To use the whole file instead, clear your choices.
   **Replace comparison** discards current writing and undo history. **Resume comparison**
   opens into an empty workspace. Both start in edit mode with no public selection. An
   addition keeps only explicit public choices for retained sources. Select each new
   citation separately for public output.
6. Read each passage and choose an assessment again. **Previous assessment** preserves the
   old judgment for comparison. It cannot substitute for a new assessment in the note or
   supply a report observation. Retry an unavailable pin or remove it explicitly.
   **Check versions and review** still checks for changes before continuing in a note.

The [working file reader](research/working-file.ts) accepts up to 80 KiB of UTF-8 JSON.
It reads back the same format before offering a copy. Each of up to four distinct citations
has its own canonical relative address. The claim, reasons and conclusion use the
[editor limits](research/draft.ts). Duplicate keys, extra fields and incomplete addresses
reject the file as a unit. No titles, bodies, credentials, review outcomes or selected
exports are captured. Preview costs up to four exact reads alongside the original comparison.
[Addition](research/working-addition.ts) checks the selected file readings and currently
available local readings once more, at most four reads together. Each body is bounded at
2 MiB. A new failure or changed disclosure cancels the batch. If only a file reading changed,
check the file again in the same dialog. If a local reading changed, return to the comparison
with its old judgment shown as a previous assessment. Closing
the preview retires pending results. Adding sources to a named project saves the updated
comparison there. Replacing from a file leaves the old project on the shelf and opens an
unnamed comparison. Name it explicitly to start automatic saving.

### Add a section to an existing note

After **Check versions and review**, choose **Add to existing note** under **Private draft**.
For example, [add the peak flow results to an ongoing paper](../../../../docs/research/product-visits/claimsection.md).
Choose an unshared notebook you own, page through its notes or paste the private note link.
Read the saved location and last visible text. Expand **Notebook details** to distinguish
similar titles. Check the proposed heading, judgments, exact source links and conclusion.
**Cancel** returns to the comparison with your writing intact.

**Add section to draft** uses every active assessment, even when you selected fewer sources
for a public download. The [picker](research/section-picker.tsx) checks notebook metadata and
reads the selected note for preview. Confirmation repeats the metadata read and up to four
anonymous exact reads. The [editor](private-page.tsx) reads the note again under the same
owner visit. A changed head, placement or notebook requires a fresh choice. If a reading
disappears or changes, review it again in Research. A previous judgment cannot confirm it.

The [composer](research/section.ts) appends a level-two heading and the paragraphs and citations
from the new-note workflow. It retains the paper’s title, language, licence, Subjects, earlier
blocks, links and reference manifest. Each new `cites` entry uses `sourceBlockId` to identify
its assessment and keeps the source document, revision, digest and optional passage. Preview
text stays out of the note. The combined blocks document must fit 2 MiB and 64 references.
Repeating a complete section with the same text and ordered, anchored citations is blocked.
The same source may support a different argument.

The paper opens with unsaved changes. **Undo section** restores the original draft before
your next edit or save attempt. **Save revision** requires another location review and checks
the expected head and unshared destination at write time. This protection continues after
undo. A successful save keeps the earlier revision. Later sharing can expose the saved note.
This operation does not collect unsaved edits from another window or change publication.

### Prepare a private research draft from a trusted host

Call [`researchDraft`](research/draft.ts) with the writer’s explicit selection. The
[workbench](research/workspace.tsx) uses the same local function. It reads no session or editor
buffer and performs no network operation. Supply a claim (up to 256 characters), a conclusion
(up to 4,000) and one to four ordered assessments. A Bun host can import the function from the
repository root without generating Web messages.

```ts
import { researchDraft } from './apps/web/src/knowledge/research/draft.ts';

const prepared = researchDraft(
  { claim, conclusion, sources: [{ request, document, finding: 'challenges', comment }] },
  {
    supports: 'Supports',
    challenges: 'Challenges',
    unclear: 'Inconclusive',
    passage: 'Cited passage',
    whole: 'Whole document',
  },
);
```

Bind each `request` to the reviewed `documentId`, `revisionId` and `citation` with `publicationId`,
`sha256` and optional `blockId`. Supply the corresponding freshly admitted public `document` from
[`knowledge_get`](../../../../packages/client/src/agent/knowledge-read.ts) or the public reader.
The host verifies disclosure and the body digest. Use `document.sourceSha256` as the citation’s
`sha256`. Reconfirm the assessment if the disclosure changed. Pass an empty comment or up to
1,200 characters of reasoning. The host supplies the five display labels.

A missing finding, failed read, mismatched pin, absent block, repeated passage or invalid input
returns `null` for the entire selection. Resolve it and review again. Two blocks in one revision
remain distinct. Success gives the first Subject, `requireUnshared: true` and an unsaved `draft`
with title, native body and ordered references. Each reference points to its assessment’s first
paragraph, including when earlier comments span several lines.

Only after confirming the destination and obtaining `account:update`, use the existing
[typed first save](private-document.ts) on the authorized client. Keep the writer’s language,
licence, notebook and observed structure revision. Use `null` for a root placement.
For the [agent save](../../public/agents/skills/rezics-knowledge/SKILL.md#keep-a-research-draft-intact),
pass `content: { ...prepared.draft, subjectIds: [prepared.subjectId], language, licence }` to
`knowledge_create` with the destination fields and `key`. This preserves the native paragraph
anchors and always sends `requireUnshared: true`. The
[host regression](../../tests/knowledge-research-agent.test.ts) follows two assessments
of one publication through this path.

```ts
if (prepared && confirmed) {
  const { draft, subjectId, requireUnshared } = prepared;
  const result = await client.knowledge.notebooks({ id: notebookId }).documents.post(
    {
      ...draft,
      references: [...draft.references],
      subjectIds: [subjectId],
      language,
      licence,
      expectedStructureRevisionId,
      parentPlacementId,
      requireUnshared,
    },
    { headers: { 'idempotency-key': JSON.stringify(key) } },
  );
}
```

A [shared notebook or stale placement](../../../../services/kernel/src/content/knowledge-commands.ts)
blocks insertion. Keep the draft and confirm a fresh location. Never drop the guard. An uncertain
reply requires the identical command and key, including generated IDs. Read the acknowledged revision
back with `knowledge_draft` under `account:read` and verify the body and reference anchors. Subsequent
notebook grants can change readership. Publication requires a separate decision.

### Papers and editorial changes

Can someone revisit a result after a correction without changing the evidence for the original claim?
These references describe distinct parts of that operation.

- [Zotero’s annotation workflow](https://www.zotero.org/support/pdf_reader) lets a writer return
  from a note to the original page. Its [retraction code](https://github.com/zotero/zotero/blob/main/chrome/content/zotero/xpcom/retractions.js)
  maps DOI and PMID information to library items and checks stored flags by item ID.
- [ResearchRabbit’s citation guide](https://learn.researchrabbit.ai/en/articles/12454547-how-to-explore-a-paper-s-citations-later-work-in-researchrabbit)
  distinguishes papers citing a seed from the references it used. Exploring later work preserves
  the original search until the reader selects papers to bring back.
- [Crossref’s version and update guidance](https://www.crossref.org/documentation/crossmark/version-control-corrections-and-retractions/)
  distinguishes publication stages from editorial updates. A correction or retraction can have
  its own DOI and explicitly identify the affected work and kind of change.

Research keeps the return to a passage and the deliberate addition of a second reading. Only an
admitted Knowledge document can supply a paper here. A different current selection establishes
supersession for this check. It says nothing about why the publisher changed it. A separately published
notice needs its own citation. A failed read cannot establish retraction. Research has no publisher
update feed, DOI matching or reverse citation index. Review the notice and record the interpretation
privately. Neither the version check nor the notice preview travels in the public selection link.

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

Every public copy, including one started from a live URL, carries the displayed `publicationId` and
`projectionSha256` as `expectedPublicationId` and `expectedProjectionSha256`. A 412 with `source_changed`
retires the source reading, review and retained download. Read again at the original address and confirm
a new copy. An exact citation stays closed if the same revision was republished under another publication.
The visible notebook, parent and copy scope form the review. Confirm the private copy there. A confirmed
destination structure conflict drops the old confirmation and reads the same parent once. Check the revised
destination before confirming again. A rejected continuation can restart once at that level. Missing parents
never redirect the copy to the root. An uncertain result retains the original request for explicit retry.
A generic denial or absence could
describe the private destination, so it retires the transfer controls without claiming the public source
disappeared. A source-only export refusal may retire that source reading. Session or reader replacement
closes all old transfer controls and their retained bytes.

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

Discovery rows show the available language and let readers open the exact publication time.
Compare [simultaneous publications](../stories/content/knowledge/knowledge-discovery.stories.tsx)
with the ordinary list. When title and language coincide, show the precise time if it helps
identify a choice. Use the public reference for remaining ties. Selecting or adding a source keeps the exact publication,
revision and digest. The document keeps its licence beside the
citation tools. List every disclosed image credit in Sources at the end of the document, including drafts and
individual revisions. Repeated uses of one source share an entry while at least one copy has loaded successfully.
Keep comparisons separate by revision. Changing access or losing the image removes the corresponding credit.

Uploads use the existing reservation, byte transfer, completion and recovery port with `knowledge-image` and a
real saved document ID. An ordinary blank save establishes that container. Each editor occurrence/File retains its
original key and CSRF/viewer binding for retry; returned bare locators remain canonical. Shared editor insertion
already bounds images and pending attachments to 32. Pending/failed attachments hold Knowledge save/reference
editing until the existing upload retry/dismissal flow settles. Generic image node-view resolution remains the
shared editor owner's display-only hook; it must not alter snapshots or exported bytes.

## Check the boundary

Compare [public reading](../../tests/knowledge-public-read.test.ts),
[publication selection](../../tests/knowledge-publication.test.tsx),
[mounted transfer](../../tests/knowledge-transfer-mounted.test.tsx) and
[media admission](../../tests/knowledge-media.test.ts). Change the source after
confirmation and inspect both destinations. A valid copy in a private notebook
does not preserve access to a withdrawn original.
