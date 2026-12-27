# Search session boundary

[Search](README.md#route-query-recovery-and-navigation) must keep the predicate, current reader
and response together. The browser supplies a query identity hint. Only the server can resolve
the current principal and credential.

## Select the reader

[Reader selection](scoped-search-lifetime.ts) binds results, kinds and facets to the current
session for a Realm or Collection scope, Geo, a selected `ratingPopulation` or an ordinary
viewer-self `owner` predicate. Walk both `filter` and `condition`, including AND, OR and NOT.
Library uses `owner.presence`. It needs neither an account selector nor another resource grammar.
An invalid predicate stays on the correction path.

A public search without those operands runs anonymously. Both modes start in the browser on
the [general route](../routes/search.tsx). The [query key](search-query-options.ts) includes
the complete request, mode, locale and reader identity. Personal queries have zero retained
cache time. A changed reader or basis retires protected results, refinement options and pending work.
Ignore late completion even when transport ignores abort.

## Verify the observation on the server

Consumers outside Search import [the server entry](scoped-search-reader.ts).
[readScopedSearchReader](search-reader.ts) sets `Cache-Control: private, no-store`, prepares the
cookie session and reads both the subject and viewer credential from that same request.

| Server observation | Current reader |
| --- | --- |
| Subject and credential present | Signed-in owner with that subject and its current credential |
| Both absent | Signed-out owner, anonymous principal and no credential |
| Only one present | No usable reader |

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

On the full signed-in Collection POST, [Search](search-application.ts) recognizes a committed
preparation step only with all four signals. Require HTTP 503, `index_not_ready`,
`Search-Preparation: collection` and a valid `Retry-After` in seconds. A date, malformed
delay or missing marker keeps ordinary manual recovery. The reader cannot infer progress
from size, role, elapsed time or an unavailable index.

[Check once](search-recovery-view.tsx) reopens the same window after the wait. **Keep checking**
opts into one further read per marked reply while the tab is visible and online. Start the
delay when the browser receives the response, with a one-second minimum. Resume a due
check once on return. **Stop checking** disarms future reads. The mounted [saved Feed](../feeds/search-reader.tsx)
uses the same control. Previews, facet reads and background comparisons never subscribe.

Each check re-enters the ordinary reader boundary. A new window, changed reader or unmarked
answer ends the subscription. No progress token enters the address or history. Preserve
the exact filters and order. Only a ready page adds a visited position or restores the
[original result](search-window/result-return.ts) on Back. Allow Previous during the wait.
