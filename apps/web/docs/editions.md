# Create, list and read Content editions

See [Content editions](../src/content-editions/README.md) for reader presentation and the
[native routes](../../../services/kernel/src/content/edition-routes.ts) for service delivery.
Keep inventory, publication and buyer disclosure separate. A metadata read confers no sale or reading rights.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Creator edition return page

`/editions` uses the ordinary AppShell, shared buttons and full available main width. It reads one bounded own-account
page from the declared `GET /v1/accounts/:accountId/editions`, with `limit=20` and an unchanged optional `cursor`.
Only the current native session chooses the account and credential. Responses and native requests are private/no-store;
the page never uses the development kernel fixture transport. Missing native delivery is typed unavailable, never an
empty success. The consumer-local adapter in `content-editions/creator-editions.ts` consumes the producer's closed
`ContentEditionView` metadata from `services/kernel/src/content/edition-model.ts`; it adds no producer implementation.
The [native listing route](../../../services/kernel/src/content/edition-routes.ts) owns current admission and
disclosure. A missing or refused listing cannot establish an empty inventory.

Creator inventory and post selection follow an empty page through up to three
additional native reads. Each skipped address is replaced. An exact return
to an edition stays at its original address. A repeated cursor, read failure
or fourth window stops the search. The navigator numbers visible groups
and the offered continuation. It retains at most eight earlier addresses
within the same account, session and locale. A direct cursor has no known rank. Restart, refresh and retry
remain available when applicable. The reader makes no refill, count, per-row, body or title enrichment reads.
Unavailable continuations retain same-page retry and explicit first-page recovery. Restart drops only the cursor.
Page links keep a native fragment on the existing, ready-only inventory boundary. Its localized heading
names the focus target without hydration. A refresh does not move focus.
Each row leads with the admitted Subject name or its disclosure state. Version, revision time, licence and state
distinguish editions. A separate disclosure holds the exact identifiers and digest. Drafts link to the resume destination
`/editions/new?editionId=…`. Published editions link separately to buyer reading `/editions/{id}` and the declared
Commerce destination `/creator/offers/new?editionId=…`. The resume consumer and Commerce form own those destination
implementations; this page sends only the real edition ID. Withdrawn editions expose neither action. Listing metadata
never grants reading or sale permission; native delivery and sale validate current authority independently on use.

Interface review uses `Pages/Content/CreatorEditions` and `Patterns/Content/CreatorEditions`: `Editions`, `Sparse`,
`Denied`, `Unavailable`, `Empty`, `Loading` and `SignIn`. The Pages stories mount the actual route component inside
AppShell; Patterns render the same view. Constructed closed DTOs are explicitly interface fixtures, not native proof.
Web owns ordinary 390/1280 light/dark review using these stories; no separate width, locale or theme story variants
are exported. The focused contract is `tests/creator-editions.test.ts`.

### Creator Edition inventory return context

Same-tab inventory actions may add `editionOrigin`, an opaque receipt token, to the existing Edition create or creator offer address. The only supported origin fields are the current account subject, locale, opaque inventory cursor, and exact Edition ID when the action selected one. The receipt stays in volatile browser memory for that tab; it is not a source identity, Edition selector, authorization input, financial operand, or publish receipt.

Return re-admits the saved native inventory cursor and focuses the exact Edition only when that ID appears on the admitted page. A missing or replaced occurrence requires an explicit inventory restart; the reader never scans other pages or matches by title. Refresh and retry preserve the same native address. Restart clears only the cursor. A full reload, new tab, account or locale change, replacement receipt, or changed authoring address can lose the return context; show the restart path and do not infer the former selection.

Optional origin-panel values may be explicitly absent, and return controls appear only when available. Same-page inventory capture uses the current canonical cursor address; adding the opaque origin token preserves the supplied href's query and fragment behavior.

## Authored revision to fixed edition publication

