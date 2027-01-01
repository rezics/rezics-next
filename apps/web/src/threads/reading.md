# Read and inspect a published Post

[Threads](README.md)

The current Post, an immutable revision and a translated body have distinct identities.
Keep sections, references, images and return position attached to the exact text shown.
See [composed reading](page-reading.md) for the supplied values and caller lifetime.

## Video comments

[The video reader](../video/comments.tsx) supplies its Video work, publication place and current timeline.
[Comments](video-comments.tsx) read only the native comment range on that exact work and place. An empty
range can accept its first Post. Every comment is an independent untitled opening. Erasing or locking
one opening cannot close the other branches. Related discussions and appearances remain separate.

Use one ordered Subject read for up to three opening Posts, including their own votes and authors.
Expand one branch through the existing composed reading page and reply composer. Keep guest admission,
Realm choices, reader retirement and the unsent-writing decision with their existing owners. Re-read
the range before replacing a changed branch. A published receipt links directly to the discussion while
the ordered range catches up. On the newest page, follow a missing confirmed opening with up to
five visible reads. Keep the mounted branches intact. Stop on interaction, a new draft, a different
range or reader, or a failed read. Only offer a refresh after failure or exhaustion. Never resend
a comment or derive a total from a page or a withheld count.

The composer inserts an ordinary labelled link to the current whole second on this timeline.
Only a disclosed, matching moment on this work, place and timeline seeks in place and leaves the
reference list. Keep other links and modified clicks on their normal destinations. The reader never
infers a timeline from text or publishes a playback URL.

## Post reading rhythm

The opening post leads the page. Align its title, author, prose and actions to the thread column. For a review,
link the book title to the admitted originating section and show the score recorded on the opening revision.
Use the canonical book link when there is no matching return destination. The post’s More menu opens Post
details for licence, ancestry, citations, revision history and reading position. Its separate Discussion controls
entry groups mute, thread saves, unread markers and saved discussions.

The opening `FeedActionBar` owns the reply count and link, votes, share, save and overflow.
Offer erasure of the viewer's contributions in that overflow. Keep confirmation and uncertain intent
with the discussion when the menu closes. Each reply has its own actions and target.
The opening’s More menu offers Reply navigation. On a reply, Show reply chain reveals earlier posts in
place and keeps the reading position inside the disclosure. Open path manager takes the reader to their
Paths workspace with that post selected. Namespace access determines what they can change there.
The opening and replies need no separate action footer.

For an admitted pilot discussion, [the player](../interactive/player.tsx) sits above the original
text of each available Post. A cover reuses the visible image and alternative text from that exact
document. Never resolve a cover by ID alone. Search, links, quotations, translations and revision
history continue to use the written version. Only the current Post can launch. A click requests a
one-use proof for the exact revision and transfers it to the sandbox by form POST. No package bytes
or renderer request are needed to read the discussion.

On phones open in the available viewport. On desktop start in the reading column and expand without restarting the frame.
Keep stop, restart and retry in the host. Returning to text restores the initiating control and
reading position. A second launch, folded branch, changed revision, departure or session change
retires the previous frame and any request still waiting for a ticket. Failure leaves the text intact.

