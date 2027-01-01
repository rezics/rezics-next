# Upload, present and claim media

Locate [the uploader’s record](own-media.ts), then check the claim, parent and current reader before
[download](media-download.ts). Possession of a media ID grants no access.

## Storage attribution

A reservation with a known length counts as staged capacity. Completion moves the measured original to
staged physical storage. Publication adds the actual bytes of at most twelve derivatives. The first effective
claim records one file and its original length against the owning resource. An image that appears in successive
revisions of the same resource still occupies one binding.

| Native action                                      | Storage owner        | Resource                      |
| -------------------------------------------------- | -------------------- | ----------------------------- |
| Claim a post image                                 | Current post author  | Post                          |
| Claim a manuscript image                           | Book author          | Catalogue, including chapters |
| Claim a Knowledge image                            | Notebook owner       | Document                      |
| Claim a Blog image                                 | Page owner           | Article or site page          |
| Select a profile image                             | Account              | Profile                       |
| Claim a Realm icon or banner                       | Realm                | Realm                         |
| Claim a Zone avatar or header                      | Zone                 | Zone                          |
| Select a game work image in Global                 | The eligible Subject | Native image                  |
| Adopt a Wiki image for any other Subject in Global | Platform             | Subject                       |

The [native projection](../../db/content/schema.sql) updates each image binding, resource total and owner
total in the same transaction. The independent post and book counts include text-only resources, including
drafts. A chapter belongs to its book. For posts and books, soft deletion hides logical usage until restoration,
while physical storage stays measurable. Ownership changes move the resource total once regardless of
revision count. Permanent image erasure keeps measured bytes in staging until prefix deletion succeeds.

### Wiki images

A proposal protects a claimed native image against collection. Only an accepted Global selection can
establish shared custody. A citation, a local Context selection, an uploader or a studio role grants no
Subject capacity. The media must be available, claimed and bound to that exact Subject and route.

On a `schema:VideoGame` work, the current Global `schema:image` and
`rezics:galleryImage` entries share the holder's display allowance with approved video. These properties
charge the cover and screenshot limits respectively. One image counts once across crops, statements and
slots. Cover takes precedence and adding a cover use must satisfy the cover limits. The Subject command
[reads both public selections](../semantic/wiki-storage.ts) under its write lock, at most 32 entries per
slot. Content [releases lost uses](release-wiki-media.sql) through an active-only index before
[charging additions](adopt-wiki-media.sql). A replacement can spend the bytes it releases in the same
transaction. Exceeding a limit returns 413 and rolls back the entire adoption or restoration.

Removing the last use, retracting or deleting its statement, taking down the native image or merging
away the holder removes its logical bytes, file count and uploader contribution. The original and
derivatives remain in measured custody. A surviving gallery use keeps one charge if its cover is removed.
Withdrawal still works after a limit reduction. A type correction reclassifies current eligible images
under the same holder ID. A redirect grants no allowance and transfers no images to the survivor.

Hiding a Subject, masking a field or fencing a source controls disclosure and preserves the underlying
selection. A statement takedown withdraws its use. While the Subject is hidden, a statement restoration
that would start a new charge returns 409. Contributor erasure permanently removes personal credit
without releasing shared custody. Source, publication, rights and reader checks remain independent.

## Private uploader inventory

Authenticated `GET /v1/media?cursor=...` returns the current account's own bounded history. The person identity
comes only from the verified account actor. There is no account selector, organization impersonation or library
count. A successful page with no entries and `nextCursor: null` means that the current actor home has no remaining
raw locators; sparse withheld entries can produce an empty page with a next cursor. If the account home or a selected
object home is unavailable, the endpoint returns 503 rather than an empty terminal page. Responses are `private, no-store`.

The page advances over at most 20 raw `content.account_upload` media keys in UUID order, then batches the selected
objects by native partition. The native token cursor uses the installed KeyRing and Kernel clock, expires after
15 minutes, and binds account, authentication epoch, client, delegator, canonical scope set, filter, order, raw20
page size, observed uploader-home epoch and raw UUID frontier. Invalid, expired or substituted tokens and changed
home epochs return 400 before locator selection or object materialization. Sparse missing, erased-by-retention or currently withheld objects do not consume a
replacement slot; the next cursor advances over the raw page, and an operational home failure returns the same
input cursor frontier on retry. The actor-home table is the existing account-erasure locator and its registered
`content_account_upload_index` event effect remains the repair path. Browser reservation and URL import also
upsert that same locator in a separate actor-home command after the media reservation commits, so a lost HTTP
response can be replayed with the same reservation intent without making a second object.

