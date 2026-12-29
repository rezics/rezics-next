# Native Zone site journey

The [Zone page route](http.ts) accepts `POST /v1/zones/{id}:readPage`.
The [site cases](../../test/zones/user-site.test.ts) distinguish access to a configured page
from access to a Collection mounted on it and to each Subject in that Collection.
[Zones](../../../../docs/capabilities/zones/README.md), [membership](../../../../docs/capabilities/zones/zone-membership.md),
[Collection sources](../../../../docs/capabilities/library/collection-source.md) and [filtered lists](../../../../docs/capabilities/search/filtered-lists.md)
own disclosure, transport and cost.

## What the site cases exercise

Both cases reuse the [resource fixture](../../test/zones/resource-fixture.ts) without changing its database, authentication, grants, profile or
kernel setup. All Zone configuration, publication, subject creation, Collection creation, curated occurrence and
source-grant mutations in the journey use mounted owner HTTP APIs. Existing fixture grants provision access to
the closed Collection surface and the Zone viewer. They do not manufacture Collection membership or page results.

| Cell | Bound assertion and evidence boundary |
| --- | --- |
| Static routed site | Actual create, configure with conditional revision, publish, then anonymous home POST must give a complete common page, exact configured document, empty reads and closed public shell. This is the first outcome assertion, before any Search or Collection setup. A 404, 202 or 503 fails it. |
| Routes and languages | Every launch UI locale reads the configured about document and the same shell. Unknown route gives 404. A deliberately empty static document gives complete 200 with empty reads. Static copy is not translated by language negotiation. |
| Curated direct target | Actual public subjects and overlapping curated mounts supply a member. Browse yields one canonical card per subject in canonical order despite occurrence/source order and duplicate occurrences. The direct target uses the common subject document and native subject read, with default overview. Readable nonmember and unknown target give the same not-found problem. |
| Released saved scope | Actual `book/all` configuration overlaps curated mounts and admits the Book direct target with explicit overview. A Recipe control remains outside that union. This is a routing/source control, not a second implementation of the discovery predicates. Native indexed convergence is still required. |
| Source removal | Removing all scopes and mounts conceals the former direct target, preserves a complete configured route and distinguishes genuinely exhausted membership from a raw filtered-empty window. |
| Private mount | A Zone reader can read a static route without seeing the private mount's identity or title. The source owner can address the member; the Zone reader cannot until a real Collection grant is issued. Grant and revoke use the native grants endpoints and a native Collection read as the control. |
| Current authorization | Revocation denies the direct target before this suite advances any ordinary projection. Regrant followed by mount removal also denies it, even while its global subject remains readable. Zone grants alone supply neither source nor subject permission. |
| Unusable POST cursor | A valid-shaped unusable query cursor restarts the static route, while the same cursor on a now-denied direct target remains denied. This does not claim to exercise an issued preparation token. |
| Native progress observer | If dynamic direct reads return 202, the observer validates the closed `{next}` schema and private/no-store, follows query continuation and requires eventual complete 200 within the test's existing timeout. A 503 validates the standard Problem and Retry-After without a cursor or partial document, then fails the journey. The observer alone does not force preparation or prove durable worker progress. |

A `201` from creating a Collection or Subject does not establish public visibility.
Check the anonymous Subject read before interpreting a later private-source denial.
A `503` at that point leaves the subsequent grant behavior unverified.

## What requires additional evidence

The site fixture configures the real routes. To qualify the full path, observe the
corresponding events through the owners of [preparation](page-work.ts),
[continuation](page-continuation.ts) and [discovery](../../test/support/released-discovery.ts).

| Case | Required observation |
| --- | --- |
| Retained work | Capture an issued `202`, interrupt and resume the worker, then follow the continuation beyond four steps to a complete `200` on fixed finite input. The Web follow limit cannot establish exhaustion. |
| Unavailable dependency | Expect `503`, a Problem and `Retry-After`. Withhold partial documents and replacement cursors. |
| Current authority | Replay an issued cursor after a source restriction, grant revocation, visibility change, configuration change or identity change. Repeat as another principal, with a changed request and after expiry. An unusable string alone cannot establish this behavior. |
| Identity change | Hide the original while its canonical target stays readable. Both direct and list paths must withhold it. Restore the original and check convergence to one canonical card. |
| Overlap | Compare scope-only, mount-only and overlapping sources under the same predicates. Direct and prepared paths must agree on eligibility, unique order and exhaustion. |
| Paused delivery | Pause the ordinary projection workers, change authority and check current disclosure before resuming. Check acknowledgement and catch-up after resumption. Omitting a projection step in a test does not prove that the workers were paused. |
| Suspended account | Suspend a previously authorized account between requests. Check the actual authentication response and withhold protected page and cursor data. |

Measure construction, continuation, cleanup and rejected work separately. The two
site cases alone cannot establish growth, replay safety or complete worker recovery.
