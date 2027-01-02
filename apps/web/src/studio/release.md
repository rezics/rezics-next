# Prepare and activate a Book release

[Studio](README.md)

[Content](../../../../services/kernel/src/content/hosted-preparation.md#prepared-book-publication)
owns what becomes readable. Review the selected occurrences, versions, translations
and source permissions together. A prepared candidate still requires activation.
Use [history and readback](book-history.md) to verify what readers can open.

## One chapter or a complete release

The [single-chapter review](outline-editing.md#review-and-publish-one-exact-chapter) opens from a saved original placement, a current
release in **Prepare and publish** or the bounded recovery view of a nonempty release.
`points=publish` carries the Book and expected owner viewer. It starts the same fresh visit
as **Edit outline** → **Review one chapter for publication**. A checklist, draft placement
or confirmation never selects a chapter on arrival.

The full selection compares the proposed versions with the observed public placements beside
the review action. Confirmation uses the reviewed target and matching release. A single affected
placement includes its public title. The summary counts omitted placements and changed document
versions only. Check the complete review for order, titles, languages and the Gamebook entry.
An inline append retires the pre-append checklist until the Book is reopened. Unresolved commands
keep their recovery controls.

## Compare outlines

Open **Review one chapter for publication** on a released original Book and choose
**Compare outlines**. This optional [serial review](../../../../docs/research/product-visits/releaseaudit.md)
can start before any chapters have been selected. It follows the two outlines and
saved drafts together. Stop and resume in place or retry an interrupted page. Only
the complete comparison can identify **Draft only** and **Published only**.
Withheld slots remain present and unverifiable.

- Filter by title or by a one-based position in either outline. Numbers include parts.
  The same placement ID joins both sides even after a move or rename. A position change
  compares the parent and sibling slot. A different source, revision, digest or default
  language changes the default version. Reused sources retain separate rows.
- **Open saved draft** visits a newer or otherwise different private save at that
  placement in another tab. A private save does not change the chosen outline version.
  Counts include saved chapter drafts outside the outline. Only placements get rows.
- **Compare translations** follows both language lists for one paired chapter.
  Language differences found so far stay in the filter for this
  comparison. An unchecked chapter may still have different translations.
- **Review correction** and **Review addition** reopen the observed chapter in the
  [single-chapter workflow](outline-editing.md#review-and-publish-one-exact-chapter).
  The exact version opens with the selection. Choose the destination and review before confirming.
  A correction keeps the published placement and title. Use whole-Book preparation for
  structural changes. Reader links require anonymous release admission and open the
  exact published occurrence in another tab. The reader checks access again.

**Back to comparison** keeps the filter and placement for this visit. Leave an active
review with **Edit review** first. If the draft or release changes during the initial
scan, a comparison without a chapter choice or outstanding command starts over once
with the current outlines. A second change or a choice already in progress requires
a fresh review. Reopen the overview to see newer unattached private saves, which
can change independently of either outline.

Each run follows up to three groups of 12 pages of 20 headers per stream. It checks
the viewer and both pointers at each group and before reporting a result. A translation
run reads up to four pages on each side. Hidden or offline visits pause before the
next read. **Continue comparison** resumes after a stop or at the run limit.
The comparison retains metadata and opaque cursors in visit memory.
The join and filters are linear in the observed headers. Only ten rows render at once.
No chapter bodies are scanned. The action reopens the original pages and verifies the
selected occurrence and version. The point command still checks both expected revisions.

## Book release selection

Book and part checkboxes share one atomic current-outline chapter selection operation. A mixed checkbox
selects all descendant chapters; a checked checkbox clears them. Empty parts and an empty Book stay unchecked and
disabled. Individual chapter selection remains available. Localized counts describe each part and the whole Book;
one reverse-preorder pass derives checked and mixed states without per-row outline scans.

The controller resolves current admitted chapter occurrences through the outline's child index, preserves selection
outside the chosen subtree, and emits once only when selection changes. Unknown or removed occurrences and empty
subtrees are no-ops; malformed outlines throw before any selection update. No-op clicks retain exact review, while
real changes retire it once. Selection never writes a draft or publication. Exact pinned targets, preorder, draft
revision and the current release remain unchanged; explicit review, publication CAS, withdrawal and repair retain
authority. Selection is unavailable without publication permission, during a command or after visit retirement.

## Shared release review language

The Book picker shows selected and total chapters while the author is choosing. During review, the frozen
outline replaces the picker. Each selected placement carries its own exact version and any distinct saved
title. Cancelling returns to the selection. Withdrawal shows the current release and its consequences,
and refreshing a withdrawal requests another withdrawal review.

When the author selects a Gamebook entry, **Review publication** sends just the selected
occurrence IDs, their required ancestors, the starting chapter and both revision pointers for a
[private check](../../../../services/kernel/src/content/hosted-publication.md#gamebook-releases).
The author can include an omitted destination or open the mismatched translation before
confirming publication. A timeout leaves no pending command. After editing, attach the saved
version and review again. Entering whole-Book preparation reads the current owner and pins.

Book and article release review uses distinct `studio_release_*` messages in all eight launch locales,
locale-selected plural chapter/article counts and complete messages around exact revisions and expiry timestamps.
Visible copy and accessible names share the mounted locale. Existing withdrawal and account approval messages,
review/confirm/withdraw lifecycle, user content, pinned outline, exact versions, current/empty meaning and unavailable
states retain their contracts. Shared controls and semantic publish/cancel messages remain in use.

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
navigation addresses and storage. The [source Post](../../../../services/kernel/src/content/hosted-source-access.md#private-to-public-boundary)
owns lookup, issue and revoke.

Issue does not publish the source or Book, retry publication or confer client-side source authority. Native Post
admission decides issue/revoke and exposes denial independently of native Book publication and current Access.
Generic failures leave permission state unknown. HTTP receipt validation binds the Book, expected issued/revoked
state and, for revoke, the exact receipt ID. Whole-release preparation is unchanged.

## Private Book release preparation

Choose **Prepare the whole Book** and review the exact draft and latest release record. A record can
describe a withdrawal. Choosing the whole draft or starting a selection binds both displayed versions.
Whole-draft preparation and freezing a nonempty selection run through native pages in sequence.
Only a candidate with complete coverage offers **Seal private candidate**. Activation is separate.

**Pause after this step** lets an issued step settle before stopping. Resume in place or from
a reopened stage. A matching retry resumes a previously requested build only after acknowledgement.
Hidden or offline visits wait between steps. An unchanged public checkpoint pauses the build,
except while the server advances up to 64 consecutive private gamebook or language pages.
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

### Selected release preparation

Choose chapters from one exact draft outline page. Studio proposes the required parts by name
before submitting any new choices. Clearing a chapter drops its unused suggestions. A proposed
batch contains at most 20 current rows and 492 previously seen part addresses with their titles.
If ancestry cannot be confirmed, save the current choices and include any missing parts from their
pages. Native settlement enforces explicit closure and rejects duplicates or missing targets.

**Add and prepare selection** closes the nonempty selection after the exact batch is acknowledged.
**Add and go to next page** uses the same receipt to open the next outline window. An interrupted
batch keeps its operands, destination and original key until resolved. With saved choices and
no new checks, **Prepare saved selection** continues the stage. Withdrawal is a separate action.

After reload, Studio checks the current owner and both pinned versions before opening the original
draft. When the visit cannot account for every saved ID in its bounded memory, it checks only
the available addresses on the current page against native progress. Saved rows stay checked and
cannot be submitted again. The stage lock compares the observed input count on append and freeze.
A changed stage stops the operation. Session, source or visit changes retire any outstanding work.

Technical details hold input and stage identifiers, placement and parent
addresses and the source document. Available chapter choices show the pinned default body revision and its
declared language from that outline page.
Adding an occurrence submits its default body and all associated language alternatives together.

## Prepared Book release activation

Ordinary Studio continues from a sealed preparation through Content's mounted generated activation
operations. `hosted-release-activation-actions.ts` binds the existing injectable consumer; `routes/studio.tsx` passes
that transport to `HostedReleasePreparationEntry.activation`. Point publication stays independent.
One visit retains the exact catalogue, stage, source,
sealed candidate generation and previous release.
Choose **Check this sealed candidate** once to check the entire authority pass.
Studio advances one page of at most 20 targets at a time while the visit is visible and online.
Pause lets the issued step finish. Resume continues the same pass. Refusal, an unknown result, stalled counts, restart and session changes stop the loop.
A native restart uses explicit advance to reset authority without preparing or sealing again. Readiness never activates a release.
The final Activate action is separate. After a receipt, verify the current publication and
public reader automatically. Keep manual readback for failed verification or a mismatch. A lost
activation response checks current publication once without inferring a receipt or admitting a reader. Progress, pass identity and decimal counts come from native replies.

Before activation, Studio can compare the sealed candidate with its expected current publication. Each explicit
page reads Content's authorized comparison for the same catalogue, stage and candidate generation. Studio matches
the returned source revision and publication before showing outline and chapter-language changes.
When a page contains only outline changes, stop for review. Match by occurrence ID and show the part
or chapter, its parent and the one-based position in each full outline, including parts. A move
or a renamed part alone does not indicate a changed chapter body.
Both sides must identify a Post in its Thread or a chapter document of this Book. Studio preserves the returned
order. A details-only change requires matching source kind, source IDs, revision and digest.
Show the change, language, titles and default or alternative role first. Technical details provide the exact
occurrence, source IDs, revisions and digests for both sides. Unavailable entries carry no language or body
metadata. Once the author requests changes, Studio advances through unchanged pages until
there is a change or the review ends. Pause after a step or reopen the sealed preparation on this
device, including after closing the tab. Choose **Continue comparison** to resume or **Return to
the first page** to start over. A page with changes reopens at its start until the author requests
another page. Each open review keeps its own current position and up to eight prior addresses.
Count each successfully read window, including unchanged ones. Returning to an earlier page stops
at that exact window. A saved position without local visit history reopens without a page number.

Studio saves one opaque checkpoint per account, authentication epoch and Book in local storage.
It requires the same stage, candidate generation, source revision and previous publication.
The hint distinguishes a paused scan from a page the writer chose to revisit.
A retry or a new visit stops on that page even when it contains no changes.
No title, chapter text or permission travels with it. The server rechecks the selection and access
on each read. A rejected position clears the hint and offers the first page. A changed selection
requires reopening preparation. Temporary read failures allow retry at the same position.
If device storage is unavailable the position lasts for this visit.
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
The private URL carries the stage locator. The activation command, key and receipt stay in memory.

Content owns the [activation semantics](../../../../services/kernel/src/content/hosted-preparation.md#release-candidate-disposition-and-acceptance)
and the producer mounted by `hosted-chapters-routes.ts`. The generated stage at
`client.hostedCatalogues({ id }).publicationPreparations({ stageId })` supplies `$startActivation`,
`$advanceActivation` and `$activate`. Each posts the strict empty body `{}` with the retained idempotency key and
current private admission; catalogue and stage remain path operands. The server function admits the HTTP envelope,
keeps its response private/no-store and leaves native authorization and receipt replay to Content. The existing
activation boundary binds the returned progress to the retained stage and candidate generation. No owner read
precedes an exact command retry. Existing owner/publication reads and anonymous exact-reader admission run only in
their separate readback flow. Web adds no handwritten Client method or replacement progress DTO.

## Check a real release

1. Review [Post consent](../../tests/studio-hosted-source-consent.test.tsx) and
   [selection](../../tests/studio-hosted-release-selection.test.tsx) across two pages.
   Lose a batch reply and recover the same stage after reload.
2. In [preparation](../../tests/studio-hosted-release-preparation.test.tsx), hold Start
   open across a history notification. Try pause, keyboard departure, a changed
   stage and a same-key retry.
3. Exercise [activation](../../tests/studio-hosted-release-activation.test.tsx) through
   the [native adapter](hosted-release-activation-native.ts). Reject mismatched catalogue,
   stage, generation or inconsistent counts. Compare observations with actual receipts.
4. The [mounted author journey](README.md#hosted-book-author-to-reader-witness)
   must activate a sealed candidate, match the acknowledged publication to the current
   owner read and reach its exact public reader. Isolated operations leave that result open.