Each visible entry contains the routed media ID, purpose, current native state, declared type/size, measured size
where present, creation and claim times, current admissible container ID/kind, collection/takedown flags and action
descriptors. Actual media type is null because the native media row stores the declared type and measured size, not
a separately sniffed type. A read action names `media.authorize_download` and only lists stored `original` or actual
variant slots; `recheckAtUse` is true because the existing transport repeats current media, container, source and
Access checks before returning any storage key. Remove names the existing `media.delete` command only when its
current owner authority is allowed. Prior uploaders cannot remove adopted Wiki assets, claimed Realm or Zone images
or images on another account's post using their reservation grant. Resume appears only for live browser post-image reservations with a readable
container and creation time less than 24 hours ago, retains the original reservation and requires the original file
for the current Web transport. A rejected image stays rejected and only
offers `media.create` as its retry action with `choose-new-file` guidance. No rejection reason, reservation request
identity, storage key, signed credential, guessed URL or private imported provenance is included.

Avatar reads list only actual derivatives. Realm asset actions use the current Realm/media authority and the
actual stored derivative ladder in batches of at most two. Imported covers stay role-only in uploader history; the
inventory never exposes their source provenance or browser resume action. This page does not authorize a public
download and does not replace the document-media presentation or image transport owners. Post-image and avatar
read advice qualifies each advertised slot with the existing byte transport, including its complete current
container/board/Realm chain. Both Realm and transport advice are repeated after hydration and compared; changed
advice fails with 503 at the input frontier. A retained owner row can remain visible with no read action after
Realm access is revoked. A transport deadline fails the page rather than withholding slots as a successful result.

The factory is `readOwnMediaInventory({ pool, access, tokens, clock }, actor, { cursor? }, deadline)` in
[`own-media.ts`](own-media.ts); `mediaRoutes` receives the same injected KeyRing/clock from the production Kernel factory.
`OwnMediaInventoryPageSchema` and `OwnMediaInventoryPage` remain the closed wire contract in [`schemas.ts`](schemas.ts).
The mounted client call is `createKernelClient(origin, options).media.get({ query: { cursor } })` from `@rezics/client`
once the complete default declaration closure is generated; omit options for the first page. Keep the same input cursor on 503; 400
requires restarting the inventory, and 404 conceals an ineligible viewer. Read advice still requires calling the
existing download endpoint at use. Reservation identity and original-file recovery stay in the Web uploader.
The retained native `account:read` check and current native account state qualify the viewer before locator
selection and after hydration, including empty pages. After foreign Realm preparation, fresh native media/container
Access and exact reservation, object, parent/head and variant row episodes are observed again. Changed selected
rows, home epochs or action advice fail with 503, retaining the input frontier. These internal observations,
including transaction and reservation identities, are never serialized.

Use the native 15-minute cursor lifetime and conservatively withhold browser resume at the existing
24-hour collection boundary, including the interval before the collection runner fences the object.

Uploader inventory declares the ordinary `public` route exposure, with its existing secured owner authority
and `private, no-store` response policy; exposure metadata describes platform admission rather than data visibility.

Qualify uploader read advice twice through the existing native byte transport and retain owner inventory
rows with null read advice when current download authority is denied.

### Cost uploader locator maintenance

- Touches: one actor-home command, the exact account erasure fence read/lock and one idempotent insert into the existing `(route, account_id, phase, id)` primary key.
- Bound: one locator row and a fixed number of statements per reservation; indexed work is O(log U), with U the selected account's locator rows, and no source-home write or history scan.
- Growth check: [`test/content/own-media-http.test.ts`](../../test/content/own-media-http.test.ts) proves browser locator population and exact reservation replay; [`test/content/media-import-http.test.ts`](../../test/content/media-import-http.test.ts) proves imported cover visibility in the same history. Measure unrelated actors and the selected actor's retained lifecycle rows at 256, 1024 and 4096.