`/editions/new` is the creator handoff. The existing exact-revision route adds a distinct publication region after
its unchanged document/provenance region. The action passes only the exact native post and revision IDs to the creator
route. A creator can also select a same-site exact-revision link; the browser never turns a pointer into document bytes.
A current native exact read, the real session subject and current `post:revise` viewer action admit the preview. The
native command independently verifies both the post author and immutable revision write basis. No caller ownership,
rights assertion, new post, cover selection or source mutation is sent.

`content-editions/edition-create-native.ts` consumes the actual producer's `edition-routes.ts`, `schemas.ts`,
`edition-commands.ts` and `edition-store.ts` contracts. Creation sends only `{postId, revisionId, targetSubjectId}` to
`POST /v1/contentEditions`; `content_edition.create` returns the flat `{editionId, editionRevision}` command schema.
Publishing sends `{}` to `POST /v1/contentEditions/{id}:publish`, with structured-string `Idempotency-Key` and the
actual quoted numeric `If-Match` edition revision. `content_edition.publish` requires current edition sell and source
revise admission; native execution captures the seller initiator and receipt. The browser never uses mechanical sale
authority. A matching current metadata read must confirm the source revision, SHA-256, licence, creator, chosen original
subject, edition ID, state and command version before the UI reports a draft or publication.

Keep the fixed document beside publication controls when both fit. On a phone, a keyboard-accessible shortcut
moves past the document to the same controls. The selector lists only the original revision's bounded subjects
using the supplied labels and disables unavailable choices.

Editing a replacement link blocks creation even after clearing the text or closing either chooser. Keeping the
preview clears the link and preserves the subject. Reading a replacement clears the previous preview, images and
subject immediately. If admission fails or the exact reads disagree, the creator can correct the link, retry it or
read the previous revision afresh. Only the previous address survives for recovery. A successful read requires
a new subject choice. Show the exact revision beside the selection and use the confirmed metadata's revision on
the draft receipt and on resume, even when two revisions have the same title and date.

Exactly one selected subject receives a current native point read, with redirects refused, before
each command. Today's post head never supplies extra subjects. Native source reads retain live Context and ancestor
authority; the UI constructs no fallback Context or permission formula. The existing Web DocumentBody wrapper renders
the canonical snapshot with an explicit NativeDocumentImage callback from the sole `threads/document-media.ts`
export. That component owns actual variant selection, native credit, accessible alt and the authorized Worker
download route through `coverSrc`.

### Preview images

The creator source binds one media result to the exact delivered document. Only original declared media IDs actually
referenced by its image nodes enter one batch, with at most 32 unique declarations. Repeated images share that batch;
undeclared references and omitted results render unavailable. Commands and source-entry admission do not load image
presentations. The original exact source and action checks remain independent; final source disclosure repeats the
body digest, licence, subjects and declared-media binding after the media read. Media success supplies no publication
permission or licence inference. A new selection or refresh clears the old source and images synchronously; a late
read cannot replace the newly selected version.

[The creator reader](../src/content-editions/edition-create-native.ts) uses the shared
[document media adapter](../src/threads/document-media.ts). Missing results and source errors leave the
affected images unavailable. Never substitute an object key, original variant, guessed width or external URL.
Native presentation and Worker byte downloads retain their own current media, container, ancestor, fence
and lifecycle authorization. Paid edition access grants no generic post or image rights.

### Resume and publish

Returning creators open `/editions/new?editionId=<native ID>`. This parameter takes precedence over source
selection, even if malformed; missing, hidden or removed editions never fall through to creation. The signed-in
route loader reads fresh private metadata, with no router stale/cache retention. The same controller adopts the
exact existing edition ID and numeric version. Visiting or reloading this route sends no create or publish command.
Draft, published and terminal withdrawn states have separate paths. Only a currently confirmed published edition
shows the reader and Commerce offer links.

