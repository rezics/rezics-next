# Manage offers and inspect private sales

[Kernel Commerce](../README.md)

Read [owned offers](../creator-offers.ts) before a [price change](../offer-revision-contract.md). [Sales](../creator-sales.ts) show projections of buyer orders. [Statements](statements.md) use separate accounting evidence.

## Private creator offer history

`GET /v1/offers` is `offer.list`, exact scope/action `offer:list`, `gate:selling`, nonanonymous,
with `x-authority-anchor: own-account` and `x-authority-resource-types: [access.account]`.
The actual mounted action catalogue supplies the existing own-account Access operand on the verified acting
account, never an owner query parameter. Clients must register and obtain consent for `offer:list` explicitly;
first-party status or an older offer scope supplies no consent. A distinct principal still needs its independent
current formula operand. No role, grant, source writer or alternative authorization mechanism is added.

The closed response is `{offers,next}`. Each seller row contains exactly
`{id,targetSubjectId,title,currency,unitAmountMinor,moneyUnit,taxBehavior,taxCode,royaltyBasisPoints,state,revision,contentPost,contentEdition}`.
Exactly one target field is populated for a new mapped offer; both are explicit `null` for UNKNOWN historic mapping.
Target views never include source IDs, revision bodies, transactions, receipts or other account metadata.
Captured title/terms remain readable when the current target is unavailable; they assert neither current sale
eligibility nor permission to read bytes. There is no Content or subject HTTP fanout or foreign metadata join.

One fenced `REPEATABLE READ` page seeks the exact `(route,creator_account_id,offer_id)` index with native actor
equality, descending exclusive offer-ID keyset and `limit + 1` bound. Default limit is 20, maximum 100. No count,
offset, filtering walk or all-creator scan is used. The signed cursor binds `offer.list`, acting account, route,
seller-terms view/version, ordering and partition epoch; page size may change. Current Access runs before private
SQL and again outside the snapshot before serialization, alongside final partition/epoch and session-position
fences and the fixed request deadline. Missing/fenced/moved source is unavailable, never an empty list.
Both ACTIVE and DELISTED offers appear. Public `GET /v1/offers/:offerId` still conceals DELISTED offers.

The served `/creator/offers` route uses `requireSignedIn`, private no-store BFF reads, current credentials, signed
pagination, retry/restart, unavailable/empty and explicit UNKNOWN states in all eight locales. Shared `ListRow`
and exact minor-amount formatting keep each currency separate. Active rows link to the existing public offer
page when `offer.get` is currently admitted; that page rechecks disclosure. Delisted rows are history without a
Checkout link. Root navigation adds the immutable `commerce.creator-offers` personal signed-in contribution at
order 15 for `offer.list`.