### Cost uploader inventory page

- Touches: the Kernel pool supplies the initial viewer Access preparation, two native viewer evaluations/account reads, account-home locator/final snapshots and two rounds over H represented object partitions (H <= 20). Each object round reads the partition, exact selected media/reservation episodes, post/head-revision/thread context, at most twelve derivatives per object and native time, plus three media and up to two container Access batches. Two fresh media/container Access preparations surround foreign Realm preparation. Both advice rounds retain the existing current Realm reads and at most twenty two-image `authorizedRealmMedia` batches each. Each post-image/avatar slot also runs the existing `downloadMedia` verifier in both rounds, including media, ancestor, remote board, Realm, Access preparation/evaluation and final snapshots. Every native reader uses the same injected Kernel pool; no foreign checkout remains held by this factory.
- Bound: the local successful nonempty-page term remains `9 + 10H` SQL statements, including all BEGIN/COMMIT controls, two account reads and two time reads per represented nonempty home; empty object homes use four rather than five local statements per round. Add the full native viewer preparation/two evaluations, both media Access preparations, every media/container evaluation (including delegated authority and eligibility), twice the complete existing Realm/media advice terms and the sum of native download terms over at most 2 × 20 × 13 slot verifications. A post-image slot observes at most 33 posts and one thread per chain pass, its exact board and optional Realm; each native snapshot adds BEGIN, partition observation and COMMIT, with ROLLBACK on failure. Both raw object rounds project at most 40 media, 120 direct context and 480 derivative rows, plus 20 raw locators, two account rows and `2 + 2H` partition rows; these are logical projections, not physical-table/examined-row ceilings. Charge repeated native transport rows and Access eligibility payloads, storage keys/digests internally materialized by transport, raw locator bytes, actual account-read fields (including biography/preferences), episode text, actual derivative JSON, both retained candidate/advice copies, Realm source payloads, token work and final serialization. Each internal transport decision is discarded after its allowed bit; only variant names survive. No output count establishes examined-work or byte bounds. List transfers no object-store bytes and starts no runner; reservation locator repair, processing and collection retain their existing command/effect phases.
- Growth check: `test/content/own-media-http.test.ts` covers lifecycle/select/remove, native cursor binding/expiry/epoch rejection, fabricated actor denial, expiry before collection and collection during hydration with same-frontier retry. [`test/content/own-media-read-advice.test.ts`](../../test/content/own-media-read-advice.test.ts) exercises the mounted route and retained-row read advice through native Realm revocation, restoration and a concurrent change between advice rounds. Capture independent 256/1024/4096 unrelated-object/uploader, retired-object and lifecycle-history growth with fixed selected keys, homes and admitted bytes, strict physical-prefix and residual plans, per-pool Access/container/fence/variant work, physical rows, retained/materialized/serialized bytes, actual registered processing/collection phases, and empty/denied/stale branches.

## Media claims

