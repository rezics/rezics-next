# Search session boundary

[Search](README.md#route-query-recovery-and-navigation) must keep the predicate, current reader
and response together. The browser supplies a query identity hint. Only the server can resolve
the current principal and credential.

## Select the reader

[Reader selection](scoped-search-lifetime.ts) distinguishes authority from shareability.
A private criterion includes Realm or Collection scope, Geo, a selected `ratingPopulation` or
a viewer-self `owner` predicate anywhere in `filter` or `condition`. Library uses `owner.presence`.
An invalid predicate stays on the correction path.

An ordinary portable link can still require account grants. The exact
[native Books request](search-request.ts) can run anonymously with a basic title and Type
or the released Book character bands. Games, applications and visual novels keep their exact Subject request and use the current reader,
including on preview and continuation. Other results, including negated text and a Work's
`schema:exampleOfWork` predicate, use the observed reader. Every kind or facet request
also verifies that reader. A separate optional facet failure leaves the basic Books page
usable. A refusal of a required predicate retires both the rows and their continuation.

On the [general route](../routes/search.tsx), in an embedded catalogue and in a header preview,
the [query key](search-query-options.ts) includes the complete request, mode, locale and reader
identity. Session-bound queries retain no inactive pages. A new selection or restored document
waits for a fresh page even when an observer recently showed the same filter. Retire previous
labels and pending work on a reader change, including late responses that ignored cancellation.
A public request omits the viewer from the transport. The mounted list still tracks the observed
viewer, so switching between public Book bands and a grant-checked order can keep the same rows
visible only for that viewer. A session change never inherits pending rows or private choices.

## Verify the observation on the server

Consumers outside Search import [the server entry](scoped-search-reader.ts).
[readScopedSearchReader](search-reader.ts) sets `Cache-Control: private, no-store`, prepares the
cookie session and reads both the subject and viewer credential from that same request.

| Server observation | Current reader |
| --- | --- |
| Subject and credential present | Signed-in owner with that subject and its current credential |
| Both absent | Signed-out owner, anonymous principal and no credential |
| Only one present or a stale session cookie | No usable reader |

Compare the resulting [owner](search-session-owner.ts) with the browser hint before dispatch.
An unsettled browser session, mismatch or unusable reader cannot become a signed-out retry.
For a matched signed-out reader, send the full scoped request under anonymous admission.
For a signed-in reader, attach that reader's credential. In both cases forward the abort signal
and preserve the [effective predicate on facet reads](refinement/scoped-refinement.md).

To check the distinction, start a private Collection search, change accounts before a facet
returns and try More. Neither the previous labels nor a new unscoped request may appear.
A fresh signed-out visit can still ask Kernel about that exact Collection.

## Rating order

An absent or blank population means Global. A malformed nonempty value needs correction.
[Web](search-application.ts) sends [standard Realm rating order](rating-population.md) to the
Subject catalogue with the exact population and any Collection scope. A change in authority
or request invalidates the previous observation. Keep the sign-in return for a credential
challenge, clear protected results on denial and offer explicit restart on changed evidence.
Never change to Global or reuse an earlier window in place of denied results.

## Check a Collection in progress

The full Collection page and the open [saved Feed](../feeds/search-reader.tsx) send a
[tab-local visit](use-collection-visit.ts) on the Subject catalogue POST, including when signed
out. Reuse the same 32 random bytes as lowercase hex in `Search-Visit` for retries and each
native cursor. A new order or filter starts a new visit, even if the list stays mounted.
Keep a bounded in-memory association with recent history entries for Back. Match both the
reader and the exact criteria before restoring a visit.
The header grants no access. Never put it in saved criteria, addresses, history or query keys.
A new tab or reload starts without that association. Use the normal restart action if the
cursor no longer applies. Previews, editor reads, sharing, facets and background comparisons
cannot start a visitor order.

[Search](search-recovery.ts) requires HTTP 503, `index_not_ready` and whole `Retry-After`
seconds. The signed-in owner signal is `Search-Preparation: collection` with at least a
one-second wait in Web. A visit can also receive `Search-Preparation: visitor` with private,
no-store caching and a delay of zero or more seconds. A date, malformed delay, missing
marker or ordinary error stays on manual recovery. Start the wait on receipt in this browser.

[Follow preparation](search-recovery-view.tsx) automatically for up to 128 serial checks
while visible and online. Each marked reply enables one check after its minimum delay.
Yield between visitor requests and take a longer break after every eight. **Stop checking**
prevents further checks while allowing a dispatched read to finish. After a stop or
the limit, **Resume checking** continues the same window. Each check goes through
the current reader boundary. A changed window, reader, preparation mode or unmarked answer
ends the subscription. Preserve the filters and order. If a continuation needs preparation,
retain its admitted neighbors under the same reader. A change of reader removes the rows and
starts from the submitted address. Only a ready batch adds a position or restores the
[original result](search-window/result-return.ts) on Back.