[Web's private caller](../../../../../apps/web/src/checkout/creator-offers.ts) uses `client.offers.get`
with `cache: no-store` and `redirect: manual`. Verify history, second page, empty, denied,
unavailable, error, stale and preparing states, long titles and 390/1280 layouts. Use current private
history to [reprice or withdraw an offer](orders.md#revision-bound-seller-changes).

## Private creator sales accounting

`GET /v1/commerceSales` publishes operation `commerce_sale.list`, the exact `commerce_sale:list` consent/action,
`gate:selling`, nonanonymous `own-account` authority and `access.account` resource type. It evaluates the existing
Access formula on the actual actor account before the native read and again after leaving its snapshot. Principal,
current consent, assignment, account floor and denials remain with Accounts. There is no new grant, role, client or
evaluator. Neither a buyer nor another creator can be selected, including a creator sharing the actor's route.

The exact response is `{sales: CreatorSaleView[], next: string|null, projectionState: 'ready'|'preparing'}`.
`CreatorSaleView` has only `orderId`, `offerId`, `title`, `targetSubjectId`, `currency`, `unitAmountMinor`, nullable
captured `moneyUnit`, `taxBehavior: 'exclusive'|null`, `settlement: 'pending'|'paid'|'failed'|'unknown'`, and `createdAt`.
These locators and captured terms describe historical purchase settlement. They reveal no buyer account/email,
current Library, reading/use telemetry or entitlement fact. Historical `paid` does not establish cash availability,
creator payability, net refund finality or a full refund. Statement adjustments keep their separate actual source;
there is no public aggregate, FX conversion or currency summation.

The private no-store page seeks `(route, creator_account_id, order_id)` in the one native creator-home derived
`creator_sale` source. It defaults to 20, caps at 100 and 256 KiB, and signs a descending keyset bound to viewer,
operation, view/order, requested limit and native creator-home epoch. Buyer-home order IDs may carry another route.
Current native partition/session fences apply before and after the read. No buyer source fanout occurs on GET.

Default Commerce composition, including an unconfigured Stripe worker, admits actual committed order-created and
order-updated events through existing native effects. Admission verifies the exact log slot; native
`creator_sale_receipt` and `creator_sale_work` locators remain pending after dispatch. If the exact event is valid
but its original role roster or current buyer authority is temporarily unavailable, admission commits a bounded
`commerce.creator_sale_admission_recovery` row keyed only by partition, position, event sequence, epoch, event ID
and type. It never copies an order ID, account ID, financial term, Actor, permission or inferred role roster, and
creates no receipt/work locator or live-copy inventory. The maintenance worker reloads that exact outbox event,
rechecks its order revision and current native authority, then runs the same ordinary admission path. Only restored
exact role evidence can create the event receipt, ordinary work and full role inventory in that transaction. One
indexed per-partition due page handles one key; missing evidence schedules it ten minutes later so other due work
continues independently of the covered order frontier. After buyer T, the same producer path retains only the
minimized original event slot and clears the key; existing Commerce erasure still reports its independent
financial/shared-custody result.

Retain only an exact original outbox event key for a role gap; the producer reloads that event and current
native authority before admitting any receipt, work locator or copy inventory.

The ordinary worker then reads a fresh exact admitted `purchase_order`, native revision/transaction and its current
actual write-basis/outbox provenance for financial truth, never copied event JSON. The source snapshot is released
before a creator write. The local DAO
fences the native creator account, rejects immutable-term conflicts and only advances a lower source revision;
duplicate/late events cannot roll it back. It creates no command receipt, financial event or second order authority.

The [native worker](../creator-sales-work.ts) maintains one scheduling row per partition in
`commerce.creator_sales_sweep`. At each ten-minute UTC boundary, a worker takes one due row by indexed
`(next_run, partition_no)` order with `FOR UPDATE SKIP LOCKED`. It commits the claim before reading any order.
A lost lease becomes eligible again after ten minutes. Only the current lease can change the next poll.
Workers put continuations behind other due homes. Retryable failures follow the command retry policy.
Idle homes, nonretryable failures and exhausted retries return to the next UTC boundary. Missed ticks coalesce.

Each claim advances the epoch-bound buyer frontier over at most 100 raw order keys, including excluded
buyouts. It then retries one due admission ticket or selects one due order from at most sixteen indexed
route heads. This bounds work even when the first 100 orders are excluded or a route has many future retries.
Each attempted page adds one claim and one conditional reschedule to the [native copy work](cost.md#native-order-admission-copy-and-recovery).
A lost reschedule leaves the lease to expire. Repeated work must still pass all native generation and
receiver checks. The frontier proves only local key coverage. GET never drives bootstrap or scans buyer history.

Active registration retires the former ten-minute SDK schedule only if its name, workflow, queue and cron match.
A drain leaves schedules unchanged and starts no sweep. No creator sweep, continuation, page result or error
is recorded in the SDK. Existing SDK copies retain their original evidence requirements.
[Recovery cases](../../../test/commerce/creator-sales-admission.test.ts) cover competing claims, stale completion,
source fencing, continued delivery and buyer deletion.

Missing transaction or current-revision event provenance defers that exact work generation with a named gap and
retry time, so other due locators can progress. A newer admitted generation cannot be delayed by that older proof
failure. A fenced foreign live-copy home defers the same source work generation with
`commerce-creator-sale-live-copy-home-unavailable`, its observed revision and retry time. Any partial holds and
committed receiver result remain untouched for exact recovery; the gap is neither cancellation nor an ACK. A
fenced source home still fails the step, since it cannot commit even that pending checkpoint. Infrastructure
errors also fail rather than being treated as missing proof. The pending update is the same indexed work-key/
generation CAS used for unavailable source provenance, with no additional scan or receiver write.
The closed History receiving APIs continue to certify erased artifacts only. The default Commerce factory now
installs the separate [native live-copy transition](../../access/live-copies-contract.md#native-live-business-copies): the buyer-home
source transaction stages the exact business/event/transaction/revision and native work generation, original role
roster and receiver incarnation, together with local role holds. Other role homes are admitted individually after
release. The factory observes all durable admissions and releases those checkouts. The creator transaction then
locks its current account, arbitrates the exact receiver gate, and commits projection, inverse inventory and immutable terminal result together. Source connections
are released before receiver work; receiver connections are released before exact hold consumption. Cancellation
and first apply use the same native key. A late event cannot reopen a terminal effect or rewrite an equal revision.
A native projection trigger additionally binds every insert/update, including old prepared DAO calls, to the exact
current-transaction open gate and immutable financial payload. A newly admitted event advances the native work generation by CAS; it cannot manufacture financial revision truth.

`access.liveCopy.recover`, installed by the default Accounts erasure WorkModule, recovers maintained pending keys,
including a crash before enqueue or after receiving commit. Its inputs contain only native partition/frontier
coordinates. The existing raw100 buyer frontier remains; missing original provenance or temporarily fenced buyers
leave its exact native frontier pending with a retry time. A scheduler yield is not covered state. GET never drives
this work. `projectionState` remains `preparing` while historic or complete cross-home coverage is unknown, including
on an empty page. Verified rows may be shown. Dispatch, a timer, a complete local key frontier and an immutable
receiver result each have their own meaning; none supplies a complete accounting coverage certificate.

Bounded creator-home recovery also revisits one historic sale row per step through the same authentic source and
receiver adapters. Missing original proof retains coverage debt; a terminal buyer allows only exact negative legacy
removal. Accounts discovery cannot seal an unknown historical role frontier.
Source work and original event receipts have their own raw1 primary-key role-coverage frontiers, independent of
the creator-row frontier. A retained receipt requires its exact original native event and role basis, even after
the order advanced to a later revision. A `creator_sale_admission_recovery` row is only producer-owned retry work
and is not counted as a receipt or personal copy; it remains keyed by the original event until evidence returns or
the exact event is minimized after buyer T. Missing original proof keeps that precise frontier pending. New source intents require native
buyer/creator inverse inventory and a locked active buyer at deferred commit; native update
guards preserve their original keys. After actual buyer T, coverage can only delete exact old work or minimize its
receipt, and only after its exact pending-transition check. No new personal intent is admitted by this cleanup.

The producer enrolls source transition/roster, each role hold, actual creator row and receiver payload under every
retained native personal role. Exact source work and event receipts have separate role-first inverse locators.
Accounts' existing bounded discovery seals each visited home before paging and minimizes these copies independently
of financial participant readiness. If historic role coverage prevents that seal, a bounded known-key page still
minimizes enrolled copies under the original native root, without advancing discovery or claiming closure. The
ordinary sealed page retains the same minimizer:
terminal holds first, payload before inverse removal, and source work only after
its pending transitions resolve. Receipt minimization retains only the original event slot/identity for duplicate
refusal. Permanent source digest and receiver/role terminal tombstones bar replay after personal payload removal;
the full native effect keys are compared before any positive effect, including a digest match. A retired digest
collision refuses rather than joining effects. Existing bounded `purgeSales` remains in Commerce erasure too.

Original core outbox, command receipt, write-basis, durable work and record custody retain their independent owner
obligations. The financial participant and shared event owner still report their genuine pending qualifications;
this live-copy result is neither a History receipt nor an all-copy/financial ACK, retention exception or payability
rule. No Actor, JWT or allow assertion is serialized into this work.

The internal checkout record, refresh and apply writers intentionally omit actor write-basis attribution. Their
actual `core.receipt` commit is the source adapter's selected provenance for that exact native order transaction,
buyer-owned receipt, epoch and outbox position. Two narrow unique partial indexes seek those three command kinds
by transaction or position. No receipt response supplies financial truth: the current native order and its exact
committed revision event remain mandatory. Ordinary actor writes use their original native write basis and
principal plus original event-role inventory; delegated attribution with missing native role inventory is pending,
never interpreted as an Account id. Internal receipt ownership does not create a worker principal or Access grant.
These provenance reads leave financial retention and the shared receipt/outbox minimizer qualifications intact.

## Served creator sales

The served `/creator/sales` page calls `kernelClient().commerceSales.get` through
`checkout/creator-sales.ts`, using the existing signed-in BFF, `prepareSession` and `viewerCredential`.
Each call uses `cache: no-store` and `redirect: manual`; both the route and response prohibit private retention
and indexing. The server prepares a session once, binds the normalized cursor and subject to the page, checks
the advertised Sales operation under selling exposure and uses the same credential for both native reads. The existing current-origin
observer retires reads synchronously on viewer, admission or locale/cursor replacement, including ABA before
React commits. Healthy same-viewer credential renewal can retain an accepted read but never an in-flight result.

The existing list/card family renders captured titles, separate recorded currency amounts, explicit historic
unknowns, signed continuation, retry/restart and genuine denial/error/stale/unavailable outcomes. Preparing can
show verified rows but never claims completed zero sales. Rows add neither guessed offer links nor buyer-order
links. `/creator/offers` and `/creator/statements` retain their separate management and royalty destinations.
The mounted catalogue and existing website registration/request helpers supply exact `commerce_sale:list`;
old consent and refresh tokens never widen themselves. Kernel exposure uses `gate:selling`; website navigation requires the advertised `commerce_sale.list` operation.

[Web sales](../../../../../apps/web/src/checkout/creator-sales.ts) reads the generated `commerceSales.get`
response. Both complete and preparing projections use HTTP 200 with an explicit `projectionState`.

A current refresh that returns a different viewer or address is unavailable. It replaces the accepted page and
continuation, including the retained same-viewer workspace, so a later healthy credential renewal cannot revive
the old sale. Initial loader data seeds the query once; it is never a fallback after a completed refresh.

The canonical compiler's `typecheck --emit-client` composes mounted native routes into the generated client using
the same admitted compiler database. This is declaration emission, not a substitute transport or a second DTO.
The exposure read advertises `commerce_sale.list` only when that mounted operation is visible through the existing
`gate:selling` discovery. Group admission alone never enables Sales navigation.