A [document video reference](../../../../packages/document/README.md#video-references) identifies
an independently published work. A Post keeps the occurrence with its revision and sends no image
claim for it. Viewing the Post gives no right to play the work. The player checks current access
for the cited work, cut and optional package when opened.

Before a discussion thread exists, `POST /v1/media` accepts `newThread: { boardId, idempotencyKey }` for its
opening image. The credential needs the `media:create` scope. Reservation and replay use current
`thread:create` authority on that discussion Board, including its visibility and Realm participation checks.
Each reservation records that Board and the future thread identity derived from the authenticated account and
thread key. The initial claim requires the same Board, thread and uploader. For a pending reservation created before
the Board column existed, the claim checks the original keyed reservation receipt and write basis against the exact
Board and thread key. A successful claim records that Board in the same transaction. Existing post claims can still
be revised.

`mediaParentSnapshot` races checkout, transaction and partition reads, callbacks and cleanup against the
original request deadline. A late checkout dispatches no SQL; expiry skips queued rollback and discards the client.
Successful read-only repeatable-read snapshots still commit against the same current-disclosure checks.

The supported local site reads the native worker's file store through a private loopback object port,
using the existing uploader-bound site writer and current download admission. Its focused transport acceptance
checks external credentials, keys, byte limits, ranges and deletion of the exact failed original; the native media
outcomes retain lifecycle, claim, disclosure, collection and growth acceptance.
The site's explicit local origin and secret bindings replace its development R2 binding together; otherwise
Worker configuration retains R2. This ensures native processing and browser transport address the same store.
Native receiving keeps parent/Board statement getters, one-client routing assertions and committed linked
fixtures. The mounted website scope probe follows the installed Progress action `progress_session:update`
while retaining media completion and post creation assertions.

Moderation fixtures begin with a reserved imported cover and use the native importer and image job to
reach available with generated display metadata and variants; exact media takedown retains appeal evidence, while
the source-cover fence remains a separate command with its own security revision and replay.

Post-image download and document media presentation inherit the permanent
`claimed_item_id` post's current disclosure chain, including its reservation
container, board and Realm. A claim must still belong to that container's chain;
its current post admission cannot be replaced by the reservation thread's public
visibility. Reservations without an item binding keep their container prerequisite.
The exact item binding is included in source/final media signatures and the bounded
Access work projection. No membership, grant or claim producer is duplicated.

Document media pages recheck their selected exact media and current parent/Realm
admission after selection, omitting withdrawn members without refill. Each page
still accepts at most 32 IDs and each chain at most 33 posts plus its thread;
the second round adds O(ids × H) indexed point work and scans no unrelated media.
The page and download routes retain their existing cache policy and read authority;
Realm participation is not substituted for Realm reading.

A post image belongs to the first post that claims it; that post's later revisions may name it again, any other reference is `media_unavailable`, and erasing the post erases it.

A malformed media ID list is a 400 `invalid_request`. Any well-formed reference that cannot be claimed returns the same 409 `media_unavailable` response, whether its ID is unknown, belongs to another route, container or uploader, or its media is reserved, uploaded, rejected, erased or claimed by another post. This response does not identify which case applied; uploaders can read their own media state through the media routes. A 422 `idempotency_conflict` is reserved for reusing an idempotency key with a different request.

### Page articles

Reserve a `blog-image` through `POST /v1/media` using a saved article's ID as
`containerId`. Both articles and site pages use this flow. The
[Web uploader](../../../../apps/web/src/threads/blog-image-upload.ts) reuses one
reservation per editor attachment and original file. Reservation and completion
require current account update authority and permission to edit that article.
Only the uploader with that permission can inspect a processed, unsaved image.

Use `/media/{mediaId}/blog` for the cover or a document image source. At save,
[claim validation](pages/publication/media-claim.sql) locks up to 32 distinct IDs
in order. Each upload must be processed, available and either owned by the
writer or already claimed by this exact article. Only that article can reuse
its images. Publication checks every reference again before selecting a revision.

The Web path asks Kernel to authorize `variant=blog` and serves the largest
stored WebP derivative with private, no-store caching. Originals and explicit
widths are unavailable through this flow. Every request checks the current
Page, owner, article and image. [Live selection](pages/publication/media-live.sql)
checks at most two release slots against the request time and reads the
selected revision's bounded image list. A direct link can display a public or
unlisted release. Private Pages require current membership. Writers can preview
claimed images from revisions they can edit. Trash closes access for everyone.

The Page owner retains the storage charge for drafts, historical revisions and
recoverable Trash. An uploader may remove unclaimed uploads from their own
inventory. Contributor erasure detaches their identity from claimed images.
Terminal Page owner erasure [retires one image](pages/publication/media-erase.sql)
per step, including unfinished transfers, and confirms prefix deletion before
removing the article. A failed provider call leaves the same article and media
key available for retry. [HTTP coverage](../../test/content/page-media.test.ts)
exercises team uploads, scheduled selection, corrections, withdrawal and revocation.

### Knowledge destinations

Knowledge images use the ordinary measured reservation, completion, processing, variants, moderation and object
transport with `purpose: knowledge-image` and an existing owned document as `containerId`. Reservation and
completion recheck current account update authority and native document ancestry. Saving a revision calls
`claimKnowledgeMedia` after its head and placement exist, binding at most 32 available uploader-owned images to
the exact immutable revision's managed membership. The document is the permanent container; no Post identity
or second Media grant writer is introduced. A different document cannot acquire those images.

`@rezics/definitions/knowledge-media` owns managed locators and exact source coordinates. A bare
`rezics-media:<id>` is an authored own-claim reference. A contextual locator carries representation, document,
revision, raw `sourceSha256`, and an exact publication ID for public material. Copying contextual media creates
no new ownership or claim. Opaque HTTP/signed locators are not native managed references.

Derivative requests require exact Knowledge context in ordinary Media presentation and download calls. Public
source checks use anonymous Subject admission even for an authenticated owner; private source checks require
current owner/account admission. Both recheck source metadata, revision membership, raw source digest and current
Media availability before and after selection, without loading bodies or crossing anchors while a checkout is
held. Unclaimed originals retain only the uploader's current private document prerequisite. Every byte request,
including conditional/range/HEAD requests at the website port, obtains the native decision again. Cache policy
remains private, and an image ID or copied context never grants global blob access.

Publication atomically calls `publishKnowledgeMedia` for the selected revision and marks only its managed images
with the native lifecycle generation. This marker is retention evidence, never a read grant. Account upload
erasure retains a Knowledge image only when current source retention permits that same generation; private and
never-selected uploads follow terminal account disposition. Withdrawal and trash retire the generation
without enumerating media. Claimed identities stay permanent through erasure. The collector handles only incomplete reservations and rejected transfers.

Cost: each revision/publication touches at most 32 exact image keys. Exact source selection and Media slot reads
are indexed points; Knowledge owns its bounded ancestry and selected Subject references. Foreign Subject reads
are prepared and released independently. Each presentation still takes at most 32 IDs, with initial/final source
and native Media observations and no refill or history scan. Include processing, access and erasure
when measuring whole-call growth.

## Covers

Semantic cover claims through `claimMedia` delegate authority to the native cover port.
When authorization is supplied, a cover claim requires execute authorization on the subject or
`statement:propose` or `subject:create` on the Global Context, with the subject in the command partition.
Media, container and candidate retain their exact subject route binding.

A cover is a media object with purpose `cover`, named by a `schema:image` statement on its subject. One subject can have several images; the preferred-rank statement is its cover. An edition's cover belongs to the edition. A work without its own cover shows the cover of its representative edition, which the work names with one statement, so choosing a cover is one indexed read and never a scan of the work's editions. A work may name one representative edition per language; the cover then follows the same language choice as the title, so a reader never sees a title in one language over a cover chosen for another.

### Variants and metadata

Image publication decodes the original once and writes AVIF and WebP variants at fixed widths (320, 640, 960, 1280, 1920 and 2560 pixels, never enlarged; an image narrower than 320 pixels keeps its own width). The original is kept for reprocessing and never served to the public. Publication also records, on the media row:

- the original width and height, so a client knows the image's ratio before loading it;
- a placeholder: a ThumbHash of at most 32 bytes and the average colour, so the frame is painted while the image loads;
- an optional authored crop, a Media Fragments `xywh=` rectangle chosen by an editor (to remove a scan border, a store badge or a letterbox); variants are cut from the crop, and the original stays untouched;
- an optional focal point inside the crop, used when a client fits the image to a frame of another ratio.

Metadata is stripped from every variant. Variants are deterministic, so a reprocess with the same settings produces the same keys. Every image within the upload limits (20 MiB, 40 million pixels) gets variants; no valid cover is replaced by a placeholder because it is large, and no original is ever served in place of a variant.

An importer that fetches a source cover stores it through this same path, with the source's cover role mapped to `cover` (not to a gallery or screenshot role); a source record whose cover is missing or rejected leaves the subject without one, and the import report says why. A decode fault (a corrupt image or one over 40 megapixels) is reserved, uploaded, then rejected with `image-rejected`; a fault before storage is reserved, then rejected with a `source-*` code, where `source-integrity` means a byte count or digest mismatch.

### The cover summary

Every read that returns a subject for display (subject read, search hits, collection members, library entries, inverse relation pages, thread attachments) returns a cover summary with it, in the same response:

```json
{
  "media": "0192…",
  "width": 1200,
  "height": 1800,
  "placeholder": { "thumbhash": "…", "color": "#5a4632" },
  "variants": [
    { "format": "avif", "width": 320 },
    { "format": "webp", "width": 320 }
  ],
  "focalPoint": { "x": 0.5, "y": 0.5 },
  "credit": {
    "rightsHolder": "…",
    "via": { "name": "…", "url": "https://…" },
    "license": "…"
  }
}
```

or `null` when the subject has no cover the reader may see. A missing, rejected, erased, taken-down or withheld cover is `null` (or carries a `withheld` reason for suitability), never an error, so a page never fails or waits because of an image. The summary is read with the subject in the same batched read; it never costs one request per item.

The summary's width and height describe the authored crop when one exists, or the original otherwise. Its ThumbHash is base64, its colour is the stored average colour, and variant entries are ordered by ascending width. `focalPoint` is null when no focal point was authored.

### Serving

Cover variants are served by the website's media route like every other media object: each request, conditional ones included, asks content for a decision, published bytes are sent `private, no-cache` with the SHA-256 as `ETag`, and a takedown or erasure takes effect on the next request. A page with k covers therefore costs k download decisions, so a page requests only the covers it shows: previews cap their items, and covers below the first viewport load lazily. Cover summaries are resolved from the media's current state at read time, so a takedown, erasure or rights change removes the cover from every summary at once and no page links to a removed image.

### Rights

Cover import uses Global bulk-granted `importFromUrl` with bounded allowlisted fetch, redirect, time and
40-megapixel processing. The importer re-encodes through this media path and keeps unique external claims,
unresolved source IDs, unversioned SHA-256 digests, rights holder, licence and source `via`; display includes the
corresponding credit. A valid complaint uses media takedown and fences the source cover field, so a later refresh
cannot restore it.

## Document image presentations

`readDocumentMediaPresentations(deps, actor, ids, context)` in [`media-presentation.ts`](media-presentation.ts) returns the closed
`DocumentMediaPage` (`{images}`) for one to 32 unique routed media IDs. `POST /v1/media/presentations` accepts
only `{ids: string[]}` and exposes this ordinary `media:read` operation to authenticated and anonymous readers.
It creates no resource or grants. Both successful and empty pages use `private, no-store`.

Each `DocumentImagePresentation` contains `id`, `containerId`, the current original `digest`, crop-aware `width`
and `height`, actual stored derivative `variants` with format/width/height, nullable stored `placeholder`, nullable
`focalPoint`, and native import `credit` or null. This read selects the largest actual WebP derivative, falling back
to an actual AVIF only when there is no usable WebP candidate. A single derivative is sufficient for this producer;
the list is not the potential processing ladder. It never returns originals, URLs, storage keys, uploader metadata,
document bodies or historical revisions. Consumers use the existing native media transport for the advertised slot.

After a derivative load failure, the document reader offers manual Retry only for an admitted image with actual variants; each action mounts one eager browser load at the same authorized derivative URLs, keeps the unavailable alt-text fallback and hides credit until success, and retires callbacks on attempt, ID/digest or disclosure replacement without automatic retries or metadata refills.

Enumeration is private storage fact gathering. The selected row then passes the same source/final verifier as
`downloadMedia` and `decideDownload`: ordinary media Access, available media state, permanent post claim, independent
declared container/ancestor/board gates, current Realm lifecycle and protected Realm ban checks, or the native
cover subject and source fence or Realm asset gates as appropriate. No document or paid edition grants image access.
The expected metadata and selected derivative row must match at the native source and final media anchors, including
credit, dimensions, digest and security revision. A changed or denied selection is omitted without selecting a
replacement. Missing/denied images leave no metadata in the response; typed dependency/partition/deadline errors
remain errors. Every checkout is released before a foreign anchor or Access preparation, supporting a one-slot pool.

### Cost of image presentation

Let N be supplied IDs (1..32), V the actual derivative count per image (0..12, enforced by the native format/width
constraints and unique `media_variant_slot_idx`), and H the native parent chain (at most 33 posts and one thread).
There is exactly one exact `(route, media_id)` enumeration per supplied ID, examining at most one media row and V
derivative rows, and at most one native derivative authorization per image. Thus the page performs at most 32
enumerations, examines at most 384 derivative rows there, and makes at most 32 native variant checks (within the
32*12 ceiling). Its cost is `N * (one indexed media seek + indexed V derivative rows + D(H))`, where `D(H)` is the
existing bounded native download verification, including its fixed source/final exact-slot and independent parent,
board, Realm and Access anchors. There is no additional history, body or table scan, HTTP request per image,
unbounded dependency expansion, retry or refill. This read does not change image processing, 40 MP limits, imports,
collection or erasure. Focused native privacy, current-variant and schema cases live in
[`test/content/media-presentation.test.ts`](../../test/content/media-presentation.test.ts); existing native download/privacy suites remain applicable.

Media download eligibility callbacks carry optional Access work declarations. Captured initial rows perform pure
preparation; their original reads belong to the enclosing Source. Current board, thread and post callbacks declare
their exact primary-key probes, including the post head revision and conditional draft-author probe. Each invocation
records only its dispatched plans, keeps native row charges on empty seeks, and binds the receipt to its exact
context and result. Failure retains the complete admitted envelope. These receipts never replace the independent
current image, container, ancestor, board, Realm or source-fence authority.

Metered avatar, post-image and Realm-image callbacks use separate [`read-download-media-work.sql`](read-download-media-work.sql) and
[`realm-media-read-work.sql`](realm-media-read-work.sql) projections. Each download point selects only its exact variant; Realm assets select
at most twelve actual slots, bounded by the native unique slot index. Work-only optional ThumbHash and colour
fields follow the generator's <=32-byte and `#rrggbb` formats. Malformed historical optional fields become null;
a signature mismatch still fails closed. Whole credit/provenance must fit the existing import envelope's
8192/65536 UTF-8 byte limits or the point returns unavailable. A captured null uses a zero SQL limit, so changed
nonnull metadata fails closed before projection; it is never treated as absent. Required rights and binding facts
are never clipped.
These are field projection contracts, not Source allowances or assumptions that historical rows passed a constraint.
The cover-only `NOT VALID` display constraint supplies no historical proof.

Post-image verification also accounts for each actual native ancestor dispatch. Its declaration uses the captured
chain (at most 33 posts and a thread); changed keys or kinds fail before an undeclared additional seek. The original
native walker still proves routes, cycles, thread binding and availability. Closed wire projection and parameter
bytes settle synchronously from the dispatched invocation; rows retain the full native plan charge, including on
empty seeks. Initial captured rows and independent outer/final reads belong to their enclosing domain owner.

Cover verification composes the existing bounded media point, the exact [`semantic/subject-exists.sql`](../semantic/subject-exists.sql) primary-key
probe (`found: 1`, including an empty seek), and the original prepared actor and anonymous subject Access checks.
[`cover-prepared-access-work.ts`](cover-prepared-access-work.ts) consumes the declared `PreparedAccessCheckWork.bound/run/actual` ABI through a
Content-local optional boundary until the original request module exports it. Only identical prepared check handles
share an invocation; an actor grant never supplies the anonymous result used for public transport cacheability.
The original `subjectReadEligibility` remains the sole Semantic resource verifier.

The pure declaration includes both complete nested producer bounds before callback IO. Their exact invocation
receipts join the media and existence work in the existing parent envelope; Content neither reserves those children
again nor subtracts cumulative ledger usage. The Accounts accounting frame owns nested native/owner settlement.
Failed or unknown execution retains the complete admitted bound. The existence probe costs one key, point and native
row, with parameter bytes plus the closed constant projection; no subject label, payload or history is selected.

Metered cover verification requires the same genuine live `AuthoritativeTime` and `AccessWorkAccounting` that were
forwarded to original subject preparation on the released pool. Each original producer must admit that preparation;
missing producers, undefined bounds, missing time/accounting or unadmitted earlier preparation refuse before callback
IO. The trusted caller port is `MediaDependencies.downloadContext: DownloadContext` for `decideDownload`, or the
existing `DownloadContext` argument for `authorizeMediaDerivative`: optional `time: AuthoritativeTime` and
`work: AccessWorkAccounting` accompany the existing deadline and route key. They are forwarded to released
preparation and the final media check. Current media-route and Collection presentation callers supply only the
deadline/route key, so their metered cover variants remain unsupported.
Initial/final media and independent tuple-fence snapshots remain at their original released homes and belong to their
enclosing Source, outside these callback receipts. Unmetered queries, native checks and cache policy retain their
existing behavior. This consumer does not establish cover, native or whole-source readiness.

## Avatars

An avatar is an image media object with purpose `avatar`. Its container and uploader are the same account,
so it lives in that account's partition. Only the admitted account using the website client may reserve and
complete it, with the same image types and upload limits as post images. The image job produces the same
variants, ThumbHash and average colour. Available avatar variants are public; originals and pending, rejected,
taken-down, erased or collection-pending avatars are never served. Owners move avatars to Trash with
`DELETE /v1/media/{id}`.

`GET /v1/media/avatar-upload-advice` (operation `media.avatar_upload_advice`) is the current authenticated
self-avatar upload observation. It requires `media:create`, rejects unknown queries, and is `private, no-store`.
The closed body is `{ viewerState: "signed_in", viewer: { accountId }, target: { containerId, purpose: "avatar" },
constraints: { mediaTypes, maxByteCount }, allowedActions }`: the target container is the viewer account, the five
native image types, `maxByteCount` 20971520, and `allowedActions` `["upload"]` or `[]`. Access evidence is prepared
before the account-home checkout; a current denial returns empty actions, while authentication, concealed or invalid
accounts, and dependency failures keep the existing read errors. The observation is not a grant: reservation and
receipt replay still run the current native command checks. No receipt or creation child is minted to read it.

Reserve an avatar with `POST /v1/media`, setting `purpose: "avatar"` and `containerId` to the authenticated
account id. Another account's container returns 404, even with a creation grant; `newThread` remains exclusive
to post images. The reservation response and `GET /v1/media/{id}` include `purpose: "avatar"` alongside the
existing reservation metadata. Complete the upload with `POST /v1/media/{id}:complete`, supplying the account
container, reservation request id, byte count and SHA-256; its response is `{ media: { id, state: "uploaded" } }`.
Post-image request and response shapes are unchanged.

Avatar reservation uses the existing media reservation work with the account in place of the thread or post
container. It adds no statement, keeps the same bound and uses the existing media reservation growth check.

Access stores the selected media id on the account and calls `claimAvatarMedia(client, mediaId, accountId)`
inside its set-avatar command. The port checks availability, purpose and container and claims the exact row
in the account's partition. Selection prevents unclaimed collection. Replacing or clearing the presentation
retains the account's original until explicit media or account erasure. `readAvatarSummaries(client, ids)` accepts 1–256 input ids, deduplicates them and
returns a map with one statement per media partition. Each available avatar has the cover summary shape with
`credit: null`. Unknown, unavailable and non-avatar IDs map to null. An account upload has no source credit.

[The slot index](../../db/content/schema.sql) and the width and format checks admit six slots per format.
A width below 320 shares the first slot with 320. The other five are 640, 960, 1280, 1920 and 2560.
With both AVIF and WebP, the ordered aggregate can consume at most 12 live variants per exact media key.
For 256 distinct eligible IDs that is 3,072 variants, including all partitions. A notification list with
50 distinct avatar IDs can supply at most 600 variants per pass. The bound assumes the native constraints.
It does not cap physical reads through dead tuples or the cost of acquiring account authority.

## Media Trash

`DELETE /v1/media/{id}` requires the uploader's current `media:delete` authority and an idempotency key.
An uploaded or available file leaves inventory and delivery immediately. The source transaction advances
its security revision, retains object keys, checksums, variants, claims and bytes, registers one private
Trash item and emits an ID-only withdrawal event. Neither this event nor a redelivered cleanup task can
purge the prefix. Manual clear and automatic expiry end only the owner's 30-day restore window.

Restoration consumes the same active item under current uploader authority and keeps the original claims.
A pending image resumes processing. Current parent and takedown checks still control delivery.
The 24-hour collector selects only incomplete reservations or rejected objects through the partial indexes
on age and route. It repeats the state and claim checks at fencing and completion. Successfully uploaded
files survive even when no content claims them. Physical disposal requires a separate terminal account
decision or technical rejection.
