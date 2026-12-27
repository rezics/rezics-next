# Inspect a release, withdraw it and verify public access

[Studio](README.md)

An author can inspect a previous selection without disturbing the working draft.
A history row can describe a withdrawal. Recheck publication and reader access before
offering a public destination. See the [release guide](release.md) for changing the selection.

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

Selecting a listed entry owns one `HostedOutlineWindow`, pinned to its catalogue, kind, revision, source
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

## Book history language

The mounted Book history and exact outline inspector use current-locale messages in all eight launch
locales, sharing existing Studio catalogue/retry/digest and Book part/chapter terms and using `studio_book_history_*`
for the remaining copy. Metadata has no Book title: title-bearing inspection names combine the localized saved
structure/release title with the exact revision ID. Supplied chapter labels, IDs, digests, native microseconds/offsets
and sibling positions stay intact. Error copy follows the existing safe failure kind instead of rendering native
English messages; unavailable reads never become empty outlines or invented chapters. Focus return, exact-cursor
retry, one-page bounds, withdrawal and session retirement keep the existing read-only lifecycle.

## Author Book withdrawal

Studio offers a separate withdrawal review only for an admitted currently published Book with a nonempty
current release. Ordinary publication still requires selected saved chapters. The author confirms the exact
current release. Withdrawal removes it from current discovery and preserves drafts and the editable outline.
Historical releases and chapters keep their existing access rules. Columns and articles keep their own flow.

For an original Book, the fresh owner row supplies only the **saved draft** title. Both review paths ask for
the current anonymous publication with its title. Compare the catalogue, publication and published opening
revision before naming the Book in the review and checkbox. A different private name appears separately.
The complete workspace uses that same anonymous observation for the reader link. A mismatched release or
opening ends the review. Missing public metadata or a five-second timeout leaves the Book and release
references visible and the normal confirmation available. A new review discards the previous check.
Titles never enter the withdrawal command.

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

## Open the published Book

A dedicated action beside the publication panel uses the shared localized `HostedBookReaderLink` and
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

## Check the result

Use [author history](hosted-history.test.tsx) for bounded traversal and revision
selection. Compare the [reader link](hosted-release-reader-link.ts) with
[anonymous admission](hosted-release-reader-link-public.ts). Repeat through the
[mounted journey](README.md#hosted-book-author-to-reader-witness) after a move and
after withdrawal. Preserve the active private draft throughout.