On wide screens place the writing entry under the opening beside the sort selector. Expand writing
in place. On phones keep sorting directly below the opening reactions. Use the shell’s bottom slot
for the reply entry and its expanded editor. Keep the focused editor, target and draft through width
changes. Guests use the same entry and resolve sign-in on activation. The [reply context](reply-context.md#bounded-page-branches) owns targeting,
cancellation and draft retention. Honor reduced motion and preserve focus through the transition.

The signed-in reader shows an anonymous viewer count and a summary of people replying. When the editor
expands, the summary follows the editor. The [Post indicators](live-discussion.tsx) only observe expanded
rows near the viewport. Each reply can show who is answering it and each Post can show who is editing it.
The [composer](composer.tsx) starts a transient activity on a document edit, or a title change for a
published opening. Focusing the editor, restoring a draft and selecting an author remain silent.

Show up to three names. For a bigger group, use their avatars and the disclosed count as a lower
bound. Keep the names available to assistive technology and on hover. New replies leave the draft,
reading position and order alone. When a reader chooses Newest and the latest readable Post is
missing, request the newest page even if all earlier replies had fit locally. When already at the
newest end, opening the sort menu refreshes a stale page in place.

`ConversationBranches` owns sorting, branch controls and loaded-post navigation. Sort siblings locally by Best, Newest or Oldest when all replies fit in one response.
For longer discussions, Oldest uses the original native order and Newest requests the reverse order
from Kernel. Changing order starts from the selected end with the same publication return. Protect
unsent writing through the existing departure decision. Keep each batch below earlier batches.
A new child of a previously loaded post keeps its parent link without moving the reading position.
View after sending retains the list return in the same tab and new tabs. Copy uses the public locator.
Only replies reserve a gutter for the author avatar and a collapsible branch rail.
Align each reply’s parent excerpt, text and compact actions to its byline. Keep one composer and retain its
draft when inspecting a post or navigating between reply targets.

`PostReadingFrame` owns the byline, body, actions and permalink focus target. Use the shared
`FeedActionBar` detail layout after the body. `ThreadPostReadingBody` passes the complete snapshot to
`DocumentBody` and `NativeDocumentImage` with one media index per document. The current document's
post, thread, revision, digest and declared media must all match the supplied disclosure. A replacement revision
starts a fresh spoiler visit. Erased/withheld placeholders, keyed editing and current-reader retirement retain their
existing owners and never pass a retired body to this composition.

Within a thread, prose and media use the full post column. Outside a thread, `PostReadingBody` defaults
to a 65-character prose column and an 88-character media region. Figures, code and tables stay in authored
order. Supplied CJK block/mark languages retain their semantic
attributes and taller leading; unknown document language stays unknown, independent of the interface locale.
Code wraps long tokens while preserving indentation and newlines, so phone readers can read complete code
without a separate horizontal-scroll focus target.

Wide reading shares one post-scoped inspector; plain tables with no media or interactive descendants are
eligible, spoiler content becomes eligible only after disclosure, and code copying is capped at 128 KiB.

Shared-renderer callbacks bridge JSON snapshots to the wide reader by per-kind authored occurrence;
ordinary `DocumentBody` output remains unchanged.

Published current-post and immutable-revision readers register at most 64 disclosed code/table blocks once per visit.
Inspection keeps the same rendered block in authored order; table overflow stays keyboard-scrollable, and code copy
reports only a completed clipboard write or offers the same selected code for manual copying. Concealed spoiler content,
an unavailable post, or an unsupported table structure keeps its ordinary renderer without a second preview or inspector.

Long links and table cells wrap. Images within an expanded browse document link to the post without captions
or credit badges. Open posts, selected history entries and immutable revisions group image credits in a named list
below the document. The catalogue Sources landmark remains distinct. Each disclosed image supplies its own entry regardless of licence or obligations. Concealment,
failure or replacement removes the entry. The image inspector leads with the selected image's credit. Standalone
document readers retain their native caption. Alt text and retry stay with the image.
Spoiler and image-recovery controls retain phone targets and keyboard focus. Detail documents stay selectable and
complete. The exact-revision page uses the same body composition and its existing localized return-to-post link;
opening provenance/history never substitutes a current head for the selected immutable revision.
The provenance interface test checks that return link and the selected revision identity; history entries retain
their exact-revision URLs. The immutable page does not need a redundant link to itself.

Rendering adds no loader, observer or network read. One media index, one bounded outline projection and the renderer give O(B+V) work
within the existing native document/media limits. Prepared multilingual stories cover the post/revision/return
journey at 390 and 1280 pixels in both themes, plus keyboard use and unavailable media. They reuse recorded DTO
shapes and visibly identify prepared content; they are not native disclosure proof.

### Post languages

`PostLanguages` wraps the admitted original in openings and replies. A living summary uses the same
reader through `RevisionArticle` with `translate`. The [Content revision](../../../../services/kernel/src/content/authors-contract.md#author-translations-of-ordinary-posts)
owns the available languages. Leave a single-language Post quiet for readers. The signed-in author can
add a translation from the published Post, compare it with the original, and republish after review.
Retry an uncertain result with the same command. A conflicting head needs fresh author review.

On a fresh visit try exact browser language preferences in order, including the source. Fall back to the
original if the translation is older than the source or unavailable. Keep interface language independent.
Explicit choices take priority. An older translation carries a warning. Save only the choice in the
current history entry and recheck access before showing it on return.

Exact links open the original unless `#translation` selects the translation published in that revision.
A missing explicit translation stays unavailable. Quote and reply citations use the displayed publishing
revision. References and mentions belong to that document. Use Original for its source media.
The Community / Posts / Post languages stories cover first publication, reapproval after a correction,
a lost response, a withdrawn revision and return from a translated reference.

### Published post sections

After hydration, `PostReadingBody` offers Sections for visible, nonempty headings in the admitted publication.
The shared renderer preserves headings, language, marks, code and images. Each current post or immutable revision
owns its namespace independently of drafts, history, reply anchors and permalinks. A whole-body warning precedes
the reader and keeps concealed bodies unmounted.

Sections uses the shared scrollable BottomSheet on phones and Dialog on desktop. Dismissal refocuses the launcher.
A choice closes the modal before instantly scrolling to and focusing the heading. A repeated label includes
its occurrence and nearest displayed parent in the accessible name. The opening post and exact reader keep
Sections and a single Return beside References while reading. Each jump replaces that return position.
The row stays within the article and clears the shell header. A missing target reports unavailability and
focuses the reader. Inline About previews three sections and returns from the heading to the selected row.
Use `interfaces-community-post-sections--outline-journey` to browse the post, or
`pages-community-thread-reading--long-document` for the same document with replies.

Sections and References save window and nested scroll offsets plus the last reading focus on opening. Return
restores those offsets and focus. If an originally visible element now has no fragment inside the viewport and
its clipping ancestors, Return scrolls it into view. A partly visible link or one already scrolled past keeps the
saved offsets. One bookmark lasts one visit.

One iterative O(B+N) projection runs per exact snapshot and live spoiler disclosure identity. Only source text and
hard breaks contribute plain labels, capped at 120 Unicode codepoints including any ellipsis. Image alt/title,
mention identities, link metadata, ruby annotations and embedded-component payloads never contribute labels or
requests. Headings with any still-concealed spoiler, hidden ancestor or unsupported visibility shape are omitted
entirely from labels and counts. Only the renderer's live reveal authority can admit newly disclosed headings;
opening Sections never reveals one. Visible heading levels retain hierarchy across omitted headings and duplicates
remain independent positional targets. At most 100 entries/target references survive; overflow counts only additional
eligible visible headings. There is no observer, scroll subscription, DOM-wide scan, polling or enrichment.

A document, source, viewer, route or readability replacement retires targets, return state and pending focus work,
even if the new document has equal text or returns to an earlier identity. Current readers pass their original
`PostCommandLifetime` guard; immutable readers pass their admitted revision visit guard. The optional shared heading
attribute and disclosure ports add no markup changes for other document consumers. Sections stories connect the
actual post frame, current reader and immutable reader at phone390 and desktop1280 in light/dark, including keyboard,
concealment, overflow, unavailable targets and viewer replacement. Check the rendered states directly.

## Finding and inspecting returned revisions

Show the text, author, licence and recorded vote with the revision. Use an admitted question name when
it matches the citation. Keep the recorded units and question revision even when a current label is
unavailable. The details panel offers compact copy controls for exact references. Compare unresolved
references together so two IDs with matching ends are distinguishable. Copying and links use the full
reference. A display label never replaces the recorded target.

The [native page seam](post-history-lifetime.md#native-page-admission) checks the requested post, shared thread,
unique revision identities and native maximum before any related reads. It preserves exact order, recorded
units (including zero), original Subject keys and opaque continuation. Transport failure remains retryable at
that same address; unavailable disclosure is not empty history. Its prepared caller still owns provenance,
private no-store responses and retirement.

Consume the generated closed history page context as the authority for current presentation and
revision-keyed enrichment; exact links open in a separate tab, while admitted comparisons reuse the exact reader
inside the selected inspector and return focus to their trigger.
The installed KernelClient declaration and factory now supply this context. The [Cost bounds](post-history-lifetime.md#cost)
describe consumer source work; mounted acceptance, native growth and browser inspection remain controller verification.
Current names never change immutable authorship, and current votes cannot replace recorded citations or scales.
Concealed, absent and failed context retain their native meanings; failed context retries the same history address.
A recorded target omitted from a bounded native summary retains its original ID with withheld presentation; only an empty recorded target list is absent.

Requesting a new cursor retires the previous page immediately; failed and denied pages retry that
exact cursor, while account/provenance replacement starts a new visit.

Post history uses a compact ordered list around the existing HistoryDisclosure and
[history lifetime](post-history-lifetime.md#loaded-revision-inspection). Each summary contains only admitted
author disclosure, actual revision/creation time, licence, availability and provenance presence. Loaded ordinals
are explicitly local; neither the first returned row nor its position identifies the current revision. The
native response provides no body summary, so there are no body-derived previews or inferred change descriptions.

Histories initially show collapsed rows; exact immutable links open in another tab so the original
history, selected inspector, focus and reading position survive the visit without persistent storage.

Multiple loaded revisions enable the navigator. Selecting a version enables movement between those revisions.
These controls never fetch. A single active inspector
reuses the existing document/media renderer and provenance view. Closing it removes the full document from the
DOM without changing that revision's availability. Removed bodies retain only the admitted metadata and an
honest explanation. The review citation and the author's differing current vote remain separate facts.

When a revision has several Subjects, identify each unavailable title by its position in that revision,
including the named Subjects in the count. Repeat the label in exact source details and on the copy
control. Positions are local to one revision. Compare the full identifiers across versions.

Summary projection is O(N) small metadata records for N supplied revisions. Generated author/licence text fits
within 240 code points; documents are neither flattened nor duplicated. Inspection state is constant in N.
The original disclosure owns one replacing page, authors/mentions/media, exact failed-cursor retry and
continuation focus. Starting a cursor request synchronously clears the former rows, labels, media and selection;
a failed request keeps only its exact address. Generated native enrichment needs no follow-up hydration; legacy author and mention keys share bounded public
identity batches, and the selected inspector shows the immutable revision and author account references. The
presentation is keyed by its connection and retires with the session, account, read authority,
QueryClient, route and locale. Returning through an A–B–A identity change cannot restore old disclosure.

Exact-address actions keep every canonical post/revision link. Opening a new tab leaves the original position
intact; the installed copy helper offers a selectable same-origin URL if clipboard access fails. Identifiers
stay out of ordinary summary labels. No private text, credentials or history cursor enter return navigation.
Prepared revision-history stories exercise loaded, inspected, removed, partial-failure and terminal states at
390px and 1280px, in both themes; prepared fixtures do not establish native response authorization.

## Cite a reply in a Wiki proposal

Use the [Wiki correction flow](../../../../docs/products/knowledge/wiki.md#follow-up-on-a-helpful-reply)
for a published discussion reply. The accepted card owns its recorded revision. A reply menu
owns the rendered revision. The exact reader owns the selected revision. Never substitute a
newer head, an opening, a parent, an inferred mention or a Realm’s dedicated Subject.

Opening the chooser or changing its page reads the exact Post revision and current Thread
once publicly and again for a signed-in reader, under one eight-second deadline. Only IDs
present on that revision, the discussion and its opening in both reads qualify. A valid
origin may reorder them. The native limit is 128. Resolve four original public Subject
previews per window. These ordered IDs support a direct page jump with
[CataloguePageNavigation](../search/catalogue-page-navigation.tsx). Returning to a kept
entry uses its position in that list. A jump rechecks the ordered IDs before reading
the destination, without fetching intervening previews. Report missing labels, redirects
and failed reads without substituting another identity. Retire the chooser with its
reader and visit.

[Same-title editions](../../../../docs/research/product-visits/correctionchoice.md)
can differ even when their previews agree. Opening one row repeats the association
check and adds at most one anonymous Global Subject read under the same deadline.
Resolve only the selected original. Return its record revision and the
[editor’s edition facts](../subject/edition-correction-facts.ts). A changed link set
retires the choices. Each edition in the current window opens independently, with
its own retry. Closing one drops only its inspection. Changing pages or choosing
**Keep for comparison** closes all inspections. Reading all 128 records would take
up to 32 preview windows and 128 deliberate inspections. There is no speculative scan.

To [compare two printings](../../../../docs/research/product-visits/printingpair.md),
keep the first original ID and observed revision in this open chooser. The second
selection and either **Edit** repeat admission and read both distinct originals
in parallel under one deadline. Show only public Global editions. Use the
existing reply excerpt when available and keep its exact link separate from the
six catalogue fields. A page count must be a positive whole number with unit `1`
and no uncertainty bounds. Publisher and format use labels in that record’s own read.

For [shared ISBNs](../../../../docs/research/product-visits/replypairs.md), use the
catalogue’s ISBN normalization to flag an equal valid number while preserving both
original readings. Never collapse the two IDs. Show **Multiple statements** only when
all top-ranked statements for the field pass the public reading checks. A missing or
withheld reading stays **Unknown**. Mark the starting entry only when the supplied
origin matches an eligible ID. A shared title or an ISBN never establishes origin.

A different record revision or displayed reading at edit time cancels navigation
and presents the fresh pair. Another explicit choice is required. A temporary failure
hides the pair and allows retry. Losing an original or changing the eligible list
retires both choices. Read the first current window once and offer the remaining
entries without selecting a replacement. A withdrawn reply clears the
picker results. **Change editions** refreshes the second row’s window and keeps
the first ID if still eligible. Closing ends the comparison.

Only the target and Post/revision identity travel to the Global facts editor. It rechecks
the association on entry and once before sealing any new included proposals that cite this
link. The contributor can add a separate ordinary URL reference. Keep the evidence groups,
validation, proposal receipt and review under the existing editor. Never send excerpts,
infer acceptance or invoke direct count writes. Loss blocks the new cited submission and
preserves the draft for repair. A sealed retry keeps its original command and key. Content
still decides whether anyone following a submitted URL can read the revision.

## Document image inspection

Select an inline photo to open the shared media viewer. The photo itself is the keyboard-accessible
**Inspect image** control. A post, reply or revision groups its own revealed, loaded photos in reading order
when the viewer opens. Repeated uses of the same photo keep their own title and alternative text. Changing
photos updates the credit, source link and licence with the selection. Readers can use arrow keys to browse
the fitted photos. Closing returns focus to the photo that opened the viewer.

The viewer uses a black canvas with transparent controls. The source credit stays visible near the lower edge.
Image information reveals the delivered dimensions, title and alternative text. The upper toolbar groups Fit,
Actual pixels, zoom, fullscreen where supported and Close. Navigation arrows stay at the sides.
The viewer starts in Fit mode and preserves the aspect ratio. The diagonal scaling arrow restores Fit after
zooming and stays dimmed while Fit is active. The corner brackets toggle browser fullscreen.
**Actual pixels** shows the admitted derivative
with the largest pixel area at its delivered dimensions. The inline picture remains lazy and the viewer mounts
only the selected derivative. Browsing never requests new presentations, resolves originals, preloads neighbours
or persists private metadata.

Removing the selected photo or the opening control ends the visit. Other withdrawn photos leave the sequence.
A derivative failure closes the viewer, withdraws that image's credit and offers Retry beside the inline fallback.
Only a successful retry restores inspection. Readers without a disclosure lifetime can use `inspectable={false}`.

## Post photo previews

Use [`PostImageGallery`](post-image-gallery.tsx) for the visible photos of one post. Keep the link to the
post on the card. Key the gallery by reader and revision and keep it mounted while changing the excerpt.
Replacing its admitted images starts a fresh visit.

[`attachedDocumentPhotoAlts`](../../../../packages/document/src/snapshot.ts) takes the first eligible occurrence
of each attached photo in document order. Photos with an explicitly empty alternative are decorative.
Quoted, concealed, decorative and technical uses still count as references. Only unreferenced attachments
can follow the visible images in attachment order. The feed reader checks the owning thread and keeps
each revision's order and alternatives. It requests up to 32 IDs per batch across at most 20 posts,
taking the first photo from each post before the second. All batches share half the remaining request time.
A missing or ambiguous presentation drops only that image.

One image stands alone. Multiple images keep their proportions in a single row of equal height.
Swipe or scroll horizontally, or use the arrow keys, Home and End. Show navigation only where the row
can scroll further. Choosing an image opens the shared viewer at that image with its available credit.
Navigation stops at both ends. Close or Escape returns focus to the last image viewed in the row.
The complete document retains each occurrence in place and returns to the original opener.
Failed images offer Retry in place and withhold their credit until recovery.

## Inspecting authored references while reading

Use one responsive References sheet/dialog for an ordered, bounded occurrence list and one selected
detail, with separate actions to follow, copy, or return to the exact source occurrence.

The live [Photosynthesis References list on Wikipedia](https://en.wikipedia.org/wiki/Photosynthesis) keeps work
titles distinct from separately linked DOI and PubMed destinations. REZICS keeps the authored link label distinct
from its admitted destination for the same reason; a host is shown only as a location, never as a trust signal.

`ThreadPostReadingBody` enhances the exact available published snapshot only after hydration. Its single iterative
O(B + N) projection shares traversal with Sections, follows the renderer's spoiler-mark order and omits concealed,
unsupported-visibility and unsupported-URL occurrences. Admitted mentions use the same return host. It retains at
most 64 descriptors, each with a
label of at most 120 Unicode code points; excess disclosed links receive a truthful omitted count. The installed
link schema has no narrower `href` size than the admitted snapshot, whose authoring ceiling is 2 MiB. Descriptors
refer to that snapshot's original URL strings, and only the selected destination is retained by the detail view.
Repeated labels and URLs remain separate occurrences in authored order with distinct namespace-scoped source
targets. The list makes no metadata requests and does not inspect media, shell, reply or provenance links.

The ordinary renderer keeps authored text, admitted `href`, optional authored `title` and its normal anchor
navigation. References opens only from its control; a reader selects one occurrence, sees the full wrapping,
isolated destination, and may follow its ordinary link, explicitly copy that exact address, or return to the source
without changing the fragment, revision or reply target. `mailto:` destinations are identified by their scheme;
web hostnames are location labels only. A denied or missing clipboard leaves the exact read-only address available
for manual selection. Pending writes capture their original destination, and their feedback retires when selection,
reader lifetime or source identity changes.

Source ids, selection, focus bookmarks and copy feedback are local to one mounted reader and its viewer/route
lifetime. Replacing the account, document, revision or admitted snapshot retires them even when the text is equal.
The whole-body disclosure owner stays in front of the reading body, and the original spoiler controls remain the
only authority for inline disclosure. Revealing a formatted phrase admits its references together. Return to
reference focuses the exact link in the revealed passage. Escape there or the trailing hide button removes
the passage from reading tools and returns focus to its reveal button. Plain reading and ordinary links still render without JavaScript or if the
optional References visit cannot hydrate.
