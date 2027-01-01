# Withdraw a profile listing before browser Back

Profile Web owns the anonymous overview and named Collection view. Follow the
[Accounts requirements](../../areas/accounts.md). A fresh request tests cold return. To check
withdrawal from a restored page, use the [native case](../../../apps/web/tests/native/README.md#persisted-back-observation)
only after confirming the browser can restore a no-store document that made a no-store Fetch or XHR
and kept ordinary locale cookie renewal. Use the existing prebuilt client and normal session traffic.
A browser that only restores pages without those reads cannot settle this question.

Use an anonymous browser and a separate owner. Capture the document identity, listed Collection and Next cursor
before navigating away. Withdraw the listing, confirm the anonymous read has changed, then use physical Back.
For each surface, establish actual restoration with the original document and a trusted persisted pageshow.
Check that neither the withdrawn row nor its cursor is exposed and the independently public Collection still opens.

If the browser reloads, record the exclusion reason and keep the restoration result inconclusive. Preserve the
production cache and disclosure rules.

## Shared return sample

Use two independent readers. B opens a noninitial list with three distinguishable rows,
a next cursor and a filter where available. Record the middle identity, its immediate
neighbors, the filter, cursor and document identity. Open the middle row in the same tab.
A withdraws just that association. Confirm a new B read excludes it. Hold the next response
while B goes Back. The old row and offered cursor must stay unavailable. Release the fresh
response. Prefer the surviving next member, then the previous member, then the owning section.
Repeat with a fresh row still present, an empty list, a refused cursor and an intervening focus
change. A failed read must not assert that a member disappeared.

| Surface | Source sample | Distinguishing observation |
| --- | --- | --- |
| Profile overview and named Collections | [Mounted case](../../../apps/web/tests/public-account-collection-windows.test.tsx) | Use page one on the overview. Withdraw the entire listing separately. A direct public Collection remains independent. |
| Game and Book Zone lists | [Shared list case](../../../apps/web/tests/zone-book-page.test.tsx) | Change another list containing the same member. Only the original section can supply a neighbor. A direct address without the history hint falls back to that section. |
| Editions | [Visitor case](../../../apps/web/tests/native/books-zone-catalogue.host.test.ts) | Distinguish the illustrated and paperback IDs even when titles match. Resume an ordinary Work separately after a locale change. |

For each surface record the revision and the outcome separately at each layer. Keep missing observations open.

| Layer | Evidence needed |
| --- | --- |
| Source | Owners, fixture and state transitions under review |
| Mounted | Held response, absence of old actions, final focus and current links at narrow and wide widths |
| Device | Browser and build, document identity, trusted transition and observed physical Back on B while A changes the listing |
| Service | Deployed revision, withdrawal acknowledgement, first excluded read, continuation result and elapsed time |

A synthetic transition cannot demonstrate browser eligibility. A reload cannot demonstrate
a restored profile. Keep the [release-specific work](qualification.md) separate.