Resume deliberately uses the producer's exact `ContentEditionView`: it exposes the immutable revision ID, original
subject, SHA-256, creator and licence, but no post ID or draft body. The saved-edition section displays those fixed
values without a source selector, document copy, latest-post lookup or invented source object. It does not call the
buyer revision delivery endpoint to obtain draft bytes. Current native metadata and sell admission are required;
missing action registration is typed unavailability. Identity matching selects the creator surface and grants no
permission. The publish command remains the authority for ordinary current `post:revise`, `edition:sell`, original
authorship, subject, source and ancestry checks. The consumer adds no backend or buyer-delivery change.

Creation and publication have separate stable intent keys. Uncertain responses retain the original request, source
preview and selection; explicit retry replays the same operation, payload, key and CAS. A draft has no published reader
link and is not sellable. A definite command conflict starts one same-source
review. A parsed command receipt followed by a temporary metadata failure
can also start one fresh read. This never issues a create or publish request.
A newer version of the same immutable edition appears beside the confirmed
revision. Only explicit acceptance can continue from that newer version. Refresh conceals previous source bytes immediately; an older pending command
cannot replace the fresh read. Source denial retains the pointer, subject and unresolved intent, while concealing the
preview. An unknown create result cannot be discarded by a refresh. An uncertain mounted request keeps its original key and version even after a current read; only explicit retry
settles it. A full route reload reads native state and never automatically replays a command. Only the confirmed published section links to the
`/creator/offers/new?editionId=<published ID>` route, localized with `localizeHref` and carrying the encoded current
native edition ID. Both links remain hidden during pending or uncertain work and require the edition to match the
current immutable source binding. Resume binds directly to the returned native edition metadata. Its separate `/editions/{id}` link opens the reader. Navigation creates no offer,
payment or buyer fact and grants no role. The offer editor retains fresh native sale metadata and rights checks under
[Content's fixed-edition authority](../../../services/kernel/src/content/books-contract.md#fixed-authored-paid-editions), plus
capture, current consent and financial policy under the [Commerce contract](../../../services/kernel/src/commerce/README.md#what-is-bought).

The isolated typed wire binding uses configured `KERNEL_ORIGIN`, the existing session/Origin/CSRF boundary and private,
no-store native transport with read-after-write session headers. It never uses the development fake. Without the native
origin it returns `native-pending`. Check the actual viewer actions on the exact post or edition through
`client.viewerActions.post`. Missing actions or missing original authorship cannot authorize a command.
The configured transport calls the native operations. Interface fixtures supply no evidence of native
availability, disclosure, storage growth, publisher receipts or buyer delivery.

### Publication review

Open **Content → Editions → Edition Publication Page** for the creator route and its recovery states. The
story IDs use the `pages-content-editionpublication--` prefix. Source, fixtures and guidance live in
`src/stories/content/editions/`.

On **Creator Editions Page**, RevisionChoice follows two same-title revisions with matching dates from inventory
through the collapsed chooser, the draft receipt and a return to the saved draft. On **Edition Publication Page**,
Selection keeps the original after an invalid link. Uncertain retries the original create intent. ResumedDraft reads
a saved wire resource into a new controller and confirms publication of that same ID without source reconstruction.
ReloadedPublished reads current publication without writes. ResumedConflict requires explicit version review.
UncertainPublish retries the original key and quoted version. Published checks readiness of the localized offer
link for the confirmed native edition and the separate reader link. These stories exercise the real controller and
wire adapter with constructed closed producer responses. Pages mount `EditionCreateRoute` in the existing AppShell
with one main. ImagePreviewUnavailable adds an actual declared image reference to the authored snapshot and shows
its accessible unavailable state while independent native publication remains possible. ResumedDraft continues to
show saved immutable metadata. Its read supplies no draft body and therefore has no image
references to resolve. It never maps the revision to today's post or calls buyer delivery for draft bytes. Use
existing phone390/desktop1280, light/dark and locale globals; Web owns visual review. English messages use the configured
base-locale fallback pending localization review. `tests/edition-publication.test.ts` covers publication,
privacy and late responses.

### Entry and source selection costs

- Touches: one exact native post/revision, one current native action batch of one post, one final exact revision.
- Bound: three native requests per entry/read, one document of at most the native 2 MiB limit and at most 128 original
  subject IDs. No history walk, head substitution, refill, per-subject HTTP or additional document renderer.
- Growth check: native Content's existing source/ancestor bounds remain producer-owned; interface typing is no proof.

### Resuming a draft

- Touches: one exact metadata GET and, for drafts, one current native action batch for the same edition. Published
  and withdrawn reads use one GET. The metadata loader never enumerates posts, history, subjects or draft bytes.
- Bound: two requests per draft load/review; one per other state read. Each resumed publish/retry reads metadata,
  reads sell admission, sends at most one publish command, then confirms metadata: at most four native requests.
  The native command owns current source revise, author, original subject and ancestor checks and their existing bounds.
- Growth check: these consumer boundary fixtures establish no native cost or disclosure proof.

### Create, publish, review and retry costs

- Touches: the same fixed source read, one chosen current subject, one native command and one current metadata read;
  publication adds one native action batch of one edition. Review reads the source and at most one known edition.
- Bound: at most six requests per create/retry, seven per publish/retry, four per explicit review. One user action sends
  at most one command. Original keys/CAS remain fixed on uncertain retry. No automatic retry, new authority store,
  Commerce reads, history scan or source mutation. Native commands own admission before receipts and final disclosure.
- Growth check: measure native edition outcomes independently. Consumer fixtures provide no native growth data.

## Fixed Content edition reader

Commerce's owned `content.edition` benefit opens `/<locale>/editions/<benefit.resource.id>` (served route
`/editions/$id`). Use the actual edition ID, never a subject, post, image, file or origin URL. The buyer's current
server-resolved credential is the delivery actor on SSR, navigation and manual retry. The [shell](../src/shell/README.md) supplies a bare main while loading and reading.
The fixed reader owns its exit to the admitted purchase record. The route retains no loader cache, hides prior bytes while re-reading, and
marks responses private/no-store and noindex. Anonymous readers see refusal and a sign-in return link.

Use [the closed decoders](../src/content-editions/edition-schema.ts) for the two native responses.

- `GET /v1/contentEditions/{id}` supplies `editionId`, `editionRevision`, `state`, `targetSubjectId`,
  `creatorAccountId`, `revisionId`, `sha256` and `licence`. The optional `identity` holds a matching Subject
  and nullable revision timestamp. Its label may be missing or withheld.
- `GET /v1/contentEditions/{id}/revision` supplies `editionId`, `revisionId`, `sha256`, `licence` and
  `body`. Validate the body as a `DocumentSnapshot` and require the exact metadata binding.

`DocumentSnapshot` is the existing `@rezics/document` contract. Unknown fields, invalid documents and different
edition/revision/digest/licence bindings prevent rendering. SHA-256 is also checked against the canonical document
serialization used by native Content. Only published metadata can proceed to the revision read. Withdrawal, current
refusal, missing source and dependency failure discard document bytes and attribution; retry starts with metadata
again. There is no alternate revision, current-post, cached-body or seller-preview fallback.

The runtime edge is `content-editions/edition-read.ts` → `createNativeEditionApi(client)` in `edition-api.ts` → the
installed first-party `kernelClient()` Eden transport → Content's two exact protected endpoints. The same client
carries native session headers between reads, uses the server-resolved buyer credential and refuses redirects.
Requests and page responses use no-store. Delivery requires `KERNEL_ORIGIN`; development fixture transport is never
used for edition bytes. Without a configured native transport, the explicit unbound `nativeEditionApi` remains a
typed `native-pending` result, not the served default.

The isolated adapter follows the original `content/edition-routes.ts` path/parameter declarations and the closed
`ContentEditionView` / `ContentEditionRevisionView` field sets declared in `content/edition-model.ts`. It retains
the existing strict Web decoders without importing database-backed Kernel source into the Web compiler. The native
route implementation is mounted by `content/routes.ts`. The Eden runtime adapter resolves those endpoints
and decodes the result. A missing deployment returns unavailable.
Native Content and Access own entitlement, stored seller restoration, current source/ancestry/subject/version and final disclosure.
Web never turns Commerce capture, an ownership badge or an opaque benefit into permission or a licence grant.
This interface alone proves no real buyer use, native integration or reviewed visual result.

### Identity and image requests

The bounded current subject point supplies the heading/backlink only for the exact target ID, without redirect
following. The existing single-account identity batch supplies a visible creator name; deleted or missing identities
are omitted. Optional identity failure leaves a neutral Edition heading and the successfully read document intact.
No profile, avatar, history or unrelated edition read enriches the page. Open the [reader’s edition details](../src/content-editions/README.md)
for the source licence and attribution. After the exact fixed document passes validation, its actual image nodes
supply original media IDs for one independent shared `loadDocumentMedia(client, ids, authorization)` read. Repeated
references share that read, external URLs are excluded, and more than 32 unique image IDs leave images unavailable
without starting a partial batch. An empty document image set makes no media request. Returned entries must match
the exact requested IDs; omission conveys only unavailability. Media failure retains the independently authorized
fixed document and visible subject/creator labels.

Media decoration belongs only to the server consumer page, whose `media` field contains native image DTOs or typed
unavailability. The closed edition metadata and revision HTTP representations above remain unchanged. The original
`threads/document-media.ts` module owns the loader and re-exports `NativeDocumentImage` from `document-media-image.tsx`.
The explicit DocumentBody image callback passes that component only its matching DTO, recorded alt text and locale.
Its returned derivative variants use the existing authorized Worker download route through `coverSrc`; media source,
container, ancestry, fence and lifecycle authorization remain independent of edition delivery. The renderer owns
native media credit and download failure display. Edition permission grants no generic post or image access.

### Buyer read limits

Cost per visit or manual retry: at most two exact protected edition reads, followed by at most one exact subject point,
one creator identity point and one shared media batch of at most 32 unique original IDs. Media has no per-image
requests, retries or refill; derivative bytes separately use the existing current-authorized download route.
Draft/withdrawn or malformed metadata stops after the first read; unconfigured
delivery issues no native edition requests. Identity calls cannot authorize bytes. Native bounds remain owned by the source producer;
there are no lists, page walks or per-reference fanouts. Local validation/rendering is linear in the one document.

### Reader review

Open **Content → Editions → Edition Reader** to review the actual route component in AppShell with constructed exact
API responses. The story IDs use the `pages-commerce-contenteditionreader--` prefix. The illustrated
image and missing-image outcomes are `pages-commerce-contenteditionreader--publishedimages` and
`pages-commerce-contenteditionreader--missingimage`. Their source and guide live in `src/stories/content/editions/`.
Use Web's normal 390/1280 light/dark review with existing locale/theme/viewport globals; there are no new width,
theme or locale story exports. Published checks fixed attribution and keyboard navigation; Publishedimages supplies
an independent native-shaped image response and document illustration with actual 320/640 WebP fixture derivatives.
Missingimage omits that same reference, covering missing or revoked media without inferring either cause.
Use the shared image renderer for Publishedimages and check keyboard retry against fresh responses in Unavailable.
Refused/Withdrawn/Versionmismatch conceal bytes. Constructed fixtures establish neither native buyer delivery nor
visual approval. `tests/content-edition.test.ts` covers authorized images and bounded references.

Keep the `ReaderUnavailable` export in `src/stories/commerce/entitlements/access-details.stories.tsx` as the actual
PageStory journey from the constructed mapped entitlement to the served `/editions/$id` unavailable result; it remains
presentation evidence, not buyer delivery proof.
