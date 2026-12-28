# Offers, purchase history and creator sales

Use [the website session](auth.md) to establish the current reader and [Content editions](editions.md) for
publication and delivery. An order, an entitlement and a payout have independent sources and disclosures.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Offer page (`/<locale>/offers/<id>`)

- **Touches:** One anonymous K `GET /v1/offers/<id>?languages=<locale>`, which returns the sold subject's summary (title in the visitor's language, types, cover) in the same response; the price is formatted locally from `unitAmountMinor` and the currency's minor-unit digits. The page renders one idempotency key and reuses it for retries. The browser then loads at most one cover variant through the media route (one K `authorizeDownload`, the media download row). An unknown, hidden or unreadable subject (`null`) never fails the page: the cover area shows the typographic placeholder with the offer title
- **Bound:** 1 K, 0 D, 0 R and 0 A for public rendering. The browser session query adds at most 1 D after hydration. ≤1 download per visit. Constant offer; no list
- **Growth check:** `tests/checkout-cost.test.ts`: `offer page stays within its bound as s grows`, at s = 1, 8 and 64, asserts the one call and its `languages` query

## Checkout start (`POST /checkout`)

- **Touches:** CSRF origin and token checks, then D `credential` → one K `POST /v1/orders` with `{ offerId, expectedOfferRevision }` and the page's `Idempotency-Key`
- **Bound:** ≤1 D (credential, with any refresh's A) → 1 K. Constant body; no list
- **Growth check:** `tests/checkout-cost.test.ts`: `checkout start stays within its bound as s grows`

The offer conflict/review and original uncertain-intent retry paths remain separate. A successful native
create/replay result navigates to its exact order when settled, unresolved or without a usable hosted Checkout URL;
only pending orders with a usable URL enter hosted Checkout. The BFF validates the returned full order ID and
offer binding, and emits only `{orderId}` or `{checkoutUrl}`. Uncertain transport responses retain the original
operands, revision and key. No offer refresh, replacement key, price acceptance or additional create follows recovery.
With fresh credentials the composed recovery ceiling is one D credential call plus one K create/replay call:
two outbound operations, with zero follow-up reads, list pages or fan-out. Refresh retains the separately documented
[token refresh](auth.md#token-refresh) work when due. `tests/offer-consent-recovery.test.ts`
checks the single exact create/replay call at 1, 8 and 64 unrelated records; native producer bounds remain unchanged.

## Purchase history

The signed-in buyer's private `/orders` history requests one bounded `GET /v1/orders` cursor page
per visit and links each captured order to its existing known-ID page. History and access reads return the
prepared browser subject and exact localized position or record ID with the page. An explicit API credential
alone cannot establish browser identity. The receipt keeps the recorded currency, unit, tax, charge and
customer presentment separate. A missing charge or presentment stays unknown even for a paid order.
Purchase-history, receipt and owned-benefit links carry separate bounded `ordersCursor` and `entitlementsCursor`
URL positions; each list consumes only its own opaque cursor, retries that exact page, and clears only its own
position on restart. Optional malformed return positions are ignored. These positions never authorize use or
alter the original credentials of an enrolled mutation.
Malformed order-list positions offer an explicit first-page link before any order read, preserving only a valid entitlements return position.
Malformed owned-benefit list addresses stop before a private read and offer a first-page repair while preserving a valid
orders return position.

## Order return (`/<locale>/orders/<id>`)

- **Touches:** `/orders/<id>` redirects with the same locale rules as `/` and keeps the query. The buyer read is D `credential` → K `GET /v1/orders/<id>?languages=<locale>`, which returns the captured order title and sold subject summary. The detail composes this existing order read with zero or one K `GET /v1/entitlements/<entitlementId>` using the same prepared credential and only the exact ID returned by that order. Both reads share request-local promises. The current response must match both entitlement ID and order ID and contain a boolean `active`; denied, missing, unavailable, malformed and unrelated responses show unavailable access, distinct from a native null ID. A revoked entitlement leaves the paid receipt intact. Pending settlement rechecks every 2 s through `/orders/<id>/status`, which reads without `languages` and answers `{ id, offerId, settlement }`; a recheck never reloads access or the cover. When polling changes settlement, the page requires a refresh for current access. The browser loads at most one cover variant through the media route on the first render (one K `authorizeDownload`)
- **Bound:** ≤1 D → 1 K order read plus zero or one exact entitlement read for the initial detail. At most 15 further order reads (16 total) per return visit, including transitions between pending and unknown; zero entitlement reads on polls. Null entitlement ID makes zero entitlement calls. ≤1 download per visit. O(1) in buyer history, unrelated orders and grants; no lists, account joins, offer or price refetches, mutations or shared viewer cache. All detail/status outcomes remain private, no-store
- **Growth check:** `tests/checkout-cost.test.ts`: `order status read stays within its bound as s grows` retains the existing selected-order helper/status read counts at 1, 8 and 64 unrelated records. `tests/checkout-pages.test.ts`: `selected order current access uses one associated point read and keeps failures distinct from null` exercises the composed detail through the generated client, counts null/known/denied/malformed/mismatched calls, shared reads and the prepared credential, and verifies status polling makes no entitlement read. The settlement-transition case requires current refresh. Component examples in `src/stories/commerce/orders/order-receipt.stories.tsx` cover active, revoked, unavailable, null and refresh states inside PatternStory plus AppShell; these remain pattern evidence and do not prove native authority. Refunded, long-receipt, unknown settlement/money, current-access and reconciliation actual-route cases wait on Commerce producer-owned matching responses. Promotion owns the existing native buyer/stranger/anonymous/cursor/provider/refund/growth cases and visual review.

## Creator read and command admission

The shared creator origin admits offers, Sales and statement reads and read-only refresh from the current signed-in
subject and its advertised operation, independently of CSRF. Session epochs and exposure changes retire old callbacks
and delayed responses, including same-subject ABA; missing or closed authority conceals private reads. Healthy
same-viewer session renewal may retain an accepted read after fresh exposure admission. New commands require a current
mutation credential. Read recovery never resolves or renews an uncertain command, its captured offer terms or statement
reference. The statement consumer keeps its existing reader and guard/intent API; no parallel reader is added.

Explicit uncertain retries require current command admission but reuse the original captured sender, CSRF,
key and operands; a new read or token never replaces that original. Statement evidence refresh requires only read
admission, including while its command credential is missing.

## Creator offer address recovery

Malformed owned-offer cursors stop before a private read and offer an explicit first-page link.
Publication links and the correction form both use a single `editionId`. Repeated, malformed or conflicting
selectors show the requested values and a blank form. Submitting it requests the selected edition without
creating an offer. The private reader and sale command name that edition `contentEditionId`.
Requested selectors remain visible during preparation and denied reads. The editor and owned list require a
current browser subject. A recorded owner must match it before the edition or offer is displayed.

## Creator offer drafts

Create and reprice forms compare exact raw fields to their empty baseline and announce unsaved changes live.
Internal router and same-origin anchor departures ask Stay or Leave once for all edited offers; supported document
unload uses the browser warning. Stay preserves fields, edition and field focus. Leaving discards only unsent
local edits and sends no command. Pending or uncertain commands may already have committed; leaving preserves
the existing request and intent store without retrying. Pristine, exactly reverted and confirmed saved forms do
not warn. Current-origin retirement continues to hide private fields immediately.
An unresolved departure retains the existing in-memory intent only; this feature adds no persistence.

## Confirming creator offer availability

After a successful reprice or delist response, the creator offer controls request one fresh, bounded owned-offer
page. Only a matching row with a revision newer than the captured draft replaces the displayed price and
availability. An uncertain write retains its original payload and key; it does not start this confirmation read.
Failed, missing-row or old-revision confirmation reads keep the recorded result and draft visible with read-only
recovery. They never replay the saved command. A confirmed active row permits another edit with a new key; a
confirmed delisted row removes the public offer link while preserving history and the recorded result.
Existing sales keep their accepted terms and benefits; these controls change future availability only.

Seller changes now submit the reviewed `expectedRevision` for both price and withdrawal. A native revision
conflict preserves the price draft and original request, disables mutations and offers explicit reload/review.
That action fetches the current permitted owned-offer row without a mutation credential requirement. Only a newer
matching row ends review; failed or absent reads preserve the conflict. Review retains the typed price, allocates
new command keys and requires a separate action against the displayed revision. Background refreshes never rebase
an uncertain or conflicted command. Uncertain retries retain the original CSRF token as well as key and operands;
current-origin admission and a current mutation credential remain required.

Both seller HTTP operations require the revision reviewed by the creator. The native row lock protects
the command against intervening writes.

## Creator statements and external-payment evidence

An unsent reference warns only while it satisfies the existing non-blank, 256-character validator; clearing it removes the warning, and a captured `markPaid` attempt remains command custody.

### Creator statement recovery

Creator statement list/detail pages use the private owner-self payout statement APIs, with at most 20 rows per
page and no per-line enrichment. The point read precedes the line read; refusal of either conceals the inspector.
Recorded money units, signed amounts and zero remain unchanged. Missing unit facts render amounts unavailable.
The delivered external-payment evidence consists only of the statement's recorded reference and time; it does
not establish receipt, provider bank payout, reserves or payability. Richer payment attestations remain unavailable.

Recovery discards only the cursor explicitly rejected by its paginated API; point-read failures and pending
navigation retain the original line cursor and list return cursor. An `invalid_cursor` (400) or `stale_cursor` (409)
restarts that list or line page. Other failures retry the exact requested page. Line restart preserves `from`,
and Back uses it only as the statement-list cursor. Pending detail navigation carries the same statement ID and
return address. No recovery follows a provider redirect or refreshes a cursor automatically.
A later stale or empty line page keeps the admitted paid point, captured amounts and list return address;
list later-empty stays a separate list composition.

Source contracts: the Commerce owner README's financial-evidence and recorded-display sections, payout route DTOs,
the generated payout client and existing statement fixtures/pages.
Focused recovery acceptance lives in `tests/creator-statement-current-read.test.ts` and `tests/creator-statements.test.ts`.

Each statement read binds the prepared subject to the locale, list or line cursor, statement ID and return
position where applicable. A foreign statement, mismatched line or denied line read conceals the statement.
A temporary line outage can leave the verified statement visible with its evidence marked unavailable.

Statement recovery uses the
[shared creator read and command admission contract](#creator-read-and-command-admission); healthy reads require
no CSRF, and payment mutations retain their original credential, operands and request identity.

The later-empty list story starts from a nonempty first page with its opaque next, and that empty later page still supplies a next cursor so zero visible rows do not complete the list or hide continuation.

### Creator statement addresses

Restart malformed list/evidence positions before reading; discard a malformed return hint while preserving the statement ID and exact valid evidence position.

## Private creator Sales

`/creator/sales` uses the existing signed-in route and list/card family. Its current read prepares one server
session, requires the advertised Sales operation and calls `kernelClient().commerceSales.get` with that
credential, a 20-row limit and the signed cursor. Every call sets `cache: no-store` and `redirect: manual`;
responses are private/no-store/noindex/nofollow and route retention is zero. Native authorization remains final.
An exposure refusal stops the sales request and preserves its denied, error or stale outcome; transport failure,
redirect or missing exposure data remains unavailable. Losing authority between session preparation and exposure
does not become an empty sales page.
The shared current-origin observer retires viewer, admission and locale/cursor replacements synchronously,
including ABA before React commits. A healthy credential renewal may retain accepted same-viewer data while
retiring its in-flight read. No caller-selected creator, token or CSRF value enters the returned page envelope.
A completed refresh for a different viewer or cursor replaces the prior page with unavailable and clears its
continuation. Initial loader data cannot become a fallback after that refresh or a healthy credential renewal.
Malformed saved sales addresses preserve the URL until explicit correction or restart; string cursor values are
safely prefilled, while non-string values are not echoed.

The endpoint DTO owns the sanitized boundary: captured amounts and historic unknowns, separate currencies,
preparing versus complete empty, and genuine denied/error/stale/unavailable states. There are no buyer details,
Library telemetry, guessed current-offer links, mixed-currency totals or payout/entitlement claims. The mounted
operation uses the existing selling gate and exact action/catalogue/website scope helpers without widening consent.
The generated response reports partial sales through `projectionState: preparing` on a successful page.
Named Sales Storybook states remain constructed PatternStory plus AppShell examples; ActualRoute mounts the served
path without claiming admitted producer-owned availability.
The later-empty Sales ready projection keeps the original incoming cursor and supplied next, so a page with
no visible rows is distinct from preparing or incomplete and does not mean zero revenue or finished history.

### Current sales read costs

- Touches: one session preparation, one existing exposure GET and one sales GET, at most 20 displayed
  rows, signed continuation only; no per-row HTTP, source/backfill dispatch, buyer reads or prefetch.
- Bound: per-call restrictive transport, source DTO validation and zero personal query retention; repeats and
  failures charge their actual calls. The native owner's eight-axis composed SQL/Work total remains explicitly
  unknown until actual complete terms arrive; existing local Accounts admission supplies no child funding.
- Growth check: `creator-sales-native.test.ts`, `creator-sales-current-outcomes.test.ts` and
  `creator-sales-current-viewer.test.tsx` author default transport, current preparation, genuine exposure failures,
  healthy rotation, delayed viewer/admission/address ABA and foreign-empty rejection.
  `creator-sales-current-refresh.test.tsx` covers replacement of a seeded page after a foreign refresh and
  subsequent healthy rotation.
