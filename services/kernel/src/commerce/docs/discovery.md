# Find an offer and review its terms

[Kernel Commerce](../README.md)

[Offer discovery](../subject-offers.ts) reveals confirmed public terms under [Commerce exposure](../../../../../docs/capabilities/economy/commerce.md#system-boundary-and-release-status). For a purchase check [the exact benefit](delivery.md) and [the accepted revision](orders.md).

## Journey, APIs and native homes

Follow the disclosed Subject through the offer, accepted terms, buyer-home order and Content's
current protected delivery. Web owns navigation and [interface review](acceptance.md).
A successful order is insufficient evidence for actual use.

| Person's step                      | Required surface and behavior                                                                                                                                                                                                                                                                                                                                         | Native authority                                                                                                                                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Find a benefit on a subject        | `GET /v1/subjects/:id/offers` supplies eventual positive discovery with current native confirmation, as specified below. Public terms contain no ownership state.                                                                                                                                                                                                     | Semantic owns subject identity/disclosure; creator homes confirm exact active offer/benefit keys. No all-creator or buyer scan.                                                                             |
| Review the offer                   | `GET /v1/offers/:offerId`, existing `/offers/$id` page. Display the captured benefit/version, delivery promise and terms display using the adopted native target.                                                                                                                                                                                                     | Creator home; `offer:read`, `gate:purchases`, subject disclosure separately. Delisted public reads match unknown `404`, even for the seller, before subject-summary reads.                                  |
| Accept and pay                     | `POST /v1/orders` requires `{offerId, expectedOfferRevision}` and the idempotency header. The positive integer revision comes from the displayed public offer read. Changed terms require explicit reload/review and new consent; unresolved retries retain their original intent. No fresh Checkout is available while the Content authority adapter is unavailable. | `order:create` on the offer, `gate:purchases`, verified active buyer; buyer-home order/receipt before provider I/O. Selling/target authority is confirmed through owner ports, never a cross-home SQL join. |
| Return and find the purchase later | Existing `/orders/$id`, `/orders`, `GET /v1/orders/:orderId`, `GET /v1/orders`. Display captured terms, pending/unknown honestly and link current entitlement. Redirects have no fulfilment power.                                                                                                                                                                    | Buyer home; actor equality and `order:read`. No arbitrary buyer selector, including accounts sharing a route.                                                                                               |
| Inspect owned benefit              | `GET /v1/entitlements` and `GET /v1/entitlements/:entitlementId` exist. Provide private navigation with mapped benefit/version, active/revoked/unavailable explanation and a disclosed use link.                                                                                                                                                                      | Buyer home, authenticated owner and `entitlement:read`; other owners supply permitted target summaries. History or a cached entitlement response grants no use.                                             |
| Actually use it                    | Target-owner page and protected server endpoint enforce existing Access with current target eligibility. A Post benefit can admit eligible revisions of only that Post; a deliberate fixed edition remains tied to its exact edition/action/version. Content's per-version selection, native restrictions and final serialization remain mandatory.                   | Buyer home supplies current eligibility; target home owns resource/action/lifecycle and final protected serialization or delivery. No second Access engine.                                                 |

Creator minimums are an offer/benefit editor and owned-offer list, a bounded private sales view, and statement/detail
views. Existing HTTP mutations are `POST /v1/offers`, `PATCH /v1/offers/:offerId` (price), and
`POST /v1/offers/:offerId:delist`, under `offer:create`/`offer:manage` and `gate:selling`.
[Owned offers and sales](creator.md) use the creator's current private authority.
Creator-home sales projections use stable buyer-order effects, show lag or unknowns and keep only
necessary accounting and order locators. They exclude buyer email, Library activity and use telemetry.
They cannot authorize use or establish complete provider settlement. Existing statement APIs are
`GET /v1/payoutStatements`, `GET /v1/payoutStatements/:statementId`,
`GET /v1/payoutStatements/:statementId/lines` and `POST /v1/payoutStatements/:statementId:markPaid`, with the existing
`payout_statement:list/read/mark_paid` checks. A statement read grants no arbitrary buyer-order access.

## Subject offer entry

Use the [confirmed public offer page](#positive-subject-offer-discovery) for eventual discovery.
Keep the returned Content target, unit, tax policy and displayed revision together. The page cannot
establish a count or prove completeness.

Web's `checkout/subject-offers.ts` exports `SubjectOffersApi`, the closed reader and
`nativeSubjectOffersApi`, bound to the generated `KernelClient.subjects({id}).offers.get` caller. Its page, query
and options types derive from that caller; a missing body never becomes ready/empty. The BFF preserves the actual request
credential and named native refusal, uses private no-store, and reads one bounded page without per-card lookups.
Native original/terminal identity confirmation owns directory membership; Web preserves each returned offer's actual
captured target and validates its terms against that target, without rewriting it to the requested Subject.
The illustrative `kernel.local` transport explicitly returns 503 until an actual native page can be recorded.
The served offer review now also carries current credentials and preserves named denials; it retains the existing
observed revision, consent and uncertain-creation retry path.

`checkout/subject-purchase.ts` exports `SubjectOffersRegion` and `SubjectOwnedBenefitsRegion`.
The ordinary `routes/-subject-purchase.tsx` composition binds the installed session producer to the public region
and supplies the immutable `subjectPurchaseRegions` configuration. Root admits native discovery through
the [shared Subject purchase slot](../../../../../apps/web/src/features/pages/overview.md#subject-purchase-entry-slot).
Public discovery waits for hydration and session preparation. Actor/session-bound browser queries cancel
and discard old responses on session change. No personal query or opaque entitlement fact enters shared SSR
data. Denial, unavailability, preparation and an empty successful page remain separate.

Only a ready discovery page can contribute REZICS choices to Buy. A choice needs the same known money unit,
exclusive tax and mapped Post or fixed Edition terms as [Checkout](../../../../../apps/web/src/checkout/benefit.ts). A signed-in session also needs its current CSRF token.
Other disclosed listings remain inspectable in the offer comparison. Navigation passes only the selected offer ID
to the localized `/offers/{id}` review, which confirms the exact identity and reads current terms before consent.
Only checkout can create an order. External channels never enter this flow.

The private region mounts through the shared signed-in seam and reads the buyer's bounded `/entitlements` page and
detail. Kernel applies the current own-account formula and buyer-home fence before and after each read, including
after target summaries; list presentation refreshes current entitlement status by selected IDs. The Web region keeps
these responses session-bound and out of shared SSR data. [Benefit navigation](../../../../../apps/web/src/checkout/benefit-details.tsx) opens the
exact `/editions/{benefit.resource.id}` route for an active mapped Edition or offers Post history to
the signed-in viewer for an active Post. Content controls version disclosure and final delivery.
Verify [protected use](acceptance.md) independently.

## Positive subject offer discovery

`GET /v1/subjects/:id/offers`, operation `subject_offers.list`, reuses the native Subject `id` segment,
`subject:read` and `gate:purchases`. The only query fields are signed `cursor` and `limit` (default 10, 1–20).
It returns exactly `{offers: PublicOfferCard[], next: string | null, projectionState: 'ready' | 'preparing'}`.
`PublicOfferCard` is `{id,targetSubjectId,title,currency,unitAmountMinor,moneyUnit,taxBehavior,revision,contentPost,contentEdition}`:
unit/tax metadata remains actually nullable, and each populated target omits private source identity and revision
bodies. It contains no native receipt, buyer selector, owner selector or owned bit. A historical subject-only mapping has two null target fields. Positive discovery
requires exactly one mapped target and omits these unknown benefits.
A displayed title or price grants neither sale permission nor protected bytes. Every response defaults to
`private, no-store`; signed-in named denials never fall back to an anonymous request.

[Subject offers](../subject-offers.ts) uses Semantic's published `readIdentityMappings` and
`readCurrentSubjectSummaries` producers for actual current original and terminal disclosure, before and after
point confirmation. Pending/unavailable identity is preparing or typed unavailable, never guessed self/absence.
Each request examines at most 20 raw reference rows, and rejects consume that allowance. The expiring signed raw
cursor binds operation, requested Subject, actual terminal/identity epoch, directory owner epoch and ordering.
A full raw page can return an empty `offers` array with `next`; there is no post-filter first-N or completeness claim.
There is no total/count, private ownership query or buyer scan.

Commerce owns one subject-home `subject_offer_reference` directory of offer IDs, original Subject IDs, source
revisions, Semantic identity epochs, live CAS versions and listing tombstones. It stores no prices, Content payload, permission,
private Actor, credential or eligibility criteria. Creator-home offer rows remain truth. Each positive point reads
its current active creator and unfenced native source, exact active offer/revision/immutable association, current
`offer:read` through native Access and the existing active public terms floor, current Subject disclosure and
Content's actual caller-aware sale authority (which also restores the publisher's mechanical sale authority).
Source, identity and disclosure are confirmed again before return. Null UNKNOWN historical captures are never mapped.
No prior directory observation, old approval, receipt or capture authorizes delivery. Content retains final byte authority.
These are sequential bounded observations after independently releasing each home, not a cross-home snapshot.

The default [projection worker](../subject-offer-work.ts) consumes offer creation, revision and delisting events
even with Stripe unconfigured. The effects transaction verifies the committed outbox event and transfers its
receipt into `commerce.subject_offer_work`. Each offer has one pending key at its creator home. Duplicate and
out-of-order events reread current source. Source revision and live reference-version CAS reject older writes.
Semantic epochs are compared for exact current proof, never ordered across independent control homes. Delisting
and indexed moves retain minimal CAS tombstones. An older writer cannot overwrite a completed move, and failed
final proof retires only its own written version.

Only the identity job home publishes a mapping. Its admission and publication wakes share one native job and
epoch key. Participant progress from other homes needs no directory move. Each page checks the published job and
reopens its one or two ordered prior terminals through `readPublishedIdentityMoveScopes`. After releasing the job
home, the worker seeks up to 100 raw offer IDs on one terminal, projects current source and verifies the terminal
owner epoch before checkpointing its slot and last processed ID. This adds no identity participant ACK.

Neither consumer creates SDK inputs, results or errors. A newer wake survives an in-flight completion. A lost
30-second lease resumes from the committed cursor, and failed pages retry with backoff from one to 512 seconds.
See [concurrent delivery and recovery](../../../test/commerce/subject-offer-work.test.ts).

The default bounded recovery service pages at most 100 raw offer keys on one actual source home through
`offer_discovery_source`. One scalar `home/offerId` frontier and version CAS checkpoint independently of released
source and destination homes. A changed source/identity or owner epoch cannot advance a successful step. Empty
home exhaustion is local source progress, never custody completion. Late inserts behind the frontier have their
ordinary native outbox effect, and repeated recovery passes revisit retained mapped rows.

`preparing` means initial/recovery completeness is unavailable. Individually current confirmed positives can still
be returned. `ready` means only that a native directory bootstrap pass has completed, never complete current offers,
Semantic Scope70/FAA, Search, Source, paid eligibility or current Content/use readiness. A missing bootstrap record
stays preparing; missing/moved/fenced directory storage stays typed unavailable. This positive index cannot answer
negative authority, catalogue counts or current complete membership.

The directory participates in Commerce's existing financial source inventory as derived offer-key copies. Native
source creator/account fences are checked before and after projection and again on reads; terminal creators supply
no visible offer. References carry only the immutable source locator, never party payload or a cached Actor. Their
foreign subject-home cleanup/custody remains part of the existing unresolved financial-role inventory: neither
queue dispatch, recovery exhaustion, timer nor an identity move acknowledges private/shared custody. No retention
exception or erasure completion follows from delivery. Verify [offer discovery](../../../test/commerce/subject-offers.test.ts)
separately from [protected use and privacy](acceptance.md).
