# Verify a Post or fixed Edition benefit

[Kernel Commerce](../README.md)

Use [benefit capture](../benefit.ts) to bind a sale and the native [Post](../content-post-buyer-fact.ts) or [Edition](../content-edition-buyer-fact.ts) reader to prove current buyer eligibility. Content owns final delivery.

## Content Post delivery

The default target for a new offer that selects a Post is the exact native `content.post`, action `post:read` identity.
Its immutable terms bind the routed Post, creator and subject and promise one account-bound purchase of eligible
historical, current and future revisions of that Post. Revision selection remains Content's current native decision;
the purchase never selects a displayed version or copies a body. Content verifies the seller's current native
`post:sell` and `post:revise` authority, source authorship, and current published source when capturing a new offer.
An unavailable, withdrawn or erased Post cannot be newly offered. The stored capture contains no revision id or
digest, so one entitlement can serve later eligible revisions without per-revision grants. Order and settlement
checks revalidate current source availability; each delivered version still passes Content's current native read,
container, rights and takedown checks.

Fresh `POST /v1/offers` accepts `postId` by default, or the explicit `contentEditionId` selector for fixed-edition
scope, plus ordinary commercial terms. It accepts no client-supplied benefit/source/version/creator/licence/action,
terms reference or sale-authority boolean. Content validates the selector and supplies the closed capture. Post scope
does not override native container requirements, selected-version denials, takedowns or rights restrictions.

## Fixed Edition delivery

The deliberate fixed-edition target is native `content.edition`, action `edition:read`, naming an actual authored Content post revision
by `{revisionId, sha256}`. Edition ID, source tuple, creator and immutable revision licence never retarget. Creating
another edition is necessary to sell another revision. Images, origins, URLs, Library copies and generic subject
permission are not this product. The selected edition must have an actual native subject binding; an unrelated
public subject cannot relabel it. Fresh `POST /v1/offers` accepts `contentEditionId` only when the seller deliberately
selects fixed-edition scope; ordinary commercial terms remain separate, and client-supplied benefit/source/version/
creator/licence/action/subject or a sale-authority boolean are never accepted.

Content owns immutable edition creation/publication and the sole current sale port
`content/edition-sale.ts:readContentEditionSaleAuthority`. It must establish authenticated creator equality with
both native post/revision authors, current `edition:sell` and `post:revise`, exact source/digest/licence, active
account, creator-readable current ancestry, and available published or explicitly protected source. A delegated
publisher, moderator, imported author field or ordinary grant cannot establish authorship or copyright. This
metadata is a declared licence, not an exclusive rights claim. Commerce does not implement that verifier.

The canonical closed benefit type is `ContentEditionBenefit` in
[Accounts](../../access/content-benefit.ts). The [Commerce model](../model.ts) re-exports it for the captured DTO.

```ts
type CapturedContentEdition = Readonly<{
  benefit: ContentEditionBenefit;
  creatorAccountId: string;
  targetSubjectId: string;
  source: Readonly<{ threadId: string; postId: string; licence: string }>;
  saleTermsReference: string;
  delivery: 'fixed-content-edition';
  acquisition: 'one-time-account-bound';
  quantity: 1;
}>;
```

`contentEdition` on offer/order/entitlement HTTP reads is this object with `source` projected to `{licence}`
(or explicit null). Source thread/post IDs stay internal; Content alone discloses source metadata with current
native authority. The public terms DTO never contains a revision body. Creator/title/subject,
offer revision, accepted currency/price/tax/royalty terms remain captured by the existing order fields. Capture is
stored atomically in creator-home offer and buyer-home order/entitlement rows, never an authoritative cross-home
join. The JSON is bounded to 4096 UTF-8 bytes; licence/terms reference are at most 256 characters each; revision
body is forbidden. Immutable SQL guards include null historical mapping. No migration infers an edition from
subject, newest revision, label or payment metadata. Historical reads/authorized receipt replays retain identity;
a new subject-only create cannot silently create a benefit. Price changes never change the capture.

**Native sale source and Commerce binding.** [benefit](../benefit.ts) imports the exact
`readContentEditionSaleAuthority({pool, access, clock?}, editionId, {actor, deadline})` and server-only
`readContentEditionMechanicalSaleAuthority({pool, access, clock?}, editionId, {deadline})` owner entrypoints.
The [Content module](../../content/edition-sale.ts) supplies the bounded native verifier, restoring the real original
publisher independently for `edition:sell` and `post:revise` using current Auth consent. Commerce manufactures no
seller/buyer Actor.

The default [worker](../work.ts), reached through [its registered module](../work-module.ts), constructs its existing
commands with `context.getAuthorization().access`. Accounts owns
[`WorkerAuthorization`](../../work/authorization.ts) and the lazy getter, memoized once per actual `WorkContext`.
Its factory captures the existing kernel's Access only after mounted action/role validation through
`createKernel.onAccessReady`, with the same current native Auth consent reader supplied to Content. Commerce
retains the complete context and its pool/client/clock/registries; it creates no Access root, action map, listener,
pool, client or work engine. The mechanical sale wrapper supplies no delivery Actor, and the native buyer fact
reader never calls Content. Missing genuine authorization configuration is typed unavailable, never an empty or
permissive Access fallback. The Accounts factory body and registry getter are installed in source; their presence
does not establish native paid fulfilment or protected use.

