# Edit one part of a large Book

[Studio](README.md)

Use one revision and a bounded page when an author needs to inspect an outline,
append one saved chapter or move a single occurrence. A stale page cannot authorize
a change to a new structure. The [full organizer](book-structure.md) and
[release selection](release.md) have separate responsibilities.

## Hand off chapter order

In **Works**, expand **Organize** on the original Book and choose a chapter order editor.
Read the labels and position numbers that the editor will see. Numbers refer to the full outline.
An arrow joins two neighbors that can trade places. A gap may hide a whole section or a chapter the
editor cannot see. Continue through later pages even when the current page has no eligible pair.
Page numbers identify windows visited from the beginning of this outline. A saved swap opens the
changed occurrence directly. Its row number does not establish a page number. Start from the first
page again to restore numbered navigation.

Look up a person or organization by exact handle. For an organization choose its members or owners.
This includes anyone who takes on that role later. Confirm the assignment, copy the link and
send it to the editor. Each person signs in with their own account. The link grants no access.

The author and editor can compare the full Book ID shown under the heading with the ID in
the handoff link. The order page does not disclose the Book title. Before saving a marked
pair, check the Book ID and both proposed positions. The same ID appears on readback. Use the
location numbers and placement identifiers to tell identical labels apart. Studio reads the two
positions again before confirming the new order. If the author has reorganized that section,
read the current outline and review the choice again. A lost response can be retried using the
original request while the same assignment is active.

