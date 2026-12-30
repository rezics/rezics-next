# Covers, artwork, galleries and platforms

Follow an image or distribution listing to its source. A supplied picture, a reusable asset and access to a
work have independent permissions.

[Catalogue guide](README.md) · [Choose image placements](create.md#choose-images-for-different-placements) · [Asset library](../library/asset-library.md) · [Releases and files](releases.md)

## Covers on pages

A general Subject identity without artwork uses the full title row. Omit the empty image column and avoid
printing the title again on a placeholder. Collection cards, list rows and the dedicated Book cover layout
keep their reserved frames. Use the released frame ratio where supplied, with a portrait 5:7 default.
Keep wide artwork whole. Preserve placeholders for loading, failed or concealed images within a reserved frame.
On a Subject page, the cover opens the original image and its credit. Sources collects credits and notices at
the end of the page. See [Cover](../../../packages/ui/docs/covers.md#cover).

## Disclosed artwork facts

An ordinary non-cover media fact retains its original statement, role label, qualifiers and Sources/correction
handoffs. Its media ID is resolved through the original `threads/document-media.ts` reader and displayed through
`NativeDocumentImage` and `DocumentImageInspector`. Nullable credit and placeholder stay nullable. The selected
header cover remains on the Cover family and is not repeated as another assertion's image. A canonical media ID
without an admitted image stays unavailable; other media values have an unsupported state with no guessed URL.
Omitted metadata cannot distinguish denial, absence or the producer's expired empty envelope. It never proves
that the subject has no artwork or that a source was uncited. Image credit belongs only to its delivered image;
statement references remain on the exact original statement through Facts and Sources.

Each visit uses one explicitly selected artwork window, loaded on View/Show artwork; selecting another
fact replaces its summary and inspector instead of accumulating thumbnails or issuing automatic per-row reads.
This reversible presentation choice retains one image while using the existing batch operation with one ID.
Statement spoilers must first be revealed; suitability `blur` separately requires Show artwork without claiming
that the image is classified sensitive. Neither gate mounts an image or resolves metadata before reveal. `show`
uses the reader's deliberate setting. Hiding an image unmounts its inspector. A new Subject, Context, release,
reader/credential observation, source object or original statement retires its state, including A → B → A.
After a credential observation changes, artwork needs a replacement page source before another metadata read.
Ordinary dialog close restores its trigger; retirement with an open dialog focuses the current Subject group.
Failure offers a section-only retry and leaves the remaining facts readable. Media success supplies no correction
authority; the existing original-candidate/editor handoff remains independent.

### Artwork composition cost

The native page retains `MAX_PAGE_READS = 16`, `MAX_PAGE_COST = 128` and the original admitted decoded Subject
payload; artwork adds no Subject, history, citation or related-object reads and does not copy a candidate payload.
For original decoded bytes D, rendering is O(D) and the retained current assertion identity is at most D. The
artwork window is N = 1 (within `DOCUMENT_MEDIA_LIMIT = 32`), one metadata request per explicit selection or
failed-section retry, one summary and one inspector. No lookup or retained index depends on unrelated subjects,
media or obsolete statements. The native producer enumerates N exact `(route, media_id)` keys, at most 12N
variant rows, and at most 2N derivative verifications, preserving its existing bounded parent/source/final anchors.
The current producer returns one largest WebP, or AVIF fallback; the renderer uses only returned slots and the
existing site `/media/<id>/<format>-<width>` transport.

`ARTWORK_RESPONSE_BYTES` derives a 23,272-byte receiving ceiling from the closed `DocumentMediaPageSchema`:
three 1024-character credit strings at six bytes per JSON-escaped code unit, an 80-character licence, four bounded
obligations, twelve variant records, the nullable 44-character hash and a 2048-byte allowance for closed keys,
identities, punctuation and numeric tokens. Oversized wire envelopes are rejected before JSON decoding; injected
decoded envelopes are checked again without truncation. A supplied transport TimeoutError remains a timeout;
missing requested metadata remains unavailable. At 64/512/4096 unrelated objects/history this composition still
adds one request, at most that response ceiling, no citation bytes, and one retained image. Focused composition
tests exercise the real client/reader boundary; they do not claim native SQL growth or mounted native seed success.

## Gallery, system requirements and software releases

The current definition release determines where the Gallery, System requirements and Releases tabs are available.
The ordinary Subject route retains its canonical address and selected Context. A matching published presentation
view takes precedence over the built-in document. Each built-in view has its own bounded read plan.

Gallery combines uploaded images, independently named artwork and video works. Select the occurrence
by its statement. An artwork or video title opens its Subject even when no file is available. Show
the supplied caption, credit and purpose on this occurrence. Apply spoiler and suitability controls
before revealing the entry. Keep uploaded screenshots and their media credits on the attachment.

Follow the [video reference](../creation/video.md#choose-the-reference) to play a particular cut or source.
Playback requires a separately admitted source. A video can have a REZICS delivery, a file selected
on the device or an explicit external watch destination. A supported embedded player can resume near
its last position. A provider failure leaves the internal title and other available choices intact.

The game filmstrip keeps one ordered selection across the inline and expanded views. Readers can move between
screenshots and trailers without closing the viewer. The thumbnail rail scrolls horizontally and follows the
selected item. Only the current video mounts a player. Use the player's theater control to expand an
admitted stream or device file. A provider frame keeps its own controls and offers expansion in the
caption. Gallery navigation stays outside the picture. Fullscreen belongs to the active player.
The shared [media viewer](../../../packages/ui/docs/media.md#gallery) also enlarges
[photos in a post](../../../apps/web/src/threads/reading.md#document-image-inspection) within that post's own disclosure.

An exact Game release supplies its own minimum and recommended requirements for each named platform. Each statement
carries its component facts and citation together. The release view filters by platform. A Game or add-on work
shows the current twelve-row window of its disclosed release links, with platform filters wherever the current
release cards disclose those facts. The reader opens the exact release's System requirements tab and can continue
through the native relation cursor. See [Game system requirements](../../../apps/web/src/features/catalogue/game-requirements/README.md).

The Software application shows its own cited license and an explicit current release after About. The overview
checks the current selection against one exact visible release and its application association. The Releases tab
uses the same native twelve-row continuation as other Subject relation views. An exact upstream release shows its
version, application, publication date and its own cited license. Each license appears with the evidence for that
Subject. See [Software releases](../../../apps/web/src/features/catalogue/software-releases/README.md).

## Follow a gallery link

Opening Gallery from a game filmstrip, screen work or asset preview carries the selected statement in
`#media-{statementId}`. Copy link in a public Gallery uses the localized Subject gallery path and that
fragment alone. The link identifies the current statement, not a fixed snapshot of the image or video.
Keep provider URLs, return paths, disclosure choices and playback state out of it.

Resolve the selection inside the recipient’s admitted gallery after filtering and deduplication.
If the statement is absent, explain that the item is unavailable and let the reader choose another.
Never substitute another entry silently. The recipient controls artwork reveal and playback.
With artwork enabled, the full Gallery opens on the selected image with its credit. Only visible
thumbnails can request a derivative. A reader who requires disclosure gets a Show artwork control
for each image and no thumbnail reads. Browser Back restores the overview opener and its position.
The Subject heading returns to the active selection when the overview contains that entry.
Returning never restores a reveal decision.

Propose correction opens the selected public statement. Sign-in preserves that edit address.
Compare the current image and the draft using the same reader's Subject preview. Reserve a place for
the original statement even past the first seven choices. Keep the current caption, citation and Gallery
return when that image cannot load. Retrying the preview keeps the draft. With disclosure required,
Show artwork reveals one image without choosing a replacement. A spoiler outside the preview policy
stays unavailable. An edited caption or image remains a proposal until accepted.

## Discover and reuse a creative asset

An asset, an exact revision, a package, a package release and an in-game element have separate Subject
pages. The [asset Overview](../../../apps/web/src/features/pages/asset-overview.tsx) uses the selected Context
and the release pinned to that Subject. Its gallery shares image selection, credits, video playback and
spoiler handling with the ordinary Gallery. Cover and preview rights apply to that artwork alone.

Creative assets, versions, packages and releases use the Subject's own Reviews and Discussion destinations.
The Overview links to the admitted community pages and shows current thread previews. A global discussion also opens
Questions for that exact Subject. Open a question to read the thread, reply or see the current accepted answer
where the Board supports one. The selected Board governs authoring and moderation. A parent work's reviews
and answers stay on its own page. The Ratings section uses the common work controls and disclosure thresholds.
An operator may select a press Realm with `WORK_RATING_SOURCES.press.asset`. Use
[Advanced ratings](scores.md#scores-on-pages) in Reviews to compare communities and find questions.

The signed-in Library controls can add or remove a [private wish](../library/labels.md#private-wish-list) and
record a Copy independently. [Personal assets](../library/copies.md#personal-asset-library) brings
those items together across releases.

Read the version, declared format and cited licence on the exact page before following a content or
licensing link. A format attached to a particular URL stays with that link. Parent assets, included
files and other revisions confer no rights on this Subject. Details retains statements and sources.
Follow a direct relation to its Subject, or use an inverse Search link to find versions, representations,
uses and packages. Each Search starts from a released facet and may return no results.

Technical details show the [reported facts](../../../packages/definitions/docs/software.md#technical-asset-facts)
for this Subject. A code or an exact measurement opens the corresponding Search across assets and
versions in the same scope. Intervals stay as displayed evidence. For a supported format or kind,
open a [local preview](../../../apps/web/src/features/asset-tools/README.md) to inspect a sample or a file
you choose. The player can start from disclosed particle or sprite settings. The file, changes to
the controls and exported images stay out of the Subject and its search index.

A package lists direct requirements with any version expressions preserved as written. In Global,
expansion requests two outgoing levels of required dependencies. The graph supplies no additional
version constraints. Optional dependencies, conflicts, compatibility and package contents remain distinct.

Run the [package planner](../../../apps/web/src/features/pages/package-plan.tsx) on demand to evaluate
the visible release declarations. Confirm available works and their versions, pin a candidate,
choose optional dependencies or allow replacements. The [solver](../../../packages/distribution/README.md)
explains the selected versions, missing prerequisites, conflicts, cycles and skipped alternatives.
A successful plan offers an exact version lock. The same bounded read can also prepare
a [project snapshot](../../../packages/distribution/PROJECT.md) with the selected releases,
dependency edges, contents, file pins and licence evidence. The [project review](../../../apps/web/src/features/pages/package-project.tsx)
opens a previous Catalogue-only snapshot on the device for that package and Context.
The previous record supplies no installation facts, authorization or credit lines.
Compare each File by identity and evidence, even when names match. The [credit review](../../../apps/web/src/features/pages/package-credits.tsx)
opens a separate local sheet for one selected project digest. Only explicitly checked lines enter
the sheet and plain-text draft. Keep external checks visible outside the draft. The page never installs a file.

[Compare versions](../../../apps/web/src/features/pages/asset-version-comparison.md) on an asset or
revision to inspect changes in reported formats, terms and technical details. Direct file locations
show the host and any declared digest and length. Open a linked file for its own evidence. The local
verification control computes a selected file's digest on the device. A match alone grants no rights.

The [public projection](../../../apps/web/src/features/pages/asset-publication.ts) uses the same disclosed facts
for Global JSON-LD, including the exact type and content encodings. Every admitted gallery shares
the [public video projection](../search/seo.md#structured-data). The asset projection omits
constrained relations that would lose their meaning when flattened. Only the public card supplies an
image URL. The Harbour Lights stories illustrate a reusable lantern revision and a lighting kit with
a model, effect, UI and runtime dependency.

## Browse a distribution platform

An ordinary `rezics:Platform` Overview uses the current Subject read and its matching released catalogue
metadata. The native page projection includes the platform’s operator property and incoming listing and client
relations. After the title and available description, show the publicly readable operator as a link in
the selected Context. Omit withheld operators and skip the platform section when the release pin differs.
Keep the two public destinations together before Details and community navigation. Give browsing the catalogue
the primary action and keep client software separate.

**Browse catalogue listings** opens Search with `rezics:distributedOn` set to this platform’s Subject ID.
**Client apps** uses `rezics:clientOf`. Each link opens an independent catalogue search with its own pagination,
empty results and recovery. A listing describes availability and makes no ownership claim.

After hydration, show a separate Library row to signed-in viewers with `copy.list` access. They can open
all their copies for this `platformId` or limit the view to `status=owned`. The Overview reads no copies,
account labels or inventory counts. The current session and operation admission control these links across
account changes. Library authorizes the destination independently.

On Back, restore the exact surviving link in the original history entry. A private return also requires the
same viewer and current admission. Keep the earlier directory opener and let a focus move or scroll during
loading take priority.