`captureContentEditionSaleAuthority` copies only the native benefit/creator/subject/source/licence and rejects
inconsistent source revision/hash or edition identity. `saleTermsReference` is a JSON tuple of the actual native
edition ID, immutable revision ID/hash and publication `editionRevision`. It is a publication reference, never a
permission token. `sameCapturedContentEdition` compares every immutable field, including that reference. The
`captureCurrentContentEdition` / `requireCurrentContentEdition` helpers use the actual request Actor;
`requireMechanicalContentEdition` uses only Content's mechanical entrypoint for trusted order work.
Order create, Checkout create and apply forward the same Auth consent reader as offer create, so
initiator restoration can run; omitting it refuses the sale as unavailable.

The private `withSalePreparation` composition in [commands](../commands.ts) forwards parent `prepare`, `authorize`
and `finalize` with the exact original evidence, preserving the creation registry and account floor before receipt
disclosure. Content I/O runs after parent preparation and before resource checkout, once per physical command
attempt. An opaque in-memory handle binds its result/error to that exact attempt and native transaction. Known
fresh-target refusal/unavailability is retained until the fresh body, so normal currently authorized exact receipt
replay can return history without another sale. Successful preparation is bounded to at most one second and never
stored as permission in a receipt. The body compares the immutable binding and native buyer/order revision;
order creation retains the exact offer read by its existing parent anchor at the attempt's T. The sole consent
writer supplies `expectedOfferRevision` and the command digest; the fresh body checks that revision after receipt
replay and before target binding/capture. No second price writer is added.

Each physical Checkout create/retry prepares mechanical authority before buyer/order locking, then admits the
immutable provider attempt under current buyer/revision/time fences. `consumeCheckoutCreationAdmission` consumes
a process-local one-use deadline immediately before provider I/O in [creation-attempt](../creation-attempt.ts).
Serialized/replayed admission objects and expired continuations cannot call Stripe. Missing authority creates no
provider effect or automatic failed payment; earlier uncertainty remains unknown. Existing immutable parameters,
provider key, conservative 23-hour window and expiry rules remain in force.

These are sequential bounded native reads, not a cross-home simultaneous snapshot. The target may change after
Content releases its read and before Commerce commits or the provider call begins; Commerce's one-second fence
limits reuse but cannot lock Content across homes. Final Content byte delivery always rechecks current native
buyer scope, subject/ancestry, exact source/version/licence and final authority. No native client spans Content or
provider I/O, and no stored capture or earlier sale approval authorizes bytes.

Paid financial truth, named evidence and refund/dispute revocations still apply when target authority is missing.
Absent/revoked entitlements cannot be granted/restored without complete paid evidence AND current Content sale
authority. Paid application prepares mechanical authority after released provider evidence and before buyer apply.
Verified exact bindings permit the existing atomic grant/restore; unavailable/null/mismatched bindings suppress
only grant/restore, including a mismatched retained entitlement. A last-verified active entitlement is preserved
through transient target unavailability; unavailable
mapping does not fabricate payment failure/refund or erase history. Full-refund/dispute revoke the same row with
its original binding; partial-refund and terminal account/receipt/admission rules remain unchanged.

## Native fixed-edition buyer fact

The selected benefit is Content's immutable `content.edition`, action `edition:read`, bound to its native
`resource {route,id}` and `version {revisionId,sha256}`. Commerce imports the canonical
`ContentEditionBenefit` and `ContentBuyerSource` from Access's [benefit contract](../../access/content-benefit.ts).
The capture producer's `content_edition` JSONB is immutable across offer, order and entitlement; SQL NULL
means UNKNOWN historical mapping and never supplies an edition fact. Current sale authority and final source
availability remain Content's independent responsibility. Confirm [public discovery](discovery.md)
and [actual paid use](acceptance.md) independently. Public and free access retain their own rules.

`createContentEditionBuyerFactReader({pool})` in `content-edition-buyer-fact.ts` owns the native
Commerce read. The kernel selects this operation alongside the stable Post reader.
[Commerce](../native-content-purchase.ts) checks both factory identities for the
[Access adapter](../../access/adapters/content-purchases.ts). Each reader retains the selected pool
and uses the exact canonical benefit, buyer account, caller's live Core `AuthoritativeTime` and unchanged
finite request deadline. Neither reader mints a replacement T, asks Content for permission, contacts
a provider or checks out a source connection.

One released read-only repeatable-read transaction checks the buyer-home partition, current active account and
native authentication fence, then seeks the exact route/account/benefit composite index. All these reads address
that same buyer home. `entitlement_edition_buyer_lookup` excludes revoked and UNKNOWN rows, indexes every benefit
operand and orders by entitlement ID. A limit of two detects ambiguous active purchases without examining history
or performing per-order reads. Ambiguity is unavailable. A verified empty range delivers null. Missing/fenced/moved dependencies, malformed current tuples, future grants and ambiguous
matches throw existing typed 503 errors. The reader validates native account/entitlement/order routes, immutable
source/version/hash binding and actual positive safe-integer entitlement revision. After commit and release,
it rechecks the live T and deadline and completes the invocation inside Access. The native operation returns
void. Only Access issues and verifies an opaque buyer fact.

Access reads each distinct applicable actor/principal once; a fact supplies only its exact buyer grant operand.
Scopes, principal authority, denials, assignments, account eligibility and deadlines remain mandatory. Content must
independently enforce current edition/source/licence and complete parent/Realm/Space authority immediately before
byte disclosure. The fact cannot change scope, public floor, history, Library facts or source availability.
No cache, mirror, grant SQL or client fact/selector endpoint is introduced.

[Native fact coverage](../../../test/commerce/content-edition-buyer-fact.test.ts) verifies the buyer
operand. Verify [actual delivery](acceptance.md) independently. Unpublishing or erasure makes that
delivery unavailable without inferring a refund, substituting a revision or creating a Library record.