Return to the same Book to review the change, replace the editor or revoke the grant. Revoking
keeps saved changes and stops later edits. The [order assignment](../../../../services/kernel/src/content/manuscript.md#hand-off-chapter-order)
is separate from [title editing](../../../../services/kernel/src/content/manuscript.md#hand-off-the-draft-title).
The author still decides when to publish.

## Native author outline window

Keep a separate exact-revision, one-page author outline reader, now consumed by read-only Book history;
root append uses the separate bounded visit described below. `hostedOutlineWindowNative` uses the authenticated session BFF and the installed
generated outline route. Its request carries the admitted catalogue/kind/revision/source and an opaque cursor;
the acting private viewer comes from the prepared session. Both boundaries keep no-store and request cancellation.
The closed response admits at most 20 slots with nonnegative safe-integer sibling positions, including positions
beyond 511. Withheld slots retain only native addresses, kind and availability. Missing parents, labels and targets
are never synthesized. Browsing history or an exact outline follows empty pages within four serial requests.
The first useful page keeps the requested rank. Withheld slots count as rows. Stop at a failure, cycle, session
change or limit. Retry the failed position. Back and exact comparison lookups never jump forward.

`HostedOutlineWindow` is the page owner for the mounted history inspector. It keeps only the current page, retries
the failed cursor exactly, and permanently retires on session replacement (including the same account), aborting requests and discarding late
responses. A caller disposes it on departure or supplies the owning workspace's currentness predicate. Its page wire
is separate from `HostedBook`: no partial or withheld page becomes an editable whole tree. The existing complete-tree
reader still drains the exact stream, refuses unavailable slots or more than 512 placements, and retains the legacy
position, dense sibling, parent and depth checks. Replacement commands and the mounted editor keep those bounds.

## Bounded saved-chapter root append

Add a separate bounded root-append visit from each owned Book entry before complete-tree loading; reuse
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
through one automatic owner read. A fresh review creates a new occurrence and key. There is no automatic rebase,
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

## Stable draft outline anchors

Insert and move use the bounded point visit with one replacing page and explicitly observed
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
hidden ancestors or depth. It never scans descendants, enumerates destinations or fills a partial page from another response.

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
but marks each anchor unconfirmed, even when the automatic owner read returns the same head. The selected
chapter insertion reopens its exact version. A manuscript title edit reads its pin when selected. A reused Post
can use a different draft, so its version remains a choice. Observe the current placement and review again.
The private authenticated CSRF/no-store BFF validates the request union and calls the installed generated
`$insertDraftPoint.post`, `$moveDraftPoint.post`, `$updateDraftPoint.post` or `$removeDraftPoint.post`. External
receipts and pages retain HTTP validation; no Client declaration, complete-tree writer or native changes are needed.

`hosted-draft-point-lifecycle.ts` owns shared root-append/point replay, stale refresh, receipt and retirement.
An HTTP200 receipt acknowledges the write independently of observation. Its exact revision, including historical
replay, selects a new bounded window; failed readback retries only that exact page and never resubmits the command.

After acknowledgement, both callers offer explicit Next edit. It discards the sealed command, title,
selected saved version and all point anchors, closes the picker and retires the receipt window before one native
owner-head read. Only a successful owner observation admits a new operation, using the existing picker, outline,
preparation and exact head CAS. A failed or denied read stays locked with an explicit read retry; repeated activation
while reading does no additional work. The last receipt remains historical acknowledgement, never a claim about
the current draft, publication or public reading. Unknown original commands retain only their original replay path.
Each explicit next-edit/retry costs one bounded owner read plus the existing new-head window and selected reads;
one window and O(1) intent are retained, without scans, hidden refill or persisted private drafts.

Account, session incarnation, source, credential, locale and departure retire selections, abort pending requests and
fence late results and focus. Shared wrapping controls and eight-locale point and draft-command messages retain
the existing Studio appearance. Review/recovery requests keyboard focus only while the initiating focus remains;
subsequent focus, pointer or Tab movement cancels that request. An available chapter on the bounded draft outline
opens its own private editor. An original chapter opens the manuscript editor for this Book and document. An
explicitly reused Post opens the Post editor. Saving either leaves the outline pin and release intact. After
an explicit manuscript repin, Studio clears the old selection and rereads the owner head and one outline page.
A failed observation offers a read retry without repeating the repin. Book history and staged release
preparation remain reachable from the bounded tools.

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
and retry. Manual selection reads no complete tree and makes no per-row requests.
The optional [outline comparison](release.md#compare-outlines) walks additional pages on request
and hands back exact page addresses for selection.
Selecting a draft chapter reads its exact saved bytes. Retry a failed read from the selection. Add review freezes both expected pointers,
occurrence, target, public parent/before anchors and at most 15 explicitly included ancestor parts. The author
observes each required draft ancestor and either includes its title or confirms the corresponding public part.
Ancestor insertion anchors also come from the expected public snapshot. Newly included parts retain draft ancestry;
the chapter can use a reviewed new part or a public part as its parent. Replacement observes the matching public
chapter. The [point writer](../../../../services/kernel/src/content/hosted-publication.md)
keeps the public title, parent and position. The draft supplies the exact target, role, default
language and attached alternatives. A newer private head does not displace the reviewed pin.

### Which copy will readers get?

Choose **Replace a public revision**, select the saved draft chapter and open its exact version.
On each public page, only the same occurrence of the same source can be chosen. A second use of the
same document with the same title can appear on page one while the intended placement is on page two.
A page without a match says nothing about other pages. Each step compares at most 20 headers locally
and keeps the existing continuation. There is no extra read or change to the publication request.

Check the retained public title and position against the draft title. Compare the public and proposed
default languages and revision references again before confirming. Equal default versions do not prove
that all alternatives are unchanged. The outline headers cannot enumerate those alternatives or prove
anonymous access. **Compare published chapter** checks access separately. After confirmation, check
the receipt for the retained title, occurrence, language and version, even if the first page of the
published outline contains a different chapter with the same name.

The [WordPress revision screen](https://wordpress.org/documentation/article/revisions/) separates comparison
from restore. Its [classic comparison code](https://github.com/WordPress/wordpress-develop/blob/6.9/src/wp-admin/includes/revision.php)
checks both revisions against the same post and orders them by time. Studio also checks identity,
but orders by publication effect because the author may choose an older save.
[Contentful versions](https://www.contentful.com/help/content-and-entries/versions/) lets an editor
compare fields with a published snapshot and restore individual changes. Its
[versioning FAQ](https://www.contentful.com/help/faq/versioning/) limits the comparison to selected locales.
Studio keeps the language visible even when the title stays fixed. It offers no per-field restore or
translation switch here because this operation takes the draft language set together.

A 412 reloads the owner and snapshots once. Prior choices remain for comparison. Every anchor and body needs
fresh review, even if the pointers match. Reselecting a chapter reopens its exact version. Unknown results lock
the original key, operands, CSRF and session/locale binding for replay after later heads. Current native catalogue
eligibility and any required Post consent remain authoritative. A refused manuscript review directs the
author to check the Book opening and chapter availability before refreshing.

HTTP200 confirmation survives failed readback. Exact receipt metadata and a single outline window are read separately;
retry reading never reissues publication. A fresh matching owner pointer, nonempty bounded confirmed evidence and
anonymous admission of that exact release precede the shared published-Book link. Historical receipt replay can be
observed without presenting it as the current owner pointer. Account/session/source/credential/locale/departure
boundaries retire drafts, responses, links and focus effects. Controls retain Studio's wrapped labels.

## Check continuation

In [Replace across pages](../stories/content/studio/studio-hosted-publication-point.stories.tsx),
check that the first “First light” cannot replace the selected draft. Choose the second one, return
from review and verify that the French pin survives. Refresh must require a fresh choice.

Use [root append](../../tests/studio-hosted-root-append.test.tsx),
[placement edits](../../tests/studio-hosted-draft-points.test.tsx) and
[chapter publication](../../tests/studio-hosted-publication-point.test.tsx).
Lose a reply and retry the same intent. After acknowledgement, start another edit,
remove an anchor and fail the next head read. Confirm a read retry cannot resubmit
the command or restore a retired selection. Check cancelled keyboard focus separately.
